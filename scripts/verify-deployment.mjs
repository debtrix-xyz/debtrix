#!/usr/bin/env node
// Checks a DebtrixLedger deployment against this repository, using only the chain:
//   node scripts/verify-deployment.mjs --ledger 0x… --tx 0x…
// 1. chain id is 4663; 2. the creation transaction carries exactly this repository's compiled DebtrixLedger creation code
// followed by (publisher, Morpho Blue), and created that address; 3. the immutables read back equal those arguments and the
// fixed rules (DAY 86400, MAX_FULL_LEAVES 512, MAX_DEPTH 20, liquidate selector 0xd8eabcb8); 4. Morpho has code; 5. the
// contract holds no ETH; 6. when src/config/contracts.ts DEPLOYED is filled, it names the same address, block, tx, publisher.
// RPC: VERIFY_RPC_URL if set (any URL), otherwise the official Robinhood Chain RPC resolved over DNS-over-HTTPS.
// Exit code 0 only when every check passes.
import { constructorArgs, JUDGEABLE } from "./ctor-args.mjs";
import { readFileSync } from "node:fs";
import { decodeFunctionResult, encodeFunctionData, getAddress } from "viem";
import { rpc as rhRpc } from "./rhrpc.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, all) => (v.startsWith("--") ? [...acc, [v.slice(2), all[i + 1]]] : acc), []));
const URL_ = process.env.VERIFY_RPC_URL;
const rpc = URL_
  ? async (method, params = []) => {
      const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json());
      if (r.error) throw new Error(r.error.message);
      return r.result;
    }
  : rhRpc;
const art = JSON.parse(readFileSync(new URL("../src/lib/contracts/bytecode.json", import.meta.url)));
const abi = JSON.parse(readFileSync(new URL("../src/lib/contracts/ledger-abi.json", import.meta.url)));
const cfg = readFileSync(new URL("../src/config/contracts.ts", import.meta.url), "utf8");
const cfgDeployed = {
  ledger: (/ledger: "(0x[0-9a-fA-F]{40})"/.exec(cfg)?.[1] ?? "").toLowerCase(),
  block: Number(/deployBlock: (\d+)/.exec(cfg)?.[1] ?? 0),
  tx: (/deployTx: "(0x[0-9a-fA-F]{64})"/.exec(cfg)?.[1] ?? "").toLowerCase(),
  publisher: (/publisher: "(0x[0-9a-fA-F]{40})"/.exec(cfg)?.[1] ?? "").toLowerCase(),
};

let failed = 0;
const check = (label, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};
const ledger = args.ledger && getAddress(args.ledger);
if (!ledger || !args.tx) {
  console.log("usage: verify-deployment.mjs --ledger 0x… --tx 0x…");
  process.exit(2);
}
const read = async (fn, a = []) => decodeFunctionResult({ abi, functionName: fn, data: await rpc("eth_call", [{ to: ledger, data: encodeFunctionData({ abi, functionName: fn, args: a }) }, "latest"]) });
const MORPHO = art.morpho.toLowerCase();

const chainId = Number(BigInt(await rpc("eth_chainId")));
check("chain id 4663 (Robinhood Chain)", chainId === 4663, `got ${chainId}`);
check("DebtrixLedger has code", ((await rpc("eth_getCode", [ledger, "latest"])) ?? "0x").length > 2);
const tx = await rpc("eth_getTransactionByHash", [args.tx]);
const rc = await rpc("eth_getTransactionReceipt", [args.tx]);
check("creation tx created this address", !!rc && rc.status === "0x1" && rc.contractAddress && getAddress(rc.contractAddress) === ledger, rc?.contractAddress ?? "no receipt");
const input = (tx?.input ?? "").toLowerCase();
const code = art.DebtrixLedger.toLowerCase();
const argsHex = input.startsWith(code) ? input.slice(code.length) : "";
check("creation input starts with this repository's DebtrixLedger creation code", input.startsWith(code), `${(code.length - 2) / 2} bytes expected`);
const publisher = argsHex.length >= 256 ? `0x${argsHex.slice(24, 64)}` : "";
const listOnChain = (await read("judgeableList")).map((a) => a.toLowerCase());
check("constructor arguments are (publisher, Morpho Blue, allowlist) in canonical encoding", publisher !== "" && argsHex === constructorArgs(publisher, MORPHO, listOnChain), publisher);
check("allowlist on chain equals contracts/judgeable.json", JSON.stringify(listOnChain) === JSON.stringify(JUDGEABLE), `${listOnChain.length} entries`);
check("immutables: publisher and Morpho", String(await read("publisher")).toLowerCase() === publisher && String(await read("morpho")).toLowerCase() === MORPHO);
check("DAY 86400, MAX_FULL_LEAVES 512, MAX_DEPTH 20, selector 0xd8eabcb8",
  Number(await read("DAY")) === 86400 && Number(await read("MAX_FULL_LEAVES")) === 512 && Number(await read("MAX_DEPTH")) === 20 && String(await read("LIQUIDATE_SELECTOR")) === "0xd8eabcb8");
check("Morpho Blue has code", ((await rpc("eth_getCode", [MORPHO, "latest"])) ?? "0x").length > 2);
check("contract holds no ETH", BigInt(await rpc("eth_getBalance", [ledger, "latest"])) === 0n);
if (cfgDeployed.ledger) {
  check("src/config/contracts.ts DEPLOYED matches", cfgDeployed.ledger === ledger.toLowerCase() && cfgDeployed.tx === args.tx.toLowerCase() && cfgDeployed.block === Number(BigInt(rc?.blockNumber ?? "0x0")) && cfgDeployed.publisher === publisher, `${cfgDeployed.ledger} block ${cfgDeployed.block}`);
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
