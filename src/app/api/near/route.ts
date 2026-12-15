import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { ok } from "@/lib/server/respond";
import { getNear } from "@/lib/server/near";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/* GET /api/near: open borrow positions grouped by how much of their borrowing limit they use. Aggregates only, no addresses. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "near", 20, 600))) return tooMany();
  const n = await getNear();
  return ok({ ...n, note: "Counts and totals only. Debt excludes interest accrued since each market's last update. A calm count is not a safety guarantee. Data, not advice." }, 60);
}
