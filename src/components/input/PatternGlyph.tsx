import { generatePiles } from '../../core/piles';
import type { ArrangementId, PileShape, PileXY } from '../../core/types';

export interface PatternGlyphProps {
  /** Draw this standard layout (sx = sy). */
  arrangement?: ArrangementId;
  /** …or these coordinates (any unit). */
  piles?: readonly Pick<PileXY, 'x' | 'y'>[];
  shape?: PileShape;
  width?: number;
  height?: number;
  className?: string;
}

/** A free-form layout used for the "Tự nhập" tile. */
const CUSTOM_SAMPLE = [
  { x: -1, y: -0.55 },
  { x: 0.35, y: -0.75 },
  { x: 1.05, y: 0.1 },
  { x: -0.4, y: 0.7 },
];

/**
 * Tiny plan of a pile layout: cap outline + pile dots, in currentColor. Decorative (aria-hidden); the owner labels it.
 */
export function PatternGlyph({ arrangement, piles, shape = 'CIRCULAR', width = 44, height = 30, className }: PatternGlyphProps) {
  const custom = !piles && arrangement === 'CUSTOM';
  const pts = (piles ?? (custom ? CUSTOM_SAMPLE : generatePiles(arrangement ?? 'P2', 1, 1))).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const r = 2.6;
  const margin = r + 3.5; // dot radius + cap edge
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x0 = pts.length ? Math.min(...xs) : 0;
  const x1 = pts.length ? Math.max(...xs) : 0;
  const y0 = pts.length ? Math.min(...ys) : 0;
  const y1 = pts.length ? Math.max(...ys) : 0;
  const spanX = x1 - x0;
  const spanY = y1 - y0;
  const availW = width - 2 * margin - 2;
  const availH = height - 2 * margin - 2;
  const k = Math.min(spanX > 0 ? availW / spanX : Infinity, spanY > 0 ? availH / spanY : Infinity);
  const scale = Number.isFinite(k) ? k : 0;
  const cx = width / 2;
  const cy = height / 2;
  const X = (x: number) => cx + (x - (x0 + x1) / 2) * scale;
  const Y = (y: number) => cy - (y - (y0 + y1) / 2) * scale; // plan y points up
  const capW = spanX * scale + 2 * margin;
  const capH = spanY * scale + 2 * margin;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className={className} focusable="false">
      <rect
        x={cx - capW / 2}
        y={cy - capH / 2}
        width={capW}
        height={capH}
        rx={2}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.2}
        strokeDasharray={custom ? '3 2' : undefined}
        opacity={0.75}
      />
      {pts.map((p, i) =>
        shape === 'SQUARE' ? (
          <rect key={i} x={X(p.x) - r} y={Y(p.y) - r} width={2 * r} height={2 * r} fill="currentColor" />
        ) : (
          <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={r} fill="currentColor" />
        ),
      )}
    </svg>
  );
}
