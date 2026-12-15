#!/usr/bin/env node
// Builds src/data/tape.json from Robinhood Chain itself (backfill; the site extends it past `head` at runtime):
//   1. every Morpho Blue Liquidate and CreateMarket event (address-filtered getLogs, 10,000,000-block windows, official RPC);
//   2. market parameters of every market that had a liquidation (from its CreateMarket event);
//   3. symbol / decimals of every token involved, and whether a collateral token is an official Robinhood stock token
//      (runtime code hash + the stock-token factory naming it for its uid — never the ticker);
//   4. the Chainlink feed for each priced token (confirmed on chain with description()), and for every liquidation the
//      feed round that was current at the block's timestamp (phase-aware binary search over getRoundData: no archive
//      state needed), with the round's age.
//   node scripts/index-tape.mjs
import { writeFileSync } from "node:fs";
import { decodeAbiParameters, keccak256, toHex, encodeFunctionData, decodeFunctionResult, parseAbi } from "viem";
import { rpc, rpcRaw } from "./rhrpc.mjs";

const MORPHO = "0x9d53d5e3bd5e8d4cbfa6db1ca238aea02e651010";
const STOCK_FACTORY = "0x4783c67b63de2b358ac5951a7d41f47a38f3c046";
const DEPLOYED_TOPIC = "0xd9b0c6a1c0de228715ad0fa09f3259686ee84f8cc675e03ef7e47a9cdafa76d6";
const STOCK_CODEHASH = "0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630";
const CREATE_TOPIC = keccak256(toHex("CreateMarket(bytes32,(address,address,address,address,uint256))"));
const LIQ_TOPIC = keccak256(toHex("Liquidate(bytes32,address,address,uint256,uint256,uint256,uint256,uint256)"));
const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const WETH = "0x0bd7d308f8e1639fab988df18a8011f41eacad73";
const ETH_USD = "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9";
const USDG_USD = "0x61b7e5650328764b076a108eff5fa7282a1b9ad2";
const FEEDS_URL = "https://reference-data-directory.vercel.app/feeds-robinhood-mainnet.json";
const MULTICALL = "0xca11bde05977b3631167028862be2a173976ca11";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function paced(method, params) {
  for (let k = 0; ; k++) {
    try {
      return await rpc(method, params);
    } catch (e) {
      if (k > 7) throw e;
      await sleep(2000 * (k + 1));
    }
  }
}
async function logs(address, topic, head) {
  const out = [];
  for (let f = 0; f <= head; f += 10_000_000) {
    const t = Math.min(head, f + 9_999_999);
    out.push(...(await paced("eth_getLogs", [{ address, topics: [topic], fromBlock: toHex(f), toBlock: toHex(t) }])));
    await sleep(200);
  }
  return out;
}
const mcAbi = parseAbi(["function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns ((bool success,bytes returnData)[])"]);
async function multicall(calls) {
  const out = [];
  for (let i = 0; i < calls.length; i += 80) {
    const part = calls.slice(i, i + 80);
    const data = encodeFunctionData({ abi: mcAbi, functionName: "aggregate3", args: [part.map(([target, callData]) => ({ target, allowFailure: true, callData }))] });
    const raw = await paced("eth_call", [{ to: MULTICALL, data, gas: "0x5f5e100" }, "latest"]);
    out.push(...decodeFunctionResult({ abi: mcAbi, functionName: "aggregate3", data: raw }).map((r) => (r.success && r.returnData !== "0x" ? r.returnData : null)));
    await sleep(120);
  }
  return out;
}
const str = (hex) => {
  if (!hex) return null;
  try {
    return decodeAbiParameters([{ type: "string" }], hex)[0];
  } catch {
    // bytes32 symbols
    return Buffer.from(hex.slice(2, 66), "hex").toString("utf8").replace(/\0+$/, "") || null;
  }
};
const u = (hex) => (hex && hex.length >= 66 ? BigInt(hex.slice(0, 66)) : null);

const head = parseInt(await paced("eth_blockNumber", []), 16);
console.log("head", head);

