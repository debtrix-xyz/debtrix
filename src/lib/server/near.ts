import "server-only";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { BORROW_TOPIC, LOG_SPAN, MORPHO } from "@/config/chainfacts";
import { ethCall, rpc } from "@/lib/feeds/rpc";
import { multicallExec } from "@/lib/multicall";
import { scanBack, type Reader } from "@/lib/logscan";
import { BUCKETS, bucketOf, capacityOf, debtOf, usageOf, type BucketKey } from "@/lib/near";
import { getTape } from "@/lib/server/tape";
import { stockSymbolsOf, tokenLabel } from "@/lib/tape/model";

/*
 * Open borrow positions on Morpho Blue and how close they are to liquidation, as AGGREGATES ONLY (counts and debt per bucket,
 * and per market). No borrower address leaves this module. Pairs come from src/data/borrowers.json (scripts/index-near.mjs)
 * plus Borrow events after its head; every position, market and oracle price is read live. Cached FRESH_SEC.
 */
type Snap = { head: number; generatedAt: string; pairs: [string, string][]; markets: Record<string, { loanToken: string; collateralToken: string; oracle: string; lltv: string }> };
export type NearMarket = { id: string; collateral: string; loan: string; lltv: number; open: number; near: number; over: number; page: boolean; debtUsd: number };
export type Near = {
  ok: boolean;
  readAt: number;
  open: number;
  noPrice: number;
  buckets: { key: BucketKey; label: string; count: number; debtUsd: number; unpricedCount: number }[];
  markets: NearMarket[];
  snapshotHead: number | null;
  error: string | null;
};

const FRESH_SEC = 600;
let cache: Near | null = null;
let flight: Promise<Near> | null = null;
let extraPairs: { toBlock: number; pairs: Set<string> } | null = null;

function loadSnap(): Snap | null {
  const p = path.join(process.cwd(), "src/data/borrowers.json");
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf8")) as Snap;
  } catch {
    return null;
  }
}

