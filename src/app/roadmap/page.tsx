import { BRAND } from "@/config/brand";
import { Block, TextPage } from "@/components/site/Prose";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/roadmap",
  title: "Roadmap",
  description: `What ${BRAND.name} does today and what is planned. Planned items are not built.`,
});

const Planned = () => <span className="cx-chip">Planned</span>;
const Live = () => <span className="cx-chip ok">Working today</span>;
const Pending = () => <span className="cx-chip warn">Built, waiting for deploy</span>;
const Concept = () => <span className="cx-chip warn">Concept</span>;

export default function RoadmapPage() {
  return (
    <TextPage eyebrow="Roadmap" title="Roadmap" lead="Stage 1 is what this site does now. Stage 2 is planned: none of it is built, and it may change.">
      <Block title="Stage 1: the tape" tag={<Live />}>
        <p>
          Every Morpho Blue liquidation on Robinhood Chain since the first one, newest first, with collateral seized, debt repaid, the measured discount, the caller and
          bad debt; market pages; day pages; the one-click rebuild of the last liquidation in the browser; reading any transaction by hash; positions close to
          liquidation as aggregates; JSON at /api/tape, /api/day and /api/near.
        </p>
      </Block>
      <Block title="Stage 1: the daily ledger" tag={<Pending />}>
        <p>
          DebtrixLedger (one Merkle root and totals per closed UTC day, five kinds of challenge) is written and tested, and the publisher script is in the source. It
          starts when the owner deploys the contract and funds the publisher key with ETH for gas. Stage 1 is complete when at least seven days are published,
          the full history is backfilled, and one test challenge has been sent and listed on the evidence page.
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
