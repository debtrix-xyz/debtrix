import { BRAND, CHAIN, TOKEN, hasGithub } from "@/config/brand";
import { LIQUIDATE_TOPIC, MORPHO, STOCK_FACTORY } from "@/config/chainfacts";
import { CONTRACTS, LEDGER_RULES, TEAM_WALLETS, ledgerLive } from "@/config/contracts";

export const dynamic = "force-static";

export function GET() {
  const lines = [
    `# ${BRAND.name}`,
    "",
    `> ${BRAND.slogan}`,
    "",
    "## What works",
    `- Liquidation tape: every Liquidate event of Morpho Blue (${MORPHO}, topic ${LIQUIDATE_TOPIC}) on ${CHAIN.name} (chain id ${CHAIN.id}), newest first: collateral seized, debt repaid, bad debt, caller, market.`,
    "- USD values come from the Chainlink round that was current at each block (found with getRoundData, no archive state needed), with the round's age. A token with no feed gets no dollar value.",
    "- Discount = seized value / repaid value - 1 at those rounds, shown next to the protocol incentive min(1.15, 1/(1 - 0.3 (1 - LLTV))) - 1.",
    `- Official stock tokens are recognised by runtime code hash plus Robinhood's factory (${STOCK_FACTORY}); never by ticker.`,
    "- One-click rebuild of the latest liquidation in the visitor's browser, straight from the chain; read any transaction by hash.",
    "- Positions close to liquidation: every open Morpho Blue borrow position re-read with its market's oracle, shown only as counts and totals per bucket, never as addresses.",
    `- Daily ledger: DebtrixLedger ${ledgerLive() ? CONTRACTS.ledger : "is written and tested, not deployed yet"}. One Merkle root + totals per closed UTC day; challenges for out-of-range index, wrong day, order, totals (up to ${LEDGER_RULES.maxFullLeaves} leaves) and the signed transaction of a direct liquidate call. No owner, admin, fee, pause or upgrade.`,
    "",
    "## Not claimed",
    "- Data, not advice. A market with no bad debt so far, a calm near-liquidation count or a matching root is not a safety guarantee.",
    "- Liquidations reached through routers or liquidator contracts (most of them) cannot be checked field by field on chain; the contract refuses to judge them.",
    "- A challenge needs the leaves the publisher used. If they are withheld, a wrong root shows as a mismatch on the day page but cannot be disputed on chain.",
    `- Team wallets: ${TEAM_WALLETS.length ? TEAM_WALLETS.map((w) => w.address).join(", ") : "none used yet"}.`,
    "",
    "## Links",
    `- Tape: ${BRAND.url}/tape`,
    `- Daily roots: ${BRAND.url}/day`,
    `- Close to liquidation: ${BRAND.url}/near`,
    `- Method: ${BRAND.url}/method`,
    `- Evidence: ${BRAND.url}/evidence`,
    `- JSON: ${BRAND.url}/api/tape, ${BRAND.url}/api/day/<YYYY-MM-DD>, ${BRAND.url}/api/near, ${BRAND.url}/api/proof`,
    `- Token: ${TOKEN.isLive ? BRAND.ca : "not launched"} (${BRAND.symbol}); token features are Concept.`,
    ...(hasGithub ? [`- Source: ${BRAND.github}`] : []),
    "",
  ];
  return new Response(lines.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
