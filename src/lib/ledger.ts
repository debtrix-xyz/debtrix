import type { Abi } from "viem";
import abi from "@/lib/contracts/ledger-abi.json";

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
  NotDirectLiquidate: "The contract cannot judge this transaction: it is not a direct liquidate call to Morpho with no callback.",
  NotNeighbour: "The extra leaf must be the leaf right before or after the challenged one.",
  UnsupportedTx: "Unsupported transaction envelope.",
  BadSignature: "The transaction signature is not valid.",
  BadRlp: "The raw transaction is not well-formed RLP.",
};

export const STATUS = ["None", "Published", "Disputed"] as const;
export const REASONS = ["None", "OutOfRange", "WrongDay", "Order", "Totals", "RawTx"] as const;