// 1. Events.
const liqLogs = await logs(MORPHO, LIQ_TOPIC, head);
const createLogs = await logs(MORPHO, CREATE_TOPIC, head);
console.log("liquidations", liqLogs.length, "markets", createLogs.length);
const created = new Map(
  createLogs.map((l) => {
    const [p] = decodeAbiParameters([{ type: "tuple", components: [{ name: "loanToken", type: "address" }, { name: "collateralToken", type: "address" }, { name: "oracle", type: "address" }, { name: "irm", type: "address" }, { name: "lltv", type: "uint256" }] }], l.data);
    return [l.topics[1], { id: l.topics[1], loanToken: p.loanToken.toLowerCase(), collateralToken: p.collateralToken.toLowerCase(), oracle: p.oracle.toLowerCase(), irm: p.irm.toLowerCase(), lltv: p.lltv.toString(), block: parseInt(l.blockNumber, 16), tx: l.transactionHash }];
  }),
);
const liqs = liqLogs.map((l) => {
  const [repaidAssets, repaidShares, seizedAssets, badDebtAssets, badDebtShares] = decodeAbiParameters(["uint256", "uint256", "uint256", "uint256", "uint256"].map((type) => ({ type })), l.data);
  return {
    block: parseInt(l.blockNumber, 16),
    logIndex: parseInt(l.logIndex, 16),
    tx: l.transactionHash,
    id: l.topics[1],
    caller: "0x" + l.topics[2].slice(26),
    borrower: "0x" + l.topics[3].slice(26),
    repaidAssets: repaidAssets.toString(),
    repaidShares: repaidShares.toString(),
    seizedAssets: seizedAssets.toString(),
    badDebtAssets: badDebtAssets.toString(),
    badDebtShares: badDebtShares.toString(),
  };
});
liqs.sort((a, b) => a.block - b.block || a.logIndex - b.logIndex);
const markets = {};
for (const l of liqs) {
  const m = created.get(l.id);
  if (!m) throw new Error("market without CreateMarket event " + l.id);
  markets[l.id] = m;
}

// 2. Tokens.
const tokenAddrs = [...new Set(Object.values(markets).flatMap((m) => [m.loanToken, m.collateralToken]))];
const tm = await multicall(tokenAddrs.flatMap((a) => [[a, "0x95d89b41"], [a, "0x313ce567"], [a, "0x06fdde03"]]));
const deployed = new Map(
  (await logs(STOCK_FACTORY, DEPLOYED_TOPIC, head)).map((l) => {
    const [token] = decodeAbiParameters([{ type: "address" }, { type: "string" }, { type: "string" }], l.data);
    return [token.toLowerCase(), l.topics[1]];
  }),
);
const tokens = {};
for (let i = 0; i < tokenAddrs.length; i++) {
  const a = tokenAddrs[i];
  let stock = false;
  if (deployed.has(a)) {
    const code = await paced("eth_getCode", [a, "latest"]);
    const named = await paced("eth_call", [{ to: STOCK_FACTORY, data: "0x97bb3ce9" + deployed.get(a).slice(2) }, "latest"]);
    stock = keccak256(code) === STOCK_CODEHASH && ("0x" + named.slice(26)).toLowerCase() === a;
  }
  const dec = u(tm[i * 3 + 1]);
  tokens[a] = { symbol: str(tm[i * 3]) ?? "?", decimals: dec === null ? null : Number(dec), name: str(tm[i * 3 + 2]) ?? "", stock };
}
console.log("tokens", tokenAddrs.length, "official stock tokens", Object.values(tokens).filter((t) => t.stock).length);

// 3. Feeds: the stock token's own "Robinhood <TICKER> / USD" standard proxy (ticker used only after the token is proven
//    official), ETH / USD for WETH and USDG / USD for USDG, matched by address.
const dir = await (await fetch(FEEDS_URL)).json();
const std = dir.filter((f) => f.proxyAddress).map((f) => ({ address: f.proxyAddress.toLowerCase(), name: f.name, base: f.docs?.baseAsset ?? "", feedType: f.feedType ?? "" }));
const feedFor = {};
for (const [a, t] of Object.entries(tokens)) {
  if (a === USDG) feedFor[a] = USDG_USD;
  else if (a === WETH) feedFor[a] = ETH_USD;
  else if (t.stock) {
    const own = std.find((f) => f.base === t.symbol && f.name === `Robinhood ${t.symbol} / USD`) ?? std.find((f) => f.base === t.symbol && f.feedType === "247Price");
    if (own) feedFor[a] = own.address;
  }
}
const feedAddrs = [...new Set(Object.values(feedFor))];
const fd = await multicall(feedAddrs.flatMap((f) => [[f, "0x7284e416"], [f, "0x313ce567"], [f, "0xfeaf968c"], [f, "0x58303b10"]]));
const feeds = {};
feedAddrs.forEach((f, i) => {
  const description = str(fd[i * 4]);
  const decimals = fd[i * 4 + 1] ? Number(u(fd[i * 4 + 1])) : null;
  if (!description || decimals === null || !fd[i * 4 + 2]) return console.log("feed not answering", f);
  const roundId = BigInt(fd[i * 4 + 2].slice(0, 66));
  feeds[f] = { description, decimals, phaseId: Number(roundId >> 64n) };
});
for (const [a, f] of Object.entries(feedFor)) if (!feeds[f]) delete feedFor[a];
for (const [a, t] of Object.entries(tokens)) t.feed = feedFor[a] ?? null;
console.log("feeds", Object.keys(feeds).length);

