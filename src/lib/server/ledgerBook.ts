import "server-only";
import { decodeEventLog, type Hex } from "viem";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { LEDGER_ABI, REASONS } from "@/lib/ledger";
import { rpc } from "@/lib/feeds/rpc";

/*
 * The ledger's own record, read from DebtrixLedger's events (DayPublished, DayChallenged) since its deploy block. Kept in memory
 * for FRESH_SEC. Before deploy it says so and holds nothing.
 */
export type PublishedDay = {
  day: number;
  version: number;
  root: string;
  count: number;
  badDebtCount: number;
  firstBlock: number;
  lastBlock: number;
  repaidUsd: number;
  seizedUsd: number;
  badDebtUsd: number;
  tx: string;
  block: number;
  status: "Published" | "Disputed";
  challenges: { version: number; reason: string; challenger: string; evidence: string; tx: string; block: number }[];
};
export type LedgerBook = { live: boolean; days: Map<number, PublishedDay>; readAt: number; error: string | null };

const FRESH_SEC = 60;
let cache: LedgerBook | null = null;
let flight: Promise<LedgerBook> | null = null;
type Log = { blockNumber: string; transactionHash: string; topics: Hex[]; data: Hex };

async function read(): Promise<LedgerBook> {
  const days = new Map<number, PublishedDay>();
  const now = Math.floor(Date.now() / 1000);
  if (!ledgerLive()) return { live: false, days, readAt: now, error: null };
  try {
    const head = Number(BigInt(await rpc<string>("eth_blockNumber", [])));
    const logs: Log[] = [];
    for (let f = CONTRACTS.deployBlock; f <= head; f += 5_000_000) {
      const t = Math.min(head, f + 4_999_999);
      logs.push(...(await rpc<Log[]>("eth_getLogs", [{ address: CONTRACTS.ledger, fromBlock: `0x${f.toString(16)}`, toBlock: `0x${t.toString(16)}` }])));
    }
    for (const l of logs) {
      let ev;
      try {
        ev = decodeEventLog({ abi: LEDGER_ABI, topics: l.topics as [Hex, ...Hex[]], data: l.data });
      } catch {
        continue;
      }
      const a = ev.args as unknown as Record<string, bigint | number | string>;
      const day = Number(a.day);
      if (ev.eventName === "DayPublished") {
        const prev = days.get(day);
        days.set(day, {
          day,
          version: Number(a.version),
          root: String(a.root),
          count: Number(a.count),
          badDebtCount: Number(a.badDebtCount),
          firstBlock: Number(a.firstBlock),
          lastBlock: Number(a.lastBlock),
          repaidUsd: Number(a.repaidUsd) / 1e6,
          seizedUsd: Number(a.seizedUsd) / 1e6,
          badDebtUsd: Number(a.badDebtUsd) / 1e6,
          tx: l.transactionHash,
          block: Number(BigInt(l.blockNumber)),
          status: "Published",
          challenges: prev?.challenges ?? [],
        });
      } else if (ev.eventName === "DayChallenged") {
        const d = days.get(day);
        if (!d) continue;
        d.status = "Disputed";
        d.challenges.push({ version: Number(a.version), reason: REASONS[Number(a.reason)] ?? String(a.reason), challenger: String(a.challenger).toLowerCase(), evidence: String(a.evidence), tx: l.transactionHash, block: Number(BigInt(l.blockNumber)) });
      }
    }
    return { live: true, days, readAt: now, error: null };
  } catch {
    return { live: true, days: cache?.days ?? days, readAt: now, error: "The ledger's events could not be read from the chain just now." };
  }
}

export async function ledgerBook(): Promise<LedgerBook> {
  const now = Date.now() / 1000;
  if (cache && now - cache.readAt < FRESH_SEC) return cache;
  flight ??= read()
    .then((b) => (cache = b))
    .finally(() => {
      flight = null;
    });
  return cache ?? flight;
}
