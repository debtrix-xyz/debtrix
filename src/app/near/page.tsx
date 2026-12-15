import Link from "next/link";
import type { Metadata } from "next";
import { CHAIN } from "@/config/brand";
import { pct, usdc, utc } from "@/lib/format";
import { pageMeta } from "@/lib/seo";
import { getNear } from "@/lib/server/near";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
export const metadata: Metadata = pageMeta({
  path: "/near",
  title: `Close to liquidation | Morpho Blue on ${CHAIN.name}`,
  description: `Open Morpho Blue borrow positions on ${CHAIN.name} grouped by how much of their borrowing limit they use. Counts and totals only, no addresses. Data, not advice.`,
});

export default async function NearPage() {
  const n = await getNear();
  const max = Math.max(1, ...n.buckets.map((b) => b.count));
  return (
    <div className="cx-wrap cx-page">
      <header className="grid gap-4">
        <p className="dx-eyebrow">Tape</p>
        <h1 className="dx-h1">Close to liquidation</h1>
        <p className="dx-lead max-w-[780px]">
          Every open borrow position on Morpho Blue, re-read with its market&apos;s own oracle price and grouped by how much of its borrowing limit (collateral × price ×
          LLTV) the debt uses. Over 100% means Morpho allows a liquidation now. Counts and totals only: no address is shown or served.
        </p>
        {n.error ? <p className="cx-note">{n.error}</p> : null}
      </header>
      {n.ok ? (
        <>
          <div className="grid gap-3" data-testid="near-buckets">
            {n.buckets.map((b) => (
              <div key={b.key} className="cx-card grid gap-3 p-5 sm:grid-cols-[220px_minmax(0,1fr)_200px] sm:items-center">
                <span className="font-medium">{b.label}</span>
                <div className="dx-bar" data-reveal>
                  <i style={{ width: `${(b.count / max) * 100}%`, background: b.key === "over" ? "#ff6b57" : b.key === "95" ? "#ffb547" : undefined }} />
                </div>
                <span className="cx-mono text-right text-[14px]">
                  {b.count} position{b.count === 1 ? "" : "s"} · {usdc(b.debtUsd)}
                  {b.unpricedCount ? ` + ${b.unpricedCount} unpriced` : ""}
                </span>
              </div>
            ))}
          </div>
          <p className="cx-note">
            {n.open} open positions read at {utc(n.readAt)}; {n.noPrice} could not be placed because the market&apos;s oracle did not answer. Debt in dollars uses the loan
            token&apos;s Chainlink feed where one exists. Interest since each market&apos;s last update is not added. A calm count is not a safety guarantee.
          </p>
          {n.markets.length ? (
            <div className="grid gap-3">
              <h2 className="dx-h3">Markets with the most positions near or over the limit</h2>
              <div className="cx-table-card">
                <table className="cx-table stack" data-testid="near-markets">
                  <thead>
                    <tr>
                      <th>Market</th>
                      <th className="r">LLTV</th>
                      <th className="r">Open</th>
                      <th className="r">90–100%</th>
                      <th className="r">Over 100%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {n.markets.map((m) => (
                      <tr key={m.id}>
                        <td data-k="Market">
                          {m.page ? (
                            <Link className="cx-link" href={`/market/${m.id}`}>
                              {m.collateral} / {m.loan}
                            </Link>
                          ) : (
                            <span>
                              {m.collateral} / {m.loan} <span className="sub">no liquidation yet</span>
                            </span>
                          )}
                        </td>
                        <td data-k="LLTV" className="r">
                          {pct(m.lltv)}
                        </td>
                        <td data-k="Open" className="r">
                          {m.open}
                        </td>
                        <td data-k="90–100%" className="r">
                          {m.near}
                        </td>
                        <td data-k="Over 100%" className="r">
                          {m.over}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
