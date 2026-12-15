// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {DebtrixRlp} from "./DebtrixRlp.sol";

/// @title DebtrixLedger
/// @notice Daily ledger of liquidations on the Morpho Blue lending contracts of Robinhood Chain.
///
///         Once a UTC day has closed, the publisher (one fixed address, set at deploy) writes that day's Merkle root over
///         every `Liquidate` event of the day, plus the day's totals. Anyone may then challenge a day with evidence the
///         contract can check by itself. A successful challenge marks the day Disputed (it never moves funds: the ledger
///         holds none) and lets the publisher write a corrected version.
///
///         What the contract can check on its own:
///         - out of range: a leaf proven under the root at an index >= the published count;
///         - wrong day: a leaf proven under the root whose own day field or timestamp lies outside that UTC day;
///         - order: two neighbouring leaves not in strict (block, log index) order, which also catches repeats;
///         - totals: all leaves of a day (up to MAX_FULL_LEAVES) rebuild the root but not the published totals;
///         - raw transaction (judges ONLY the outer liquidation of a direct call): the signed transaction whose hash a leaf
///           names was signed for another chain (a fault for every leaf of it); or it is a direct `liquidate` call from its
///           signer to Morpho, with empty callback data, on a market whose loan token, collateral token and interest rate
///           model are all in the allowlist fixed at deploy, and the leaf is that outer liquidation (caller = signer,
///           borrower and market = calldata) but its fixed input amount differs, or two leaves of the day both claim to be
///           that outer liquidation. Every other leaf or transaction shape cannot be judged and reverts CannotJudge.
///
///         What it cannot check: that a log really exists in a block (no block headers older than 256 blocks are readable
///         on chain). That part is rebuilt from chain events by anyone, off chain; the site does it in the browser.
///
///         Roles: the publisher can only publish closed days, once per version, and republish a day only after it was
///         disputed. Nobody else has any power. There is no owner, fee, pause, upgrade or token.
contract DebtrixLedger {
    using DebtrixRlp for bytes;

    // ------------------------------------------------------------------ types

    /// One liquidation as read from Morpho's Liquidate event, with the publisher's USD figures (6 decimals).
    struct Leaf {
        uint32 day; // UTC day index: timestamp / 86400
        uint32 index; // position in the day, ordered by (blockNumber, logIndex)
        uint64 blockNumber;
        uint64 timestamp;
        uint32 logIndex;
        bytes32 txHash;
        bytes32 marketId;
        address caller;
        address borrower;
        uint256 repaidAssets;
        uint256 repaidShares;
        uint256 seizedAssets;
        uint256 badDebtAssets;
        uint256 badDebtShares;
        uint80 repaidUsd;
        uint80 seizedUsd;
        uint80 badDebtUsd;
    }

    struct Totals {
        uint32 count;
        uint32 badDebtCount; // leaves with badDebtShares > 0
        uint64 firstBlock;
        uint64 lastBlock;
        uint80 repaidUsd;
        uint80 seizedUsd;
        uint80 badDebtUsd;
    }

    enum Status {
        None,
        Published,
        Disputed
    }

    enum Reason {
        None,
        OutOfRange,
        WrongDay,
        Order,
        Totals,
        RawTx
    }

    struct Day {
        bytes32 root;
        // packed: count, badDebtCount, firstBlock, lastBlock, version, status, publishedAt
        uint32 count;
        uint32 badDebtCount;
        uint64 firstBlock;
        uint64 lastBlock;
        uint16 version;
        Status status;
        uint40 publishedAt;
        // packed: USD totals (6 decimals)
        uint80 repaidUsd;
        uint80 seizedUsd;
        uint80 badDebtUsd;
    }

    struct MarketParams {
        address loanToken;
        address collateralToken;
        address oracle;
        address irm;
        uint256 lltv;
    }

    // -------------------------------------------------------------- constants

    uint256 public constant DAY = 86_400;
    /// Largest day `challengeTotals` can rebuild in one call (gas bound: ~3.1M gas for 512 leaves on a fork).
    uint256 public constant MAX_FULL_LEAVES = 512;
    /// Deepest proof accepted (2^20 leaves per day).
    uint256 public constant MAX_DEPTH = 20;
    /// Morpho Blue liquidate((address,address,address,address,uint256),address,uint256,uint256,bytes).
    bytes4 public constant LIQUIDATE_SELECTOR = 0xd8eabcb8;
    uint256 private constant SECP256K1_HALF_N = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0;

    // ------------------------------------------------------------- immutables

    address public immutable publisher;
    address public immutable morpho;

    // ------------------------------------------------------------------ state

    mapping(uint32 => Day) private _days;
    uint32 public publishedDays;
    uint32 public latestDay;

    // ----------------------------------------------------------------- events

    event DayPublished(
        uint32 indexed day,
        uint16 version,
        bytes32 root,
        uint32 count,
        uint32 badDebtCount,
        uint64 firstBlock,
        uint64 lastBlock,
        uint80 repaidUsd,
        uint80 seizedUsd,
        uint80 badDebtUsd
    );
    event DayChallenged(uint32 indexed day, uint16 version, Reason reason, address indexed challenger, bytes32 evidence);

    // ----------------------------------------------------------------- errors

    error NotPublisher();
    error ZeroAddress();
    error DayNotClosed(uint32 day);
    error AlreadyPublished(uint32 day);
    error NotPublished(uint32 day);
    error BadTotals();
    error RootMismatch();
    error NotIncluded();
    error NoFault();
    error TooManyLeaves();
    error HashMismatch();
    error CannotJudge();
    error UnsupportedTx();
    error BadSignature();
    error NotNeighbour();

    /// Contracts a judged market may use as loan token, collateral token and interest rate model: plain tokens without
    /// transfer hooks and an interest rate model that makes no outside calls, so nothing can re-enter Morpho inside the
    /// outer liquidation. Fixed at deploy; nobody can change it.
    mapping(address => bool) public judgeable;
    address[] private _judgeableList;

    constructor(address publisher_, address morpho_, address[] memory judgeable_) {
        if (publisher_ == address(0) || morpho_ == address(0)) revert ZeroAddress();
        publisher = publisher_;
        morpho = morpho_;
        for (uint256 i; i < judgeable_.length; ++i) {
            address a = judgeable_[i];
            if (a == address(0)) revert ZeroAddress();
            if (!judgeable[a]) {
                judgeable[a] = true;
                _judgeableList.push(a);
            }
        }
    }

    /// @notice The allowlist fixed at deploy (loan tokens, collateral tokens and interest rate models of judged markets).
    function judgeableList() external view returns (address[] memory) {
        return _judgeableList;
    }

    // ---------------------------------------------------------------- publish

    /// @notice Publishes (or, after a dispute, republishes) the root and totals of a closed UTC day.
    /// @dev An empty day has count 0 and root 0. A non-empty day needs a non-zero root and a coherent block range.
    function publishDay(uint32 day, bytes32 root, Totals calldata t) external {
        if (msg.sender != publisher) revert NotPublisher();
        if ((uint256(day) + 1) * DAY > block.timestamp) revert DayNotClosed(day);
        Day storage d = _days[day];
        if (d.status == Status.Published) revert AlreadyPublished(day);
        if (t.badDebtCount > t.count) revert BadTotals();
        if (t.count == 0) {
            if (root != bytes32(0) || t.firstBlock != 0 || t.lastBlock != 0 || t.repaidUsd != 0 || t.seizedUsd != 0 || t.badDebtUsd != 0) {
                revert BadTotals();
            }
        } else {
            if (root == bytes32(0) || t.firstBlock == 0 || t.lastBlock < t.firstBlock) revert BadTotals();
            if (t.count > (1 << MAX_DEPTH)) revert BadTotals();
        }
        bool first = d.status == Status.None;
        uint16 version = d.version + 1;
        d.root = root;
        d.count = t.count;
        d.badDebtCount = t.badDebtCount;
        d.firstBlock = t.firstBlock;
        d.lastBlock = t.lastBlock;
        d.version = version;
        d.status = Status.Published;
        d.publishedAt = uint40(block.timestamp);
        d.repaidUsd = t.repaidUsd;
        d.seizedUsd = t.seizedUsd;
        d.badDebtUsd = t.badDebtUsd;
        if (first) {
            unchecked {
                ++publishedDays;
            }
        }
        if (day > latestDay) latestDay = day;
        emit DayPublished(day, version, root, t.count, t.badDebtCount, t.firstBlock, t.lastBlock, t.repaidUsd, t.seizedUsd, t.badDebtUsd);
    }

    // ------------------------------------------------------------------ views

    function getDay(uint32 day) external view returns (Day memory) {
        return _days[day];
    }

    /// @notice Leaf hash: keccak256(bytes.concat(keccak256(abi.encode(leaf)))) — hashed twice so no inner node can pass as a leaf.
    function leafHash(Leaf calldata leaf) public pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(leaf))));
    }

    /// @notice Number of proof levels for a day of `count` leaves (leaves padded with zero hashes to a power of two).
    function depthFor(uint256 count) public pure returns (uint256 depth) {
        while ((uint256(1) << depth) < count) ++depth;
    }

    /// @notice Root from a leaf hash, its index and its proof (left/right decided by the index bits).
    function rootFrom(bytes32 node, uint256 index, bytes32[] calldata proof) public pure returns (bytes32) {
        if (proof.length > MAX_DEPTH) revert NotIncluded();
        for (uint256 i; i < proof.length; ++i) {
            node = (index >> i) & 1 == 0 ? _pair(node, proof[i]) : _pair(proof[i], node);
        }
        if (index >> proof.length != 0) revert NotIncluded();
        return node;
    }

    /// @notice True when `leaf` sits under the current root of its day at `leaf.index`, at the depth the count implies.
    ///         For an index past the count, the proof must have the depth of the smallest tree that holds that index.
    function verifyLeaf(uint32 day, Leaf calldata leaf, bytes32[] calldata proof) public view returns (bool) {
        Day storage d = _days[day];
        if (d.status == Status.None || d.count == 0) return false;
        uint256 depth = depthFor(d.count);
        if (proof.length != depth) return false;
        if (uint256(leaf.index) >> depth != 0) return false;
        return rootFrom(leafHash(leaf), leaf.index, proof) == d.root;
    }

    // ------------------------------------------------------------- challenges

    /// @notice A real (non-zero) leaf proven at an index >= count: the tree holds more leaves than the published count.
    function challengeOutOfRange(uint32 day, Leaf calldata leaf, bytes32[] calldata proof) external {
        Day storage d = _published(day);
        if (!verifyLeaf(day, leaf, proof)) revert NotIncluded();
        if (leaf.index < d.count) revert NoFault();
        _dispute(day, d, Reason.OutOfRange, leafHash(leaf));
    }

    /// @notice A leaf whose own day field or timestamp lies outside the day it was published under.
    function challengeWrongDay(uint32 day, Leaf calldata leaf, bytes32[] calldata proof) external {
        Day storage d = _published(day);
        if (!verifyLeaf(day, leaf, proof)) revert NotIncluded();
        uint256 start = uint256(day) * DAY;
        bool inside = leaf.day == day && leaf.timestamp >= start && leaf.timestamp < start + DAY;
        bool blockInside = leaf.blockNumber >= d.firstBlock && leaf.blockNumber <= d.lastBlock;
        if (inside && blockInside) revert NoFault();
        _dispute(day, d, Reason.WrongDay, leafHash(leaf));
    }

    /// @notice Two neighbouring leaves (index i and i + 1) that are not in strict (blockNumber, logIndex) order.
    function challengeOrder(
        uint32 day,
        Leaf calldata a,
        bytes32[] calldata proofA,
        Leaf calldata b,
        bytes32[] calldata proofB
    ) external {
        Day storage d = _published(day);
        if (uint256(b.index) != uint256(a.index) + 1) revert NoFault();
        if (b.index >= d.count) revert NoFault();
        if (!verifyLeaf(day, a, proofA) || !verifyLeaf(day, b, proofB)) revert NotIncluded();
        bool ordered = b.blockNumber > a.blockNumber || (b.blockNumber == a.blockNumber && b.logIndex > a.logIndex);
        if (ordered) revert NoFault();
        _dispute(day, d, Reason.Order, keccak256(abi.encode(leafHash(a), leafHash(b))));
    }

    /// @notice Every leaf of a day: when they rebuild the root, the published totals must equal their sums.
    function challengeTotals(uint32 day, Leaf[] calldata leaves) external {
        Day storage d = _published(day);
        uint256 n = leaves.length;
        if (n == 0) revert NoFault();
        if (n > MAX_FULL_LEAVES) revert TooManyLeaves();
        uint256 depth = depthFor(n);
        uint256 width = uint256(1) << depth;
        bytes32[] memory level = new bytes32[](width);
        Totals memory s;
        uint256 repaid;
        uint256 seized;
        uint256 bad;
        for (uint256 i; i < n; ++i) {
            Leaf calldata l = leaves[i];
            if (l.index != i) revert RootMismatch();
            level[i] = leafHash(l);
            if (l.badDebtShares > 0) ++s.badDebtCount;
            repaid += l.repaidUsd;
            seized += l.seizedUsd;
            bad += l.badDebtUsd;
        }
        while (width > 1) {
            width >>= 1;
            for (uint256 i; i < width; ++i) level[i] = _pair(level[2 * i], level[2 * i + 1]);
        }
        if (level[0] != d.root) revert RootMismatch();
        bool same = n == d.count && s.badDebtCount == d.badDebtCount && leaves[0].blockNumber == d.firstBlock
            && leaves[n - 1].blockNumber == d.lastBlock && repaid == d.repaidUsd && seized == d.seizedUsd && bad == d.badDebtUsd;
        if (same) revert NoFault();
        _dispute(day, d, Reason.Totals, d.root);
    }

    /// @notice The signed transaction a leaf names (keccak256(rawTx) == leaf.txHash) contradicts the leaf.
    /// @dev Judges ONLY the outer liquidation of a direct call on an allowlisted market.
    ///      Order of checks: inclusion (NotIncluded), hash (HashMismatch), chain id (another chain id: fault, for any leaf),
    ///      then the transaction must be a direct call from its signer to Morpho's `liquidate` with EMPTY callback data on a
    ///      market whose loan token, collateral token and interest rate model are all `judgeable`; otherwise CannotJudge.
    ///      The leaf must be that outer liquidation: caller == signer, borrower == calldata borrower, marketId ==
    ///      keccak256(calldata market params); otherwise CannotJudge (a leaf of a nested liquidation is never judged).
    ///      Proven faults for the outer leaf: the fixed input amount (seizedAssets or repaidShares, whichever the call fixed)
    ///      differs, or another leaf of the same day (proven, other index) names the same transaction and also matches
    ///      the outer identity: the outer call emits exactly one such Liquidate.
    /// @param others empty, or one other leaf of the day naming the same transaction (repeated-outer proof).
    function challengeRawTx(
        uint32 day,
        Leaf calldata leaf,
        bytes32[] calldata proof,
        Leaf[] calldata others,
        bytes32[][] calldata otherProofs,
        bytes calldata rawTx
    ) external {
        Day storage d = _published(day);
        if (!verifyLeaf(day, leaf, proof)) revert NotIncluded();
        if (keccak256(rawTx) != leaf.txHash) revert HashMismatch();
        if (!_rawTxFault(day, leaf, others, otherProofs, decodeTx(rawTx))) revert NoFault();
        _dispute(day, d, Reason.RawTx, leaf.txHash);
    }

    function _rawTxFault(uint32 day, Leaf calldata leaf, Leaf[] calldata others, bytes32[][] calldata otherProofs, TxView memory t)
        private
        view
        returns (bool)
    {
        if (t.hasChainId && t.chainId != block.chainid) return true;
        Outer memory o = _outer(t);
        if (!_isOuter(leaf, o)) revert CannotJudge();
        if ((o.seizedIn != 0 && o.seizedIn != leaf.seizedAssets) || (o.repaidSharesIn != 0 && o.repaidSharesIn != leaf.repaidShares)) {
            return true;
        }
        return others.length != 0 && _repeatedOuter(day, leaf, o, others, otherProofs);
    }

    struct Outer {
        address signer;
        address borrower;
        bytes32 marketId;
        uint256 seizedIn;
        uint256 repaidSharesIn;
    }

    /// Reverts CannotJudge unless `t` is a direct liquidate call to Morpho, with empty callback data, on an allowlisted market.
    function _outer(TxView memory t) private view returns (Outer memory o) {
        if (t.isCreate || t.to != morpho || t.input.length < 4 || bytes4(t.input) != LIQUIDATE_SELECTOR) revert CannotJudge();
        (MarketParams memory mp, address borrower, uint256 seizedIn, uint256 repaidSharesIn, bytes memory cb) =
            abi.decode(DebtrixRlp.slice(t.input, 4, t.input.length - 4), (MarketParams, address, uint256, uint256, bytes));
        if (cb.length != 0) revert CannotJudge();
        if (!judgeable[mp.loanToken] || !judgeable[mp.collateralToken] || !judgeable[mp.irm]) revert CannotJudge();
        o = Outer(t.sender, borrower, keccak256(abi.encode(mp)), seizedIn, repaidSharesIn);
    }

    function _isOuter(Leaf calldata l, Outer memory o) private pure returns (bool) {
        return l.caller == o.signer && l.borrower == o.borrower && l.marketId == o.marketId;
    }

    /// True when the other leaf (proven, different index) names the same transaction and also matches the outer identity.
    function _repeatedOuter(uint32 day, Leaf calldata leaf, Outer memory o, Leaf[] calldata others, bytes32[][] calldata otherProofs)
        private
        view
        returns (bool)
    {
        if (others.length != 1 || otherProofs.length != 1) revert NotNeighbour();
        Leaf calldata n = others[0];
        if (n.index == leaf.index) revert NotNeighbour();
        if (!verifyLeaf(day, n, otherProofs[0])) revert NotIncluded();
        return n.txHash == leaf.txHash && _isOuter(n, o);
    }

    // ------------------------------------------------------- raw transactions

    struct TxView {
        uint8 txType;
        bool hasChainId;
        uint256 chainId;
        address to;
        bool isCreate;
        bytes input;
        address sender;
    }

    /// @notice Decodes a signed legacy (with or without EIP-155), EIP-2930 or EIP-1559 transaction and recovers its sender.
    function decodeTx(bytes memory raw) public pure returns (TxView memory t) {
        if (raw.length == 0) revert UnsupportedTx();
        uint8 first = uint8(raw[0]);
        DebtrixRlp.Item memory list;
        DebtrixRlp.Item[] memory f;
        bytes32 digest;
        uint256 parity;
        uint256 r;
        uint256 s;
        if (first >= 0xc0) {
            list = raw.item(0);
            if (list.len != raw.length) revert DebtrixRlp.BadRlp();
            f = raw.children(list);
            if (f.length != 9) revert UnsupportedTx();
            uint256 v = raw.toUint(f[6]);
            bytes memory body = DebtrixRlp.slice(raw, f[0].offset, f[5].offset + f[5].len - f[0].offset);
            if (v == 27 || v == 28) {
                parity = v - 27;
                digest = keccak256(bytes.concat(DebtrixRlp.listHeader(body.length), body));
            } else {
                if (v < 37) revert BadSignature();
                t.hasChainId = true;
                t.chainId = (v - 35) / 2;
                parity = (v - 35) % 2;
                bytes memory tail = bytes.concat(DebtrixRlp.encodeUint(t.chainId), hex"8080");
                digest = keccak256(bytes.concat(DebtrixRlp.listHeader(body.length + tail.length), body, tail));
            }
            (t.to, t.isCreate) = raw.toAddress(f[3]);
            t.input = raw.toBytes(f[5]);
            r = raw.toUint(f[7]);
            s = raw.toUint(f[8]);
        } else if (first == 1 || first == 2) {
            t.txType = first;
            list = raw.item(1);
            if (1 + list.len != raw.length) revert DebtrixRlp.BadRlp();
            f = raw.children(list);
            uint256 unsignedCount = first == 2 ? 9 : 8;
            if (f.length != unsignedCount + 3) revert UnsupportedTx();
            uint256 toIdx = first == 2 ? 5 : 4;
            t.hasChainId = true;
            t.chainId = raw.toUint(f[0]);
            (t.to, t.isCreate) = raw.toAddress(f[toIdx]);
            t.input = raw.toBytes(f[toIdx + 2]);
            parity = raw.toUint(f[unsignedCount]);
            if (parity > 1) revert BadSignature();
            r = raw.toUint(f[unsignedCount + 1]);
            s = raw.toUint(f[unsignedCount + 2]);
            DebtrixRlp.Item memory lastUnsigned = f[unsignedCount - 1];
            bytes memory body = DebtrixRlp.slice(raw, f[0].offset, lastUnsigned.offset + lastUnsigned.len - f[0].offset);
            digest = keccak256(bytes.concat(bytes1(first), DebtrixRlp.listHeader(body.length), body));
        } else {
            revert UnsupportedTx();
        }
        t.txType = first >= 0xc0 ? 0 : first;
        if (r == 0 || s == 0 || s > SECP256K1_HALF_N) revert BadSignature();
        t.sender = ecrecover(digest, uint8(27 + parity), bytes32(r), bytes32(s));
        if (t.sender == address(0)) revert BadSignature();
    }

    // ---------------------------------------------------------------- private

    function _published(uint32 day) private view returns (Day storage d) {
        d = _days[day];
        if (d.status != Status.Published) revert NotPublished(day);
    }

    function _dispute(uint32 day, Day storage d, Reason reason, bytes32 evidence) private {
        d.status = Status.Disputed;
        emit DayChallenged(day, d.version, reason, msg.sender, evidence);
    }

    function _pair(bytes32 a, bytes32 b) private pure returns (bytes32 h) {
        assembly ("memory-safe") {
            mstore(0x00, a)
            mstore(0x20, b)
            h := keccak256(0x00, 0x40)
        }
    }
}
