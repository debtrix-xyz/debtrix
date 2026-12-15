import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { explorerAddress, explorerTx } from "@/config/brand";
import { TapeTable } from "@/components/tape/TapeTable";
import { pct, spct, usdc } from "@/lib/format";
import { pageMeta } from "@/lib/seo";
import { getTape, statsOf } from "@/lib/server/tape";
import { escapeText, stockSymbolsOf, tokenLabel } from "@/lib/tape/model";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const tape = await getTape();
  const m = tape.data.markets[id.toLowerCase()];
  if (!m) return { title: "Market not found" };
  const c = tokenLabel(m.collateralToken, tape.data.tokens[m.collateralToken], stockSymbolsOf(tape.data.tokens));
  const l = tokenLabel(m.loanToken, tape.data.tokens[m.loanToken], stockSymbolsOf(tape.data.tokens));
  return pageMeta({ path: `/market/${id.toLowerCase()}`, title: `${c} / ${l} liquidations | DEBTRIX`, description: `Every liquidation in the Morpho Blue market ${c} collateral / ${l} loan on Robinhood Chain. Data, not advice.` });
}

export default async function MarketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  const id = raw.toLowerCase();
  if (!/^0x[0-9a-f]{64}$/.test(id)) notFound();
  const tape = await getTape();
  const m = tape.data.markets[id];
  if (!m) notFound();
  const rows = tape.rows.filter((r) => r.marketId === id);
  const s = statsOf(rows);
  const ct = tape.data.tokens[m.collateralToken];
  const lt = tape.data.tokens[m.loanToken];
  const lltv = Number(BigInt(m.lltv)) / 1e18;
  const priced = rows.filter((r) => r.discount !== null);
  const avgDisc = priced.length ? priced.reduce((a, r) => a + r.discount!, 0) / priced.length : null;
  const facts: [string, React.ReactNode][] = [
    ["Market id", <span key="i" className="cx-mono">{id}</span>],
    ["Collateral", <a key="c" className="cx-link" href={explorerAddress(m.collateralToken)} target="_blank" rel="noreferrer">{tokenLabel(m.collateralToken, ct, stockSymbolsOf(tape.data.tokens))} {ct?.stock ? "(official stock token)" : ""}</a>],
    ["Loan token", <a key="l" className="cx-link" href={explorerAddress(m.loanToken)} target="_blank" rel="noreferrer">{tokenLabel(m.loanToken, lt, stockSymbolsOf(tape.data.tokens))}</a>],
    ["Oracle", <a key="o" className="cx-link cx-mono" href={explorerAddress(m.oracle)} target="_blank" rel="noreferrer">{m.oracle}</a>],
    ["Rate model", <a key="r" className="cx-link cx-mono" href={explorerAddress(m.irm)} target="_blank" rel="noreferrer">{m.irm}</a>],
    ["LLTV", pct(lltv, 2)],
    ["Protocol incentive", pct(rows[0]?.incentive ?? Math.min(1.15, 1 / (1 - 0.3 * (1 - lltv))) - 1, 2)],
    ["Created", m.tx ? <a key="t" className="cx-link cx-mono" href={explorerTx(m.tx)} target="_blank" rel="noreferrer">block {m.block.toLocaleString("en-US")}</a> : "after the snapshot (read live)"],
    ["Collateral feed", ct?.feed ? <span key="f" className="cx-mono">{escapeText(tape.data.feeds[ct.feed]?.description ?? ct.feed, 40)}</span> : "none: no dollar value for the collateral"],
    ["Loan feed", lt?.feed ? <span key="g" className="cx-mono">{escapeText(tape.data.feeds[lt.feed]?.description ?? lt.feed, 40)}</span> : "none: no dollar value for the debt"],
  ];
  return (
    <div className="cx-wrap cx-page">
      <header className="grid gap-4">
        <p className="dx-eyebrow">Market</p>
        <h1 className="dx-h1">
          {tokenLabel(m.collateralToken, ct, stockSymbolsOf(tape.data.tokens))} / {tokenLabel(m.loanToken, lt, stockSymbolsOf(tape.data.tokens))}
        </h1>
        <p className="dx-lead max-w-[760px]">
          {s.count} liquidation{s.count === 1 ? "" : "s"}, {s.badDebtCount} with bad debt. {usdc(s.seizedUsd)} seized where priced; average measured discount {spct(avgDisc)} over{" "}
          {priced.length} priced liquidation{priced.length === 1 ? "" : "s"}. Data, not advice.
        </p>
      </header>
      <dl className="cx-card dx-kv p-6" data-testid="market-facts">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <h2 className="dx-h3">Liquidations in this market</h2>
      {rows.length ? <TapeTable rows={rows} showMarket={false} /> : <p className="cx-note">No liquidation in this market on the tape.</p>}
    </div>
  );
}
