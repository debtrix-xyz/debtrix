import { BRAND, CHAIN, TOKEN, hasGithub } from "@/config/brand";
import { MORPHO, LIQUIDATE_TOPIC } from "@/config/chainfacts";
import { CONTRACTS, DEPLOYED, EVIDENCE_TXS, LEDGER_RULES, ledgerLive } from "@/config/contracts";
import { allowPublic, tooMany } from "@/lib/guard";
import { rpcBatch } from "@/lib/feeds/rpc";
import { artifactFacts } from "@/lib/server/evidence";
import { ledgerBook } from "@/lib/server/ledgerBook";
import { getTape, snapshotInfo, statsOf } from "@/lib/server/tape";
import { getStore } from "@/lib/server/store";
import { ok } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* GET /api/proof: what this site reads and what it has seen, so anyone can check it against the chain. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 20, 600))) return tooMany();
  let chainId: number | null = null;
  let block: number | null = null;
  let ledgerCode: number | null = null;
  try {
    const calls = [
      { method: "eth_chainId", params: [] },
      { method: "eth_blockNumber", params: [] },
      ...(ledgerLive() ? [{ method: "eth_getCode", params: [CONTRACTS.ledger, "latest"] }] : []),
    ];
    const r = await rpcBatch<string>(calls);
    chainId = typeof r[0] === "string" ? Number(BigInt(r[0])) : null;
    block = typeof r[1] === "string" ? Number(BigInt(r[1])) : null;
    if (typeof r[2] === "string") ledgerCode = (r[2].length - 2) / 2;
  } catch {
    // reported as nulls
  }
  const tape = await getTape();
  const s = statsOf(tape.rows);
  const book = await ledgerBook();
  const a = artifactFacts();
  return ok(
    {
      project: BRAND.name,
      chain: { id: chainId, expected: CHAIN.id, latestBlock: block },
      reads: { morpho: MORPHO, liquidateTopic: LIQUIDATE_TOPIC },
      tape: { readBlock: tape.head, liquidations: s.count, badDebtLiquidations: s.badDebtCount, pricedCollateral: s.pricedCount, markets: s.markets, snapshot: snapshotInfo(), liveError: tape.liveError },
      ledger: ledgerLive()
        ? {
            address: CONTRACTS.ledger,
            deployBlock: CONTRACTS.deployBlock,
            deployTx: CONTRACTS.deployTx || null,
            publisher: DEPLOYED.publisher || null,
            runtimeBytes: ledgerCode,
            publishedDays: book.days.size,
            disputedDays: [...book.days.values()].filter((d) => d.status === "Disputed").length,
            rules: LEDGER_RULES,
          }
        : { address: null, note: "Not deployed yet.", creationCodeSha256: a.codeSha, creationCodeBytes: a.codeBytes },
      evidence: EVIDENCE_TXS,
      token: { symbol: BRAND.symbol, address: TOKEN.isLive ? BRAND.ca : null },
      source: hasGithub ? BRAND.github : null,
      commit: process.env.VERCEL_GIT_COMMIT_SHA || process.env.SOURCE_COMMIT || process.env.NEXT_PUBLIC_COMMIT || null,
    },
    15,
  );
}
