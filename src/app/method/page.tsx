import Link from "next/link";
import { JUDGEABLE } from "@/lib/ledger";
import { CHAIN } from "@/config/brand";
import { LIQUIDATE_TOPIC, MORPHO, STOCK_CODEHASH, STOCK_FACTORY, USDG_USD_FEED, ETH_USD_FEED } from "@/config/chainfacts";
import { LEDGER_RULES } from "@/config/contracts";
import { Block, TextPage } from "@/components/site/Prose";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/method",
  title: "Method: how the liquidation tape is read and closed",
  description: `How DEBTRIX reads Morpho Blue liquidations on ${CHAIN.name}, prices them with the Chainlink round current at the block, measures the discount, and closes each UTC day in DebtrixLedger, including what a challenge can and cannot prove.`,
});

export default function MethodPage() {
  return (
    <TextPage
      eyebrow="Method"
      title="How the tape is read"
      lead={<>Every figure comes from {CHAIN.name} through plain event logs and eth_call. This page says which ones, and where the reading stops.</>}
    >
      <Block title="1. Which events">
        <p>
          Morpho Blue (<span className="cx-mono">{MORPHO}</span>) emits one Liquidate event (topic <span className="cx-mono">{LIQUIDATE_TOPIC.slice(0, 18)}…</span>) per
          liquidation, with the market id, the caller, the borrower, the repaid assets and shares, the seized collateral, and the bad debt written off in assets and
          shares. The tape reads all of them from the first block, with address-filtered log queries on the chain&apos;s official RPC, and keeps reading past its stored
          history every 45 seconds.
        </p>
        <p>
          The market of each event comes from Morpho&apos;s CreateMarket event or idToMarketParams(id): loan token, collateral token, oracle, rate model, LLTV. Token
          decimals and symbols are read from the tokens. A symbol is a label only: official Robinhood stock tokens are recognised by runtime code hash (
          <span className="cx-mono">{STOCK_CODEHASH.slice(0, 18)}…</span>) plus the factory (<span className="cx-mono">{STOCK_FACTORY.slice(0, 12)}…</span>) naming the
          address. Look-alike tokens that copy a symbol (several USDG copies exist) are shown by their own address.
        </p>
      </Block>
      <Block title="2. Prices" id="prices">
        <p>
          The chain&apos;s public RPC keeps no historical state, so a price &quot;at the block&quot; cannot be read with eth_call at that block. Instead the tape finds the
          Chainlink round that was current at the block&apos;s timestamp: a binary search over getRoundData inside the feed&apos;s current phase, keeping the last round
          updated at or before that time. The round id and its age are stored with the row.
        </p>
        <p>
          Stock tokens use their own Chainlink feed on this chain; WETH uses ETH / USD (<span className="cx-mono">{ETH_USD_FEED.slice(0, 12)}…</span>); USDG uses USDG / USD (
          <span className="cx-mono">{USDG_USD_FEED.slice(0, 12)}…</span>), not an assumed $1. A token with no feed gets no dollar value: it is shown in token units and
          left out of every dollar total, and the totals say how many rows were priced.
        </p>
      </Block>
      <Block title="3. Discount and incentive" id="discount">
        <p>
          <strong>Measured discount</strong> = value of the collateral seized ÷ value of the debt repaid − 1, both at the rounds above. It is what the liquidator received
          over what it paid, before its own gas and swap costs. It needs a feed on both sides.
        </p>
        <p>
          <strong>Protocol incentive</strong> = min(1.15, 1 ÷ (1 − 0.3 × (1 − LLTV))) − 1, Morpho Blue&apos;s fixed formula for the market. The two differ because the market&apos;s
          oracle and Chainlink&apos;s feed are not the same price source, and because the round current at the block may be minutes old.
        </p>
        <p>
          <strong>Bad debt</strong>: when the borrower&apos;s collateral is gone and debt remains, Morpho writes the rest off against the market&apos;s lenders in the same
          call. The tape flags every event with bad-debt shares above zero.
        </p>
      </Block>
      <Block title="4. Close to liquidation" id="near">
        <p>
          Every (market, borrower) pair that ever borrowed is collected from Morpho&apos;s Borrow events; open positions are re-read with position(), market() and the
          market oracle&apos;s price(). Debt uses Morpho&apos;s virtual shares; capacity = collateral × price ÷ 10^36 × LLTV. Positions are grouped by debt ÷ capacity. Only
          counts and dollar totals per group are shown, never an address. Interest since a market&apos;s last update is not added, so debt can read slightly low. A calm
          count is not a safety guarantee.
        </p>
      </Block>
      <Block title="5. Closing a day" id="ledger">
        <p>
          After a UTC day ends, its liquidations become leaves in (block, log index) order. Each leaf holds the day, its index, block, timestamp, log index, transaction
          hash, market, caller, borrower, the five amounts from the event, and repaid / seized / bad-debt USD with 6 decimals (0 where no feed). Leaf hash =
          keccak256(keccak256(abi.encode(leaf))); the tree is padded with zero hashes to a power of two. The publisher sends publishDay(day, root, totals) to
          DebtrixLedger. An empty day is published with a zero root and zero totals. A published day cannot be overwritten; only a day marked disputed can be
          republished, with a higher version.
        </p>
        <p>
          The day page rebuilds the same leaves in your browser from the chain and compares the root with the server and the ledger. The publisher runs the same code
          (keeper/publish.mjs) as this site.
        </p>
      </Block>
      <Block title="6. What a challenge can prove, and what it cannot" id="challenge">
        <p>Anyone can send a challenge. A successful one marks the day disputed; a failed one reverts and changes nothing. The contract proves:</p>
        <ul>
          <li>
            <strong>Out of range</strong>: a leaf included under the root with an index at or above the published count.
          </li>
          <li>
            <strong>Wrong day</strong>: a leaf whose day or timestamp is outside the UTC day, or whose block is outside the published first and last block.
          </li>
          <li>
            <strong>Order</strong>: two neighbouring leaves not in strictly increasing (block, log index) order.
          </li>
          <li>
            <strong>Totals</strong>: all leaves of a day with up to {LEDGER_RULES.maxFullLeaves} leaves, rebuilt on chain into the root, with sums that differ from the
            published totals.
          </li>
          <li>
            <strong>Signed transaction</strong>: the challenger supplies the raw signed transaction whose hash a leaf names. The day is disputed when that transaction was
            signed for another chain id (an honest day never names one). Otherwise the transaction must be in scope: a call from its signer straight to Morpho&apos;s
            liquidate() with empty callback data, on a market whose loan token, collateral token and interest rate model are all in the list fixed at deploy (
            {JUDGEABLE.length} contracts: USDG, the official stock tokens and the interest rate model). In scope nothing can run another liquidation inside the call, so
            it emits exactly one Liquidate event, and the day is disputed when a leaf naming it has another caller, borrower or market than the calldata, a different
            fixed input amount (seized assets or repaid shares), or when two leaves of the day name it.
          </li>
        </ul>
        <p>The contract refuses to judge (the call reverts, the day stays published):</p>
        <ul>
          <li>a raw transaction that does not hash to the leaf&apos;s transaction hash;</li>
          <li>
            a transaction to any address other than Morpho, or to another function: routers, liquidator contracts and multicalls, which is most real liquidations (about
            99% of the history);
          </li>
          <li>a liquidate() with callback data, or on a market outside the list: a callback, a token with transfer hooks or another rate model can run more liquidations inside the same transaction, so one transaction can honestly hold several leaves;</li>
          <li>amounts Morpho computes inside the call (the side not fixed by the caller, bad debt) and the USD fields: the chain keeps no state to check them against;</li>
          <li>a Liquidate event left out of the day: the totals check compares the leaves with the published totals, not with the chain;</li>
          <li>a day whose leaves are not available: a challenge needs the leaves the publisher used. If they are withheld, the day page shows the root as mismatched, but nothing can be disputed on chain.</li>
        </ul>
        <p>
          Assumptions behind &quot;exactly one Liquidate&quot;: in Morpho Blue&apos;s source the oracle&apos;s price() is a view function, so it is reached through a
          STATICCALL and cannot change state or liquidate; the allowlisted tokens have no transfer hooks; the allowlisted rate model makes no outside calls. The stock
          tokens can be upgraded by their issuer: if one ever gains a transfer hook, the the list is no longer safe to rely on and a new ledgerquot;exactly onethe list is no longer safe to rely on and a new ledgerquot; argument no longer holds and a new ledger with a new list must be deployed
          (nobody can edit the list of a deployed ledger).
        </p>
      </Block>
      <Block title="7. Limits">
        <p>
          Morpho Blue only. Prices are Chainlink&apos;s, not the market oracle&apos;s. Data, not advice: a market with no bad debt so far is not a safety guarantee, and nothing
          here recommends a market. See the <Link className="cx-link" href="/evidence">evidence page</Link> for the contract and every address read.
        </p>
      </Block>
    </TextPage>
  );
}