type Log = { topics: string[] };
const reader: Reader<Log> = async (from, to) => {
  try {
    return { ok: true, logs: await rpc<Log[]>("eth_getLogs", [{ address: MORPHO, topics: [BORROW_TOPIC], fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}` }]) };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    return { ok: false, error: /too many|limit|exceed/i.test(msg) ? { kind: "too-large" } : { kind: "failed", message: "read failed" } };
  }
};

const word = (hex: string, i: number) => BigInt(`0x${hex.slice(2 + 64 * i, 66 + 64 * i)}`);

async function compute(): Promise<Near> {
  const now = Math.floor(Date.now() / 1000);
  const empty: Near = { ok: false, readAt: now, open: 0, noPrice: 0, buckets: BUCKETS.map((b) => ({ key: b.key, label: b.label, count: 0, debtUsd: 0, unpricedCount: 0 })), markets: [], snapshotHead: null, error: null };
  const snap = loadSnap();
  if (!snap) return { ...empty, error: "The borrower index has not been built yet (scripts/index-near.mjs)." };
  empty.snapshotHead = snap.head;
  try {
    const head = parseInt(await rpc<string>("eth_blockNumber", []), 16);
    extraPairs ??= { toBlock: snap.head, pairs: new Set() };
    if (head > extraPairs.toBlock) {
      const scan = await scanBack(reader, extraPairs.toBlock + 1, head, { maxCalls: 4, span: LOG_SPAN, retryDelayMs: 800 });
      for (const l of scan.logs) extraPairs.pairs.add(`${l.topics[1].toLowerCase()}|0x${l.topics[3].slice(26).toLowerCase()}`);
      if (!scan.gaps.length) extraPairs.toBlock = head;
    }
    const keys = new Set(snap.pairs.map(([a, b]) => `${a.toLowerCase()}|${b.toLowerCase()}`));
    for (const k of extraPairs.pairs) keys.add(k);
    const pairs = [...keys].map((k) => k.split("|") as [string, string]);
    const markets = { ...snap.markets };
    const unknown = [...new Set(pairs.map(([id]) => id))].filter((id) => !markets[id]);
    const exec = multicallExec(ethCall, 120);
    if (unknown.length) {
      const r = await exec(unknown.map((id) => ({ to: MORPHO, data: `0x2c3c9157${id.slice(2)}` })));
      unknown.forEach((id, i) => {
        const h = r[i];
        if (h) markets[id] = { loanToken: `0x${h.slice(26, 66)}`, collateralToken: `0x${h.slice(90, 130)}`, oracle: `0x${h.slice(154, 194)}`, lltv: word(h, 4).toString() };
      });
    }
    const ids = [...new Set(pairs.map(([id]) => id))].filter((id) => markets[id]);
    const oracles = [...new Set(ids.map((id) => markets[id].oracle))];
    const [posR, mktR, priceR] = await Promise.all([
      exec(pairs.map(([id, who]) => ({ to: MORPHO, data: `0x93c52062${id.slice(2)}${who.slice(2).padStart(64, "0")}` }))),
      exec(ids.map((id) => ({ to: MORPHO, data: `0x5c60e39a${id.slice(2)}` }))),
      exec(oracles.map((o) => ({ to: o, data: "0xa035b1fe" }))),
    ]);
    const mkt = new Map(ids.map((id, i) => [id, mktR[i]]));
    const price = new Map(oracles.map((o, i) => [o, priceR[i] ? word(priceR[i]!, 0) : null]));
    const tape = await getTape();
    const feedUsd = await loanUsd([...new Set(ids.map((id) => markets[id].loanToken))], tape.data.tokens, exec);
    const out: Near = { ...empty, ok: true, buckets: empty.buckets.map((b) => ({ ...b })) };
    const perMarket = new Map<string, NearMarket>();
    pairs.forEach(([id, ], i) => {
      const p = posR[i];
      const m = markets[id];
      const s = mkt.get(id);
      if (!p || !m || !s) return;
      const borrowShares = word(p, 1);
      if (borrowShares === 0n) return;
      const collateral = word(p, 2);
      const debt = debtOf(borrowShares, word(s, 2), word(s, 3));
      const px = price.get(m.oracle);
      out.open++;
      if (px === null || px === undefined) {
        out.noPrice++;
        return;
      }
      const usage = usageOf(debt, capacityOf(collateral, px, BigInt(m.lltv)));
      if (usage === null) return;
      const key = bucketOf(usage);
      const b = out.buckets.find((x) => x.key === key)!;
      b.count++;
      const lt = tape.data.tokens[m.loanToken];
      const usd = feedUsd.get(m.loanToken);
      if (usd !== undefined && lt?.decimals != null) b.debtUsd += (Number(debt) / 10 ** lt.decimals) * usd;
      else b.unpricedCount++;
      const nm = perMarket.get(id) ?? {
        id,
        collateral: tokenLabel(m.collateralToken, tape.data.tokens[m.collateralToken], stockSymbolsOf(tape.data.tokens)),
        loan: tokenLabel(m.loanToken, lt, stockSymbolsOf(tape.data.tokens)),
        lltv: Number(BigInt(m.lltv)) / 1e18,
        open: 0,
        near: 0,
        over: 0,
        page: Boolean(tape.data.markets[id]),
        debtUsd: 0,
      };
      nm.open++;
      if (usd !== undefined && lt?.decimals != null) nm.debtUsd += (Number(debt) / 10 ** lt.decimals) * usd;
      if (key === "95" || key === "90") nm.near++;
      if (key === "over") nm.over++;
      perMarket.set(id, nm);
    });
    out.markets = [...perMarket.values()].sort((a, b) => b.over + b.near - (a.over + a.near) || b.open - a.open).slice(0, 12);
    return out;
  } catch {
    return { ...(cache ?? empty), error: "The positions could not be read from the chain just now; showing the last read if there was one." };
  }
}

/** USD per loan-token unit from its Chainlink feed (latestRoundData), where the tape knows one. */
async function loanUsd(tokens: string[], known: Record<string, { feed: string | null }>, exec: ReturnType<typeof multicallExec>) {
  const withFeed = tokens.filter((t) => known[t]?.feed);
  const r = await exec(withFeed.map((t) => ({ to: known[t].feed!, data: "0xfeaf968c" })));
  const dec = await exec(withFeed.map((t) => ({ to: known[t].feed!, data: "0x313ce567" })));
  const m = new Map<string, number>();
  withFeed.forEach((t, i) => {
    if (r[i] && dec[i]) m.set(t, Number(BigInt.asIntN(256, word(r[i]!, 1))) / 10 ** Number(word(dec[i]!, 0)));
  });
  return m;
}

export async function getNear(): Promise<Near> {
  const now = Date.now() / 1000;
  if (cache && now - cache.readAt < FRESH_SEC) return cache;
  flight ??= compute()
    .then((n) => (cache = n))
    .finally(() => {
      flight = null;
    });
  return cache ?? flight;
}
