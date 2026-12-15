import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { keccak256, type Hex } from "viem";
import { leafHash, proofFor, rootFromProof, rootOf, totalsOf, depthFor, parseDay, dayLabel, ZERO32, leafToJson, leafFromJson, type Leaf } from "./leaf";
import { incentiveFor, leavesOf, statsOf, toRow, type RawLiq, type TapeData } from "./model";

const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const WETH = "0x0bd7d308f8e1639fab988df18a8011f41eacad73";
const STOCK = "0x00000000000000000000000000000000000057c0";
const OTHER = "0x0000000000000000000000000000000000000abc";
const FEED_STOCK = "0x00000000000000000000000000000000000000f1";
const FEED_USDG = "0x00000000000000000000000000000000000000f2";
const FEED_ETH = "0x00000000000000000000000000000000000000f3";
const M_USDG = `0x${"11".repeat(32)}`;
const M_WETH = `0x${"22".repeat(32)}`;
const M_NOFEED = `0x${"33".repeat(32)}`;

const data: Pick<TapeData, "markets" | "tokens" | "feeds"> = {
  markets: {
    [M_USDG]: { id: M_USDG, loanToken: USDG, collateralToken: STOCK, oracle: OTHER, irm: OTHER, lltv: "860000000000000000", block: 1, tx: "0x" },
    // non-USDG loan: WETH borrowed against the stock token
    [M_WETH]: { id: M_WETH, loanToken: WETH, collateralToken: STOCK, oracle: OTHER, irm: OTHER, lltv: "770000000000000000", block: 1, tx: "0x" },
    [M_NOFEED]: { id: M_NOFEED, loanToken: USDG, collateralToken: OTHER, oracle: OTHER, irm: OTHER, lltv: "915000000000000000", block: 1, tx: "0x" },
  },
  tokens: {
    [USDG]: { symbol: "USDG", decimals: 6, name: "", stock: false, feed: FEED_USDG },
    [WETH]: { symbol: "WETH", decimals: 18, name: "", stock: false, feed: FEED_ETH },
    [STOCK]: { symbol: "NVDA", decimals: 18, name: "", stock: true, feed: FEED_STOCK },
    [OTHER]: { symbol: "AI", decimals: 18, name: "", stock: false, feed: null },
  },
  feeds: {
    [FEED_STOCK]: { description: "NVDA / USD", decimals: 8, phaseId: 1 },
    [FEED_USDG]: { description: "USDG / USD", decimals: 8, phaseId: 1 },
    [FEED_ETH]: { description: "ETH / USD", decimals: 8, phaseId: 1 },
  },
};
const DAY = 20_400;
const round = (feed: string, usd: number, updatedAt: number) => ({ feed, roundId: "1", answer: String(Math.round(usd * 1e8)), updatedAt });
const liq = (o: Partial<RawLiq> & { id: string; block: number; logIndex: number }): RawLiq => ({
  tx: `0x${o.block.toString(16).padStart(64, "0")}`,
  caller: "0x00000000000000000000000000000000000ca11e",
  borrower: "0x00000000000000000000000000000000000b0b0b",
  repaidAssets: "0",
  repaidShares: "0",
  seizedAssets: "0",
  badDebtAssets: "0",
  badDebtShares: "0",
  ts: DAY * 86_400 + 100,
  ...o,
});

test("a partial liquidation: discount from the seized and repaid values, no bad debt", () => {
  // repay 1,000 USDG of a larger debt, seize 6 NVDA at $180 = $1,080: 8% over the $1,000 repaid
  const l = liq({ id: M_USDG, block: 10, logIndex: 1, repaidAssets: "1000000000", repaidShares: "990000000000000", seizedAssets: "6000000000000000000", prices: { coll: round(FEED_STOCK, 180, DAY * 86_400), loan: round(FEED_USDG, 1, DAY * 86_400) } });
  const r = toRow(l, data)!;
  assert.equal(r.seized, 6);
  assert.equal(r.repaid, 1000);
  assert.equal(r.seizedUsd, 1080);
  assert.equal(r.repaidUsd, 1000);
  assert.ok(Math.abs(r.discount! - 0.08) < 1e-12);
  assert.equal(r.hasBadDebt, false);
  assert.equal(r.collPrice!.age, 100);
  assert.ok(Math.abs(r.incentive - incentiveFor(0.86)) < 1e-12);
});

