import Link from "next/link";
import type { Metadata } from "next";
import { CHAIN } from "@/config/brand";
import { TapeTable } from "@/components/tape/TapeTable";
import { usdc } from "@/lib/format";
import { pageMeta } from "@/lib/seo";
import { getTape, statsOf } from "@/lib/server/tape";

export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMeta({
  path: "/tape",
  title: `Liquidation tape | Morpho Blue on ${CHAIN.name}`,
  description: `Every Morpho Blue liquidation on ${CHAIN.name}, newest first: collateral seized, debt repaid, the liquidator's measured discount, the caller and bad debt. Data, not advice.`,
});

const PER = 50;
const FILTERS = [
  { key: "all", label: "All" },
  { key: "baddebt", label: "Bad debt" },
  { key: "stock", label: "Stock-token collateral" },
  { key: "eth", label: "WETH collateral" },
  { key: "priced", label: "Priced both sides" },
] as const;

export default async function TapePage({ searchParams }: { searchParams: Promise<{ filter?: string; page?: string }> }) {
  const sp = await searchParams;
  const filter = FILTERS.some((f) => f.key === sp.filter) ? sp.filter! : "all";
  const tape = await getTape();
  const all = tape.rows;
  const rows = all.filter((r) =>
    filter === "baddebt" ? r.hasBadDebt : filter === "stock" ? r.collateral.cls === "stock" : filter === "eth" ? r.collateral.cls === "eth" : filter === "priced" ? r.discount !== null : true,
  );
  const pages = Math.max(1, Math.ceil(rows.length / PER));
  const page = Math.min(pages, Math.max(1, Number(sp.page) || 1));
  const s = statsOf(rows);
  const q = (p: number) => `/tape?${filter !== "all" ? `filter=${filter}&` : ""}page=${p}`;
  return (
    <div className="cx-wrap cx-page">
      <header className="grid gap-4">
        <p className="dx-eyebrow">Tape</p>
        <h1 className="dx-h1">Every liquidation, newest first</h1>
        <p className="dx-lead max-w-[760px]">
          {s.count} liquidation{s.count === 1 ? "" : "s"} in this view, {s.badDebtCount} with bad debt. Dollar figures use the Chainlink round current at the block
          ({s.pricedCount} of {s.count} have a feed for the collateral); {usdc(s.seizedUsd)} seized where priced. Read up to block {tape.head.toLocaleString("en-US")}.
        </p>
        {tape.liveError ? <p className="cx-note">{tape.liveError}</p> : null}
      </header>
      <nav aria-label="Filter" className="flex flex-wrap gap-2" data-testid="tape-filters">
        {FILTERS.map((f) => (
          <Link key={f.key} href={f.key === "all" ? "/tape" : `/tape?filter=${f.key}`} className={`cx-pill ${filter === f.key ? "on" : ""}`} aria-current={filter === f.key ? "page" : undefined}>
            {f.label}
          </Link>
        ))}
      </nav>
      {rows.length ? <TapeTable rows={rows.slice((page - 1) * PER, page * PER)} /> : <p className="cx-note">No liquidation matches this filter.</p>}
      {pages > 1 ? (
        <nav aria-label="Pages" className="flex flex-wrap items-center gap-3">
          {page > 1 ? (
            <Link className="cx-btn" href={q(page - 1)}>
              Newer
            </Link>
          ) : null}
          <span className="cx-label">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link className="cx-btn" href={q(page + 1)}>
              Older
            </Link>
          ) : null}
        </nav>
      ) : null}
      <p className="cx-note">
        Discount = value seized ÷ value repaid − 1, both at the block&apos;s Chainlink round. &quot;Incentive&quot; is what Morpho&apos;s formula allows for the market&apos;s LLTV.
        Data, not advice; a market with no bad debt so far is not a safety guarantee. JSON: <a className="cx-link" href="/api/tape">/api/tape</a>.
      </p>
    </div>
  );
}
