/*
 * The incremental log cache behind /api/logs, written with its inputs passed in so it can be tested without a chain.
 *
 * Upstream budget rules (the official RPC rate-limits hard and every visitor shares this server's quota):
 *  - the chain head is read at most once per headSec, single-flight;
 *  - the cached copy is served while younger than freshSec;
 *  - a caller that just wrote in block `want` may skip the fresh copy only when prev.toBlock < want <= head (a `want` above the
 *    head is ignored), and such forced refreshes are at least minGapSec apart across all callers;
 *  - one refresh at a time (single-flight); a caller never triggers a second refresh after the first;
 *  - readAt is saved even when nothing new was read, so the freshness window holds across instances sharing the store.
 */
export type LogSet<L> = { fromBlock: number; toBlock: number; logs: L[]; gaps: [number, number][]; readAt: number };

export type LogCacheDeps<L> = {
  load: () => Promise<LogSet<L> | null>;
  save: (s: LogSet<L>) => Promise<void>;
  head: () => Promise<number>;
  /** Reads logs in [from, to]; returns the logs and any unread ranges. */
  scan: (from: number, to: number) => Promise<{ logs: L[]; gaps: [number, number][] }>;
  blockOf: (l: L) => number;
  order: (a: L, b: L) => number;
  deployBlock: number;
  maxLogs: number;
  now?: () => number;
  freshSec?: number;
  headSec?: number;
  minGapSec?: number;
};

export function createLogCache<L>(d: LogCacheDeps<L>) {
  const now = d.now ?? (() => Date.now() / 1000);
  const freshSec = d.freshSec ?? 12;
  const headSec = d.headSec ?? 3;
  const minGapSec = d.minGapSec ?? 2.5;
  let headVal: { n: number; at: number } | null = null;
  let headFlight: Promise<number> | null = null;
  let lastForced = -Infinity;
  let inflight: Promise<LogSet<L>> | null = null;

  async function head(): Promise<number> {
    if (headVal && now() - headVal.at < headSec) return headVal.n;
    headFlight ??= d
      .head()
      .then((n) => {
        headVal = { n, at: now() };
        return n;
      })
      .finally(() => {
        headFlight = null;
      });
    return headFlight;
  }

  async function refresh(want: number): Promise<LogSet<L>> {
    const prev = await d.load();
    if (prev && now() - prev.readAt < freshSec) {
      if (want <= prev.toBlock) return prev;
      if (now() - lastForced < minGapSec) return prev;
      const h = await head();
      if (want > h) return prev;
      lastForced = now();
    }
    const h = await head();
    const start = prev ? prev.toBlock + 1 : d.deployBlock;
    if (prev && start > h) {
      const kept = { ...prev, readAt: Math.floor(now()) };
      await d.save(kept);
      return kept;
    }
    const scan = await d.scan(start, h);
    // A scan stopped by an outage keeps the old copy and reports the unread range; the next refresh tries again.
    const newest = scan.gaps.length ? Math.min(...scan.gaps.map((g) => g[0])) - 1 : h;
    const fresh = scan.logs.filter((l) => d.blockOf(l) <= newest);
    const merged = [...(prev?.logs ?? []), ...fresh].sort(d.order);
    const out: LogSet<L> = {
      fromBlock: d.deployBlock,
      toBlock: Math.max(prev?.toBlock ?? start - 1, newest),
      logs: merged.slice(-d.maxLogs),
      gaps: scan.gaps.length ? [[newest + 1, h]] : [],
      readAt: Math.floor(now()),
    };
    await d.save(out);
    return out;
  }

  /** The log set, at least up to `want` when that block exists and the budget rules allow a refresh now. */
  return function get(want = 0): Promise<LogSet<L>> {
    inflight ??= refresh(want).finally(() => {
      inflight = null;
    });
    return inflight;
  };
}
