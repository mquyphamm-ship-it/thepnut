/**
 * Geometry of the live plan preview of the input page (pure, no React): maps the engine's normalised input and
 * results (cap extents, piles, reactions, strut sub-nodes, group centroid) to SVG pixels. Nothing is computed here
 * that the engine already provides; the cap outline is result.geometry.capX / capY, the struts start at the
 * sub-node centres (xc, yc) of the result.
 *
 * Plan axes as everywhere in the app: x to the right (along L), y up (along B), origin = column centre.
 */
import type { DesignResult, PileShape } from '../../core/types';

export interface PlanBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PlanPile {
  id: string;
  /** Centre in px. */
  cx: number;
  cy: number;
  /** Half the drawn size (half side or radius), px. */
  half: number;
  /** Coordinates in mm (for titles). */
  x: number;
  y: number;
  /** Marked red: overlap, outside the cap, inside the column sub-node. */
  bad: boolean;
  /** R ≤ 0 in a valid result (no strut). */
  tension: boolean;
  /** ULS reaction (kN) of a valid result, else null. */
  R: number | null;
}

export interface PlanLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PlanStrut extends PlanLine {
  id: string;
}

export interface PlanDim extends PlanLine {
  /** Length in mm. */
  value: number;
}

export interface PlanView {
  width: number;
  height: number;
  /** px per mm. */
  scale: number;
  /** Column centre (plan origin), px. */
  origin: { x: number; y: number };
  cap: PlanBox | null;
  column: PlanBox | null;
  columnOutside: boolean;
  shape: PileShape;
  piles: PlanPile[];
  struts: PlanStrut[];
  /** Pile-group centroid (engine), with the eccentricity from the column centre. */
  centroid: { cx: number; cy: number; x: number; y: number; eccentric: boolean } | null;
  dimL: PlanDim | null;
  dimB: PlanDim | null;
  /** Axis lines through the column centre, px. */
  axisX: PlanLine;
  axisY: PlanLine;
  /** Font size of the pile labels (px); 0 = piles too small for a label. */
  labelSize: number;
  /** True when the reactions fit under the labels. */
  showR: boolean;
}

export interface PlanOptions {
  width?: number;
  minHeight?: number;
  maxHeight?: number;
  /** Padding around the drawing (px): room for the dimension lines on the right and at the bottom. */
  pad?: { t: number; r: number; b: number; l: number };
}

