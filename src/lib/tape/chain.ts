/*
 * Chain reads shared by the server and the browser: decoding a Liquidate log, and finding the Chainlink round that was current
 * at a timestamp without archive state (phase-aware binary search over getRoundData). `call` is any eth_call function.
 */
import { decodeAbiParameters, type Hex } from "viem";
import type { PriceRound, RawLiq } from "./model";

export type LiquidateLog = { blockNumber: string; logIndex: string; transactionHash: string; topics: string[]; data: string };
export type EthCall = (to: string, data: string) => Promise<string>;

export function decodeLiquidate(l: LiquidateLog): Omit<RawLiq, "ts"> {
  const U = { type: "uint256" } as const;
  const [repaidAssets, repaidShares, seizedAssets, badDebtAssets, badDebtShares] = decodeAbiParameters([U, U, U, U, U], l.data as Hex);
  return {
    block: parseInt(l.blockNumber, 16),
    logIndex: parseInt(l.logIndex, 16),
    tx: l.transactionHash.toLowerCase(),
    id: l.topics[1].toLowerCase(),
    caller: `0x${l.topics[2].slice(26)}`.toLowerCase(),
    borrower: `0x${l.topics[3].slice(26)}`.toLowerCase(),
    repaidAssets: repaidAssets.toString(),
    repaidShares: repaidShares.toString(),
    seizedAssets: seizedAssets.toString(),
    badDebtAssets: badDebtAssets.toString(),
    badDebtShares: badDebtShares.toString(),
  };
}

export const word = (hex: string, i: number) => `0x${hex.slice(2 + 64 * i, 66 + 64 * i)}`;

/** Market parameters from Morpho's idToMarketParams(id). */
export function decodeMarketParams(r: string) {
  return {
    loanToken: `0x${r.slice(26, 66)}`.toLowerCase(),
    collateralToken: `0x${r.slice(90, 130)}`.toLowerCase(),
    oracle: `0x${r.slice(154, 194)}`.toLowerCase(),
    irm: `0x${r.slice(218, 258)}`.toLowerCase(),
    lltv: BigInt(word(r, 4)).toString(),
  };
}

/** The feed round that was current at `ts` (the latest round when it is not newer than ts; else a search in its phase). */
export async function roundAt(call: EthCall, feed: string, ts: number): Promise<PriceRound | null> {
  const latest = await call(feed, "0xfeaf968c");
  const rid = BigInt(word(latest, 0));
  const upd = Number(BigInt(word(latest, 3)));
  if (upd <= ts) return { feed, roundId: rid.toString(), answer: BigInt.asIntN(256, BigInt(word(latest, 1))).toString(), updatedAt: upd };
  const phase = rid >> 64n;
  let lo = 1n;
  let hi = rid & 0xffffffffffffffffn;
  let best: PriceRound | null = null;
  for (let k = 0; k < 64 && lo <= hi; k++) {
    const mid = (lo + hi) / 2n;
    const id = (phase << 64n) | mid;
    const r = await call(feed, `0x9a6fc8f5${id.toString(16).padStart(64, "0")}`).catch(() => null);
    const u = r ? Number(BigInt(word(r, 3))) : 0;
    if (r && u > 0 && u <= ts) {
      best = { feed, roundId: id.toString(), answer: BigInt.asIntN(256, BigInt(word(r, 1))).toString(), updatedAt: u };
      lo = mid + 1n;
    } else hi = mid - 1n;
  }
  return best;
}
