#!/usr/bin/env node
// Writes the Blockscout verification kit for DebtrixLedger to ../referensi/explorer/ (format: tools/explorer-verify in the
// owner's workspace): a standard JSON input with only src/DebtrixLedger.sol and the exact compiler settings of foundry.toml,
// VERIFY.txt, and the constructor arguments (publisher + Morpho Blue + allowlist; after deploy, read from the creation transaction).
//   node scripts/explorer-kit.mjs [--publisher 0x…]     (before deploy: JSON + VERIFY.txt with the address to fill)
//   node scripts/explorer-kit.mjs --ledger 0x… --tx 0x… (after deploy: address + DebtrixLedger.args.txt)
// With --solc <path> it also compiles the JSON and checks the creation code equals src/lib/contracts/bytecode.json.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { constructorArgs } from "./ctor-args.mjs";
import { fileURLToPath } from "node:url";
import { rpc } from "./rhrpc.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, all) => (v.startsWith("--") ? [...acc, [v.slice(2), all[i + 1]]] : acc), []));
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
// Default: the project's working folder next to this repository; --out <dir> writes anywhere else.
const out = args.out ? `${args.out.replace(/\/$/, "")}/` : here("../../referensi/explorer/");
mkdirSync(out, { recursive: true });
const input = {
  language: "Solidity",
  sources: Object.fromEntries(
    ["DebtrixLedger.sol", "DebtrixRlp.sol"].map((f) => [`src/${f}`, { content: readFileSync(here(`../contracts/src/${f}`), "utf8") }]),
  ),
  settings: {
    optimizer: { enabled: true, runs: 500 },
    evmVersion: "cancun",
    metadata: { bytecodeHash: "none", appendCBOR: false },
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"] } },
  },
};
writeFileSync(`${out}DebtrixLedger.json`, JSON.stringify(input, null, 1));
const bc = JSON.parse(readFileSync(here("../src/lib/contracts/bytecode.json"), "utf8"));
const art = bc.DebtrixLedger.toLowerCase();
const planned = args.publisher ? constructorArgs(args.publisher, bc.morpho) : "";
if (args.solc) {
  const res = JSON.parse(execFileSync(args.solc, ["--standard-json"], { input: JSON.stringify(input), maxBuffer: 64 << 20 }).toString());
  const code = `0x${res.contracts["src/DebtrixLedger.sol"].DebtrixLedger.evm.bytecode.object}`.toLowerCase();
  console.log(code === art ? "PASS standard JSON compiles to the repository's creation code" : "FAIL creation code differs");
  if (code !== art) process.exit(1);
}
let address = "(fill in after deploy: node scripts/explorer-kit.mjs --ledger 0x… --tx 0x…)";
writeFileSync(`${out}DebtrixLedger.args.txt`, planned);
let argsLine = `DebtrixLedger.args.txt (${planned.length / 2} bytes: publisher + Morpho Blue + allowlist; rewritten from the creation tx after deploy)`;
if (args.ledger && args.tx) {
  const tx = await rpc("eth_getTransactionByHash", [args.tx]);
  const input0 = tx.input.toLowerCase();
  if (!input0.startsWith(art)) throw new Error("creation tx does not carry this repository's bytecode");
  const enc = input0.slice(art.length);
  writeFileSync(`${out}DebtrixLedger.args.txt`, enc);
  address = args.ledger;
  argsLine = `DebtrixLedger.args.txt (${enc.length / 2} bytes, ABI-encoded, no 0x)`;
}
writeFileSync(
  `${out}VERIFY.txt`,
  [
    "DebtrixLedger verification kit (Robinhood Chain 4663) for Blockscout",
    "Compiler: v0.8.30+commit.73712a01",
    "Optimizer: enabled, 500 runs; EVM version cancun; metadata bytecodeHash none, no CBOR",
    "",
    "DebtrixLedger",
    `  Address:              ${address}`,
    "  Contract (file:name): src/DebtrixLedger.sol:DebtrixLedger",
    "  Standard JSON input:  DebtrixLedger.json",
    "  License:              MIT",
    `  Constructor args:     ${argsLine}`,
    "",
  ].join("\n"),
);
console.log(`kit written to ${out}`);
