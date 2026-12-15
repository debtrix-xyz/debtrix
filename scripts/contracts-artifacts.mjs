#!/usr/bin/env node
// Copies the DebtrixLedger ABI and creation bytecode from the forge build (contracts/out) into src/lib/contracts/ for the site,
// the local deploy tool, the anvil deploy script and verify-deployment, and prints the sha256 of the creation code and of the
// deploy data for a given publisher (creation code + constructor(publisher, Morpho Blue, allowlist from contracts/judgeable.json)).
// Run after `forge build` in contracts/. With --check it writes nothing and exits 1 if the committed files differ from the build.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { constructorArgs, JUDGEABLE } from "./ctor-args.mjs";

// Constructor arguments on Robinhood Chain: the publisher (the team's publisher key, chosen by the owner at deploy) and Morpho
// Blue (read on chain 15 Dec 2026, referensi/REVIEW.txt). Pass --publisher 0x… to print the exact deploy data sha256.
export const MORPHO = "0x9d53d5e3bd5e8d4cbfa6db1ca238aea02e651010";
const pi = process.argv.indexOf("--publisher");
const PUBLISHER = pi > 0 ? process.argv[pi + 1] : null;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const j = JSON.parse(readFileSync(join(root, "contracts", "out", "DebtrixLedger.sol", "DebtrixLedger.json"), "utf8"));
const bytecode = j.bytecode.object;
const deployData = PUBLISHER ? bytecode + constructorArgs(PUBLISHER, MORPHO) : null;
const dir = join(root, "src", "lib", "contracts");
const files = {
  "ledger-abi.json": JSON.stringify(j.abi) + "\n",
  "bytecode.json": JSON.stringify({ DebtrixLedger: bytecode, morpho: MORPHO, judgeable: JUDGEABLE }) + "\n",
};
if (process.argv.includes("--check")) {
  const stale = Object.entries(files).filter(([f, body]) => {
    try {
      return readFileSync(join(dir, f), "utf8") !== body;
    } catch {
      return true;
    }
  });
  for (const [f] of stale) console.log(`FAIL src/lib/contracts/${f} differs from contracts/out (run npm run contracts:artifacts)`);
  if (stale.length) process.exit(1);
  console.log("PASS src/lib/contracts matches the forge build");
} else {
  mkdirSync(dir, { recursive: true });
  for (const [f, body] of Object.entries(files)) writeFileSync(join(dir, f), body);
}
const sha = (hex) => createHash("sha256").update(Buffer.from(hex.slice(2), "hex")).digest("hex");
console.log(`DebtrixLedger creation code ${bytecode.length / 2 - 1} bytes, sha256 ${sha(bytecode)}`);
if (deployData) console.log(`deploy data for publisher ${PUBLISHER} ${deployData.length / 2 - 1} bytes, sha256 ${sha(deployData)}`);
