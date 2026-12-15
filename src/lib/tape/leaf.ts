/*
 * Leaf encoding and the day tree, exactly as DebtrixLedger computes them on chain:
 *   leafHash = keccak256(keccak256(abi.encode(Leaf)))       (all 17 fields are static, so abi.encode = 17 words)
 *   tree     = leaves in index order, padded with zero hashes to a power of two, parent = keccak256(left ‖ right)
 *   empty day = root 0x00…00 with count 0.
 * Used by the site (day pages, rebuild in the browser), the publisher (keeper/publish.mjs) and the forge fixtures.
 */
import { encodeAbiParameters, keccak256, concat, type Hex } from "viem";

export type Leaf = {
  day: number;
  index: number;
  blockNumber: bigint;
  timestamp: bigint;
  logIndex: number;
  txHash: Hex;
  marketId: Hex;
  caller: Hex;
  borrower: Hex;
  repaidAssets: bigint;
  repaidShares: bigint;
  seizedAssets: bigint;
  badDebtAssets: bigint;
  badDebtShares: bigint;
  repaidUsd: bigint;
  seizedUsd: bigint;
  badDebtUsd: bigint;
};

export const LEAF_TYPES = [
  { name: "day", type: "uint32" },
  { name: "index", type: "uint32" },
  { name: "blockNumber", type: "uint64" },
  { name: "timestamp", type: "uint64" },
  { name: "logIndex", type: "uint32" },
  { name: "txHash", type: "bytes32" },
  { name: "marketId", type: "bytes32" },
  { name: "caller", type: "address" },
  { name: "borrower", type: "address" },
  { name: "repaidAssets", type: "uint256" },
  { name: "repaidShares", type: "uint256" },
  { name: "seizedAssets", type: "uint256" },
  { name: "badDebtAssets", type: "uint256" },
  { name: "badDebtShares", type: "uint256" },
  { name: "repaidUsd", type: "uint80" },
  { name: "seizedUsd", type: "uint80" },
  { name: "badDebtUsd", type: "uint80" },
] as const;

export const ZERO32 = ("0x" + "00".repeat(32)) as Hex;
export const DAY_SECONDS = 86_400;
const UINT80_MAX = (1n << 80n) - 1n;

export function encodeLeaf(l: Leaf): Hex {
  return encodeAbiParameters(LEAF_TYPES, [
    l.day,
    l.index,
    l.blockNumber,
    l.timestamp,
    l.logIndex,
    l.txHash,
    l.marketId,
    l.caller,
    l.borrower,
    l.repaidAssets,
    l.repaidShares,
    l.seizedAssets,
    l.badDebtAssets,
    l.badDebtShares,
    l.repaidUsd,
    l.seizedUsd,
    l.badDebtUsd,
  ]);
}

export function leafHash(l: Leaf): Hex {
  return keccak256(keccak256(encodeLeaf(l)));
}

export function pair(a: Hex, b: Hex): Hex {
  return keccak256(concat([a, b]));
}

export function depthFor(count: number): number {
  let d = 0;
  while (1 << d < count) d++;
  return d;
}

/** All levels of the padded tree, level 0 = leaf hashes. */
export function levels(hashes: Hex[]): Hex[][] {
  if (hashes.length === 0) return [[ZERO32]];
  const width = 1 << depthFor(hashes.length);
  let level: Hex[] = [...hashes, ...Array<Hex>(width - hashes.length).fill(ZERO32)];
  const out = [level];
  while (level.length > 1) {
    const next: Hex[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(pair(level[i], level[i + 1]));
    out.push(next);
    level = next;
  }
  return out;
}

export function rootOf(hashes: Hex[]): Hex {
  if (hashes.length === 0) return ZERO32;
  const lv = levels(hashes);
  return lv[lv.length - 1][0];
}

export function proofFor(hashes: Hex[], index: number): Hex[] {
  const lv = levels(hashes);
  const proof: Hex[] = [];
  let i = index;
  for (let k = 0; k < lv.length - 1; k++) {
    proof.push(lv[k][i ^ 1]);
    i >>= 1;
  }
  return proof;
}

export function rootFromProof(node: Hex, index: number, proof: Hex[]): Hex {
  let n = node;
  for (let k = 0; k < proof.length; k++) n = (index >> k) & 1 ? pair(proof[k], n) : pair(n, proof[k]);
  return n;
}

/** amount (token units) × Chainlink answer → USD with 6 decimals, floored, capped to uint80. */
export function usd6(amount: bigint, tokenDecimals: number, answer: bigint | null, feedDecimals: number): bigint {
  if (answer === null || answer <= 0n) return 0n;
  const v = (amount * answer * 1_000_000n) / (10n ** BigInt(tokenDecimals) * 10n ** BigInt(feedDecimals));
  return v > UINT80_MAX ? UINT80_MAX : v;
}

export type DayTotals = {
  count: number;
  badDebtCount: number;
  firstBlock: bigint;
  lastBlock: bigint;
  repaidUsd: bigint;
  seizedUsd: bigint;
  badDebtUsd: bigint;
};

export function totalsOf(leaves: Leaf[]): DayTotals {
  const t: DayTotals = { count: leaves.length, badDebtCount: 0, firstBlock: 0n, lastBlock: 0n, repaidUsd: 0n, seizedUsd: 0n, badDebtUsd: 0n };
  for (const l of leaves) {
    if (l.badDebtShares > 0n) t.badDebtCount++;
    t.repaidUsd += l.repaidUsd;
    t.seizedUsd += l.seizedUsd;
    t.badDebtUsd += l.badDebtUsd;
  }
  if (leaves.length) {
    t.firstBlock = leaves[0].blockNumber;
    t.lastBlock = leaves[leaves.length - 1].blockNumber;
  }
  return t;
}

export const dayOf = (timestamp: number | bigint) => Math.floor(Number(timestamp) / DAY_SECONDS);
export const dayStart = (day: number) => day * DAY_SECONDS;
export const dayLabel = (day: number) => new Date(day * DAY_SECONDS * 1000).toISOString().slice(0, 10);

/** "2026-12-01" -> day number, or null when it is not a valid UTC date. */
export function parseDay(s: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const t = Date.parse(`${s}T00:00:00Z`);
  if (!Number.isFinite(t) || dayLabel(t / 1000 / DAY_SECONDS) !== s) return null;
  return t / 1000 / DAY_SECONDS;
}

export type LeafJson = { [K in keyof Leaf]: Leaf[K] extends bigint ? string : Leaf[K] };

export function leafToJson(l: Leaf): LeafJson {
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(l)) o[k] = typeof v === "bigint" ? v.toString() : v;
  return o as LeafJson;
}

const BIG = new Set(["blockNumber", "timestamp", "repaidAssets", "repaidShares", "seizedAssets", "badDebtAssets", "badDebtShares", "repaidUsd", "seizedUsd", "badDebtUsd"]);
export function leafFromJson(j: LeafJson): Leaf {
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(j)) o[k] = BIG.has(k) ? BigInt(v as string) : v;
  return o as Leaf;
}