// 4. Block timestamps (JSON-RPC batches).
const blocks = [...new Set(liqs.map((l) => l.block))];
const ts = new Map();
for (let i = 0; i < blocks.length; i += 40) {
  const part = blocks.slice(i, i + 40);
  for (let k = 0; ; k++) {
    try {
      const raw = JSON.parse(await rpcRaw(JSON.stringify(part.map((b, j) => ({ jsonrpc: "2.0", id: j, method: "eth_getBlockByNumber", params: [toHex(b), false] })))));
      if (!Array.isArray(raw)) throw new Error("batch refused");
      for (const r of raw) {
        if (r.error || !r.result) throw new Error("block error");
        ts.set(parseInt(r.result.number, 16), parseInt(r.result.timestamp, 16));
      }
      break;
    } catch (e) {
      if (k > 6) throw e;
      await sleep(1500 * (k + 1));
    }
  }
  await sleep(150);
}
for (const l of liqs) l.ts = ts.get(l.block);

// 5. Feed round at each timestamp (phase-aware binary search; all queries of one step in one multicall).
const getRound = (rid) => "0x9a6fc8f5" + rid.toString(16).padStart(64, "0");
const phaseAgg = await multicall(Object.entries(feeds).flatMap(([f, x]) => Array.from({ length: x.phaseId }, (_, p) => [f, "0xc1597304" + (p + 1).toString(16).padStart(64, "0")])));
const phaseInfo = {}; // feed -> [{phase, latest}]
{
  let k = 0;
  const aggs = [];
  for (const [f, x] of Object.entries(feeds)) {
    phaseInfo[f] = [];
    for (let p = 1; p <= x.phaseId; p++) {
      const agg = phaseAgg[k++];
      if (agg) aggs.push([f, p, "0x" + agg.slice(26)]);
    }
  }
  const lr = await multicall(aggs.map(([, , a]) => [a, "0x668a0f02"]));
  aggs.forEach(([f, p], i) => lr[i] && phaseInfo[f].push({ phase: p, latest: Number(u(lr[i])) }));
}
const jobs = [];
for (const l of liqs) {
  const m = markets[l.id];
  for (const side of ["coll", "loan"]) {
    const f = tokens[side === "coll" ? m.collateralToken : m.loanToken].feed;
    if (f) jobs.push({ l, side, f, phases: [...phaseInfo[f]].sort((a, b) => b.phase - a.phase), pi: 0, lo: 1, hi: 0, best: null });
  }
}
for (const j of jobs) j.hi = j.phases[0]?.latest ?? 0;
async function stepAll(active) {
  const res = await multicall(active.map((j) => [j.f, getRound((BigInt(j.phases[j.pi].phase) << 64n) | BigInt(Math.floor((j.lo + j.hi) / 2)))]));
  return res;
}
let active = jobs.filter((j) => j.hi >= 1);
let guard = 0;
while (active.length && guard++ < 400) {
  const res = await stepAll(active);
  active.forEach((j, i) => {
    const mid = Math.floor((j.lo + j.hi) / 2);
    const r = res[i];
    const updatedAt = r ? Number(BigInt("0x" + r.slice(2 + 64 * 3, 2 + 64 * 4))) : 0;
    if (r && updatedAt > 0 && updatedAt <= j.l.ts) {
      j.best = { roundId: ((BigInt(j.phases[j.pi].phase) << 64n) | BigInt(mid)).toString(), answer: BigInt.asIntN(256, BigInt("0x" + r.slice(66, 130))).toString(), updatedAt };
      j.lo = mid + 1;
    } else j.hi = mid - 1;
    if (j.lo > j.hi && !j.best && j.pi + 1 < j.phases.length) {
      j.pi++;
      j.lo = 1;
      j.hi = j.phases[j.pi].latest;
    }
  });
  active = active.filter((j) => j.lo <= j.hi);
}
for (const j of jobs) {
  j.l.prices ??= {};
  j.l.prices[j.side] = j.best ? { feed: j.f, ...j.best } : null;
}

const out = {
  head,
  generatedAt: new Date().toISOString(),
  source: { morpho: MORPHO, liquidateTopic: LIQ_TOPIC, createMarketTopic: CREATE_TOPIC, stockFactory: STOCK_FACTORY, stockCodehash: STOCK_CODEHASH, feedsDirectory: FEEDS_URL },
  allMarkets: createLogs.length,
  firstMarketBlock: Math.min(...[...created.values()].map((m) => m.block)),
  markets,
  tokens,
  feeds,
  liquidations: liqs,
};
writeFileSync(new URL("../src/data/tape.json", import.meta.url), JSON.stringify(out) + "\n");
console.log("written", liqs.length, "liquidations, priced", liqs.filter((l) => l.prices?.coll && l.prices?.loan).length);
