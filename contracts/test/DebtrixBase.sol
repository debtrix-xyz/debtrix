// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {DebtrixLedger} from "../src/DebtrixLedger.sol";
import {Fixtures} from "./Fixtures.sol";

/// Shared helpers: an independent tree builder (same rules as the contract and src/lib/tape/leaf.ts) so tests can
/// publish honest and dishonest days of any shape.
abstract contract DebtrixBase is Test {
    address constant MORPHO = 0x9D53d5E3bd5E8d4Cbfa6DB1ca238AEA02E651010;
    address internal publisher = makeAddr("publisher");
    DebtrixLedger internal ledger;

    address constant USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
    address constant NVDA = 0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC;
    address constant IRM = 0x2BD3d5965B26B51814AC95127B2b80dD6CcC0fa1;

    /// The allowlist the test fixtures' market uses (USDG loan, NVDA collateral, the adaptive interest rate model).
    function _judgeable() internal pure returns (address[] memory a) {
        a = new address[](3);
        a[0] = USDG;
        a[1] = NVDA;
        a[2] = IRM;
    }

    function _deploy() internal {
        ledger = new DebtrixLedger(publisher, MORPHO, _judgeable());
    }

    function _h(DebtrixLedger.Leaf memory l) internal pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(l))));
    }

    function _pair(bytes32 a, bytes32 b) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(a, b));
    }

    function _depth(uint256 n) internal pure returns (uint256 d) {
        while ((uint256(1) << d) < n) ++d;
    }

    function _root(bytes32[] memory hs) internal pure returns (bytes32) {
        if (hs.length == 0) return bytes32(0);
        uint256 w = uint256(1) << _depth(hs.length);
        bytes32[] memory lv = new bytes32[](w);
        for (uint256 i; i < hs.length; ++i) lv[i] = hs[i];
        while (w > 1) {
            w >>= 1;
            for (uint256 i; i < w; ++i) lv[i] = _pair(lv[2 * i], lv[2 * i + 1]);
        }
        return lv[0];
    }

    function _proof(bytes32[] memory hs, uint256 index) internal pure returns (bytes32[] memory p) {
        uint256 d = _depth(hs.length);
        uint256 w = uint256(1) << d;
        bytes32[] memory lv = new bytes32[](w);
        for (uint256 i; i < hs.length; ++i) lv[i] = hs[i];
        p = new bytes32[](d);
        for (uint256 k; k < d; ++k) {
            p[k] = lv[index ^ 1];
            w >>= 1;
            for (uint256 i; i < w; ++i) lv[i] = _pair(lv[2 * i], lv[2 * i + 1]);
            index >>= 1;
        }
    }

    function _hashes(DebtrixLedger.Leaf[] memory ls) internal pure returns (bytes32[] memory hs) {
        hs = new bytes32[](ls.length);
        for (uint256 i; i < ls.length; ++i) hs[i] = _h(ls[i]);
    }

    function _totals(DebtrixLedger.Leaf[] memory ls) internal pure returns (DebtrixLedger.Totals memory t) {
        t.count = uint32(ls.length);
        for (uint256 i; i < ls.length; ++i) {
            if (ls[i].badDebtShares > 0) ++t.badDebtCount;
            t.repaidUsd += ls[i].repaidUsd;
            t.seizedUsd += ls[i].seizedUsd;
            t.badDebtUsd += ls[i].badDebtUsd;
        }
        if (ls.length > 0) {
            t.firstBlock = ls[0].blockNumber;
            t.lastBlock = ls[ls.length - 1].blockNumber;
        }
    }

    /// Publishes `ls` honestly under `day` (warping past the day if needed).
    function _publish(uint32 day, DebtrixLedger.Leaf[] memory ls) internal returns (bytes32 root) {
        root = _root(_hashes(ls));
        if (block.timestamp < (uint256(day) + 1) * 1 days) vm.warp((uint256(day) + 1) * 1 days + 1);
        vm.prank(publisher);
        ledger.publishDay(day, root, _totals(ls));
    }

    /// A synthetic, well-formed leaf `i` of `day`.
    function _leaf(uint32 day, uint32 i) internal pure returns (DebtrixLedger.Leaf memory l) {
        l.day = day;
        l.index = i;
        l.blockNumber = 1_000_000 + uint64(i);
        l.timestamp = uint64(uint256(day) * 1 days + 60 + i);
        l.logIndex = 1;
        l.txHash = keccak256(abi.encode("tx", day, i));
        l.marketId = keccak256("market");
        l.caller = address(0xCA11E5);
        l.borrower = address(uint160(0xB0B000 + i));
        l.repaidAssets = 1_000e6 + i;
        l.repaidShares = 1_000e12 + i;
        l.seizedAssets = 3e18 + i;
        l.repaidUsd = 1_000e6;
        l.seizedUsd = 1_048e6;
    }

    function _leaves(uint32 day, uint256 n) internal pure returns (DebtrixLedger.Leaf[] memory ls) {
        ls = new DebtrixLedger.Leaf[](n);
        for (uint256 i; i < n; ++i) ls[i] = _leaf(day, uint32(i));
    }

    function _fixtureProof(uint256 i) internal pure returns (bytes32[] memory) {
        if (i == 0) return Fixtures.proof0();
        if (i == 1) return Fixtures.proof1();
        if (i == 2) return Fixtures.proof2();
        if (i == 3) return Fixtures.proof3();
        return Fixtures.proof4();
    }
}
