/*
 * How close open Morpho Blue positions are to liquidation, as aggregates only. Pure functions (shared by the server and tests).
 *   debt     = borrowShares × (totalBorrowAssets + 1) / (totalBorrowShares + 10^6), rounded up (Morpho's virtual shares)
 *   capacity = collateral × oraclePrice / 10^36 × LLTV / 10^18
 *   usage    = debt / capacity; a position is liquidatable when usage > 1 (Morpho: debt > capacity).
 * Interest accrued since the market's last update is not added, so debt can be slightly understated.
 */
export const BUCKETS = [
  { key: "lt80", label: "under 80%", lo: 0, hi: 0.8 },
  { key: "80", label: "80–90%", lo: 0.8, hi: 0.9 },
  { key: "90", label: "90–95%", lo: 0.9, hi: 0.95 },
  { key: "95", label: "95–100%", lo: 0.95, hi: 1 },
  { key: "over", label: "over 100% (liquidatable)", lo: 1, hi: Infinity },
] as const;
export type BucketKey = (typeof BUCKETS)[number]["key"];

const VIRTUAL_SHARES = 1_000_000n;
const VIRTUAL_ASSETS = 1n;

export function debtOf(borrowShares: bigint, totalBorrowAssets: bigint, totalBorrowShares: bigint): bigint {
  const num = borrowShares * (totalBorrowAssets + VIRTUAL_ASSETS);
  const den = totalBorrowShares + VIRTUAL_SHARES;
  return (num + den - 1n) / den;
}

export function capacityOf(collateral: bigint, price: bigint, lltv: bigint): bigint {
  return (((collateral * price) / 10n ** 36n) * lltv) / 10n ** 18n;
}

/** debt / capacity as a number; Infinity when there is debt and no capacity; null without debt. */
export function usageOf(debt: bigint, capacity: bigint): number | null {
  if (debt === 0n) return null;
  if (capacity === 0n) return Infinity;
  return Number((debt * 1_000_000n) / capacity) / 1_000_000;
}

export function bucketOf(usage: number): BucketKey {
  for (const b of BUCKETS) if (usage >= b.lo && usage < b.hi) return b.key;
  return "over";
}
