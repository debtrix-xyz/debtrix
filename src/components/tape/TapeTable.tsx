import Link from "next/link";
import { explorerTx } from "@/config/brand";
import { amount, pct, short, spct, usdc, utc } from "@/lib/format";
import type { Row } from "@/lib/tape/model";

/* The tape as a table; on phones each row stacks into a card (no sideways scroll). */
export function TapeTable({ rows, showMarket = true }: { rows: Row[]; showMarket?: boolean }) {
  return (
    <div className="cx-table-card" data-testid="tape-list">
      <table className="cx-table stack">
        <thead>
          <tr>
            <th>Time (UTC)</th>
            {showMarket ? <th>Market</th> : null}
            <th className="r">Seized</th>
            <th className="r">Repaid</th>
            <th className="r">Discount</th>
            <th className="r">Bad debt</th>
            <th>Caller</th>
            <th>Tx</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} data-testid="tape-row">
              <td data-k="Time">{utc(r.ts).replace(" UTC", "")}</td>
              {showMarket ? (
                <td data-k="Market">
                  <Link className="cx-link" href={`/market/${r.marketId}`}>
                    {r.collateral.label} / {r.loan.label}
                  </Link>
                  <span className="sub">LLTV {pct(r.lltv)}</span>
                </td>
              ) : null}
              <td data-k="Seized" className="r">
                {amount(r.seized, r.collateral.label)}
                <span className="sub">{usdc(r.seizedUsd)}</span>
              </td>
              <td data-k="Repaid" className="r">
                {amount(r.repaid, r.loan.label)}
                <span className="sub">{usdc(r.repaidUsd)}</span>
              </td>
              <td data-k="Discount" className="r">
                {r.discount === null ? <span className="cx-dim">no feed</span> : spct(r.discount)}
                <span className="sub">incentive {pct(r.incentive, 1)}</span>
              </td>
              <td data-k="Bad debt" className="r">
                {r.hasBadDebt ? <span className="cx-chip flag">{amount(r.badDebt, r.loan.label)}</span> : <span className="cx-dim">none</span>}
              </td>
              <td data-k="Caller" className="cx-mono">
                {short(r.caller)}
              </td>
              <td data-k="Tx" className="cx-mono">
                <a className="cx-link" href={explorerTx(r.tx)} target="_blank" rel="noreferrer">
                  {short(r.tx, 6, 4)}
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
