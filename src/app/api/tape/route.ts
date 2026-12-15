import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { bad, ok } from "@/lib/server/respond";
import { getTape, statsOf } from "@/lib/server/tape";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/*
 * GET /api/tape?limit=100&before=<block>&market=<id>&baddebt=1: liquidations newest first, with USD figures and the Chainlink
 * round used for each side. limit 1..500.
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "tape", 30, 1200))) return tooMany();
  const sp = new URL(request.url).searchParams;
  const limit = Number(sp.get("limit") ?? 100);
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) return bad("limit must be 1..500.");
  const before = sp.get("before");
  if (before !== null && !/^\d{1,12}$/.test(before)) return bad("before must be a block number.");
  const market = sp.get("market")?.toLowerCase() ?? null;
  if (market !== null && !/^0x[0-9a-f]{64}$/.test(market)) return bad("market must be a 32-byte id.");
  const tape = await getTape();
  let rows = tape.rows;
  if (market) rows = rows.filter((r) => r.marketId === market);
  if (sp.get("baddebt") === "1") rows = rows.filter((r) => r.hasBadDebt);
  if (before !== null) rows = rows.filter((r) => r.block < Number(before));
  const s = statsOf(rows);
  return ok(
    {
      readBlock: tape.head,
      readAt: tape.readAt,
      liveError: tape.liveError,
      unreadRanges: tape.unread,
      stats: s,
      note: "USD figures use the Chainlink round current at each block; null where a token has no feed. Data, not advice.",
      liquidations: rows.slice(0, limit).map(({ raw, ...r }) => ({ ...r, prices: raw.prices ?? null })),
    },
    20,
  );
}
