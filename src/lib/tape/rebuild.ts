/*
 * The browser's own rebuild, straight from the chain (this site's relay first, which forwards only bounded Liquidate log
 * queries and plain reads; then the chain's public RPC). Nothing here trusts the server's numbers: it reads the events, the
 * markets, the token decimals and the Chainlink rounds itself. The only input from the server is WHICH feed prices a token
 * (the feed's own description() is read back and shown, so a wrong mapping is visible).
 */
import { LIQUIDATE_TOPIC, MORPHO } from "@/config/chainfacts";
import { rpcBatchLoose, rpcCall } from "@/lib/client";
import { decodeLiquidate, decodeMarketParams, roundAt, word, type LiquidateLog } from "./chain";
import { dayStart, DAY_SECONDS, leafHash, rootOf, type Leaf } from "./leaf";
import { leavesOf, toRow, type Feed, type Market, type RawLiq, type Row, type TapeData, type Token } from "./model";

export const LOG_WINDOW = 500_000;
const hex = (n: number) => `0x${n.toString(16)}`;
const call = (to: string, data: string) => rpcCall<string>("eth_call", [{ to, data }, "latest"]);

export type FeedMap = Record<string, string | null>;
export type Step = (msg: string) => void;

export async function headBlock() {
  return Number(BigInt(await rpcCall<string>("eth_blockNumber", [])));
}

async function logs(from: number, to: number): Promise<LiquidateLog[]> {
  return rpcCall<LiquidateLog[]>("eth_getLogs", [{ address: MORPHO, topics: [LIQUIDATE_TOPIC], fromBlock: hex(from), toBlock: hex(to) }]);
}

/** Liquidate logs in [from, to], in windows the relay accepts. */
export async function logsIn(from: number, to: number, step?: Step): Promise<LiquidateLog[]> {
  const out: LiquidateLog[] = [];
  for (let a = from; a <= to; a += LOG_WINDOW) {
    const b = Math.min(to, a + LOG_WINDOW - 1);
    step?.(`Reading Liquidate events in blocks ${a.toLocaleString("en-US")} to ${b.toLocaleString("en-US")}`);
    out.push(...(await logs(a, b)));
  }
  return out;
}

/** The newest Liquidate log, scanning back from the head one window at a time (up to `maxWindows`). */
export async function latestLiquidation(step: Step, maxWindows = 60): Promise<{ log: LiquidateLog; head: number } | null> {
  const head = await headBlock();
  for (let k = 0; k < maxWindows; k++) {
    const to = head - k * LOG_WINDOW;
    const from = Math.max(0, to - LOG_WINDOW + 1);
    step(`Reading Liquidate events in blocks ${from.toLocaleString("en-US")} to ${to.toLocaleString("en-US")}`);
    const ls = await logs(from, to);
    if (ls.length) {
      const last = ls.sort((a, b) => parseInt(a.blockNumber, 16) - parseInt(b.blockNumber, 16) || parseInt(a.logIndex, 16) - parseInt(b.logIndex, 16)).at(-1)!;
      return { log: last, head };
    }
    if (from === 0) break;
  }
  return null;
}

async function blockTimes(blocks: number[]): Promise<Map<number, number>> {
  const uniq = [...new Set(blocks)];
  const out = new Map<number, number>();
  for (let i = 0; i < uniq.length; i += 20) {
    const part = uniq.slice(i, i + 20);
    const r = (await rpcBatchLoose(part.map((b) => ({ method: "eth_getBlockByNumber", params: [hex(b), false] })))) as ({ timestamp: string } | null)[];
    part.forEach((b, j) => {
      if (r[j]) out.set(b, Number(BigInt(r[j]!.timestamp)));
    });
  }
  for (const b of uniq) if (!out.has(b)) throw new Error(`Block ${b} could not be read.`);
  return out;
}

