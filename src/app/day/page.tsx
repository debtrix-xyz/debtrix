import Link from "next/link";
import type { Metadata } from "next";
import { CHAIN } from "@/config/brand";
import { ledgerSentence } from "@/config/contracts";
import { usdc } from "@/lib/format";
import { pageMeta } from "@/lib/seo";
import { ledgerBook } from "@/lib/server/ledgerBook";
import { daysOf, getTape } from "@/lib/server/tape";
import { dayLabel, dayOf } from "@/lib/tape/leaf";

export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMeta({
  path: "/day",
  title: `Daily roots | DEBTRIX on ${CHAIN.name}`,
  description: `One Merkle root per closed UTC day of Morpho Blue liquidations on ${CHAIN.name}. Rebuild any day in your browser and compare. ${ledgerSentence()}`,
});

export default async function DaysPage() {
  const tape = await getTape();
  const book = await ledgerBook();
  const summary = new Map(daysOf(tape.rows).map((d) => [d.day, d]));
  const today = dayOf(Date.now() / 1000);
  const first = Math.min(...[...summary.keys(), today]);
  const days: number[] = [];
  for (let d = today; d >= first; d--) days.push(d);
  return (
    <div className="cx-wrap cx-page">
      <header className="grid gap-4">
        <p className="dx-eyebrow">Ledger</p>
        <h1 className="dx-h1">Daily roots</h1>
        <p className="dx-lead max-w-[780px]">
          Each closed UTC day becomes a list of leaves, one per Liquidate event in block order, hashed into a Merkle root. {ledgerSentence()} Open a day to
          rebuild it in your browser.
        </p>
        {book.error ? <p className="cx-note">{book.error}</p> : null}
      </header>
      <div className="cx-table-card">
        <table className="cx-table stack" data-testid="days-table">
          <thead>
            <tr>
              <th>Day (UTC)</th>
              <th className="r">Liquidations</th>
              <th className="r">Bad debt</th>
              <th className="r">Seized (priced)</th>
              <th>Ledger</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => {
              const s = summary.get(d);
              const p = book.days.get(d);
              const state = d === today ? "open day" : !book.live ? "not deployed" : p ? `${p.status} v${p.version}` : "not published";
              return (
                <tr key={d}>
                  <td data-k="Day">
                    <Link className="cx-link" href={`/day/${dayLabel(d)}`}>
                      {dayLabel(d)}
                    </Link>
                  </td>
                  <td data-k="Liquidations" className="r">
                    {s?.count ?? 0}
                  </td>
                  <td data-k="Bad debt" className="r">
                    {s?.badDebtCount ? <span className="cx-chip flag">{s.badDebtCount}</span> : <span className="cx-dim">0</span>}
                  </td>
                  <td data-k="Seized" className="r">
                    {s ? usdc(s.seizedUsd) : "$0"}
                  </td>
                  <td data-k="Ledger">
                    <span className={`cx-chip ${p?.status === "Disputed" ? "flag" : p ? "ok" : ""}`}>{state}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
