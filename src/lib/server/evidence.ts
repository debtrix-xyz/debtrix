import "server-only";
import { createHash } from "node:crypto";
import bytecode from "@/lib/contracts/bytecode.json";
import { ETH_USD_FEED } from "@/config/chainfacts";
import { CONTRACTS, EVIDENCE_TXS, ledgerLive } from "@/config/contracts";
import { rpc, rpcBatch } from "@/lib/feeds/rpc";

const sha = (hex: string) => createHash("sha256").update(Buffer.from(hex.replace(/^0x/, ""), "hex")).digest("hex");

/** Creation code: size and sha256 (the deploy data adds the publisher chosen at deploy and Morpho Blue). */
export function artifactFacts() {
  const b = bytecode as { DebtrixLedger: string; morpho: string };
  return { code: b.DebtrixLedger, codeBytes: (b.DebtrixLedger.length - 2) / 2, codeSha: sha(b.DebtrixLedger), morpho: b.morpho };
}

export type EvidenceRow = { hash: string; what: string; ok: boolean | null; gasUsed: number | null; feeWei: string | null; block: number | null; from: string | null };

/** Each listed team transaction, with gas and fee read from its receipt (never typed in). */
export async function evidenceRows(): Promise<EvidenceRow[]> {
  if (!EVIDENCE_TXS.length) return [];
  const rs = await rpcBatch<{ status: string; gasUsed: string; effectiveGasPrice: string; blockNumber: string; from: string } | null>(EVIDENCE_TXS.map((t) => ({ method: "eth_getTransactionReceipt", params: [t.hash] })));
  return EVIDENCE_TXS.map((t, i) => {
    const r = rs[i];
    if (!r || typeof r !== "object") return { hash: t.hash, what: t.what, ok: null, gasUsed: null, feeWei: null, block: null, from: null };
    return {
      hash: t.hash,
      what: t.what,
      ok: r.status === "0x1",
      gasUsed: Number(BigInt(r.gasUsed)),
      feeWei: (BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice)).toString(),
      block: Number(BigInt(r.blockNumber)),
      from: r.from.toLowerCase(),
    };
  });
}

/** ETH / USD from Chainlink with its update time; null when it cannot be read. */
export async function ethUsd(): Promise<{ usd: number; updatedAt: number } | null> {
  try {
    const raw = await rpc<string>("eth_call", [{ to: ETH_USD_FEED, data: "0xfeaf968c" }, "latest"]);
    return { usd: Number(BigInt(`0x${raw.slice(66, 130)}`)) / 1e8, updatedAt: Number(BigInt(`0x${raw.slice(194, 258)}`)) };
  } catch {
    return null;
  }
}

/** Runtime code size at the configured address (null before deploy or when unreadable). */
export async function ledgerCode(): Promise<number | null> {
  if (!ledgerLive()) return null;
  try {
    const c = await rpc<string>("eth_getCode", [CONTRACTS.ledger, "latest"]);
    return (c.length - 2) / 2;
  } catch {
    return null;
  }
}
