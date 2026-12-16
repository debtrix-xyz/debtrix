import Link from "next/link";
import { plural } from "@/lib/stage";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { explorerTx } from "@/config/brand";
import { CONTRACTS } from "@/config/contracts";
import { DayCheck } from "@/components/tape/DayCheck";
import { TapeTable } from "@/components/tape/TapeTable";
import { usdc, utc } from "@/lib/format";
import { pageMeta } from "@/lib/seo";
import { dayView } from "@/lib/server/day";
import { feedMapOf, getTape } from "@/lib/server/tape";
import { dayLabel, leafToJson, parseDay } from "@/lib/tape/leaf";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ d: string }> }): Promise<Metadata> {
  const { d } = await params;
  return pageMeta({ path: `/day/${d}`, title: `Liquidations on ${d} (UTC) | DEBTRIX`, description: `Every Morpho Blue liquidation on Robinhood Chain on ${d} UTC, its Merkle root, and an in-browser rebuild. Data, not advice.` });
}

export default async function DayPage({ params }: { params: Promise<{ d: string }> }) {
  const { d } = await params;
  const day = parseDay(d);
  if (day === null || day > Math.floor(Date.now() / 86_400_000)) notFound();
  const v = await dayView(day);
  const tape = await getTape();
  const t = v.totals;
  const chain = v.onChain
    ? { root: v.onChain.root, status: v.onChain.status, count: v.onChain.count, seizedUsd6: String(Math.round(v.onChain.seizedUsd * 1e6)), repaidUsd6: String(Math.round(v.onChain.repaidUsd * 1e6)), badDebtUsd6: String(Math.round(v.onChain.badDebtUsd * 1e6)), badDebtCount: v.onChain.badDebtCount }
    : null;
  return (
    <div className="cx-wrap cx-page">
      <header className="grid gap-4">
        <p className="dx-eyebrow">
          <Link href="/day" className="cx-link">
            Daily roots
          </Link>{" "}
          / {dayLabel(day)}
        </p>
        <h1 className="dx-h1">{dayLabel(day)} UTC</h1>
        <p className="dx-lead max-w-[780px]">
          {t.count} liquidation{t.count === 1 ? "" : "s"}, {t.badDebtCount} with bad debt. {usdc(Number(t.seizedUsd) / 1e6)} seized and {usdc(Number(t.repaidUsd) / 1e6)} repaid where
          a feed prices the token.
          {v.closed ? (v.complete ? "" : " The tape has not read every block of this day yet, so this rebuild may be partial.") : " The day is still open."}
        </p>
      </header>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="cx-card grid content-start gap-2 p-5">
          <span className="cx-label">Root computed by this site&apos;s server</span>
          <span className="cx-mono text-[13px] [overflow-wrap:anywhere]" data-testid="day-root-server">
            {v.root}
          </span>
          <span className="text-[13px] text-[var(--color-dim)]">
            {plural(t.count, "leaf", "leaves")} · blocks {t.firstBlock.toString()}–{t.lastBlock.toString()} ·{" "}
            <a className="cx-link" href={`/api/day/${dayLabel(day)}`}>
              leaves as JSON
            </a>
          </span>
        </div>
        <div className="cx-card grid content-start gap-2 p-5" data-testid="day-chain">
          <span className="cx-label">Root in DebtrixLedger</span>
          {!v.ledgerLive ? (
            <span className="text-[14px]">Not deployed yet: no root on chain.</span>
          ) : v.onChain ? (
            <>
              <span className="cx-mono text-[13px] [overflow-wrap:anywhere]">{v.onChain.root}</span>
              <span className={v.onChain.status === "Disputed" ? "cx-bad" : "cx-ok"}>
                {v.onChain.status} (version {v.onChain.version}) ·{" "}
                <a className="cx-link" href={explorerTx(v.onChain.tx)} target="_blank" rel="noreferrer">
                  publish tx
                </a>
              </span>
              {v.onChain.challenges.map((c) => (
                <span key={c.tx} className="text-[13px] text-[var(--color-muted)]">
                  Challenged ({c.reason}) by {c.challenger.slice(0, 8)}… ·{" "}
                  <a className="cx-link" href={explorerTx(c.tx)} target="_blank" rel="noreferrer">
                    tx
                  </a>
                </span>
              ))}
            </>
          ) : (
            <span className="text-[14px]">No root published for this day yet.</span>
          )}
          {v.ledgerError ? <span className="cx-warn text-[13px]">{v.ledgerError}</span> : null}
          {v.ledgerLive ? <span className="cx-mono text-[12px] text-[var(--color-dim)]">{CONTRACTS.ledger}</span> : null}
        </div>
      </div>
      <DayCheck day={day} date={d} feedMap={feedMapOf(tape.data)} serverRoot={v.root} serverLeaves={v.leaves.map(leafToJson)} chain={chain} ledgerLive={v.ledgerLive} closed={v.closed} />
      <h2 className="dx-h3">Liquidations on this day</h2>
      {v.rows.length ? <TapeTable rows={v.rows} /> : <p className="cx-note">No liquidation on this day. An empty day is published with a zero root and zero totals.</p>}
      <p className="cx-note">Times are UTC; the day runs from {utc(day * 86400)} to 23:59:59. Data, not advice.</p>
    </div>
  );
}