test("a liquidation with bad debt is flagged and its loss priced", () => {
  const l = liq({ id: M_USDG, block: 11, logIndex: 0, repaidAssets: "500000000", seizedAssets: "2000000000000000000", badDebtAssets: "75000000", badDebtShares: "74000000000000", prices: { coll: round(FEED_STOCK, 200, 0), loan: round(FEED_USDG, 0.9998, 0) } });
  const r = toRow(l, data)!;
  assert.equal(r.hasBadDebt, true);
  assert.equal(r.badDebt, 75);
  assert.ok(Math.abs(r.badDebtUsd! - 75 * 0.9998) < 1e-9);
  assert.equal(statsOf([r]).badDebtCount, 1);
  const [leaf] = leavesOf(DAY, [l], data);
  assert.equal(leaf.badDebtUsd, 74_985_000n); // 75 × 0.9998 in 6 decimals, floored
  assert.equal(totalsOf([leaf]).badDebtCount, 1);
});

test("a non-USDG loan (WETH) is priced with ETH / USD, not as a dollar", () => {
  const l = liq({ id: M_WETH, block: 12, logIndex: 2, repaidAssets: "500000000000000000", seizedAssets: "10000000000000000000", prices: { coll: round(FEED_STOCK, 160, 0), loan: round(FEED_ETH, 3000, 0) } });
  const r = toRow(l, data)!;
  assert.equal(r.loan.label, "WETH");
  assert.equal(r.repaidUsd, 1500);
  assert.equal(r.seizedUsd, 1600);
  assert.ok(Math.abs(r.discount! - 1600 / 1500 + 1) < 1e-12);
});

test("no feed means no dollar value, and a hidden symbol shows as an address", () => {
  const l = liq({ id: M_NOFEED, block: 13, logIndex: 0, repaidAssets: "1000000", seizedAssets: "5000000000000000000", prices: { coll: null, loan: round(FEED_USDG, 1, 0) } });
  const r = toRow(l, data)!;
  assert.equal(r.seizedUsd, null);
  assert.equal(r.discount, null);
  assert.equal(r.collateral.label, "0x0000…0abc");
  const [leaf] = leavesOf(DAY, [l], data);
  assert.equal(leaf.seizedUsd, 0n);
});

test("leaves follow (block, log index) order and only the given UTC day", () => {
  const ls = [
    liq({ id: M_USDG, block: 20, logIndex: 5 }),
    liq({ id: M_USDG, block: 20, logIndex: 1 }),
    liq({ id: M_USDG, block: 19, logIndex: 9 }),
    liq({ id: M_USDG, block: 30, logIndex: 0, ts: (DAY + 1) * 86_400 }),
  ];
  const leaves = leavesOf(DAY, ls, data);
  assert.deepEqual(
    leaves.map((l) => [Number(l.blockNumber), l.logIndex, l.index]),
    [
      [19, 9, 0],
      [20, 1, 1],
      [20, 5, 2],
    ],
  );
});

test("proofs rebuild the root; depth follows the count; an empty day is the zero root", () => {
  const leaves = leavesOf(DAY, [liq({ id: M_USDG, block: 1, logIndex: 0 }), liq({ id: M_USDG, block: 2, logIndex: 0 }), liq({ id: M_USDG, block: 3, logIndex: 0 })], data);
  const hs = leaves.map(leafHash);
  const root = rootOf(hs);
  for (let i = 0; i < hs.length; i++) assert.equal(rootFromProof(hs[i], i, proofFor(hs, i)), root);
  assert.equal(proofFor(hs, 0).length, depthFor(3));
  assert.equal(depthFor(1), 0);
  assert.equal(depthFor(4), 2);
  assert.equal(depthFor(5), 3);
  assert.notEqual(root, ZERO32);
  const back = leafFromJson(JSON.parse(JSON.stringify(leafToJson(leaves[1]))));
  assert.equal(leafHash(back), hs[1]);
});

