// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {DebtrixLedger} from "../src/DebtrixLedger.sol";
import {DebtrixBase} from "./DebtrixBase.sol";

/// Random publishers, challengers and outsiders act on a handful of days. Ghost state tracks what the contract must keep.
contract Handler is DebtrixBase {
    uint32[] internal dayList;
    mapping(uint32 => bool) public touched;
    mapping(uint32 => bytes32) public lastRoot;
    mapping(uint32 => uint16) public lastVersion;
    mapping(uint32 => bool) public honest;
    uint256 public touchedCount;
    uint256 public honestDisputes;

    constructor(DebtrixLedger l, address p) {
        ledger = l;
        publisher = p;
        vm.warp(400 days);
    }

    function days_() external view returns (uint32[] memory) {
        return dayList;
    }

    function _day(uint8 seed) internal pure returns (uint32) {
        return 100 + uint32(seed % 6);
    }

    function publish(uint8 seed, uint8 nRaw, bool cheat) external {
        uint32 day = _day(seed);
        DebtrixLedger.Day memory d = ledger.getDay(day);
        if (d.status == DebtrixLedger.Status.Published) return;
        uint256 n = bound(nRaw, 0, 9);
        DebtrixLedger.Leaf[] memory ls = _leaves(day, n);
        if (cheat && n >= 2) ls[1].day = day + 1; // a provably wrong leaf
        DebtrixLedger.Totals memory t = _totals(ls);
        bytes32 root = _root(_hashes(ls));
        vm.prank(publisher);
        ledger.publishDay(day, root, t);
        if (!touched[day]) {
            touched[day] = true;
            dayList.push(day);
            ++touchedCount;
        }
        lastRoot[day] = root;
        lastVersion[day] = d.version + 1;
        honest[day] = !(cheat && n >= 2);
    }

    function outsiderPublish(uint8 seed, bytes32 root) external {
        DebtrixLedger.Totals memory t;
        vm.prank(address(0xBEEF));
        try ledger.publishDay(_day(seed), root, t) {
            revert("outsider published");
        } catch {}
    }

    function challenge(uint8 seed, uint8 pick) external {
        uint32 day = _day(seed);
        DebtrixLedger.Day memory d = ledger.getDay(day);
        if (d.status != DebtrixLedger.Status.Published || d.count == 0) return;
        DebtrixLedger.Leaf[] memory ls = _leaves(day, d.count);
        if (!honest[day] && d.count >= 2) ls[1].day = day + 1;
        bytes32[] memory hs = _hashes(ls);
        uint256 i = bound(pick, 0, d.count - 1);
        try ledger.challengeWrongDay(day, ls[i], _proof(hs, i)) {
            if (honest[day]) ++honestDisputes;
        } catch {}
        try ledger.challengeTotals(day, ls) {
            if (honest[day]) ++honestDisputes;
        } catch {}
    }
}

contract DebtrixInvariantTest is DebtrixBase {
    Handler internal h;

    function setUp() public {
        _deploy();
        h = new Handler(ledger, publisher);
        targetContract(address(h));
    }

    function invariant_publishedDaysMatchesTouched() public view {
        assertEq(ledger.publishedDays(), h.touchedCount());
    }

    function invariant_honestDaysNeverDisputed() public view {
        assertEq(h.honestDisputes(), 0);
    }

    function invariant_rootAndVersionAsLastPublished() public view {
        uint32[] memory ds = h.days_();
        for (uint256 i; i < ds.length; ++i) {
            DebtrixLedger.Day memory d = ledger.getDay(ds[i]);
            assertEq(d.root, h.lastRoot(ds[i]));
            assertEq(d.version, h.lastVersion(ds[i]));
            assertTrue(d.status != DebtrixLedger.Status.None);
        }
    }

    function invariant_holdsNoEther() public view {
        assertEq(address(ledger).balance, 0);
    }
}
