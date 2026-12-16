import { BRAND, CHAIN, LAUNCHPAD, TOKEN, buyUrl } from "@/config/brand";
import { CaPill } from "@/components/site/CaPill";
import { Block, TextPage } from "@/components/site/Prose";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/token",
  title: `${BRAND.symbol}, the ${BRAND.name} token`,
  description: `${BRAND.symbol}, the ${BRAND.name} token: its contract address on ${CHAIN.name}, and token features labelled Concept. The tape is free and needs no token.`,
});

const Concept = () => <span className="cx-chip warn">Concept</span>;

export default function TokenPage() {
  return (
    <TextPage
      eyebrow="Token"
      title={`${BRAND.symbol}, the ${BRAND.name} token`}
      lead={<>The tape, the day rebuild and every challenge need no token: reading is free, and a challenge costs only gas in ETH on {CHAIN.name}.</>}
    >
      <section className="cx-card grid gap-4 p-6" data-testid="token-card">
        <h2 className="cx-h3">Token address</h2>
        <CaPill testid="ca-pill-token" />
        <p className="text-[14px] leading-6 text-[var(--color-muted)]">
          {TOKEN.isLive
            ? `This is the only address of ${BRAND.symbol}. Any other address using the name is not ours. We never send the first DM.`
            : `${BRAND.symbol} has not launched. Until an address appears here, any token using the name is not ours. Launchpad: TBA.`}
        </p>
        <div>
          {TOKEN.isLive ? (
            <a className="cx-btn primary lg" href={buyUrl()} target="_blank" rel="noreferrer">
              Open on {LAUNCHPAD.name}
            </a>
          ) : (
            <span className="cx-btn lg" aria-disabled="true">
              At launch
            </span>
          )}
        </div>
      </section>
      <Block title="Token features" tag={<Concept />}>
        <p>
          Concept, not built. Ideas for what {BRAND.symbol} could pay for, on top of the free tape: notifications when a large liquidation or a new bad debt lands, and an
          API with history and filters for builders, paid in {BRAND.symbol}. The tape, the day pages and the challenge stay free.
        </p>
        <p>
          Nothing here is a promise of value, return or price. {BRAND.symbol} gives no share of any fee (DebtrixLedger charges none) and no rights over the contract (it
          has no owner).
        </p>
      </Block>
    </TextPage>
  );
}
