/*
 * DEBTRIX mark, drawn for this project: a pixel "D" built from square cells, with one cell broken off at the lower right (a
 * position's collateral seized and carried away). Cells take the current colour, or green for the brand version.
 */
const CELLS: [number, number][] = [
  [0, 0], [1, 0], [2, 0], [3, 0],
  [0, 1], [4, 1],
  [0, 2], [4, 2],
  [0, 3], [4, 3],
  [0, 4], [1, 4], [2, 4],
];
export const MARK_CELLS = CELLS;
/** The cell that left the block, offset down and right. */
export const MARK_LOOSE: [number, number] = [4.35, 4.35];

export function BrandMark({ size = 24, className = "", tone = "brand" }: { size?: number; className?: string; tone?: "brand" | "current" }) {
  const fill = tone === "brand" ? "#ccff00" : "currentColor";
  return (
    <svg width={size} height={size} viewBox="-0.3 -0.3 5.9 5.9" className={className} aria-hidden="true">
      {CELLS.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x + 0.06} y={y + 0.06} width="0.88" height="0.88" fill={fill} />
      ))}
      <rect x={MARK_LOOSE[0]} y={MARK_LOOSE[1]} width="0.88" height="0.88" fill={fill} opacity="0.55" />
    </svg>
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
