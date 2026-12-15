import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { bad, ok } from "@/lib/server/respond";
import { dayView } from "@/lib/server/day";
import { leafToJson, parseDay } from "@/lib/tape/leaf";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* GET /api/day/2026-12-01: the day's leaves, root and totals as this server computes them, and the ledger's record. */
export async function GET(request: Request, { params }: { params: Promise<{ d: string }> }) {
  if (!(await allowPublic(getStore(), request, "day", 30, 1200))) return tooMany();
  const { d } = await params;
  const day = parseDay(d);
  if (day === null) return bad("Use a UTC date: /api/day/2026-12-01.");
  const v = await dayView(day);
  return ok(
    {
      day: v.day,
      date: d,
      closed: v.closed,
      complete: v.complete,
      root: v.root,
      totals: v.totals,
      leaves: v.leaves.map(leafToJson),
      ledger: v.ledgerLive ? (v.onChain ?? { status: "not published" }) : { status: "ledger not deployed" },
      ledgerError: v.ledgerError,
    },
    30,
  );
}
