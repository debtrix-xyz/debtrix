import "server-only";
import { ledgerBook, type PublishedDay } from "@/lib/server/ledgerBook";
import { getTape } from "@/lib/server/tape";
import { leafHash, rootOf, totalsOf, dayStart, DAY_SECONDS, ZERO32, type Leaf } from "@/lib/tape/leaf";
import { leavesOf, type Row } from "@/lib/tape/model";

export type DayView = {
  day: number;
  closed: boolean;
  leaves: Leaf[];
  root: string;
  totals: ReturnType<typeof totalsOf>;
  rows: Row[];
  onChain: PublishedDay | null;
  ledgerLive: boolean;
  ledgerError: string | null;
  /** True when the tape has read past the end of the day (a later block is known). */
  complete: boolean;
};

/** One UTC day as this site's server computes it from the tape (the same code the publisher runs), plus the ledger's record. */
export async function dayView(day: number): Promise<DayView> {
  const tape = await getTape();
  const leaves = leavesOf(day, tape.data.liquidations, tape.data);
  const root = leaves.length ? rootOf(leaves.map(leafHash)) : ZERO32;
  const book = await ledgerBook();
  const closed = dayStart(day) + DAY_SECONDS <= Math.floor(Date.now() / 1000);
  return {
    day,
    closed,
    leaves,
    root,
    totals: totalsOf(leaves),
    rows: tape.rows.filter((r) => r.day === day),
    onChain: book.days.get(day) ?? null,
    ledgerLive: book.live,
    ledgerError: book.error,
    complete: closed && tape.readAt >= dayStart(day) + DAY_SECONDS && !tape.unread.length && !tape.liveError,
  };
}
