import Link from "next/link";
import { BRAND, explorerAddress } from "@/config/brand";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { Block, TextPage } from "@/components/site/Prose";
import { ledgerBook } from "@/lib/server/ledgerBook";
import { STAGE1_DAYS, ledgerStage } from "@/lib/stage";
import { pageMeta } from "@/lib/seo";

// The ledger status is read from DebtrixLedger's events at request time.
export const dynamic = "force-dynamic";

export const metadata = pageMeta({
  path: "/roadmap",
  title: "Roadmap",
  description: `What ${BRAND.name} does today and what is planned. Planned items are not built.`,
});

const Planned = () => <span className="cx-chip">Planned</span>;
const Live = () => <span className="cx-chip ok">Working today</span>;
const Concept = () => <span className="cx-chip warn">Concept</span>;

export default async function RoadmapPage() {
  const book = await ledgerBook();
  const days = [...book.days.values()];
  const stage = ledgerStage({
    live: ledgerLive(),
    publishedDays: days.length,
    disputedDays: days.filter((d) => d.status === "Disputed").length,
    challenges: days.reduce((n, d) => n + d.challenges.length, 0),
    readError: Boolean(book.error),
  });
  return (
    <TextPage eyebrow="Roadmap" title="Roadmap" lead="Stage 1 is what this site does now. Stage 2 is planned: none of it is built, and it may change.">
      <Block title="Stage 1: the tape" tag={<Live />}>
        <p>
          Every Morpho Blue liquidation on Robinhood Chain since the first one, newest first, with collateral seized, debt repaid, the measured discount, the caller and
          bad debt; market pages; day pages; the one-click rebuild of the last liquidation in the browser; reading any transaction by hash; positions close to
          liquidation as aggregates; JSON at /api/tape, /api/day and /api/near.
        </p>
      </Block>
      <Block title="Stage 1: the daily ledger" tag={<span className={`cx-chip ${stage.tone}`} data-testid="ledger-stage">{stage.chip}</span>}>
        <p>
          DebtrixLedger keeps one Merkle root and totals per closed UTC day, open to five kinds of challenge
          {ledgerLive() ? (
            <>
              {" "}(
              <a className="cx-link cx-mono" href={explorerAddress(CONTRACTS.ledger)} target="_blank" rel="noreferrer">
                {CONTRACTS.ledger}
              </a>
              )
            </>
          ) : null}
          . {stage.status}
        </p>
        <p>
          Stage 1 is complete when at least {STAGE1_DAYS} days are published, the full history is backfilled, and one test challenge has been sent and listed on
          the <Link className="cx-link" href="/evidence">evidence page</Link>.
        </p>
      </Block>
      <Block title="Large-liquidation notifications" tag={<><Planned /> <Concept /></>}>
        <p>
          A message when a liquidation above a size you choose, or any bad debt, lands on the tape. Planned as a {BRAND.symbol} token feature (Concept); not built. The
          tape itself stays free.
        </p>
      </Block>
      <Block title="History API for builders" tag={<><Planned /> <Concept /></>}>
        <p>Filters, longer pages and day exports, paid in {BRAND.symbol} (Concept). The current JSON endpoints stay free.</p>
      </Block>
      <Block title="Other lending protocols" tag={<Planned />}>
        <p>Further lending markets on Robinhood Chain, read the same way and published in the same daily root.</p>
      </Block>
    </TextPage>
  );
}
