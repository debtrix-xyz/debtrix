import { test } from "node:test";
import assert from "node:assert/strict";
import { keccak256 } from "viem";
import { rawFromRpc } from "./rawtx";

// The real direct liquidation on Robinhood Chain used by the contract tests (fields as eth_getTransactionByHash returns them).
const REAL = {
  hash: "0xaeb50b260078a7778c3b36e74f8e8eefc410d9c95476b840f607e874d0ba5984",
  type: "0x2",
  chainId: "0x1237",
  nonce: "0x4",
  gas: "0x7bcd5",
  maxFeePerGas: "0x2fa15c0",
  maxPriorityFeePerGas: "0x0",
  to: "0x9d53d5e3bd5e8d4cbfa6db1ca238aea02e651010",
  value: "0x0",
  input:
    "0xd8eabcb80000000000000000000000005fc5360d0400a0fd4f2af552add042d716f1d168000000000000000000000000f23942801cd33c75a2d6e4832bc2fb05ca1044ec00000000000000000000000074bcb2e87637bb605e1d1ce8652d666bb25f89980000000000000000000000002bd3d5965b26b51814ac95127b2b80dd6ccc0fa10000000000000000000000000000000000000000000000000557cb75ce868000000000000000000000000000f444db8c5c3ebbb9abf6c3cca5af5d378761d633000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000002d7eb63a931200000000000000000000000000000000000000000000000000000000000001200000000000000000000000000000000000000000000000000000000000000000",
  accessList: [],
  r: "0xb0d2cc63ad065f5c57939cf5657aa6a1fd57583443b7ec74513d2ef4367639ee",
  s: "0x1a01a6b62f55baa11a5b0874cb8f4fbc528290f9697ba773a5bf257e0b800243",
  v: "0x0",
  yParity: "0x0",
};

test("a real transaction is rebuilt to the bytes that hash to its hash", () => {
  const raw = rawFromRpc(REAL);
  assert.equal(keccak256(raw), REAL.hash);
});

test("a field that does not match the hash is refused", () => {
  assert.throws(() => rawFromRpc({ ...REAL, nonce: "0x5" }), /does not hash/);
  assert.throws(() => rawFromRpc({ ...REAL, type: "0x4" }), /not one the ledger reads/);
});
