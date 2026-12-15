// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {console2} from "forge-std/Test.sol";
import {DebtrixLedger} from "../src/DebtrixLedger.sol";
import {Fixtures} from "./Fixtures.sol";
import {DebtrixBase} from "./DebtrixBase.sol";

interface IMorphoReads {
    function idToMarketParams(bytes32 id) external view returns (address, address, address, address, uint256);
}

/// Runs against Robinhood Chain mainnet state. Skipped unless DEBTRIX_FORK_URL is set, e.g.
///   node scripts/rpc-relay.mjs 7343 &   DEBTRIX_FORK_URL=http://127.0.0.1:7343 forge test --match-contract Fork -vv
contract DebtrixForkTest is DebtrixBase {
    bool on;

    function setUp() public {
        string memory url = vm.envOr("DEBTRIX_FORK_URL", string(""));
        if (bytes(url).length == 0) return;
        vm.createSelectFork(url);
        on = true;
        uint256 g = gasleft();
        _deploy();
        console2.log("deploy gas (in-test, excludes intrinsic + calldata)", g - gasleft());
    }

    function test_fork_chainAndMorpho() public view {
        if (!on) return;
        assertEq(block.chainid, 4663);
        assertGt(MORPHO.code.length, 0);
        // The market id in the Liquidate event is keccak256(abi.encode(MarketParams)), as the contract assumes.
        (address loan, address coll, address oracle, address irm, uint256 lltv) = IMorphoReads(MORPHO).idToMarketParams(Fixtures.REAL_MARKET);
        bytes32 id = keccak256(abi.encode(DebtrixLedger.MarketParams(loan, coll, oracle, irm, lltv)));
        assertEq(id, Fixtures.REAL_MARKET);
    }

    function _realLeaf() internal pure returns (DebtrixLedger.Leaf memory l) {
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

    function test_fork_publishAndChallengeRealLiquidation() public {
        if (!on) return;
        DebtrixLedger.Leaf memory l = _realLeaf();
        DebtrixLedger.Leaf[] memory ls = new DebtrixLedger.Leaf[](1);
        ls[0] = l;
        uint256 g = gasleft();
        vm.prank(publisher);
        ledger.publishDay(l.day, _h(l), _totals(ls));
        console2.log("publishDay gas (1 leaf, cold)", g - gasleft());
        // Its collateral is not an official stock token, so the market is outside the allowlist.
        vm.expectRevert(DebtrixLedger.CannotJudge.selector);
        ledger.challengeRawTx(l.day, l, new bytes32[](0), new DebtrixLedger.Leaf[](0), new bytes32[][](0), Fixtures.REAL_RAW);
    }

    function test_fork_wrongAmountOnRealTxCaughtWhenAllowlisted() public {
        if (!on) return;
        (address loan, address coll,, address irm,) = IMorphoReads(MORPHO).idToMarketParams(Fixtures.REAL_MARKET);
        address[] memory a = new address[](3);
        a[0] = loan;
        a[1] = coll;
        a[2] = irm;
        ledger = new DebtrixLedger(publisher, MORPHO, a);
        DebtrixLedger.Leaf memory l = _realLeaf();
        l.repaidShares += 1;
        DebtrixLedger.Leaf[] memory ls = new DebtrixLedger.Leaf[](1);
        ls[0] = l;
        vm.prank(publisher);
        ledger.publishDay(l.day, _h(l), _totals(ls));
        uint256 g = gasleft();
        ledger.challengeRawTx(l.day, l, new bytes32[](0), new DebtrixLedger.Leaf[](0), new bytes32[][](0), Fixtures.REAL_RAW);
        console2.log("challengeRawTx gas (real tx, fault)", g - gasleft());
        assertEq(uint8(ledger.getDay(l.day).status), uint8(DebtrixLedger.Status.Disputed));
    }

    function test_fork_emptyDay() public {
        if (!on) return;
        DebtrixLedger.Totals memory t;
        uint32 yesterday = uint32(block.timestamp / 1 days) - 1;
        uint256 g = gasleft();
        vm.prank(publisher);
        ledger.publishDay(yesterday, bytes32(0), t);
        console2.log("publishDay gas (empty day, cold)", g - gasleft());
    }
}