/** First block whose timestamp is >= ts (binary search over block headers). */
export async function blockAtOrAfter(ts: number, head: number): Promise<number> {
  let lo = 0;
  let hi = head;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const b = await rpcCall<{ timestamp: string }>("eth_getBlockByNumber", [hex(mid), false]);
    if (Number(BigInt(b.timestamp)) < ts) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Markets, tokens and feeds for a set of logs, read from the chain (feeds chosen by the server map, then checked). */
async function context(raws: Omit<RawLiq, "ts">[], feedMap: FeedMap, step: Step): Promise<Pick<TapeData, "markets" | "tokens" | "feeds">> {
  const ids = [...new Set(raws.map((r) => r.id))];
  step(`Reading ${ids.length} market${ids.length === 1 ? "" : "s"} from Morpho`);
  const mp = (await rpcBatchLoose(ids.map((id) => ({ method: "eth_call", params: [{ to: MORPHO, data: `0x2c3c9157${id.slice(2)}` }, "latest"] })))) as (string | null)[];
  const markets: Record<string, Market> = {};
  ids.forEach((id, i) => {
    if (mp[i]) markets[id] = { id, ...decodeMarketParams(mp[i]!), block: 0, tx: "" };
  });
  const toks = [...new Set(Object.values(markets).flatMap((m) => [m.loanToken, m.collateralToken]))];
  step(`Reading decimals of ${toks.length} tokens`);
  const r = (await rpcBatchLoose(toks.flatMap((t) => [{ method: "eth_call", params: [{ to: t, data: "0x313ce567" }, "latest"] }, { method: "eth_call", params: [{ to: t, data: "0x95d89b41" }, "latest"] }]))) as (string | null)[];
  const tokens: Record<string, Token> = {};
  toks.forEach((t, i) => {
    const dec = r[2 * i];
    let symbol = "?";
    try {
      const s = r[2 * i + 1];
      if (s && s.length >= 130) {
        const len = Number(BigInt(word(s, 1)));
        symbol = new TextDecoder().decode(Uint8Array.from((s.slice(130, 130 + len * 2).match(/../g) ?? []).map((h) => parseInt(h, 16))));
      }
    } catch {}
    tokens[t] = { symbol, decimals: dec ? Number(BigInt(word(dec, 0))) : 18, name: "", stock: false, feed: feedMap[t] ?? null };
  });
  const feedAddrs = [...new Set(Object.values(tokens).map((t) => t.feed).filter((f): f is string => !!f))];
  const fr = (await rpcBatchLoose(feedAddrs.map((f) => ({ method: "eth_call", params: [{ to: f, data: "0x313ce567" }, "latest"] })))) as (string | null)[];
  const feeds: Record<string, Feed> = {};
  feedAddrs.forEach((f, i) => {
    if (fr[i]) feeds[f] = { description: "", decimals: Number(BigInt(word(fr[i]!, 0))), phaseId: 0 };
  });
  return { markets, tokens, feeds };
}

async function priced(raws: Omit<RawLiq, "ts">[], times: Map<number, number>, ctx: Pick<TapeData, "markets" | "tokens">, step: Step): Promise<RawLiq[]> {
  const out: RawLiq[] = [];
  let n = 0;
  for (const l of raws) {
    n++;
    const ts = times.get(l.block)!;
    const m = ctx.markets[l.id];
    const cf = m ? ctx.tokens[m.collateralToken]?.feed : null;
    const lf = m ? ctx.tokens[m.loanToken]?.feed : null;
    if (cf || lf) step(`Finding the Chainlink rounds current at each liquidation (${n} of ${raws.length})`);
    out.push({ ...l, ts, prices: { coll: cf ? await roundAt(call, cf, ts).catch(() => null) : null, loan: lf ? await roundAt(call, lf, ts).catch(() => null) : null } });
  }
  return out;
}

/** One liquidation rebuilt end to end. */
export async function rebuildOne(log: LiquidateLog, feedMap: FeedMap, step: Step): Promise<Row | null> {
  const raw = decodeLiquidate(log);
  const times = await blockTimes([raw.block]);
  const ctx = await context([raw], feedMap, step);
  const [l] = await priced([raw], times, ctx, step);
  return toRow(l, ctx);
}

export type DayRebuild = { day: number; fromBlock: number; toBlock: number; leaves: Leaf[]; root: string; rows: Row[] };

/** A whole UTC day rebuilt: block range from block timestamps, every Liquidate log in it, leaves and the Merkle root. */
export async function rebuildDay(day: number, feedMap: FeedMap, step: Step): Promise<DayRebuild> {
  const head = await headBlock();
  step("Finding the first block of the day");
  const fromBlock = await blockAtOrAfter(dayStart(day), head);
  step("Finding the last block of the day");
  const toBlock = (await blockAtOrAfter(dayStart(day) + DAY_SECONDS, head)) - 1;
  const ls = await logsIn(fromBlock, toBlock, step);
  const raws = ls.map(decodeLiquidate);
  const times = await blockTimes(raws.map((r) => r.block));
  const ctx = await context(raws, feedMap, step);
  const full = await priced(raws, times, ctx, step);
  const leaves = leavesOf(day, full, ctx);
  step("Hashing the leaves into the root");
  const root = rootOf(leaves.map(leafHash));
  const rows = full.map((l) => toRow(l, ctx)).filter((r): r is Row => r !== null);
  return { day, fromBlock, toBlock, leaves, root, rows };
}
