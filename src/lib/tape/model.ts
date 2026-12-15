/*
 * The tape model: raw Liquidate events + market parameters + token facts + Chainlink rounds → rows the pages show, and the
 * leaves the daily ledger commits to. Pure functions only (shared by the server, the publisher and the tests).
 */
import type { Hex } from "viem";
import { HIDDEN_SYMBOLS, USDG, WETH } from "@/config/chainfacts";
import { type Leaf, usd6, dayOf } from "./leaf";

export type RawLiq = {
  block: number;
  logIndex: number;
  tx: string;
  id: string;
  caller: string;
  borrower: string;
  repaidAssets: string;
  repaidShares: string;
  seizedAssets: string;
  badDebtAssets: string;
  badDebtShares: string;
  ts: number;
  prices?: { coll?: PriceRound | null; loan?: PriceRound | null };
};
export type PriceRound = { feed: string; roundId: string; answer: string; updatedAt: number };
export type Market = { id: string; loanToken: string; collateralToken: string; oracle: string; irm: string; lltv: string; block: number; tx: string };
export type Token = { symbol: string; decimals: number | null; name: string; stock: boolean; feed: string | null };
export type Feed = { description: string; decimals: number; phaseId: number };
export type TapeData = {
  head: number;
  generatedAt: string;
  allMarkets: number;
  firstMarketBlock: number;
  markets: Record<string, Market>;
  tokens: Record<string, Token>;
  feeds: Record<string, Feed>;
  liquidations: RawLiq[];
};

export type CollClass = "stock" | "eth" | "other";

export type Row = {
  key: string; // tx:logIndex
  block: number;
  logIndex: number;
  ts: number;
  day: number;
  tx: string;
  marketId: string;
  caller: string;
  borrower: string;
  collateral: { address: string; label: string; cls: CollClass; decimals: number };
  loan: { address: string; label: string; official: boolean; decimals: number };
  lltv: number;
  /** Protocol incentive implied by the market's LLTV: min(1.15, 1 / (1 − 0.3 × (1 − LLTV))) − 1. */
  incentive: number;
  seized: number;
  repaid: number;
  badDebt: number;
  hasBadDebt: boolean;
  seizedUsd: number | null;
  repaidUsd: number | null;
  badDebtUsd: number | null;
  /** seizedUsd / repaidUsd − 1, measured against the published feeds; null when either side has no feed. */
  discount: number | null;
  collPrice: { usd: number; age: number; feed: string; roundId: string } | null;
  loanPrice: { usd: number; age: number; feed: string; roundId: string } | null;
  raw: RawLiq;
};

const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** Symbols of the chain's official tokens; another address using one of them is labelled a look-alike. Identity is the address. */
const OFFICIAL: Record<string, string> = { USDG, WETH };

/** Common Cyrillic and Greek letters that look like Latin ones (upper and lower case), mapped to the Latin letter. */
const HOMOGLYPHS: Record<string, string> = {
  А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", У: "Y", Х: "X", І: "I", Ј: "J", Ѕ: "S", Ԛ: "Q", Ԝ: "W",
  а: "a", в: "b", е: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x", і: "i", ј: "j", ѕ: "s", ԛ: "q", ԝ: "w",
  Α: "A", Β: "B", Ε: "E", Ζ: "Z", Η: "H", Ι: "I", Κ: "K", Μ: "M", Ν: "N", Ο: "O", Ρ: "P", Τ: "T", Υ: "Y", Χ: "X",
  α: "a", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x", ι: "i", κ: "k", ν: "v",
};

/** NFKC, with format (zero-width, bidi override) and control characters removed. */
export function cleanText(raw: string): string {
  return raw.normalize("NFKC").replace(/[\p{Cf}\p{Cc}]/gu, "");
}

/** The comparison form of a symbol: cleaned, homoglyphs mapped to Latin, upper case. */
export function symbolSkeleton(raw: string): string {
  return [...cleanText(raw)].map((c) => HOMOGLYPHS[c] ?? c).join("").trim().toUpperCase();
}

/** Any on-chain string made safe to show: printable ASCII kept, everything else written as \u{hex}; truncated. */
export function escapeText(raw: string, max = 24): string {
  const out = [...raw].map((c) => (/^[\x20-\x7e]$/.test(c) ? c : `\\u{${c.codePointAt(0)!.toString(16)}}`)).join("");
  return out.length > max ? `${out.slice(0, max - 1)}…` : out;
}

