import "server-only";
import { decodeAbiParameters, type Hex } from "viem";
import { decodeLiquidate, roundAt as sharedRoundAt } from "@/lib/tape/chain";
import snapshot from "@/data/tape.json";
import { LIQUIDATE_TOPIC, MORPHO, USDG, USDG_USD_FEED, WETH, ETH_USD_FEED, LOG_SPAN } from "@/config/chainfacts";
import { rpc, rpcBatch, ethCall } from "@/lib/feeds/rpc";
import { multicallExec } from "@/lib/multicall";
import { scanBack, type Reader } from "@/lib/logscan";
import { toRow, statsOf, daysOf, type TapeData, type RawLiq, type Row, type Market, type Token } from "@/lib/tape/model";

/*
 * The tape on the server: the backfill snapshot (src/data/tape.json, built by scripts/index-tape.mjs from the chain) plus every
 * Liquidate event since its head, read live from Morpho with getLogs. New events get their block time, and the Chainlink round
 * current at that time for each priced side. Kept in memory for FRESH_SEC, one refresh at a time.
 */
const BASE = snapshot as unknown as TapeData;
const FRESH_SEC = 45;

export type Tape = {
  data: TapeData;
  rows: Row[];
  head: number;
  readAt: number;
  /** Blocks after the snapshot that could not be read on this refresh (the page says so). */
  unread: [number, number][];
  liveError: string | null;
};

