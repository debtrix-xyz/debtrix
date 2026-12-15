// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @title DebtrixRlp
/// @notice Minimal RLP reader for signed Ethereum transactions (legacy, EIP-2930 and EIP-1559 envelopes), used by
///         DebtrixLedger to read `to`, `input`, the chain id and the sender of a raw transaction a challenger submits.
///         Every read is bounds-checked; malformed input reverts with `BadRlp`.
library DebtrixRlp {
    error BadRlp();

    struct Item {
        uint256 offset; // absolute offset of the item's first byte (header included) inside the buffer
        uint256 len; // total length (header + payload)
        uint256 payloadOffset;
        uint256 payloadLen;
        bool isList;
    }

    function _byte(bytes memory b, uint256 i) private pure returns (uint8) {
        if (i >= b.length) revert BadRlp();
        return uint8(b[i]);
    }

    function _bigEndian(bytes memory b, uint256 start, uint256 n) private pure returns (uint256 v) {
        if (n > 32 || start + n > b.length) revert BadRlp();
        for (uint256 i; i < n; ++i) v = (v << 8) | uint8(b[start + i]);
    }

    /// @notice Decodes the header of the item starting at `offset`.
    function item(bytes memory b, uint256 offset) internal pure returns (Item memory it) {
        uint8 p = _byte(b, offset);
        it.offset = offset;
        if (p < 0x80) {
            it.payloadOffset = offset;
            it.payloadLen = 1;
            it.len = 1;
        } else if (p < 0xb8) {
            it.payloadOffset = offset + 1;
            it.payloadLen = p - 0x80;
            it.len = 1 + it.payloadLen;
            // A single byte below 0x80 must be encoded as itself (canonical form).
            if (it.payloadLen == 1 && _byte(b, offset + 1) < 0x80) revert BadRlp();
        } else if (p < 0xc0) {
            uint256 ll = p - 0xb7;
            uint256 l = _bigEndian(b, offset + 1, ll);
            if (l < 56 || _byte(b, offset + 1) == 0) revert BadRlp();
            it.payloadOffset = offset + 1 + ll;
            it.payloadLen = l;
            it.len = 1 + ll + l;
        } else if (p < 0xf8) {
            it.isList = true;
            it.payloadOffset = offset + 1;
            it.payloadLen = p - 0xc0;
            it.len = 1 + it.payloadLen;
        } else {
            uint256 ll = p - 0xf7;
            uint256 l = _bigEndian(b, offset + 1, ll);
            if (l < 56 || _byte(b, offset + 1) == 0) revert BadRlp();
            it.isList = true;
            it.payloadOffset = offset + 1 + ll;
            it.payloadLen = l;
            it.len = 1 + ll + l;
        }
        if (it.offset + it.len > b.length) revert BadRlp();
    }

    /// @notice Splits a list into its top-level items. Reverts unless the items exactly fill the list payload.
    function children(bytes memory b, Item memory list) internal pure returns (Item[] memory out) {
        if (!list.isList) revert BadRlp();
        uint256 end = list.payloadOffset + list.payloadLen;
        uint256 n;
        for (uint256 o = list.payloadOffset; o < end; ++n) o += item(b, o).len;
        out = new Item[](n);
        uint256 off = list.payloadOffset;
        for (uint256 i; i < n; ++i) {
            out[i] = item(b, off);
            off += out[i].len;
        }
        if (off != end) revert BadRlp();
    }

    function toUint(bytes memory b, Item memory it) internal pure returns (uint256) {
        if (it.isList || it.payloadLen > 32) revert BadRlp();
        if (it.payloadLen > 1 && _byte(b, it.payloadOffset) == 0) revert BadRlp(); // no leading zeros
        return _bigEndian(b, it.payloadOffset, it.payloadLen);
    }

    /// @notice Reads a 20-byte address item; an empty string (contract creation) returns address(0) and `isCreate` true.
    function toAddress(bytes memory b, Item memory it) internal pure returns (address a, bool isCreate) {
        if (it.isList) revert BadRlp();
        if (it.payloadLen == 0) return (address(0), true);
        if (it.payloadLen != 20) revert BadRlp();
        a = address(uint160(_bigEndian(b, it.payloadOffset, 20)));
    }

    function toBytes(bytes memory b, Item memory it) internal pure returns (bytes memory out) {
        if (it.isList) revert BadRlp();
        out = slice(b, it.payloadOffset, it.payloadLen);
    }

    function slice(bytes memory b, uint256 start, uint256 n) internal pure returns (bytes memory out) {
        if (start + n > b.length) revert BadRlp();
        out = new bytes(n);
        for (uint256 i; i < n; ++i) out[i] = b[start + i];
    }

    /// @notice RLP list header for a payload of `len` bytes.
    function listHeader(uint256 len) internal pure returns (bytes memory) {
        if (len < 56) return abi.encodePacked(uint8(0xc0 + len));
        uint256 ll;
        for (uint256 t = len; t != 0; t >>= 8) ++ll;
        bytes memory h = new bytes(1 + ll);
        h[0] = bytes1(uint8(0xf7 + ll));
        for (uint256 i; i < ll; ++i) h[1 + i] = bytes1(uint8(len >> (8 * (ll - 1 - i))));
        return h;
    }

    /// @notice RLP encoding of an unsigned integer (used to rebuild the EIP-155 signing payload).
    function encodeUint(uint256 v) internal pure returns (bytes memory) {
        if (v == 0) return hex"80";
        if (v < 0x80) return abi.encodePacked(uint8(v));
        uint256 n;
        for (uint256 t = v; t != 0; t >>= 8) ++n;
        bytes memory out = new bytes(1 + n);
        out[0] = bytes1(uint8(0x80 + n));
        for (uint256 i; i < n; ++i) out[1 + i] = bytes1(uint8(v >> (8 * (n - 1 - i))));
        return out;
    }
}