test("the leaf hash and root match the forge fixtures the contract verifies", () => {
  // Same five leaves as scripts/make-fixtures.mts; the contract tests check ROOT and their proofs on chain.
  const sol = readFileSync(new URL("../../../contracts/test/Fixtures.sol", import.meta.url), "utf8");
  const want = /bytes32 constant ROOT = (0x[0-9a-f]{64});/.exec(sol)![1];
  const day = 20_437;
  const leaves: Leaf[] = Array.from({ length: 5 }, (_, i) => ({
    day,
    index: i,
    blockNumber: 100_000_000n + BigInt(Math.floor(i / 2)),
    timestamp: BigInt(day * 86_400 + 3600 + i),
    logIndex: 3 + i,
    txHash: keccak256(`0x${(i + 1).toString(16).padStart(2, "0")}`),
    marketId: "0x8b16891f0b4d1d7a8e1b5b3d5ffb0a5f5d5c0e7d6b0b3a2b1c0d9e8f7a6b5c4d",
    caller: "0x5e76996acbd304093a9c2f6f7f9b3d3de96dfd28",
    borrower: `0x${(0xb0b0 + i).toString(16).padStart(40, "0")}` as Hex,
    repaidAssets: 1_050_000_000n + BigInt(i),
    repaidShares: 1_049_000_000_000_000n + BigInt(i),
    seizedAssets: 3_200_000_000_000_000_000n + BigInt(i),
    badDebtAssets: i === 4 ? 12_000_000n : 0n,
    badDebtShares: i === 4 ? 11_900_000_000_000n : 0n,
    repaidUsd: 1_050_000_000n,
    seizedUsd: 1_100_400_000n,
    badDebtUsd: i === 4 ? 12_000_000n : 0n,
  }));
  assert.equal(rootOf(leaves.map(leafHash)).toLowerCase(), want.toLowerCase());
});

test("dates parse strictly", () => {
  assert.equal(parseDay("2026-12-01"), 20_788);
  assert.equal(dayLabel(20_788), "2026-12-01");
  assert.equal(parseDay("2026-02-30"), null);
  assert.equal(parseDay("2026-1-1"), null);
});

test("a token copying an official symbol is labelled a look-alike", async () => {
  const { tokenLabel } = await import("./model");
  const fake = "0x6724080500000000000000000000000000000001";
  assert.equal(tokenLabel(fake, { symbol: "USDG", decimals: 6, name: "", stock: false, feed: null }), "USDG look-alike 0x6724");
  assert.equal(tokenLabel(USDG, { symbol: "USDG", decimals: 6, name: "", stock: false, feed: FEED_USDG }), "USDG");
  assert.equal(tokenLabel(OTHER, { symbol: "NVDA", decimals: 18, name: "", stock: false, feed: null }, new Set(["NVDA"])), "NVDA look-alike 0x0000");
});

test("confusable and hidden-character symbols are flagged; identity stays the address", async () => {
  const { tokenLabel } = await import("./model");
  const fake = "0x7777000000000000000000000000000000000001";
  const stock = new Set(["TSLA"]);
  const tok = (symbol: string, isStock = false) => ({ symbol, decimals: 18, name: "", stock: isStock, feed: null });
  // Cyrillic А in TSLA
  const cyr = tokenLabel(fake, tok("TSLА"), stock);
  assert.match(cyr, /non-standard symbol/);
  assert.match(cyr, /look-alike 0x7777/);
  assert.ok(!/А/.test(cyr));
  // zero-width space inside
  const zw = tokenLabel(fake, tok("TS​LA"), stock);
  assert.match(zw, /non-standard symbol/);
  assert.match(zw, /look-alike/);
  // right-to-left override
  const rtl = tokenLabel(fake, tok("‮ALST"), stock);
  assert.match(rtl, /non-standard symbol/);
  assert.ok(!/‮/.test(rtl));
  // lower case copy
  assert.equal(tokenLabel(fake, tok("tsla"), stock), "tsla look-alike 0x7777");
  // Greek omicron in USDG-style copy of WETH
  assert.match(tokenLabel(fake, tok("WΕTH")), /look-alike/);
  // the genuine official stock token (flagged by address/code hash, not by symbol) is not flagged
  assert.equal(tokenLabel("0x00000000000000000000000000000000000057c0", tok("TSLA", true), stock), "TSLA");
});