let cache: Tape | null = null;
let flight: Promise<Tape> | null = null;
let extra: { toBlock: number; liqs: RawLiq[]; markets: Record<string, Market>; tokens: Record<string, Token> } = {
  toBlock: BASE.head,
  liqs: [],
  markets: {},
  tokens: {},
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Log = { blockNumber: string; logIndex: string; transactionHash: string; topics: string[]; data: string };

const reader: Reader<Log> = async (from, to) => {
  try {
    const logs = await rpc<Log[]>("eth_getLogs", [{ address: MORPHO, topics: [LIQUIDATE_TOPIC], fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}` }]);
    return { ok: true, logs };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "failed";
    return { ok: false, error: /too many|limit|exceed/i.test(msg) ? { kind: "too-large" } : { kind: "failed", message: "read failed" } };
  }
};

const decodeLiq = (l: Log) => decodeLiquidate(l);

const word = (hex: string, i: number) => `0x${hex.slice(2 + 64 * i, 66 + 64 * i)}`;

/** Market parameters and token facts for a market the snapshot does not know (created after it). */
async function learnMarket(id: string, tokens: Record<string, Token>): Promise<Market | null> {
  try {
    const r = await ethCall(MORPHO, `0x2c3c9157${id.slice(2)}`);
    const m: Market = {
      id,
      loanToken: `0x${r.slice(26, 66)}`.toLowerCase(),
      collateralToken: `0x${r.slice(90, 130)}`.toLowerCase(),
      oracle: `0x${r.slice(154, 194)}`.toLowerCase(),
      irm: `0x${r.slice(218, 258)}`.toLowerCase(),
      lltv: BigInt(word(r, 4)).toString(),
      block: 0,
      tx: "",
    };
    const exec = multicallExec(ethCall);
    for (const a of [m.loanToken, m.collateralToken]) {
      if (tokens[a] || BASE.tokens[a]) continue;
      const [sym, dec] = await exec([
        { to: a, data: "0x95d89b41" },
        { to: a, data: "0x313ce567" },
      ]);
      let symbol = "?";
      try {
        symbol = sym ? (decodeAbiParameters([{ type: "string" }], sym as Hex)[0] as string) : "?";
      } catch {}
      // A token the snapshot does not know is never treated as an official stock token or given a feed here: the next
      // snapshot run (scripts/index-tape.mjs) checks it properly.
      const feed = a === USDG ? USDG_USD_FEED : a === WETH ? ETH_USD_FEED : null;
      tokens[a] = { symbol, decimals: dec ? Number(BigInt(dec.slice(0, 66))) : 18, name: "", stock: false, feed };
    }
    return m;
  } catch {
    return null;
  }
}

const roundAt = (feed: string, ts: number) => sharedRoundAt(ethCall, feed, ts);

async function refresh(): Promise<Tape> {
  let liveError: string | null = null;
  let unread: [number, number][] = [];
  let head = extra.toBlock;
  try {
    head = parseInt(await rpc<string>("eth_blockNumber", []), 16);
    if (head > extra.toBlock) {
      const scan = await scanBack(reader, extra.toBlock + 1, head, { maxCalls: 6, span: LOG_SPAN, retryDelayMs: 800 });
      unread = scan.gaps;
      const newest = scan.gaps.length ? Math.min(...scan.gaps.map((g) => g[0])) - 1 : head;
      const fresh = scan.logs.map(decodeLiq).filter((l) => l.block <= newest);
      if (fresh.length) {
        const blocks = [...new Set(fresh.map((l) => l.block))];
        const bs = await rpcBatch<{ timestamp: string }>(blocks.map((b) => ({ method: "eth_getBlockByNumber", params: [`0x${b.toString(16)}`, false] })));
        const ts = new Map(blocks.map((b, i) => [b, bs[i] ? parseInt(bs[i]!.timestamp, 16) : 0]));
        const tokens = { ...extra.tokens };
        const markets = { ...extra.markets };
        const liqs: RawLiq[] = [];
        for (const l of fresh) {
          const t = ts.get(l.block) ?? 0;
          if (!t) throw new Error("block time missing");
          if (!BASE.markets[l.id] && !markets[l.id]) {
            const m = await learnMarket(l.id, tokens);
            if (m) markets[l.id] = m;
          }
          const m = BASE.markets[l.id] ?? markets[l.id];
          const prices: RawLiq["prices"] = {};
          if (m) {
            const cf = (BASE.tokens[m.collateralToken] ?? tokens[m.collateralToken])?.feed;
            const lf = (BASE.tokens[m.loanToken] ?? tokens[m.loanToken])?.feed;
            prices.coll = cf ? await roundAt(cf, t).catch(() => null) : null;
            prices.loan = lf ? await roundAt(lf, t).catch(() => null) : null;
          }
          liqs.push({ ...l, ts: t, prices });
        }
        extra = { toBlock: newest, liqs: [...extra.liqs, ...liqs], markets, tokens };
      } else {
        extra = { ...extra, toBlock: newest };
      }
      if (scan.stopped) liveError = "The chain's log endpoint was busy; the newest blocks are read on the next refresh.";
    }
  } catch {
    liveError = "The live read failed this time; the tape shows the stored history and retries shortly.";
    await sleep(0);
  }
  const data: TapeData = {
    ...BASE,
    head: extra.toBlock,
    markets: { ...BASE.markets, ...extra.markets },
    tokens: { ...BASE.tokens, ...extra.tokens },
    liquidations: [...BASE.liquidations, ...extra.liqs],
  };
  // The snapshot may already contain feeds for new tokens; unknown feeds are simply unpriced.
  const rows = data.liquidations
    .map((l) => toRow(l, data))
    .filter((r): r is Row => r !== null)
    .sort((a, b) => b.block - a.block || b.logIndex - a.logIndex);
  return { data, rows, head: Math.max(head, extra.toBlock), readAt: Math.floor(Date.now() / 1000), unread, liveError };
}

/** The current tape (memory cache, single flight). Never throws: on a failed live read it serves the stored history. */
export async function getTape(): Promise<Tape> {
  const now = Date.now() / 1000;
  if (cache && now - cache.readAt < FRESH_SEC) return cache;
  flight ??= refresh()
    .then((t) => {
      cache = t;
      return t;
    })
    .finally(() => {
      flight = null;
    });
  // Serve the previous copy while a refresh runs, unless there is none yet.
  if (cache) return cache;
  return flight;
}

export const snapshotInfo = () => ({ head: BASE.head, generatedAt: BASE.generatedAt, count: BASE.liquidations.length, allMarkets: BASE.allMarkets });
export { statsOf, daysOf };

/** Token -> Chainlink feed the tape prices it with (what the browser rebuild uses; it reads each feed back itself). */
export function feedMapOf(data: TapeData): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const [a, t] of Object.entries(data.tokens)) if (t.feed) out[a] = t.feed;
  return out;
}
