import { isAddress } from "@/config/brand";

/*
 * DebtrixLedger on Robinhood Chain. Address, deploy block and deploy transaction live here (one place); every page,
 * /api/proof and llms.txt read them. Deployed 16 Dec 2026 (block time 2026-12-15 18:16 UTC), checked with scripts/verify-deployment.mjs.
 *
 * Constructor (fixed at deploy): the publisher address and Morpho Blue. The publisher can only publish closed UTC days and
 * republish a day after a successful challenge. Challenges are open to anyone. No owner, admin, fee, pause or upgrade.
 */
export const DEPLOYED = {
  // deployed 16 Dec 2026
  ledger: "0xcc170685f6cff6ae0b22e2ac381d7285b230865e" as string,
  deployBlock: 138874102,
  deployTx: "0x62f0c07dae2a5401d9aaa6734d9f1573226d682e6bd681da02b539d3d666c683" as string,
  /** The publisher address passed to the constructor (the team's publisher key), read back from the contract at deploy. */
  publisher: "0x0416a1034ee1008fadf02268227a8c6f7da9f0a7" as string,
};

/** Local end-to-end runs (anvil, RPC on 127.0.0.1) may point the site at their own deployment. Ignored on any other RPC. */
const LOCAL_RPC = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL ?? "");
const localLedger = LOCAL_RPC ? (process.env.NEXT_PUBLIC_DEBTRIX_LOCAL_LEDGER ?? "") : "";

export const CONTRACTS = {
  ledger: (isAddress(localLedger) ? localLedger : DEPLOYED.ledger).toLowerCase() as `0x${string}` | "",
  deployBlock: isAddress(localLedger) ? Number(process.env.NEXT_PUBLIC_DEBTRIX_LOCAL_BLOCK ?? 0) : DEPLOYED.deployBlock,
  deployTx: isAddress(localLedger) ? "" : DEPLOYED.deployTx,
};

export const ledgerLive = () => isAddress(CONTRACTS.ledger);

/** One sentence about the ledger state for meta descriptions and llms.txt; it follows the deploy state. */
export function ledgerSentence(): string {
  return ledgerLive()
    ? "Daily roots are read from the DebtrixLedger contract's events on Robinhood Chain."
    : "The DebtrixLedger contract is written and tested but not deployed yet, so no daily root exists on chain yet. The tape itself reads Morpho's events live.";
}

/** Contract constants, equal to DebtrixLedger. */
export const LEDGER_RULES = { daySec: 86_400, maxFullLeaves: 512, maxDepth: 20 } as const;

/**
 * Team transactions shown on /evidence once they exist: hash + what it proves. Gas is read from each receipt at request time,
 * never typed here.
 */
export const EVIDENCE_TXS: { hash: string; what: string }[] = [
  // deployed 16 Dec 2026
  { hash: "0x62f0c07dae2a5401d9aaa6734d9f1573226d682e6bd681da02b539d3d666c683", what: "Deploy DebtrixLedger (publisher, Morpho Blue, 18-entry allowlist)" },
];

/** The team's own wallets (publisher included). Filled before a team wallet sends anything; never removed. */
export const TEAM_WALLETS: { address: string; note: string }[] = [
  { address: "0x0674c5f724290c708e7007e06ea599d98115edea", note: "deployer" },
  { address: "0x0416a1034ee1008fadf02268227a8c6f7da9f0a7", note: "publisher" },
];
export const TEAM_SET: ReadonlySet<string> = new Set(TEAM_WALLETS.map((w) => w.address.toLowerCase()));
