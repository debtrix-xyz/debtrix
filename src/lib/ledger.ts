import type { Abi } from "viem";
import abi from "@/lib/contracts/ledger-abi.json";
import judgeableJson from "../../contracts/judgeable.json";

/** DebtrixLedger ABI (copied from the forge build by scripts/contracts-artifacts.mjs). */
export const LEDGER_ABI = abi as Abi;

/** Plain words for each custom error of DebtrixLedger. */
export const ERROR_WORDS: Record<string, string> = {
  NotPublisher: "Only the publisher set at deploy can publish a day.",
  ZeroAddress: "An address argument was zero.",
  DayNotClosed: "That UTC day has not closed yet.",
  AlreadyPublished: "That day is already published and not disputed.",
  NotPublished: "That day is not in the Published state (never published, or already disputed).",
  BadTotals: "The totals do not fit the root (empty day rules, block range or bad-debt count).",
  RootMismatch: "These leaves do not rebuild the published root.",
  NotIncluded: "The leaf and proof do not verify under the published root.",
  NoFault: "The evidence checks out: the day is consistent with it, so nothing is disputed.",
  TooManyLeaves: "More than 512 leaves: a totals challenge cannot rebuild this day in one transaction.",
  HashMismatch: "The raw transaction does not hash to the leaf's transaction hash.",
  CannotJudge: "The contract cannot judge this transaction: it judges only a direct, callback-free liquidate call to Morpho on a market whose tokens and rate model are allowlisted.",
  NotNeighbour: "The extra leaf must be another leaf of the same day.",
  UnsupportedTx: "Unsupported transaction envelope.",
  BadSignature: "The transaction signature is not valid.",
  BadRlp: "The raw transaction is not well-formed RLP.",
};

export const STATUS = ["None", "Published", "Disputed"] as const;
export const REASONS = ["None", "OutOfRange", "WrongDay", "Order", "Totals", "RawTx"] as const;

/** Constructor allowlist (loan tokens, collateral tokens, interest rate model) of markets whose outer liquidation can be judged. */
export const JUDGEABLE: readonly { address: string; role: string; label: string }[] = judgeableJson.list;

const word = (v: string | number) => (typeof v === "number" ? v.toString(16) : v.toLowerCase().replace(/^0x/, "")).padStart(64, "0");
/** ABI-encoded constructor arguments (publisher, Morpho Blue, allowlist), without 0x. Same encoding as scripts/ctor-args.mjs. */
export function constructorArgs(publisher: string, morpho: string, list: readonly string[] = JUDGEABLE.map((j) => j.address)): string {
  return word(publisher) + word(morpho) + word(0x60) + word(list.length) + list.map(word).join("");
}
