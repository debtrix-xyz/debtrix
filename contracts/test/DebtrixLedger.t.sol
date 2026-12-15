// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {DebtrixLedger} from "../src/DebtrixLedger.sol";
import {DebtrixRlp} from "../src/DebtrixRlp.sol";
import {Fixtures} from "./Fixtures.sol";
import {DebtrixBase} from "./DebtrixBase.sol";

contract DebtrixLedgerTest is DebtrixBase {
    function setUp() public {
        _deploy();
        vm.chainId(4663);
    }

    // ------------------------------------------------------------ deploy

    function test_constructor_rejectsZero() public {
        vm.expectRevert(DebtrixLedger.ZeroAddress.selector);
        new DebtrixLedger(address(0), MORPHO, _judgeable());
        vm.expectRevert(DebtrixLedger.ZeroAddress.selector);
        new DebtrixLedger(publisher, address(0), _judgeable());
        address[] memory z = new address[](1);
        vm.expectRevert(DebtrixLedger.ZeroAddress.selector);
        new DebtrixLedger(publisher, MORPHO, z);
    }

    function test_judgeableListFixedAtDeploy() public view {
        address[] memory a = ledger.judgeableList();
        assertEq(a.length, 3);
        assertTrue(ledger.judgeable(USDG) && ledger.judgeable(NVDA) && ledger.judgeable(IRM));
        assertFalse(ledger.judgeable(address(0xBEEF)));
    }

    function test_immutables() public view {
        assertEq(ledger.publisher(), publisher);
        assertEq(ledger.morpho(), MORPHO);
        assertEq(ledger.MAX_FULL_LEAVES(), 512);
    }

    // ----------------------------------------------- same hashing as the site

    function test_leafHash_matchesTypeScript() public view {
        DebtrixLedger.Leaf[] memory ls = Fixtures.leaves();
        bytes32[5] memory hs = Fixtures.hashes();
        for (uint256 i; i < 5; ++i) {
            assertEq(ledger.leafHash(ls[i]), hs[i]);
            assertEq(_h(ls[i]), hs[i]);
        }
        assertEq(_root(_hashes(ls)), Fixtures.ROOT);
    }

    function test_verifyLeaf_allFixtureLeaves() public {
        DebtrixLedger.Leaf[] memory ls = Fixtures.leaves();
        bytes32 root = _publish(Fixtures.DAY, ls);
        assertEq(root, Fixtures.ROOT);
        for (uint256 i; i < 5; ++i) assertTrue(ledger.verifyLeaf(Fixtures.DAY, ls[i], _fixtureProof(i)));
        // wrong proof, wrong index, changed field
        assertFalse(ledger.verifyLeaf(Fixtures.DAY, ls[0], _fixtureProof(1)));
        DebtrixLedger.Leaf memory l = ls[2];
        l.seizedAssets += 1;
        assertFalse(ledger.verifyLeaf(Fixtures.DAY, l, _fixtureProof(2)));
        bytes32[] memory shortProof = new bytes32[](2);
        assertFalse(ledger.verifyLeaf(Fixtures.DAY, ls[0], shortProof));
    }

    // ------------------------------------------------------------ publish

    function test_publish_onlyPublisher() public {
        vm.warp(30 days);
        DebtrixLedger.Totals memory t;
        vm.expectRevert(DebtrixLedger.NotPublisher.selector);
        ledger.publishDay(1, bytes32(0), t);
    }

    function test_publish_dayMustBeClosed() public {
        vm.warp(10 days + 5);
        DebtrixLedger.Totals memory t;
        vm.prank(publisher);
        vm.expectRevert(abi.encodeWithSelector(DebtrixLedger.DayNotClosed.selector, uint32(10)));
        ledger.publishDay(10, bytes32(0), t);
        vm.prank(publisher);
        ledger.publishDay(9, bytes32(0), t); // the day before is closed
        assertEq(ledger.publishedDays(), 1);
        assertEq(ledger.latestDay(), 9);
    }

    function test_publish_emptyDayRules() public {
        vm.warp(30 days);
        DebtrixLedger.Totals memory t;
        vm.prank(publisher);
        vm.expectRevert(DebtrixLedger.BadTotals.selector);
        ledger.publishDay(3, bytes32(uint256(1)), t);
        t.seizedUsd = 1;
        vm.prank(publisher);
        vm.expectRevert(DebtrixLedger.BadTotals.selector);
        ledger.publishDay(3, bytes32(0), t);
    }

    function test_publish_nonEmptyRules() public {
        vm.warp(30 days);
        DebtrixLedger.Totals memory t;
        t.count = 2;
        t.firstBlock = 10;
        t.lastBlock = 9;
        vm.startPrank(publisher);
        vm.expectRevert(DebtrixLedger.BadTotals.selector);
        ledger.publishDay(3, keccak256("r"), t);
        t.lastBlock = 11;
        vm.expectRevert(DebtrixLedger.BadTotals.selector);
        ledger.publishDay(3, bytes32(0), t);
        t.badDebtCount = 3;
        vm.expectRevert(DebtrixLedger.BadTotals.selector);
        ledger.publishDay(3, keccak256("r"), t);
        t.badDebtCount = 1;
        ledger.publishDay(3, keccak256("r"), t);
        vm.expectRevert(abi.encodeWithSelector(DebtrixLedger.AlreadyPublished.selector, uint32(3)));
        ledger.publishDay(3, keccak256("other"), t);
        vm.stopPrank();
        DebtrixLedger.Day memory d = ledger.getDay(3);
        assertEq(d.root, keccak256("r"));
        assertEq(d.version, 1);
        assertEq(uint8(d.status), uint8(DebtrixLedger.Status.Published));
        assertEq(d.publishedAt, 30 days);
    }

    function test_publish_emitsEvent() public {
        DebtrixLedger.Leaf[] memory ls = Fixtures.leaves();
        vm.warp((uint256(Fixtures.DAY) + 1) * 1 days);
        DebtrixLedger.Totals memory t = _totals(ls);
        vm.expectEmit(true, false, false, true, address(ledger));
        emit DebtrixLedger.DayPublished(Fixtures.DAY, 1, Fixtures.ROOT, 5, 1, t.firstBlock, t.lastBlock, t.repaidUsd, t.seizedUsd, t.badDebtUsd);
        vm.prank(publisher);
        ledger.publishDay(Fixtures.DAY, Fixtures.ROOT, t);
    }

    // ---------------------------------------------------------- challenges

    function test_outOfRange_tooSmallCount() public {
        DebtrixLedger.Leaf[] memory ls = Fixtures.leaves();
        DebtrixLedger.Totals memory t = _totals(ls);
        t.count = 4; // hides the fifth leaf (the bad-debt one)
        t.badDebtCount = 0;
        vm.warp((uint256(Fixtures.DAY) + 2) * 1 days);
        vm.prank(publisher);
        ledger.publishDay(Fixtures.DAY, Fixtures.ROOT, t);
        // depth for 4 is 2, but the fifth leaf needs depth 3: the tree cannot hold it at that count -> NotIncluded,
        // and the totals challenge catches it instead.
        vm.expectRevert(DebtrixLedger.NotIncluded.selector);
        ledger.challengeOutOfRange(Fixtures.DAY, ls[4], Fixtures.proof4());
        address who = makeAddr("anyone");
        vm.prank(who);
        ledger.challengeTotals(Fixtures.DAY, ls);
        assertEq(uint8(ledger.getDay(Fixtures.DAY).status), uint8(DebtrixLedger.Status.Disputed));
    }

    function test_outOfRange_sameDepth() public {
        // 4 real leaves published with count 3: the fourth is provable at index 3 >= count.
        DebtrixLedger.Leaf[] memory ls = _leaves(50, 4);
        bytes32[] memory hs = _hashes(ls);
        DebtrixLedger.Totals memory t = _totals(ls);
        t.count = 3;
        vm.warp(60 days);
        vm.prank(publisher);
        ledger.publishDay(50, _root(hs), t);
        vm.expectRevert(DebtrixLedger.NoFault.selector);
        ledger.challengeOutOfRange(50, ls[1], _proof(hs, 1));
        vm.expectEmit(true, true, false, true, address(ledger));
        emit DebtrixLedger.DayChallenged(50, 1, DebtrixLedger.Reason.OutOfRange, address(this), _h(ls[3]));
        ledger.challengeOutOfRange(50, ls[3], _proof(hs, 3));
        vm.expectRevert(abi.encodeWithSelector(DebtrixLedger.NotPublished.selector, uint32(50)));
        ledger.challengeOutOfRange(50, ls[3], _proof(hs, 3));
    }

    function test_wrongDay() public {
        DebtrixLedger.Leaf[] memory ls = _leaves(50, 3);
        ls[2].timestamp = uint64(51 days + 5); // belongs to day 51
        bytes32[] memory hs = _hashes(ls);
        _publish(50, ls);
        vm.expectRevert(DebtrixLedger.NoFault.selector);
        ledger.challengeWrongDay(50, ls[0], _proof(hs, 0));
        ledger.challengeWrongDay(50, ls[2], _proof(hs, 2));
        assertEq(uint8(ledger.getDay(50).status), uint8(DebtrixLedger.Status.Disputed));
    }

    function test_wrongDay_dayField() public {
        DebtrixLedger.Leaf[] memory ls = _leaves(50, 2);
        ls[1].day = 49;
        bytes32[] memory hs = _hashes(ls);
        _publish(50, ls);
        ledger.challengeWrongDay(50, ls[1], _proof(hs, 1));
        assertEq(uint8(ledger.getDay(50).status), uint8(DebtrixLedger.Status.Disputed));
    }

    function test_wrongDay_blockOutsideTotals() public {
        DebtrixLedger.Leaf[] memory ls = _leaves(50, 3);
        bytes32[] memory hs = _hashes(ls);
        DebtrixLedger.Totals memory t = _totals(ls);
        t.lastBlock = ls[1].blockNumber; // claims the day ends before leaf 2
        vm.warp(60 days);
        vm.prank(publisher);
        ledger.publishDay(50, _root(hs), t);
        ledger.challengeWrongDay(50, ls[2], _proof(hs, 2));
        assertEq(uint8(ledger.getDay(50).status), uint8(DebtrixLedger.Status.Disputed));
    }

    function test_order_repeatedLeafCaught() public {
        DebtrixLedger.Leaf[] memory ls = _leaves(50, 4);
        ls[2] = abi.decode(abi.encode(ls[1]), (DebtrixLedger.Leaf)); // a real copy, not an alias
        ls[2].index = 2; // same event listed twice
        bytes32[] memory hs = _hashes(ls);
        _publish(50, ls);
        vm.expectRevert(DebtrixLedger.NoFault.selector);
        ledger.challengeOrder(50, ls[0], _proof(hs, 0), ls[1], _proof(hs, 1));
        vm.expectRevert(DebtrixLedger.NoFault.selector);
        ledger.challengeOrder(50, ls[0], _proof(hs, 0), ls[2], _proof(hs, 2)); // not neighbours
        ledger.challengeOrder(50, ls[1], _proof(hs, 1), ls[2], _proof(hs, 2));
        assertEq(uint8(ledger.getDay(50).status), uint8(DebtrixLedger.Status.Disputed));
    }

    function test_order_sameBlockLogIndex() public {
        DebtrixLedger.Leaf[] memory ls = Fixtures.leaves();
        _publish(Fixtures.DAY, ls);
        // leaves 0 and 1 share a block; logIndex increases -> no fault
        vm.expectRevert(DebtrixLedger.NoFault.selector);
        ledger.challengeOrder(Fixtures.DAY, ls[0], Fixtures.proof0(), ls[1], Fixtures.proof1());
    }

    function test_totals_honestDayHasNoFault() public {
        DebtrixLedger.Leaf[] memory ls = Fixtures.leaves();
        _publish(Fixtures.DAY, ls);
        vm.expectRevert(DebtrixLedger.NoFault.selector);
        ledger.challengeTotals(Fixtures.DAY, ls);
    }

    function test_totals_wrongUsdCaught() public {
        DebtrixLedger.Leaf[] memory ls = Fixtures.leaves();
        DebtrixLedger.Totals memory t = _totals(ls);
        t.badDebtUsd = 0; // hides the bad debt in the totals
        vm.warp((uint256(Fixtures.DAY) + 1) * 1 days);
        vm.prank(publisher);
        ledger.publishDay(Fixtures.DAY, Fixtures.ROOT, t);
        ledger.challengeTotals(Fixtures.DAY, ls);
        assertEq(uint8(ledger.getDay(Fixtures.DAY).status), uint8(DebtrixLedger.Status.Disputed));
    }

    function test_totals_wrongLeavesRejected() public {
        DebtrixLedger.Leaf[] memory ls = Fixtures.leaves();
        _publish(Fixtures.DAY, ls);
        ls[3].repaidUsd += 1;
        vm.expectRevert(DebtrixLedger.RootMismatch.selector);
        ledger.challengeTotals(Fixtures.DAY, ls);
        DebtrixLedger.Leaf[] memory none = new DebtrixLedger.Leaf[](0);
        vm.expectRevert(DebtrixLedger.NoFault.selector);
        ledger.challengeTotals(Fixtures.DAY, none);
    }

    function test_totals_tooMany() public {
        vm.warp(60 days);
        DebtrixLedger.Totals memory t;
        t.count = 600;
        t.firstBlock = 1;
        t.lastBlock = 2;
        vm.prank(publisher);
        ledger.publishDay(50, keccak256("r"), t);
        DebtrixLedger.Leaf[] memory ls = _leaves(50, 513);
        vm.expectRevert(DebtrixLedger.TooManyLeaves.selector);
        ledger.challengeTotals(50, ls);
    }

    function test_republishAfterDispute() public {
        DebtrixLedger.Leaf[] memory ls = _leaves(50, 4);
        ls[2] = abi.decode(abi.encode(ls[1]), (DebtrixLedger.Leaf)); // a real copy, not an alias
        ls[2].index = 2;
        bytes32[] memory hs = _hashes(ls);
        _publish(50, ls);
        ledger.challengeOrder(50, ls[1], _proof(hs, 1), ls[2], _proof(hs, 2));
        DebtrixLedger.Leaf[] memory fixed_ = _leaves(50, 3);
        bytes32 root = _publish(50, fixed_);
        DebtrixLedger.Day memory d = ledger.getDay(50);
        assertEq(d.version, 2);
        assertEq(d.root, root);
        assertEq(uint8(d.status), uint8(DebtrixLedger.Status.Published));
        assertEq(ledger.publishedDays(), 1);
    }

    // ---------------------------------------------------- raw transactions

    function test_decode_allEnvelopes() public view {
        DebtrixLedger.TxView memory a = ledger.decodeTx(Fixtures.TX_1559);
        assertEq(a.sender, Fixtures.SIGNER);
        assertEq(a.txType, 2);
        assertEq(a.chainId, 4663);
        assertEq(a.to, MORPHO);
        assertEq(bytes4(a.input), bytes4(0xd8eabcb8));
        DebtrixLedger.TxView memory b = ledger.decodeTx(Fixtures.TX_2930);
        assertEq(b.sender, Fixtures.SIGNER);
        assertEq(b.txType, 1);
        DebtrixLedger.TxView memory c = ledger.decodeTx(Fixtures.TX_155);
        assertEq(c.sender, Fixtures.SIGNER);
        assertEq(c.txType, 0);
        assertTrue(c.hasChainId);
        assertEq(c.chainId, 4663);
        DebtrixLedger.TxView memory e = ledger.decodeTx(Fixtures.TX_PRE155);
        assertEq(e.sender, Fixtures.SIGNER);
        assertFalse(e.hasChainId);
        DebtrixLedger.TxView memory r = ledger.decodeTx(Fixtures.REAL_RAW);
        assertEq(r.sender, Fixtures.REAL_FROM);
        assertEq(r.to, MORPHO);
        assertEq(keccak256(Fixtures.REAL_RAW), Fixtures.REAL_HASH);
    }

    function _txLeaf(bytes memory raw) internal pure returns (DebtrixLedger.Leaf memory l) {
        l = _leaf(50, 0);
        l.txHash = keccak256(raw);
        l.marketId = keccak256(
            abi.encode(
                DebtrixLedger.MarketParams({
                    loanToken: 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168,
                    collateralToken: 0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC,
                    oracle: 0xED29D310cfa91778A5850538DA28ed42234Cb78c,
                    irm: 0x2BD3d5965B26B51814AC95127B2b80dD6CcC0fa1,
                    lltv: 625000000000000000
                })
            )
        );
        l.borrower = Fixtures.BORROWER;
        l.caller = Fixtures.SIGNER;
        l.repaidShares = Fixtures.REPAID_SHARES_IN;
    }

    function _oneLeafDay(DebtrixLedger.Leaf memory l) internal returns (bytes32[] memory proof) {
        DebtrixLedger.Leaf[] memory ls = new DebtrixLedger.Leaf[](1);
        ls[0] = l;
        _publish(l.day, ls);
        proof = new bytes32[](0);
    }

    function test_rawTx_matchingLeafHasNoFault() public {
        DebtrixLedger.Leaf memory l = _txLeaf(Fixtures.TX_1559);
        bytes32[] memory p = _oneLeafDay(l);
        vm.expectRevert(DebtrixLedger.NoFault.selector);
        ledger.challengeRawTx(50, l, p, _none(), _noProofs(), Fixtures.TX_1559);
    }

    // The challenge judges ONLY the outer liquidation of a direct call on an allowlisted market.

    function _status() internal view returns (uint8) {
        return uint8(ledger.getDay(50).status);
    }

    function test_rawTx_outerWithWrongSharesDisputed_1559_2930_155() public {
        bytes[3] memory raws = [Fixtures.TX_1559, Fixtures.TX_2930, Fixtures.TX_155];
        for (uint256 i; i < 3; ++i) {
            _deploy();
            DebtrixLedger.Leaf memory l = _txLeaf(raws[i]);
            l.repaidShares += 1;
            bytes32[] memory p = _oneLeafDay(l);
            ledger.challengeRawTx(50, l, p, _none(), _noProofs(), raws[i]);
            assertEq(_status(), uint8(DebtrixLedger.Status.Disputed));
        }
    }

    function test_rawTx_honestOuterLeafNoFault() public {
        DebtrixLedger.Leaf memory l = _txLeaf(Fixtures.TX_1559);
        bytes32[] memory p = _oneLeafDay(l);
        vm.expectRevert(DebtrixLedger.NoFault.selector);
        ledger.challengeRawTx(50, l, p, _none(), _noProofs(), Fixtures.TX_1559);
    }

    function test_rawTx_inScopeLeafWithOtherIdentityDisputed() public {
        // In scope the transaction emits one Liquidate only: another caller, borrower or market is an invented leaf.
        for (uint256 k; k < 3; ++k) {
            _deploy();
            DebtrixLedger.Leaf memory l = _txLeaf(Fixtures.TX_1559);
            if (k == 0) l.caller = address(0xBAD);
            if (k == 1) l.borrower = address(0xBAD);
            if (k == 2) l.marketId = bytes32(uint256(1));
            bytes32[] memory p = _oneLeafDay(l);
            ledger.challengeRawTx(50, l, p, _none(), _noProofs(), Fixtures.TX_1559);
            assertEq(_status(), uint8(DebtrixLedger.Status.Disputed));
        }
    }

    function test_rawTx_outOfScopeMismatchCannotBeJudged() public {
        // Same mismatching leaves, but the market's collateral is not allowlisted: no verdict.
        address[] memory a = new address[](2);
        a[0] = USDG;
        a[1] = IRM;
        for (uint256 k; k < 3; ++k) {
            ledger = new DebtrixLedger(publisher, MORPHO, a);
            DebtrixLedger.Leaf memory l = _txLeaf(Fixtures.TX_1559);
            if (k == 0) l.caller = address(0xBAD);
            if (k == 1) l.borrower = address(0xBAD);
            if (k == 2) l.marketId = bytes32(uint256(1));
            bytes32[] memory p = _oneLeafDay(l);
            vm.expectRevert(DebtrixLedger.CannotJudge.selector);
            ledger.challengeRawTx(50, l, p, _none(), _noProofs(), Fixtures.TX_1559);
            assertEq(_status(), uint8(DebtrixLedger.Status.Published));
        }
    }

    function test_rawTx_otherChainCaught() public {
        DebtrixLedger.Leaf memory l = _txLeaf(Fixtures.TX_OTHER_CHAIN);
        bytes32[] memory p = _oneLeafDay(l);
        ledger.challengeRawTx(50, l, p, _none(), _noProofs(), Fixtures.TX_OTHER_CHAIN);
        assertEq(_status(), uint8(DebtrixLedger.Status.Disputed));
    }

    function test_rawTx_notDirectCannotBeJudged() public {
        DebtrixLedger.Leaf memory l = _txLeaf(Fixtures.TX_NOT_MORPHO);
        bytes32[] memory p = _oneLeafDay(l);
        vm.expectRevert(DebtrixLedger.CannotJudge.selector);
        ledger.challengeRawTx(50, l, p, _none(), _noProofs(), Fixtures.TX_NOT_MORPHO);
    }

    function test_rawTx_hashMustMatch() public {
        DebtrixLedger.Leaf memory l = _txLeaf(Fixtures.TX_1559);
        bytes32[] memory p = _oneLeafDay(l);
        vm.expectRevert(DebtrixLedger.HashMismatch.selector);
        ledger.challengeRawTx(50, l, p, _none(), _noProofs(), Fixtures.TX_2930);
    }

    function _realLeafT() internal pure returns (DebtrixLedger.Leaf memory l) {
        l.day = uint32(Fixtures.REAL_TIMESTAMP / 1 days);
        l.blockNumber = Fixtures.REAL_BLOCK;
        l.timestamp = Fixtures.REAL_TIMESTAMP;
        l.logIndex = 2;
        l.txHash = Fixtures.REAL_HASH;
        l.marketId = Fixtures.REAL_MARKET;
        l.caller = Fixtures.REAL_FROM;
        l.borrower = Fixtures.REAL_BORROWER;
        l.repaidAssets = Fixtures.REAL_REPAID_ASSETS;
        l.repaidShares = Fixtures.REAL_REPAID_SHARES;
        l.seizedAssets = Fixtures.REAL_SEIZED;
    }

    function test_rawTx_realTransactionOnNonAllowlistedMarketCannotBeJudged() public {
        // The real direct liquidation's collateral is not an official stock token: not judgeable, even with a wrong amount.
        DebtrixLedger.Leaf memory l = _realLeafT();
        l.repaidShares += 1;
        bytes32[] memory p = _oneLeafDay(l);
        vm.expectRevert(DebtrixLedger.CannotJudge.selector);
        ledger.challengeRawTx(l.day, l, p, _none(), _noProofs(), Fixtures.REAL_RAW);
        assertEq(uint8(ledger.getDay(l.day).status), uint8(DebtrixLedger.Status.Published));
    }

    function test_rawTx_realTransactionWhenAllowlisted() public {
        address[] memory a = new address[](3);
        a[0] = USDG;
        a[1] = 0xf23942801CD33c75a2D6e4832BC2FB05Ca1044ec;
        a[2] = IRM;
        ledger = new DebtrixLedger(publisher, MORPHO, a);
        DebtrixLedger.Leaf memory l = _realLeafT();
        bytes32[] memory p = _oneLeafDay(l);
        vm.expectRevert(DebtrixLedger.NoFault.selector);
        ledger.challengeRawTx(l.day, l, p, _none(), _noProofs(), Fixtures.REAL_RAW);
    }

    function test_rawTx_nonAllowlistedMarketCannotBeJudged() public {
        address[] memory a = new address[](2);
        a[0] = USDG;
        a[1] = IRM; // NVDA missing
        ledger = new DebtrixLedger(publisher, MORPHO, a);
        DebtrixLedger.Leaf memory l = _txLeaf(Fixtures.TX_1559);
        l.repaidShares += 1;
        bytes32[] memory p = _oneLeafDay(l);
        vm.expectRevert(DebtrixLedger.CannotJudge.selector);
        ledger.challengeRawTx(50, l, p, _none(), _noProofs(), Fixtures.TX_1559);
        assertEq(_status(), uint8(DebtrixLedger.Status.Published));
    }

    function _none() internal pure returns (DebtrixLedger.Leaf[] memory) {
        return new DebtrixLedger.Leaf[](0);
    }

    function _noProofs() internal pure returns (bytes32[][] memory) {
        return new bytes32[][](0);
    }

    function test_rawTx_callbackDataCannotBeJudged() public {
        DebtrixLedger.Leaf memory l = _txLeaf(Fixtures.TX_CALLBACK);
        l.repaidShares += 1;
        bytes32[] memory p = _oneLeafDay(l);
        vm.expectRevert(DebtrixLedger.CannotJudge.selector);
        ledger.challengeRawTx(50, l, p, _none(), _noProofs(), Fixtures.TX_CALLBACK);
        assertEq(_status(), uint8(DebtrixLedger.Status.Published));
    }

    function test_rawTx_throughContractCannotBeJudged() public {
        DebtrixLedger.Leaf memory l = _txLeaf(Fixtures.TX_VIA_ROUTER);
        bytes32[] memory p = _oneLeafDay(l);
        vm.expectRevert(DebtrixLedger.CannotJudge.selector);
        ledger.challengeRawTx(50, l, p, _none(), _noProofs(), Fixtures.TX_VIA_ROUTER);
        assertEq(_status(), uint8(DebtrixLedger.Status.Published));
    }

    /// Two leaves naming one transaction (index 0 and 1), published together.
    function _twoLeavesOneTx(bytes memory raw) internal returns (DebtrixLedger.Leaf[] memory ls, bytes32[] memory hs) {
        ls = new DebtrixLedger.Leaf[](2);
        ls[0] = _txLeaf(raw);
        ls[1] = _txLeaf(raw);
        ls[1].index = 1;
        ls[1].logIndex = 9;
        hs = _hashes(ls);
        _publish(50, ls);
    }

    function _one(DebtrixLedger.Leaf memory l, bytes32[] memory p) internal pure returns (DebtrixLedger.Leaf[] memory nb, bytes32[][] memory np) {
        nb = new DebtrixLedger.Leaf[](1);
        nb[0] = l;
        np = new bytes32[][](1);
        np[0] = p;
    }

    function test_rawTx_repeatedOuterLeavesDisputed() public {
        // In scope the call emits exactly one Liquidate: two leaves naming it is a fault, even with right fields.
        (DebtrixLedger.Leaf[] memory ls, bytes32[] memory hs) = _twoLeavesOneTx(Fixtures.TX_1559);
        vm.expectRevert(DebtrixLedger.NoFault.selector);
        ledger.challengeRawTx(50, ls[1], _proof(hs, 1), _none(), _noProofs(), Fixtures.TX_1559);
        (DebtrixLedger.Leaf[] memory nb, bytes32[][] memory np) = _one(ls[0], _proof(hs, 0));
        ledger.challengeRawTx(50, ls[1], _proof(hs, 1), nb, np, Fixtures.TX_1559);
        assertEq(_status(), uint8(DebtrixLedger.Status.Disputed));
    }

    function test_rawTx_fakeOuterNextToHonestOuterDisputed() public {
        // A shield attempt: an honest outer leaf plus a fake outer leaf (wrong amount) for the same transaction.
        DebtrixLedger.Leaf[] memory ls = new DebtrixLedger.Leaf[](2);
        ls[0] = _txLeaf(Fixtures.TX_1559);
        ls[1] = _txLeaf(Fixtures.TX_1559);
        ls[1].index = 1;
        ls[1].logIndex = 9;
        ls[1].repaidShares += 1;
        bytes32[] memory hs = _hashes(ls);
        _publish(50, ls);
        ledger.challengeRawTx(50, ls[1], _proof(hs, 1), _none(), _noProofs(), Fixtures.TX_1559);
        assertEq(_status(), uint8(DebtrixLedger.Status.Disputed));
    }

    function test_rawTx_shieldWithWrongChainDisputed() public {
        (DebtrixLedger.Leaf[] memory ls, bytes32[] memory hs) = _twoLeavesOneTx(Fixtures.TX_OTHER_CHAIN);
        ledger.challengeRawTx(50, ls[1], _proof(hs, 1), _none(), _noProofs(), Fixtures.TX_OTHER_CHAIN);
        assertEq(_status(), uint8(DebtrixLedger.Status.Disputed));
    }

    function test_rawTx_hookReentryInnerLeafNotDisputable() public {
        // A collateral token with a transfer hook re-entered Morpho.liquidate inside the outer call: the honest inner leaf has
        // the hook contract as caller and another borrower. A hook token is never allowlisted, so the transaction is out of
        // scope and neither leaf can be judged.
        address[] memory a = new address[](2);
        a[0] = USDG;
        a[1] = IRM; // the collateral (the hook token) is not judgeable
        ledger = new DebtrixLedger(publisher, MORPHO, a);
        DebtrixLedger.Leaf[] memory ls = new DebtrixLedger.Leaf[](2);
        ls[0] = _txLeaf(Fixtures.TX_1559);
        ls[1] = _txLeaf(Fixtures.TX_1559);
        ls[1].index = 1;
        ls[1].logIndex = 9;
        ls[1].caller = address(0x400C); // hook contract
        ls[1].borrower = address(0xB0B2);
        ls[1].repaidShares = 5;
        bytes32[] memory hs = _hashes(ls);
        _publish(50, ls);
        vm.expectRevert(DebtrixLedger.CannotJudge.selector);
        ledger.challengeRawTx(50, ls[1], _proof(hs, 1), _none(), _noProofs(), Fixtures.TX_1559);
        (DebtrixLedger.Leaf[] memory nb, bytes32[][] memory np) = _one(ls[1], _proof(hs, 1));
        vm.expectRevert(DebtrixLedger.CannotJudge.selector);
        ledger.challengeRawTx(50, ls[0], _proof(hs, 0), nb, np, Fixtures.TX_1559);
        assertEq(_status(), uint8(DebtrixLedger.Status.Published));
    }

    function test_rawTx_otherLeafRules() public {
        DebtrixLedger.Leaf[] memory ls = _leaves(50, 3);
        ls[0] = _txLeaf(Fixtures.TX_1559);
        ls[2] = _txLeaf(Fixtures.TX_1559);
        ls[2].index = 2;
        ls[2].blockNumber = ls[1].blockNumber + 1;
        bytes32[] memory hs = _hashes(ls);
        _publish(50, ls);
        // the same leaf as "other" is refused
        (DebtrixLedger.Leaf[] memory nb, bytes32[][] memory np) = _one(ls[0], _proof(hs, 0));
        vm.expectRevert(DebtrixLedger.NotNeighbour.selector);
        ledger.challengeRawTx(50, ls[0], _proof(hs, 0), nb, np, Fixtures.TX_1559);
        // an unproven other leaf is refused
        (nb, np) = _one(ls[2], _proof(hs, 1));
        vm.expectRevert(DebtrixLedger.NotIncluded.selector);
        ledger.challengeRawTx(50, ls[0], _proof(hs, 0), nb, np, Fixtures.TX_1559);
        // another transaction: no fault
        (nb, np) = _one(ls[1], _proof(hs, 1));
        vm.expectRevert(DebtrixLedger.NoFault.selector);
        ledger.challengeRawTx(50, ls[0], _proof(hs, 0), nb, np, Fixtures.TX_1559);
        // a repeat that is not adjacent still counts (an inner leaf in between cannot shield it)
        (nb, np) = _one(ls[2], _proof(hs, 2));
        ledger.challengeRawTx(50, ls[0], _proof(hs, 0), nb, np, Fixtures.TX_1559);
        assertEq(_status(), uint8(DebtrixLedger.Status.Disputed));
    }

    // ------------------------------------------------------------- hostile

    function test_hostile_truncatedRaw() public {
        bytes memory raw = Fixtures.TX_1559;
        bytes memory cut = DebtrixRlp.slice(raw, 0, raw.length - 3);
        vm.expectRevert(DebtrixRlp.BadRlp.selector);
        ledger.decodeTx(cut);
    }

    function test_hostile_trailingBytes() public {
        bytes memory raw = bytes.concat(Fixtures.TX_1559, hex"00");
        vm.expectRevert(DebtrixRlp.BadRlp.selector);
        ledger.decodeTx(raw);
    }

    function test_hostile_unknownType() public {
        bytes memory raw = Fixtures.TX_1559;
        raw[0] = 0x04;
        vm.expectRevert(DebtrixLedger.UnsupportedTx.selector);
        ledger.decodeTx(raw);
        vm.expectRevert(DebtrixLedger.UnsupportedTx.selector);
        ledger.decodeTx("");
    }

    function test_hostile_highS() public {
        // Flip s to n - s (and the parity): same signer mathematically, refused as non-canonical.
        bytes memory raw = Fixtures.REAL_RAW;
        uint256 n = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141;
        uint256 len = raw.length;
        uint256 s;
        assembly {
            s := mload(add(add(raw, 0x20), sub(len, 32)))
        }
        uint256 hs = n - s;
        assembly {
            mstore(add(add(raw, 0x20), sub(len, 32)), hs)
        }
        vm.expectRevert(DebtrixLedger.BadSignature.selector);
        ledger.decodeTx(raw);
    }

    function test_hostile_challengeUnpublished() public {
        DebtrixLedger.Leaf memory l = _leaf(70, 0);
        vm.expectRevert(abi.encodeWithSelector(DebtrixLedger.NotPublished.selector, uint32(70)));
        ledger.challengeWrongDay(70, l, new bytes32[](0));
    }

    function test_hostile_leafFromOtherDay() public {
        DebtrixLedger.Leaf[] memory a = _leaves(50, 2);
        DebtrixLedger.Leaf[] memory b = _leaves(51, 2);
        bytes32[] memory ha = _hashes(a);
        _publish(50, a);
        _publish(51, b);
        // a proof valid for day 50 does not verify under day 51
        vm.expectRevert(DebtrixLedger.NotIncluded.selector);
        ledger.challengeWrongDay(51, a[0], _proof(ha, 0));
    }

    function test_hostile_noValueAccepted() public {
        (bool ok,) = address(ledger).call{value: 1}("");
        assertFalse(ok);
        assertEq(address(ledger).balance, 0);
    }

    // ---------------------------------------------------------------- fuzz

    function testFuzz_treeMatchesContract(uint8 nRaw, uint8 pick) public {
        uint256 n = bound(nRaw, 1, 40);
        uint256 i = bound(pick, 0, n - 1);
        DebtrixLedger.Leaf[] memory ls = _leaves(77, n);
        bytes32[] memory hs = _hashes(ls);
        _publish(77, ls);
        assertTrue(ledger.verifyLeaf(77, ls[i], _proof(hs, i)));
        if (n > 1) {
            uint256 j = (i + 1) % n;
            assertFalse(ledger.verifyLeaf(77, ls[i], _proof(hs, j)));
        }
    }

    function testFuzz_honestDayNeverDisputed(uint8 nRaw) public {
        uint256 n = bound(nRaw, 1, 24);
        DebtrixLedger.Leaf[] memory ls = _leaves(80, n);
        bytes32[] memory hs = _hashes(ls);
        _publish(80, ls);
        vm.expectRevert(DebtrixLedger.NoFault.selector);
        ledger.challengeTotals(80, ls);
        for (uint256 k; k + 1 < n; ++k) {
            vm.expectRevert(DebtrixLedger.NoFault.selector);
            ledger.challengeOrder(80, ls[k], _proof(hs, k), ls[k + 1], _proof(hs, k + 1));
        }
        vm.expectRevert(DebtrixLedger.NoFault.selector);
        ledger.challengeWrongDay(80, ls[n - 1], _proof(hs, n - 1));
    }

    function testFuzz_truncationAlwaysReverts(uint16 cutRaw) public {
        bytes memory raw = Fixtures.TX_1559;
        uint256 cut = bound(cutRaw, 1, raw.length - 1);
        bytes memory part = DebtrixRlp.slice(raw, 0, cut);
        vm.expectRevert();
        ledger.decodeTx(part);
    }

    function testFuzz_flippedByteNeverYieldsSigner(uint16 posRaw, uint8 x) public view {
        bytes memory raw = Fixtures.TX_1559;
        uint256 pos = bound(posRaw, 0, raw.length - 1);
        uint8 delta = uint8(bound(x, 1, 255));
        raw[pos] = bytes1(uint8(raw[pos]) ^ delta);
        try ledger.decodeTx(raw) returns (DebtrixLedger.TxView memory t) {
            assertTrue(t.sender != Fixtures.SIGNER || keccak256(raw) == keccak256(Fixtures.TX_1559));
        } catch {}
    }

    function testFuzz_encodeUint(uint256 v) public pure {
        bytes memory e = DebtrixRlp.encodeUint(v);
        DebtrixRlp.Item memory it = DebtrixRlp.item(e, 0);
        assertEq(it.len, e.length);
        assertEq(DebtrixRlp.toUint(e, it), v);
    }
}