export interface PlanMarks {
  badPiles: ReadonlySet<string>;
  columnOutside: boolean;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Round to 0.1 px (stable SVG, no "-0"). */
const nn = (v: number) => {
  const r = Math.round(v * 10) / 10;
  return r === 0 ? 0 : r;
};

/** Eccentricity of the group centroid that counts as "off the column centre", mm (same as eccentricCentroid). */
export const ECCENTRIC_TOL = 1;

/**
 * Plan view of a result, or null when nothing can be drawn (no pile with both coordinates).
 * `marks` comes from inputIssues(result): piles drawn red and whether the column sticks out of the cap.
 */
export function planView(result: DesignResult, marks: PlanMarks, opts: PlanOptions = {}): PlanView | null {
  const W = opts.width ?? 520;
  const minH = opts.minHeight ?? 220;
  const maxH = opts.maxHeight ?? 420;
  const pad = opts.pad ?? { t: 28, r: 64, b: 56, l: 28 };
  const n = result.input;
  const D = isNum(n.D) && n.D > 0 ? n.D : 0;
  const pts = n.piles.filter((p) => isNum(p.x) && isNum(p.y));

  // ── Extents: cap, piles (± D/2), column ──
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  const grow = (x0: number, x1: number, y0: number, y1: number) => {
    if (![x0, x1, y0, y1].every(isNum)) return;
    xMin = Math.min(xMin, x0);
    xMax = Math.max(xMax, x1);
    yMin = Math.min(yMin, y0);
    yMax = Math.max(yMax, y1);
  };
  const [cx0, cx1] = result.geometry.capX;
  const [cy0, cy1] = result.geometry.capY;
  const capOk = [cx0, cx1, cy0, cy1].every(isNum) && cx1 - cx0 > 1 && cy1 - cy0 > 1;
  // Nothing to place without a pile that has both coordinates.
  if (pts.length === 0) return null;
  if (capOk) grow(cx0, cx1, cy0, cy1);
  for (const p of pts) grow(p.x - D / 2, p.x + D / 2, p.y - D / 2, p.y + D / 2);
  const colOk = isNum(n.ac) && n.ac > 0 && isNum(n.bc) && n.bc > 0;
  if (colOk) grow(-n.ac / 2, n.ac / 2, -n.bc / 2, n.bc / 2);
  if (!isNum(xMin) || !isNum(yMin)) return null;

  // ── Scale: fill the width, then the height between minH and maxH ──
  const spanX = Math.max(xMax - xMin, 1);
  const spanY = Math.max(yMax - yMin, 1);
  const availW = W - pad.l - pad.r;
  let k = availW / spanX;
  let H = pad.t + spanY * k + pad.b;
  if (H > maxH) {
    k = (maxH - pad.t - pad.b) / spanY;
    H = maxH;
  }
  H = Math.max(minH, Math.round(H));
  const ax = pad.l + availW / 2;
  const ay = pad.t + (H - pad.t - pad.b) / 2;
  const midX = (xMin + xMax) / 2;
  const midY = (yMin + yMax) / 2;
  const X = (x: number) => nn(ax + (x - midX) * k);
  const Y = (y: number) => nn(ay - (y - midY) * k);
  const box = (x0: number, x1: number, y0: number, y1: number): PlanBox => ({ x: X(x0), y: Y(y1), w: nn((x1 - x0) * k), h: nn((y1 - y0) * k) });

  // ── Piles ──
  const byId = new Map(result.piles.map((p) => [p.id, p]));
  const half = D > 0 ? Math.max(3, (D / 2) * k) : 3;
  const piles: PlanPile[] = pts.map((p) => {
    const r = result.ok ? byId.get(p.id) : undefined;
    return {
      id: p.id,
      cx: X(p.x),
      cy: Y(p.y),
      half: nn(half),
      x: p.x,
      y: p.y,
      bad: marks.badPiles.has(p.id),
      tension: !!r && !r.active,
      R: r ? r.R : null,
    };
  });

  // ── Struts: sub-node under the column → pile centre (valid results, piles in compression) ──
  const struts: PlanStrut[] = result.ok
    ? result.piles.filter((p) => p.active && isNum(p.xc) && isNum(p.yc)).map((p) => ({ id: p.id, x1: X(p.xc), y1: Y(p.yc), x2: X(p.x), y2: Y(p.y) }))
    : [];

  // ── Centroid (engine) ──
  // While a coordinate is missing the engine's invalid-input result counts that pile at 0: no centroid then.
  const g = result.geometry.centroid;
  const complete = pts.length === n.piles.length;
  const centroid =
    complete && isNum(g.x) && isNum(g.y)
      ? { cx: X(g.x), cy: Y(g.y), x: g.x, y: g.y, eccentric: Math.abs(g.x) > ECCENTRIC_TOL || Math.abs(g.y) > ECCENTRIC_TOL }
      : null;

  // ── Dimensions of the cap ──
  const dimL: PlanDim | null = capOk ? { x1: X(cx0), x2: X(cx1), y1: Y(cy0) + 26, y2: Y(cy0) + 26, value: cx1 - cx0 } : null;
  const dimB: PlanDim | null = capOk ? { x1: X(cx1) + 26, x2: X(cx1) + 26, y1: Y(cy1), y2: Y(cy0), value: cy1 - cy0 } : null;

  // ── Axes through the column centre, a little past the drawing ──
  const ox = X(0);
  const oy = Y(0);
  const axisX: PlanLine = { x1: nn(X(xMin) - 14), y1: oy, x2: nn(X(xMax) + 14), y2: oy };
  const axisY: PlanLine = { x1: ox, y1: nn(Y(yMax) - 14), x2: ox, y2: nn(Y(yMin) + 14) };

  const labelSize = half >= 8 ? Math.round(Math.min(12, Math.max(9, half * 0.62))) : 0;
  return {
    width: W,
    height: H,
    scale: k,
    origin: { x: ox, y: oy },
    cap: capOk ? box(cx0, cx1, cy0, cy1) : null,
    column: colOk ? box(-n.ac / 2, n.ac / 2, -n.bc / 2, n.bc / 2) : null,
    columnOutside: marks.columnOutside,
    shape: n.pileShape,
    piles,
    struts,
    centroid,
    dimL,
    dimB,
    axisX,
    axisY,
    labelSize,
    showR: result.ok && labelSize > 0 && half >= 20,
  };
}
