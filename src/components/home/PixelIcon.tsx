/* Small isometric pixel icons, drawn for this site (stacks of cells in the brand green). */
const SHAPES: Record<string, [number, number, number][]> = {
  // [column, row, height]
  debt: [[0, 0, 1], [1, 0, 2], [2, 0, 3], [3, 0, 1]],
  near: [[0, 0, 3], [1, 0, 3], [2, 0, 2], [3, 0, 0]],
  discount: [[0, 0, 2], [1, 0, 1], [2, 0, 3], [3, 0, 2]],
  day: [[0, 0, 1], [1, 0, 1], [2, 0, 1], [3, 0, 1]],
};
export function PixelIcon({ kind, size = 64 }: { kind: keyof typeof SHAPES; size?: number }) {
  const cells = SHAPES[kind];
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="dx-ico">
      {cells.flatMap(([c, , h], i) =>
        Array.from({ length: Math.max(1, h) }, (_, k) => {
          const x = 6 + c * 13;
          const y = 50 - k * 11 - (h === 0 ? -6 : 0);
          const top = k === Math.max(1, h) - 1;
          return (
            <g key={`${i}-${k}`} opacity={h === 0 ? 0.35 : 1}>
              <rect x={x} y={y} width="11" height="10" fill={top ? "#ccff00" : "#7a9900"} />
              <rect x={x} y={y} width="11" height="3" fill={top ? "#eaff9e" : "#a8d400"} />
            </g>
          );
        }),
      )}
    </svg>
  );
}
