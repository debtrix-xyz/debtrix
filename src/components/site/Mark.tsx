/*
 * DEBTRIX mark: the owner's pixel "D" (public/brand/debtrix-mark-trim.webp, trimmed to its artwork, 248x256), used as a CSS
 * mask so it takes the brand lime or the current colour. The mark is one colour, so the mask keeps it intact.
 */
const MARK_RATIO = 248 / 256;

export function BrandMark({ size = 24, className = "", tone = "brand" }: { size?: number; className?: string; tone?: "brand" | "current" }) {
  const mask = "url(/brand/debtrix-mark-trim.webp) center / contain no-repeat";
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
      style={{
        width: Math.round(size * MARK_RATIO),
        height: size,
        background: tone === "brand" ? "#ccff00" : "currentColor",
        WebkitMask: mask,
        mask,
      }}
    />
  );
}

/** The name in the display face, as a wordmark. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`cx-wordmark ${className}`} aria-label="DEBTRIX">
      <span aria-hidden="true">DEBTRIX</span>
    </span>
  );
}

export function Logo({ size = 28, text = 22, className = "" }: { size?: number; text?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <BrandMark size={size} />
      <span style={{ fontSize: text, lineHeight: 1 }}>
        <Wordmark />
      </span>
    </span>
  );
}
