import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";
import { BRAND, CHAIN } from "@/config/brand";
import { ledgerLive } from "@/config/contracts";
import { Counter } from "@/components/site/Counter";
import { JsonLd } from "@/components/site/JsonLd";
import { VoxelField } from "@/components/home/VoxelField";
import { ScrollRows } from "@/components/home/ScrollRows";
import { PixelIcon } from "@/components/home/PixelIcon";
import { RebuildLast } from "@/components/tape/RebuildLast";
import { TxLookup } from "@/components/tape/TxLookup";
import { NearSide } from "@/components/tape/NearSide";
import { amount, pct, short, spct, usdc, utc } from "@/lib/format";
import { HOME_DESCRIPTION, HOME_TITLE, pageMeta } from "@/lib/seo";
import { daysOf, feedMapOf, getTape, statsOf } from "@/lib/server/tape";
import { ledgerBook } from "@/lib/server/ledgerBook";
import { dayLabel } from "@/lib/tape/leaf";
import type { Row } from "@/lib/tape/model";

export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export default async function Home() {
  const tape = await getTape();
  const rows = tape.rows;
  const s = statsOf(rows);
  const days = daysOf(rows);
  const book = await ledgerBook();
  const latest = rows.slice(0, 3);
  const lastBad = rows.find((r) => r.hasBadDebt) ?? null;
  const priced = rows.filter((r) => r.discount !== null);
  const medDiscount = median(priced.map((r) => r.discount!));
  const medIncentive = median(priced.map((r) => r.incentive));
  const byColl = new Map<string, number>();
  for (const r of rows) byColl.set(r.collateral.label, (byColl.get(r.collateral.label) ?? 0) + 1);
  const topColl = [...byColl.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const stockTokens = new Set(rows.filter((r) => r.collateral.cls === "stock").map((r) => r.collateral.address)).size;
  const first = rows.at(-1) ?? null;
  const feedMap = feedMapOf(tape.data);
  const serverLatest = rows[0] ? { key: rows[0].key, seizedUsd: rows[0].seizedUsd, repaidUsd: rows[0].repaidUsd, discount: rows[0].discount } : null;
  const maxDay = Math.max(1, ...days.slice(0, 6).map((d) => d.count));

  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@type": "Dataset", name: `${BRAND.name} liquidation tape`, description: HOME_DESCRIPTION, url: BRAND.url, isAccessibleForFree: true }} />
      {/* Hero: two-tone headline, owner's slogan, one-click proof, three real figures; voxel field at the right. */}
      <section className="dx-hero" data-testid="hero">
        <VoxelField />
        <div className="cx-wrap dx-hero-in">
          <div className="grid content-start gap-8">
            <h1 className="dx-h1 cx-rise">
              <span className="dx-green">Every liquidation</span>, on one public tape.
            </h1>
            <div className="grid gap-5 cx-rise">
              <p className="dx-lead">{BRAND.slogan}</p>
              <p className="dx-lead">
                Read straight from the Liquidate events of Morpho Blue, priced with the Chainlink round that was current at the block. Each closed UTC day gets
                a Merkle root anyone can rebuild and challenge.
              </p>
            </div>
            <div className="cx-rise">
              <RebuildLast feedMap={feedMap} server={serverLatest} />
            </div>
            <div className="dx-stats cx-rise" data-testid="hero-stats">
              <div>
                <Counter className="n" value={s.count} format={{ maximumFractionDigits: 0 }} testid="stat-count" />
                <span className="k">liquidations on the tape since {first ? dayLabel(first.day) : "—"}</span>
              </div>
              <div>
                <Counter className="n" value={s.seizedUsd} format={{ style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }} testid="stat-seized" />
                <span className="k">
                  collateral seized, priced for {s.pricedCount} of {s.count} by Chainlink feeds
                </span>
              </div>
              <div>
                <Counter className="n" value={s.badDebtCount} format={{ maximumFractionDigits: 0 }} testid="stat-baddebt" />
                <span className="k">liquidations that left bad debt to lenders</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Two rows sliding with the scroll: the collateral most often liquidated, and chain facts. */}
      <ScrollRows
        a={topColl.map(([label, n]) => (
          <>
            {label} <b>{n}</b>
          </>
        ))}
        b={[
          <>Chain {CHAIN.id}</>,
          <>{tape.data.allMarkets} Morpho Blue markets</>,
          <>{s.markets} markets with a liquidation</>,
          <>{stockTokens} official stock tokens liquidated</>,
          <>first liquidation {first ? dayLabel(first.day) : "—"}</>,
          <>last read block {tape.head.toLocaleString("en-US")}</>,
        ]}
      />

      {/* Featured: the three newest liquidations. */}
      <section className="dx-band">
        <div className="cx-wrap grid gap-10">
          <div className="flex flex-wrap items-end justify-between gap-4" data-reveal>
            <h2 className="dx-h2">Latest liquidations</h2>
            <Link href="/tape" className="dx-more">
              Full tape <span className="ar">→</span>
            </Link>
          </div>
          <div className="dx-cards3">
            {latest.map((r, i) => (
              <LiqCard key={r.key} r={r} i={i} />
            ))}
          </div>
          {tape.liveError ? <p className="cx-note">{tape.liveError}</p> : null}
        </div>
      </section>

      {/* Who reads the tape: alternating rows with a figure box. */}
      <section className="dx-sec">
        <div className="cx-wrap">
          <div className="dx-center" data-reveal>
            <p className="dx-eyebrow">Who reads the tape</p>
            <h2 className="dx-h2 max-w-[640px]">
              Lenders, risk watchers, liquidators.
              <br />
              One record for all of them.
            </h2>
          </div>
          <div className="mt-16 grid">
            <div className="dx-alt" data-reveal>
              <div className="grid gap-5">
                <PixelIcon kind="debt" />
                <h3 className="dx-h2">See bad debt as it lands</h3>
                <p className="dx-lead">
                  When a borrower&apos;s collateral runs out before the debt does, Morpho writes the rest off against the market&apos;s lenders. The tape marks every
                  one of those events and the loss it left.
                </p>
                <Link href="/tape?filter=baddebt" className="dx-more">
                  Bad-debt liquidations <span className="ar">→</span>
                </Link>
              </div>
              <div className="dx-side">
                <span className="big">{s.badDebtCount}</span>
                <span className="cx-label">liquidations with bad debt</span>
                <span className="mt-4 big">{usdc(s.badDebtUsd)}</span>
                <span className="cx-label">bad debt where the loan token has a feed</span>
              </div>
            </div>
            <div className="dx-alt flip" data-reveal>
              <div className="grid gap-5">
                <PixelIcon kind="near" />
                <h3 className="dx-h2">Positions close to the line</h3>
                <p className="dx-lead">
                  Every open borrow position, re-read from Morpho with the market&apos;s own oracle price, grouped by how much of its borrowing limit it uses.
                  Counts and totals only: no address list.
                </p>
                <Link href="/near" className="dx-more">
                  Close to liquidation <span className="ar">→</span>
                </Link>
              </div>
              <Suspense fallback={<div className="dx-side cx-label">Reading open positions…</div>}>
                <NearSide />
              </Suspense>
            </div>
            <div className="dx-alt" data-reveal>
              <div className="grid gap-5">
                <PixelIcon kind="discount" />
                <h3 className="dx-h2">The discount actually taken</h3>
                <p className="dx-lead">
                  Morpho sets the liquidation incentive from the market&apos;s LLTV. The tape measures what each liquidator really received: seized value over
                  repaid value, both priced at the block.
                </p>
                <Link href="/method#discount" className="dx-more">
                  How it is measured <span className="ar">→</span>
                </Link>
              </div>
              <div className="dx-side">
                <span className="big">{spct(medDiscount)}</span>
                <span className="cx-label">median measured discount ({priced.length} priced liquidations)</span>
                <span className="mt-4 big">{pct(medIncentive, 2)}</span>
                <span className="cx-label">median protocol incentive for the same markets</span>
              </div>
            </div>
            <div className="dx-alt flip" data-reveal>
              <div className="grid gap-5">
                <PixelIcon kind="day" />
                <h3 className="dx-h2">Rebuild any day yourself</h3>
                <p className="dx-lead">
                  A day page reads every Liquidate event of that UTC day from the chain in your browser, hashes the leaves and compares the root with the one in
                  the ledger.
                </p>
                <Link href="/day" className="dx-more">
                  Daily roots <span className="ar">→</span>
                </Link>
              </div>
              <div className="dx-side">
                <span className="big">{days.length}</span>
                <span className="cx-label">UTC days with at least one liquidation</span>
                <span className="mt-4 big">{ledgerLive() ? book.days.size : 0}</span>
                <span className="cx-label">{ledgerLive() ? "days with a root in the ledger" : "roots on chain: the ledger is not deployed yet"}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Three steps with dividers, then one action. */}
      <section className="dx-sec pt-0">
        <div className="cx-wrap grid gap-14">
          <div className="dx-cols3">
            {[
              ["01", "Read", "Every Liquidate event Morpho Blue emitted on this chain, from its first block, with the market it belongs to and the tokens' decimals."],
              ["02", "Price", "Seized collateral and repaid debt at the Chainlink round current at the block, with the round's age. No feed, no dollar figure."],
              ["03", "Close the day", "After each UTC day ends, its liquidations become leaves of a Merkle tree; the root and totals go on chain in DebtrixLedger."],
            ].map(([n, t, d], i) => (
              <div key={n} data-reveal style={{ "--d": i } as React.CSSProperties}>
                <span className="cx-label">{n}</span>
                <h3 className="dx-h3">{t}</h3>
                <p className="text-[16px] leading-6 text-[var(--color-muted)]">{d}</p>
              </div>
            ))}
          </div>
          <div className="flex justify-center" data-reveal>
            <Link href="/method" className="cx-btn primary lg">
              Read the method
            </Link>
          </div>
        </div>
      </section>

      {/* Split panel: the ledger's roles. */}
      <section className="pb-24">
        <div className="cx-wrap">
          <div className="dx-split" data-reveal>
            <div>
              <p className="dx-eyebrow">The ledger</p>
              <svg width="72" height="72" viewBox="0 0 24 24" fill="none" stroke="#ccff00" strokeWidth="1.4" aria-hidden="true">
                <rect x="9" y="2" width="6" height="4" />
                <rect x="3" y="11" width="6" height="4" />
                <rect x="15" y="11" width="6" height="4" />
                <path d="M12 6v3H6v2M12 9h6v2" />
                <rect x="10" y="18" width="4" height="4" fill="#ccff00" />
              </svg>
              <h2 className="dx-h2 max-w-[640px]">One root per closed day. Anyone can prove a root wrong and mark the day disputed.</h2>
              <p className="dx-lead max-w-[600px]">
                {ledgerLive()
                  ? "DebtrixLedger holds a Merkle root and totals for each closed UTC day."
                  : "DebtrixLedger is written and tested, but it is not deployed yet: no root exists on chain today, and the day pages say so."}{" "}
                A challenge needs only the published leaf and its proof; a successful one marks the day disputed for everyone to see.
              </p>
              <Link href="/method#ledger" className="dx-more">
                What a challenge can and cannot prove <span className="ar">→</span>
              </Link>
            </div>
            <div>
              {[
                ["Publisher", "Publishes a closed day once. Can republish only after a challenge disputed it."],
                ["Anyone", "Rebuilds a day, and challenges a wrong leaf, order, total or transaction with a proof."],
                ["Nobody", "No owner, no admin key, no fee, no pause, no upgrade."],
              ].map(([w, t]) => (
                <div key={w} className="dx-power">
                  <svg width="40" height="40" viewBox="0 0 5 5" aria-hidden="true">
                    <rect x="0" y="0" width="2" height="2" fill="#ccff00" />
                    <rect x="2.5" y="0" width="2" height="2" fill="#ccff00" opacity="0.6" />
                    <rect x="0" y="2.5" width="2" height="2" fill="#ccff00" opacity="0.6" />
                    <rect x="3" y="3" width="1.6" height="1.6" fill="#ccff00" opacity="0.35" />
                  </svg>
                  <div>
                    <p className="who">{w}</p>
                    <p className="what">{t}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Highlight: the latest bad debt. */}
      <section className="dx-band">
        <div className="cx-wrap">
          {lastBad ? (
            <div className="dx-highlight" data-reveal data-testid="last-bad-debt">
              <div className="grid content-start gap-5">
                <p className="dx-eyebrow dx-green">Latest bad debt</p>
                <h2 className="dx-h2">
                  {amount(lastBad.badDebt, lastBad.loan.label)} written off in the {lastBad.collateral.label} / {lastBad.loan.label} market
                </h2>
                <p className="dx-lead">
                  {utc(lastBad.ts)}. The liquidation seized {amount(lastBad.seized, lastBad.collateral.label)} and repaid {amount(lastBad.repaid, lastBad.loan.label)};
                  the remaining debt was socialised to the market&apos;s lenders.
                </p>
                <Link href={`/market/${lastBad.marketId}`} className="dx-more">
                  Open the market <span className="ar">→</span>
                </Link>
              </div>
              <dl className="dx-kv content-start self-start">
                <dt>Bad debt (USD)</dt>
                <dd>{usdc(lastBad.badDebtUsd)}</dd>
                <dt>LLTV</dt>
                <dd>{pct(lastBad.lltv)}</dd>
                <dt>Caller</dt>
                <dd className="cx-mono">{short(lastBad.caller)}</dd>
                <dt>Block</dt>
                <dd className="cx-mono">{lastBad.block.toLocaleString("en-US")}</dd>
                <dt>Transaction</dt>
                <dd className="cx-mono">{short(lastBad.tx, 10, 6)}</dd>
              </dl>
            </div>
          ) : (
            <p className="cx-note">No liquidation on the tape has left bad debt.</p>
          )}
        </div>
      </section>

      {/* Recent days, 3 x 2. */}
      <section className="dx-sec">
        <div className="cx-wrap grid gap-10">
          <div className="flex flex-wrap items-end justify-between gap-4" data-reveal>
            <h2 className="dx-h2">Recent days</h2>
            <Link href="/day" className="dx-more">
              Every day <span className="ar">→</span>
            </Link>
          </div>
          <div className="dx-grid6">
            {days.slice(0, 6).map((d, i) => (
              <Link key={d.day} href={`/day/${dayLabel(d.day)}`} className="dx-dcard" data-reveal style={{ "--d": i % 3 } as React.CSSProperties}>
                <span className="cx-label">{dayLabel(d.day)} UTC</span>
                <span className="dx-h3">
                  {d.count} liquidation{d.count === 1 ? "" : "s"}
                </span>
                <div className="dx-bar">
                  <i style={{ width: `${(d.count / maxDay) * 100}%` }} />
                </div>
                <span className="text-[14px] text-[var(--color-muted)]">
                  {usdc(d.seizedUsd)} seized where priced · {d.badDebtCount ? `${d.badDebtCount} with bad debt` : "no bad debt"}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Gradient band with the only form on the page. */}
      <section className="dx-gradband">
        <div className="cx-wrap grid gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-center">
          <div className="grid gap-3">
            <h2 className="dx-h2">Read any transaction</h2>
            <p className="text-[17px] leading-[26px]">Paste a transaction hash. Your browser reads its receipt and rebuilds each liquidation in it, no wallet needed.</p>
          </div>
          <TxLookup feedMap={feedMap} />
        </div>
      </section>
    </>
  );
}

function LiqCard({ r, i }: { r: Row; i: number }) {
  return (
    <Link href={`/market/${r.marketId}`} className="dx-fcard" data-reveal style={{ "--d": i } as React.CSSProperties} data-testid="latest-card">
      <span className="cx-label">{utc(r.ts)}</span>
      <span className="dx-h3">
        {r.collateral.label} / {r.loan.label}
      </span>
      <dl className="dx-kv">
        <dt>Seized</dt>
        <dd>
          {amount(r.seized, r.collateral.label)} · {usdc(r.seizedUsd)}
        </dd>
        <dt>Repaid</dt>
        <dd>
          {amount(r.repaid, r.loan.label)} · {usdc(r.repaidUsd)}
        </dd>
        <dt>Discount</dt>
        <dd>{r.discount === null ? "no feed" : spct(r.discount)}</dd>
        <dt>Bad debt</dt>
        <dd className={r.hasBadDebt ? "cx-bad" : ""}>{r.hasBadDebt ? amount(r.badDebt, r.loan.label) : "none"}</dd>
      </dl>
      <div className="dx-card-foot">
        <span className="cx-mono text-[12.5px] text-[var(--color-dim)]">{short(r.tx, 8, 4)}</span>
        <span className="dx-more">
          Market <span className="ar">→</span>
        </span>
      </div>
    </Link>
  );
}
