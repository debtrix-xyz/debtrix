import { getNear } from "@/lib/server/near";

/* Side box on the home page: open positions near or over their limit (aggregate only). */
export async function NearSide() {
  const n = await getNear();
  if (!n.ok) return <div className="dx-side cx-label">{n.error ?? "Open positions could not be read just now."}</div>;
  const near = n.buckets.find((b) => b.key === "95")!;
  const over = n.buckets.find((b) => b.key === "over")!;
  return (
    <div className="dx-side" data-testid="near-side">
      <span className="big">{near.count}</span>
      <span className="cx-label">open positions using 95–100% of their limit</span>
      <span className="mt-4 big">{over.count}</span>
      <span className="cx-label">over the limit at the last read (liquidatable)</span>
      <span className="mt-3 cx-label">of {n.open} open borrow positions; a calm count is not a safety guarantee</span>
    </div>
  );
}
