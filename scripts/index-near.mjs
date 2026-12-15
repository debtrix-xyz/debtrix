#!/usr/bin/env node
// Builds src/data/borrowers.json: every (market, borrower) pair that has ever borrowed on Morpho Blue on Robinhood Chain and
// still had open debt at the snapshot head, with the parameters of those markets. The site re-reads these positions live
// (plus pairs from Borrow events after `head`) and shows ONLY aggregates of how close they are to liquidation; no address
// is ever shown.
//   node scripts/index-near.mjs
import { writeFileSync } from "node:fs";
import { decodeAbiParameters, encodeFunctionData, decodeFunctionResult, parseAbi, toHex, keccak256 } from "viem";
import { rpc } from "./rhrpc.mjs";

const MORPHO = "0x9d53d5e3bd5e8d4cbfa6db1ca238aea02e651010";
const MULTICALL = "0xca11bde05977b3631167028862be2a173976ca11";
const BORROW_TOPIC = keccak256(toHex("Borrow(bytes32,address,address,address,uint256,uint256)"));
const CREATE_TOPIC = keccak256(toHex("CreateMarket(bytes32,(address,address,address,address,uint256))"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function paced(method, params) {
  for (let k = 0; ; k++) {
    try {
      return await rpc(method, params);
    } catch (e) {
      if (k > 9) throw e;
      await sleep(3000 * (k + 1));
    }
  }
}
async function logs(topic, head) {
  const out = [];
  for (let f = 0; f <= head; f += 10_000_000) {
    const t = Math.min(head, f + 9_999_999);
    out.push(...(await paced("eth_getLogs", [{ address: MORPHO, topics: [topic], fromBlock: toHex(f), toBlock: toHex(t) }])));
    await sleep(1500);
  }
  return out;
}
const mcAbi = parseAbi(["function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns ((bool success,bytes returnData)[])"]);
const mAbi = parseAbi(["function position(bytes32 id, address user) view returns (uint256 supplyShares, uint128 borrowShares, uint128 collateral)"]);
async function multicall(calls) {
  const out = [];
  for (let i = 0; i < calls.length; i += 150) {
    const part = calls.slice(i, i + 150);
    const data = encodeFunctionData({ abi: mcAbi, functionName: "aggregate3", args: [part.map(([target, callData]) => ({ target, allowFailure: true, callData }))] });
    const raw = await paced("eth_call", [{ to: MULTICALL, data, gas: "0x5f5e100" }, "latest"]);
    out.push(...decodeFunctionResult({ abi: mcAbi, functionName: "aggregate3", data: raw }).map((r) => (r.success ? r.returnData : null)));
    await sleep(300);
  }
  return out;
}

const head = parseInt(await paced("eth_blockNumber", []), 16);
const borrows = await logs(BORROW_TOPIC, head);
const creates = await logs(CREATE_TOPIC, head);
const pairs = [...new Set(borrows.map((l) => `${l.topics[1]}|0x${l.topics[3].slice(26)}`))].map((k) => k.split("|"));
console.log("borrow events", borrows.length, "pairs", pairs.length);
const pos = await multicall(pairs.map(([id, who]) => [MORPHO, encodeFunctionData({ abi: mAbi, functionName: "position", args: [id, who] })]));
const open = pairs.filter((_, i) => pos[i] && BigInt(`0x${pos[i].slice(66, 130)}`) > 0n);
const ids = new Set(open.map(([id]) => id));
const markets = {};
for (const l of creates) {
  if (!ids.has(l.topics[1])) continue;
  const [p] = decodeAbiParameters([{ type: "tuple", components: [{ name: "loanToken", type: "address" }, { name: "collateralToken", type: "address" }, { name: "oracle", type: "address" }, { name: "irm", type: "address" }, { name: "lltv", type: "uint256" }] }], l.data);
  markets[l.topics[1]] = { loanToken: p.loanToken.toLowerCase(), collateralToken: p.collateralToken.toLowerCase(), oracle: p.oracle.toLowerCase(), lltv: p.lltv.toString() };
}
writeFileSync(
  new URL("../src/data/borrowers.json", import.meta.url),
  JSON.stringify({ head, generatedAt: new Date().toISOString(), borrowEvents: borrows.length, pairsEver: pairs.length, pairs: open, markets }),
);
console.log("open pairs", open.length, "markets", Object.keys(markets).length);