const STANDARD = /^[A-Za-z0-9.\-]{1,16}$/;

export function tokenLabel(address: string, t: Token | undefined, stockSymbols?: ReadonlySet<string>): string {
  if (!t || !t.symbol || t.symbol === "?") return shortAddr(address);
  const raw = t.symbol;
  const skel = symbolSkeleton(raw);
  if (HIDDEN_SYMBOLS.has(skel)) return shortAddr(address);
  const standard = STANDARD.test(raw);
  const base = standard ? (raw.length > 14 ? `${raw.slice(0, 13)}…` : raw) : `${escapeText(raw, 16)} (non-standard symbol)`;
  const official = OFFICIAL[skel];
  const copiesStock = !t.stock && stockSymbols?.has(skel);
  if ((official && official !== address.toLowerCase()) || copiesStock) return `${base} look-alike ${address.slice(0, 6)}`;
  return base;
}

const stockCache = new WeakMap<object, Set<string>>();
/** Upper-case symbols of the official stock tokens in a token table (cached per table). */
export function stockSymbolsOf(tokens: Record<string, Token>): Set<string> {
  let s = stockCache.get(tokens);
  if (!s) {
    s = new Set(Object.values(tokens).filter((t) => t.stock && t.symbol).map((t) => symbolSkeleton(t.symbol)));
    stockCache.set(tokens, s);
  }
  return s;
}

export function classOf(address: string, t: Token | undefined): CollClass {
  if (t?.stock) return "stock";
  if (address.toLowerCase() === WETH) return "eth";
  return "other";
}

export function incentiveFor(lltv: number): number {
  return Math.min(1.15, 1 / (1 - 0.3 * (1 - lltv))) - 1;
}

const toNum = (v: string | bigint, dec: number) => {
  const b = BigInt(v);
  const s = 10n ** BigInt(dec);
  return Number(b / s) + Number(b % s) / Number(s);
};

function priceOf(p: PriceRound | null | undefined, feeds: Record<string, Feed>, ts: number) {
  if (!p) return null;
  const f = feeds[p.feed];
  if (!f) return null;
  return { usd: Number(BigInt(p.answer)) / 10 ** f.decimals, age: Math.max(0, ts - p.updatedAt), feed: p.feed, roundId: p.roundId };
}

export function toRow(l: RawLiq, d: Pick<TapeData, "markets" | "tokens" | "feeds">): Row | null {
  const m = d.markets[l.id];
  if (!m) return null;
  const ct = d.tokens[m.collateralToken];
  const lt = d.tokens[m.loanToken];
  const cdec = ct?.decimals ?? 18;
  const ldec = lt?.decimals ?? 18;
  const lltv = Number(BigInt(m.lltv)) / 1e18;
  const seized = toNum(l.seizedAssets, cdec);
  const repaid = toNum(l.repaidAssets, ldec);
  const badDebt = toNum(l.badDebtAssets, ldec);
  const collPrice = priceOf(l.prices?.coll, d.feeds, l.ts);
  const loanPrice = priceOf(l.prices?.loan, d.feeds, l.ts);
  const seizedUsd = collPrice ? seized * collPrice.usd : null;
  const repaidUsd = loanPrice ? repaid * loanPrice.usd : null;
  const badDebtUsd = loanPrice ? badDebt * loanPrice.usd : null;
  return {
    key: `${l.tx}:${l.logIndex}`,
    block: l.block,
    logIndex: l.logIndex,
    ts: l.ts,
    day: dayOf(l.ts),
    tx: l.tx,
    marketId: l.id,
    caller: l.caller,
    borrower: l.borrower,
    collateral: { address: m.collateralToken, label: tokenLabel(m.collateralToken, ct, stockSymbolsOf(d.tokens)), cls: classOf(m.collateralToken, ct), decimals: cdec },
    loan: { address: m.loanToken, label: tokenLabel(m.loanToken, lt, stockSymbolsOf(d.tokens)), official: m.loanToken === USDG || m.loanToken === WETH || Boolean(lt?.stock), decimals: ldec },
    lltv,
    incentive: incentiveFor(lltv),
    seized,
    repaid,
    badDebt,
    hasBadDebt: BigInt(l.badDebtShares) > 0n,
    seizedUsd,
    repaidUsd,
    badDebtUsd,
    discount: seizedUsd !== null && repaidUsd && repaidUsd > 0 ? seizedUsd / repaidUsd - 1 : null,
    collPrice,
    loanPrice,
    raw: l,
  };
}

