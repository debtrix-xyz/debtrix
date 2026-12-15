"use client";

import { useState } from "react";
import Link from "next/link";
import { explorerTx } from "@/config/brand";
import { amount, pct, short, spct, usdc, utc } from "@/lib/format";
import { latestLiquidation, rebuildOne, type FeedMap } from "@/lib/tape/rebuild";
import type { Row } from "@/lib/tape/model";

type ServerSide = { key: string; seizedUsd: number | null; repaidUsd: number | null; discount: number | null } | null;

/*
 * One click, no wallet: this tab reads the newest Liquidate event from the chain itself, then the market, the token decimals
 * and the Chainlink rounds current at that block, and computes the value and the discount. The server's figure for the same
 * event is shown next to it when the server has it.
 */
export function RebuildLast({ feedMap, server, compact = false }: { feedMap: FeedMap; server: ServerSide; compact?: boolean }) {
  const [step, setStep] = useState<string | null>(null);
  const [row, setRow] = useState<Row | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    setErr(null);
    setRow(null);
    try {
      const found = await latestLiquidation(setStep);
      if (!found) {
        setErr("No Liquidate event in the blocks scanned.");
        return;
      }
      const r = await rebuildOne(found.log, feedMap, setStep);
      if (!r) setErr("The market of that event could not be read.");
      setRow(r);
      setStep(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The chain could not be read just now.");
    } finally {
      setBusy(false);
    }
  }
  const same = row && server && server.key === row.key;
  const close = (a: number | null, b: number | null) => (a === null && b === null) || (a !== null && b !== null && Math.abs(a - b) <= Math.max(0.01, Math.abs(b) * 1e-6));
  return (
    <div className="grid gap-4" data-testid="rebuild-last">
      <div className="flex flex-wrap gap-4">
        <button type="button" className="cx-btn primary lg" onClick={() => void go()} disabled={busy} data-testid="rebuild-go">
          {busy ? "Reading the chain…" : "Rebuild the last liquidation"}
        </button>
        {compact ? null : (
          <Link href="/tape" className="cx-btn lg">
            Open the tape
          </Link>
        )}
      </div>
      {step ? (
        <p className="cx-label" aria-live="polite" data-testid="rebuild-step">
          {step}
        </p>
      ) : null}
      {err ? <p className="cx-alert">{err}</p> : null}
      {row ? (
        <div className="cx-card grid gap-3 p-5" data-testid="rebuild-result">
          <p className="cx-label">Read by this browser from the chain, {utc(row.ts)}</p>
          <dl className="dx-kv">
            <dt>Market</dt>
            <dd>
              <Link className="cx-link" href={`/market/${row.marketId}`}>
                {row.collateral.label} / {row.loan.label}
              </Link>{" "}
              · LLTV {pct(row.lltv)}
            </dd>
            <dt>Collateral seized</dt>
            <dd data-testid="rebuild-seized">
              {amount(row.seized, row.collateral.label)} · {usdc(row.seizedUsd)}
            </dd>
            <dt>Debt repaid</dt>
            <dd>
              {amount(row.repaid, row.loan.label)} · {usdc(row.repaidUsd)}
            </dd>
            <dt>Discount taken</dt>
            <dd data-testid="rebuild-discount">{row.discount === null ? "no feed for one side" : spct(row.discount)}</dd>
            <dt>Protocol incentive</dt>
            <dd>{pct(row.incentive, 2)}</dd>
            <dt>Bad debt</dt>
            <dd>{row.hasBadDebt ? amount(row.badDebt, row.loan.label) : "none"}</dd>
            <dt>Caller</dt>
            <dd className="cx-mono">{short(row.caller)}</dd>
            <dt>Transaction</dt>
            <dd>
              <a className="cx-link cx-mono" href={explorerTx(row.tx)} target="_blank" rel="noreferrer">
                {short(row.tx, 10, 6)}
              </a>
            </dd>
          </dl>
          {same ? (
            <p className={`cx-note ${close(row.seizedUsd, server!.seizedUsd) && close(row.repaidUsd, server!.repaidUsd) ? "" : "!text-[#ffb547]"}`} data-testid="rebuild-compare">
              The site&apos;s server shows {usdc(server!.seizedUsd)} seized, {usdc(server!.repaidUsd)} repaid, discount {spct(server!.discount)} for the same event.{" "}
              {close(row.seizedUsd, server!.seizedUsd) && close(row.repaidUsd, server!.repaidUsd) ? "Both reads agree." : "The two reads differ: trust the chain, and tell us."} A matching
              figure is not a safety guarantee for any market.
            </p>
          ) : (
            <p className="cx-note" data-testid="rebuild-compare">
              This event is newer than the server&apos;s last read, so there is no server figure to compare yet. The figures above come from the chain only.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
