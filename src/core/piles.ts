/**
 * Pile arrangements and cap extents (spec §3.1).
 * Coordinates are relative to the column centre, in mm. Pure functions, no React.
 */
import type { ArrangementId, DesignInput, PileXY, Txt } from './types';

export const ARRANGEMENTS: { id: ArrangementId; n: number | null; label: Txt }[] = [
  { id: 'P2', n: 2, label: { vi: '2 cọc', en: '2 piles' } },
  { id: 'P3', n: 3, label: { vi: '3 cọc · tam giác đều', en: '3 piles · equilateral triangle' } },
  { id: 'P4', n: 4, label: { vi: '4 cọc · hình vuông', en: '4 piles · square' } },
  { id: 'P5', n: 5, label: { vi: '5 cọc · 4 góc + giữa', en: '5 piles · 4 corners + centre' } },
  { id: 'P6', n: 6, label: { vi: '6 cọc · lưới 3 × 2', en: '6 piles · 3 × 2 grid' } },
  { id: 'P8', n: 8, label: { vi: '8 cọc · lưới 4 × 2', en: '8 piles · 4 × 2 grid' } },
  { id: 'P9', n: 9, label: { vi: '9 cọc · lưới 3 × 3', en: '9 piles · 3 × 3 grid' } },
  { id: 'CUSTOM', n: null, label: { vi: 'Tự nhập tọa độ', en: 'Custom coordinates' } },
];

/** Arrangements whose coordinates depend on sy. */
export const USES_SY: Record<ArrangementId, boolean> = {
  P2: false, P3: false, P4: true, P5: true, P6: true, P8: true, P9: true, CUSTOM: false,
};

/** Round to 1 mm without producing −0. */
const mm = (v: number) => {
  const r = Math.round(v);
  return r === 0 ? 0 : r;
};

/**
 * Sort by row (y ascending), then x ascending, and number P1…Pn (spec §3.1).
 * Rows are grouped with a 0.5 mm tolerance so that rounding noise does not split a row.
 */
export function numberPiles(pts: { x: number; y: number }[]): PileXY[] {
  return pts
    .map((p) => ({ x: p.x, y: p.y }))
    .sort((a, b) => (Math.abs(a.y - b.y) > 0.5 ? a.y - b.y : a.x - b.x))
    .map((p, i) => ({ id: `P${i + 1}`, x: p.x, y: p.y }));
}

/**
 * Pile coordinates for a standard arrangement (spec §3.1), rounded to 1 mm and numbered P1…Pn.
 * CUSTOM has no formula: it returns the P4 pattern as a starting point for the coordinate table.
 */
export function generatePiles(arrangement: ArrangementId, sx: number, sy: number): PileXY[] {
  const hx = sx / 2;
  const hy = sy / 2;
  let raw: [number, number][];
  switch (arrangement) {
    case 'P2':
      raw = [[-hx, 0], [hx, 0]];
      break;
    case 'P3': {
      const h = (sx * Math.sqrt(3)) / 2;
      raw = [[-hx, -h / 3], [hx, -h / 3], [0, (2 * h) / 3]];
      break;
    }
    case 'P5':
      raw = [[-hx, -hy], [hx, -hy], [0, 0], [-hx, hy], [hx, hy]];
      break;
    case 'P6':
      raw = [-sx, 0, sx].flatMap((x) => [-hy, hy].map((y): [number, number] => [x, y]));
      break;
    case 'P8':
      raw = [-1.5 * sx, -0.5 * sx, 0.5 * sx, 1.5 * sx].flatMap((x) => [-hy, hy].map((y): [number, number] => [x, y]));
      break;
    case 'P9':
      raw = [-sx, 0, sx].flatMap((x) => [-sy, 0, sy].map((y): [number, number] => [x, y]));
      break;
    case 'P4':
    case 'CUSTOM':
    default:
      raw = [[-hx, -hy], [hx, -hy], [-hx, hy], [hx, hy]];
      break;
  }
  return numberPiles(raw.map(([x, y]) => ({ x: mm(x), y: mm(y) })));
}

/** Bounding box of the pile centres. Empty list → a zero box at the origin. */
export function pileBounds(piles: readonly { x: number; y: number }[]) {
  if (piles.length === 0) return { xMin: 0, xMax: 0, yMin: 0, yMax: 0 };
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  for (const p of piles) {
    if (p.x < xMin) xMin = p.x;
    if (p.x > xMax) xMax = p.x;
    if (p.y < yMin) yMin = p.y;
    if (p.y > yMax) yMax = p.y;
  }
  return { xMin, xMax, yMin, yMax };
}

/**
 * Plan extents of the cap (spec §3.1).
 * autoSize: capX = [x_min − D/2 − edge, x_max + D/2 + edge] (same along y).
 * Manual size: the L × B cap is centred on the bounding box of the pile centres.
 */
export function capExtents(
  input: Pick<DesignInput, 'piles' | 'D' | 'edge' | 'autoSize' | 'L' | 'B'>,
): { capX: [number, number]; capY: [number, number]; L: number; B: number } {
  const b = pileBounds(input.piles);
  if (input.autoSize) {
    const m = input.D / 2 + input.edge;
    const capX: [number, number] = [b.xMin - m, b.xMax + m];
    const capY: [number, number] = [b.yMin - m, b.yMax + m];
    return { capX, capY, L: capX[1] - capX[0], B: capY[1] - capY[0] };
  }
  const cx = (b.xMin + b.xMax) / 2;
  const cy = (b.yMin + b.yMax) / 2;
  return {
    capX: [cx - input.L / 2, cx + input.L / 2],
    capY: [cy - input.B / 2, cy + input.B / 2],
    L: input.L,
    B: input.B,
  };
}

/** Smallest centre-to-centre distance between two piles (Infinity for fewer than 2 piles). */
export function minPileSpacing(piles: readonly { x: number; y: number }[]): number {
  let m = Infinity;
  for (let i = 0; i < piles.length; i++) {
    for (let j = i + 1; j < piles.length; j++) {
      const d = Math.hypot(piles[i].x - piles[j].x, piles[i].y - piles[j].y);
      if (d < m) m = d;
    }
  }
  return m;
}