/** Leaves of one UTC day, ordered by (block, logIndex), with USD figures in 6 decimals (0 where no feed exists). */
export function leavesOf(day: number, raws: RawLiq[], d: Pick<TapeData, "markets" | "tokens" | "feeds">): Leaf[] {
  const own = raws.filter((l) => dayOf(l.ts) === day).sort((a, b) => a.block - b.block || a.logIndex - b.logIndex);
  return own.map((l, index) => {
    const m = d.markets[l.id];
    const ct = m ? d.tokens[m.collateralToken] : undefined;
    const lt = m ? d.tokens[m.loanToken] : undefined;
    const cp = l.prices?.coll;
    const lp = l.prices?.loan;
    const cf = cp ? d.feeds[cp.feed] : undefined;
    const lf = lp ? d.feeds[lp.feed] : undefined;
    const lpAns = lp && lf ? BigInt(lp.answer) : null;
    return {
      day,
      index,
      blockNumber: BigInt(l.block),
      timestamp: BigInt(l.ts),
      logIndex: l.logIndex,
      txHash: l.tx as Hex,
      marketId: l.id as Hex,
      caller: l.caller as Hex,
      borrower: l.borrower as Hex,
      repaidAssets: BigInt(l.repaidAssets),
      repaidShares: BigInt(l.repaidShares),
      seizedAssets: BigInt(l.seizedAssets),
      badDebtAssets: BigInt(l.badDebtAssets),
      badDebtShares: BigInt(l.badDebtShares),
      repaidUsd: usd6(BigInt(l.repaidAssets), lt?.decimals ?? 18, lpAns, lf?.decimals ?? 8),
      seizedUsd: usd6(BigInt(l.seizedAssets), ct?.decimals ?? 18, cp && cf ? BigInt(cp.answer) : null, cf?.decimals ?? 8),
      badDebtUsd: usd6(BigInt(l.badDebtAssets), lt?.decimals ?? 18, lpAns, lf?.decimals ?? 8),
    };
  });
}

export type Stats = {
  count: number;
  stockCount: number;
  badDebtCount: number;
  pricedCount: number;
  seizedUsd: number;
  repaidUsd: number;
  badDebtUsd: number;
  markets: number;
  firstTs: number | null;
  lastTs: number | null;
};

export function statsOf(rows: Row[]): Stats {
  const s: Stats = { count: rows.length, stockCount: 0, badDebtCount: 0, pricedCount: 0, seizedUsd: 0, repaidUsd: 0, badDebtUsd: 0, markets: 0, firstTs: null, lastTs: null };
  const ms = new Set<string>();
  for (const r of rows) {
    ms.add(r.marketId);
    if (r.collateral.cls === "stock") s.stockCount++;
    if (r.hasBadDebt) s.badDebtCount++;
    if (r.seizedUsd !== null) {
      s.pricedCount++;
      s.seizedUsd += r.seizedUsd;
    }
    if (r.repaidUsd !== null) s.repaidUsd += r.repaidUsd;
    if (r.badDebtUsd !== null) s.badDebtUsd += r.badDebtUsd;
    s.firstTs = s.firstTs === null ? r.ts : Math.min(s.firstTs, r.ts);
    s.lastTs = s.lastTs === null ? r.ts : Math.max(s.lastTs, r.ts);
  }
  s.markets = ms.size;
  return s;
}

export type DaySummary = { day: number; count: number; badDebtCount: number; seizedUsd: number; stockCount: number };

export function daysOf(rows: Row[]): DaySummary[] {
  const m = new Map<number, DaySummary>();
  for (const r of rows) {
    const d = m.get(r.day) ?? { day: r.day, count: 0, badDebtCount: 0, seizedUsd: 0, stockCount: 0 };
    d.count++;
    if (r.hasBadDebt) d.badDebtCount++;
    if (r.seizedUsd !== null) d.seizedUsd += r.seizedUsd;
    if (r.collateral.cls === "stock") d.stockCount++;
    m.set(r.day, d);
  }
  return [...m.values()].sort((a, b) => b.day - a.day);
}
