import Link from "next/link";

export default function NotFound() {
  return (
    <div className="cx-wrap cx-page">
      <div className="cx-card grid min-h-[380px] place-items-center p-8 text-center">
        <div className="grid justify-items-center gap-3">
          <span className="cx-iconbtn" aria-hidden="true">
            ?
          </span>
          <h1 className="dx-h3">Page not found</h1>
          <p className="text-[15px] text-[var(--color-muted)]">This page does not exist. Market pages use the 32-byte Morpho market id; day pages use a UTC date (/day/2026-12-01).</p>
          <Link href="/tape" className="cx-btn mt-2">
            Back to the tape
          </Link>
        </div>
      </div>
    </div>
  );
}
