/*
 * Roadmap status of the daily ledger, derived only from facts the site reads: whether DebtrixLedger has an address, and the
 * days and challenges in its events (the same ledger book /evidence counts). Nothing here is typed by hand, so the status moves
 * on its own when the publisher sends roots.
 */

/** "1 leaf", "2 leaves", "0 days". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

/** Days with a published root that complete Stage 1 of the ledger. */
export const STAGE1_DAYS = 7;

export type LedgerStageInput = { live: boolean; publishedDays: number; disputedDays: number; challenges: number; readError: boolean };
export type LedgerStage = { chip: string; tone: "ok" | "warn" | ""; status: string };

export function ledgerStage(s: LedgerStageInput): LedgerStage {
  if (!s.live) {
    return {
      chip: "Built, not deployed",
      tone: "warn",
      status: "The contract is written and tested, but it has no address on chain yet, so no daily root exists.",
    };
  }
  if (s.readError && s.publishedDays === 0) {
    return { chip: "Deployed", tone: "warn", status: "The contract is deployed. Its events could not be read just now, so the number of published days is unknown at the moment." };
  }
  const challenged = `${plural(s.challenges, "challenge")} recorded${s.disputedDays ? `, ${plural(s.disputedDays, "day")} disputed` : ""}`;
  if (s.publishedDays === 0) {
    return {
      chip: "Deployed, no day published yet",
      tone: "warn",
      status: `The contract is deployed and its events are read live. No daily root has been published yet: the publisher has not sent its first publishDay. 0 of ${STAGE1_DAYS} days so far, ${challenged}.`,
    };
  }
  if (s.publishedDays < STAGE1_DAYS) {
    return {
      chip: `Publishing: ${s.publishedDays} of ${STAGE1_DAYS} days`,
      tone: "warn",
      status: `The contract is deployed and the publisher has started: ${plural(s.publishedDays, "day")} published on chain so far, ${challenged}.`,
    };
  }
  return {
    chip: "Publishing daily",
    tone: "ok",
    status: `The contract is deployed and ${plural(s.publishedDays, "day")} are published on chain, ${challenged}.`,
  };
}
