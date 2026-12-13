/**
 * Pure layout helpers of the four 2D drawings (no React): extents, dimension chains, θ arc, label angles, leader items.
 * Every engineering value comes from the DesignResult; this module only places it on the sheet.
 */
import type { BottomDirection, BurstLayout, DesignResult, PileResult } from '../../core/types';
import { stubColumn, stubPile } from './geom';
import { bottomLabel, bottomLine2, burstLabel, burstLine2, hasBars, leaderWidth, num } from './labels';
import type { LeaderItem } from './parts';
import type { DrawingStrings } from './strings';
import { distinct, textBox, textWidth, type Box, type View } from './svgMath';

/** Horizontal axis of an elevation or a section: x (elevation, A–A) or y (B–B). */
export type HAxis = 'x' | 'y';

/** Cap extent along a horizontal axis. */
export const capRange = (r: DesignResult, h: HAxis): [number, number] => (h === 'x' ? r.geometry.capX : r.geometry.capY);

/** Coordinate of a pile (bottom node) along a horizontal axis. */
export const pileAt = (p: PileResult, h: HAxis): number => (h === 'x' ? p.x : p.y);

/** Coordinate of the C-C-C sub-node of a pile (top node of its strut) along a horizontal axis. */
export const nodeAt = (p: PileResult, h: HAxis): number => (h === 'x' ? p.xc : p.yc);

/** Column half size along a horizontal axis. */
export const columnHalf = (r: DesignResult, h: HAxis): number => (h === 'x' ? r.input.ac : r.input.bc) / 2;

export interface LongExtent {
  lo: number;
  hi: number;
  zMin: number;
  zMax: number;
}

/**
 * World extent of an elevation or a section: the cap along `h` and z from the bottom of the pile stubs to the top of
 * the column stub (as the tool), merged with the Auto-fix candidate when one is previewed.
 */
export function longExtent(r: DesignResult, ghost: DesignResult | null | undefined, h: HAxis): LongExtent {
  const one = (d: DesignResult): LongExtent => {
    const [lo, hi] = capRange(d, h);
    const H = d.input.H;
    return { lo, hi, zMin: -stubPile(H), zMax: H + stubColumn(H) };
  };
  const a = one(r);
  if (!ghost) return a;
  const b = one(ghost);
  return { lo: Math.min(a.lo, b.lo), hi: Math.max(a.hi, b.hi), zMin: Math.min(a.zMin, b.zMin), zMax: Math.max(a.zMax, b.zMax) };
}

/** Plan extent (cap) merged with the Auto-fix candidate. */
export function planExtent(r: DesignResult, ghost: DesignResult | null | undefined): { x0: number; x1: number; y0: number; y1: number } {
  const [x0, x1] = r.geometry.capX;
  const [y0, y1] = r.geometry.capY;
  if (!ghost) return { x0, x1, y0, y1 };
  const [gx0, gx1] = ghost.geometry.capX;
  const [gy0, gy1] = ghost.geometry.capY;
  return { x0: Math.min(x0, gx0), x1: Math.max(x1, gx1), y0: Math.min(y0, gy0), y1: Math.max(y1, gy1) };
}

// ── Sheet margins ──────────────────────────────────────────────────────────

/**
 * Right padding (px) of a sheet whose leader column starts `gap` px right of the drawing: wide enough for the widest
 * leader text block plus a 12 px margin, never below `base` (the tool's padding). Keeps long second lines (English,
 * narrow stages) inside the sheet instead of clipped by the SVG viewport.
 */
export function leaderPad(items: readonly { l1: string; l2: string }[], gap: number, base: number): number {
  let w = 0;
  for (const it of items) w = Math.max(w, leaderWidth(it));
  return w > 0 ? Math.max(base, Math.ceil(gap + w + 12)) : base;
}

/** True when a label box lies inside the sheet W × H with a margin (labels outside it would be clipped). */
export const boxInside = (b: Box, W: number, H: number, margin = 4): boolean =>
  b.x0 >= margin && b.x1 <= W - margin && b.y0 >= margin && b.y1 <= H - margin;

/** Right end (px) of a sheet title block written at x (title 19 px, subtitle 12.5 px). */
export const titleEnd = (title: string, sub: string, x = 16): number => x + Math.max(textWidth(title, 19), textWidth(sub, 12.5));

// ── Labels clear of the drawing lines ──────────────────────────────────────

/** A drawn line of the sheet (screen px): x1, y1, x2, y2. */
export type Seg = readonly [number, number, number, number];

/** True when the segment passes through the box grown by `gap` px (Liang–Barsky clipping). */
export function boxHitsSegment(b: Box, s: Seg, gap = 0): boolean {
  const [x1, y1, x2, y2] = s;
  const x0 = b.x0 - gap;
  const xa = b.x1 + gap;
  const y0 = b.y0 - gap;
  const ya = b.y1 + gap;
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };
  return clip(-dx, x1 - x0) && clip(dx, xa - x1) && clip(-dy, y1 - y0) && clip(dy, ya - y1) && t0 <= t1;
}

/** True when the box keeps `gap` px clear of every line. */
export const boxClearOf = (b: Box, segs: readonly Seg[], gap = 2): boolean => !segs.some((s) => boxHitsSegment(b, s, gap));

/** The box moved down by dy px (up for dy < 0). */
export const shiftBox = (b: Box, dy: number): Box => ({ x0: b.x0, y0: b.y0 + dy, x1: b.x1, y1: b.y1 + dy });

/** Vertical nudges tried for a label, nearest first: 0, then up to `up` px upwards, then up to `down` px downwards. */
export function nudges(up: number, down: number, step = 2): number[] {
  const out = [0];
  for (let d = step; d <= up + 1e-9; d += step) out.push(-d);
  for (let d = step; d <= down + 1e-9; d += step) out.push(d);
  return out;
}

export interface PileTagOpts {
  /** Pile centre and radius (half side of a square pile), screen px. */
  cx: number;
  cy: number;
  rad: number;
  circ: boolean;
  /** Tag width and font size, px. */
  w: number;
  fs: number;
  /** Screen direction away from the column (−1 / +1): the strut runs from the pile centre towards it. */
  sx: number;
  sy: number;
  /** Lines the tag must keep clear of (cut lines, centre lines, bars, strut axes). */
  segs: readonly Seg[];
}

/**
 * Centre of a pile's id tag on the plan (screen px; the text baseline is 0.36·fs lower). The default cut lines A–A /
 * B–B, the centre lines and the strut axis run through the pile centre, so the tag goes into the quarter of the pile
 * away from the column, at the free spot nearest the middle of that quarter, clear of every line; then the other
 * quarters. When no spot is free, the spot crossed by the fewest lines (the centre, as before, included).
 */
export function pileTagSpot(o: PileTagOpts): { x: number; y: number } {
  const { cx, cy, rad, circ, w, fs } = o;
  const hw = w / 2;
  const hh = fs * 0.53;
  const minX = hw + 3;
  const minY = hh + 3;
  const box = (x: number, y: number): Box => textBox(x, y + fs * 0.36, w, fs, 'middle');
  const inside = (b: Box): boolean => {
    const m = 2;
    if (!circ) return b.x0 >= cx - rad + m && b.x1 <= cx + rad - m && b.y0 >= cy - rad + m && b.y1 <= cy + rad - m;
    const far = (u: number, v: number) => Math.hypot(u, v) <= rad - m;
    return far(b.x0 - cx, b.y0 - cy) && far(b.x1 - cx, b.y0 - cy) && far(b.x0 - cx, b.y1 - cy) && far(b.x1 - cx, b.y1 - cy);
  };
  const want = rad * 0.42;
  // about a dozen positions per axis whatever the pile size (2 px apart at least)
  const step = Math.max(2, rad / 12);
  const steps = (lo: number) => {
    const out: number[] = [];
    for (let v = lo; v <= rad; v += step) out.push(v);
    return out;
  };
  const xs = steps(minX);
  const ys = steps(minY);
  const quarters: [number, number][] = [
    [o.sx, o.sy],
    [o.sx, -o.sy],
    [-o.sx, o.sy],
    [-o.sx, -o.sy],
  ];
  const cands = xs.flatMap((dx) => ys.map((dy) => ({ dx, dy, d: Math.hypot(dx - want, dy - want) }))).sort((a, b) => a.d - b.d);
  const crossings = (b: Box) => o.segs.reduce((n, sg) => n + (boxHitsSegment(b, sg, 2) ? 1 : 0), 0);
  // no free spot: the one crossed by the fewest lines (the centre included), nearest the preferred quarter on a tie
  let best = { x: cx, y: cy, n: crossings(box(cx, cy)) };
  for (const [qx, qy] of quarters) {
    for (const c of cands) {
      const x = cx + qx * c.dx;
      const y = cy + qy * c.dy;
      const b = box(x, y);
      if (!inside(b)) continue;
      const n = crossings(b);
      if (n === 0) return { x, y };
      if (n < best.n) best = { x, y, n };
    }
  }
  return { x: best.x, y: best.y };
}

/**
 * Horizontal bar lines and bar dots of an elevation or a section, as segments across the cap (screen px): the rows of
 * the bars along h and of the cut bars (dots, when shown). A label is kept off them.
 */
export function barRowSegs(V: View, r: DesignResult, h: HAxis, dots: boolean): Seg[] {
  const { botLine, botDot, burLine, burDot } = longBars(r, h);
  const [lo, hi] = capRange(r, h);
  const xa = V.X(lo + r.input.cover);
  const xb = V.X(hi - r.input.cover);
  const zs: number[] = botLine.rows.filter((w) => w.n > 0).map((w) => w.z);
  if (dots) zs.push(...botDot.rows.filter((w) => w.n > 0 && w.pos.length > 0).map((w) => w.z));
  if (hasBars(burLine)) zs.push(...burLine.z);
  if (dots && hasBars(burDot)) zs.push(...burDot.z);
  return distinct(zs.filter(Number.isFinite)).map((z) => [xa, V.Y(z), xb, V.Y(z)] as const);
}

// ── Dimensions ─────────────────────────────────────────────────────────────

/**
 * Stops of a dimension chain along one axis: both cap faces and the distinct pile coordinates strictly inside the cap,
 * with the segment lengths as labels ((L − s)/2, s, (L − s)/2 for two piles).
 */
export function chainStops(lo: number, hi: number, at: readonly number[]): { stops: number[]; labels: string[] } {
  const inner = distinct(at.filter((v) => v > lo + 0.5 && v < hi - 0.5));
  const stops = [lo, ...inner, hi];
  const labels: string[] = [];
  for (let i = 1; i < stops.length; i++) labels.push(num(stops[i] - stops[i - 1]));
  return { stops, labels };
}

/** Cap edge → pile face segments at both ends of an axis (the "edge" of the input), when longer than 1 mm. */
export function edgeSegments(lo: number, hi: number, at: readonly number[], D: number): [number, number][] {
  const pts = at.filter(Number.isFinite);
  if (!pts.length || !(D > 0)) return [];
  const faceLo = Math.min(...pts) - D / 2;
  const faceHi = Math.max(...pts) + D / 2;
  const out: [number, number][] = [];
  if (faceLo - lo > 1) out.push([lo, faceLo]);
  if (hi - faceHi > 1 && faceHi > faceLo) out.push([faceHi, hi]);
  return out;
}

/** True when a cut at v lies inside the bar zone of the cap (between the covers): bars across the cut are shown. */
export const insideCover = (v: number, lo: number, hi: number, cover: number): boolean => v >= lo + cover - 1e-9 && v <= hi - cover + 1e-9;

// ── Labels along members, θ arc ────────────────────────────────────────────

/** Screen angle (deg) of a text written along the segment (x1, y1) → (x2, y2), kept upright (−90° … 90°). */
export function uprightAngle(x1: number, y1: number, x2: number, y2: number): number {
  let a = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  if (!Number.isFinite(a)) return 0;
  if (a > 90) a -= 180;
  else if (a <= -90) a += 180;
  return a;
}

export interface ThetaArc {
  /** SVG path of the arc. */
  d: string;
  /** Anchor of the label. */
  lx: number;
  ly: number;
  anchor: 'start' | 'end';
}

/**
 * Arc of the strut angle at the bottom node B (screen px) between the horizontal and the strut towards T, radius rr
 * (tool: arc of 30 px at the left C-C-T node). null when the strut is vertical or does not rise.
 */
export function thetaArc(bx: number, by: number, tx: number, ty: number, rr = 30): ThetaArc | null {
  const dx = tx - bx;
  const rise = by - ty;
  if (!(Math.abs(dx) > 0.5) || !(rise > 0.5) || !Number.isFinite(dx + rise)) return null;
  const sx = dx > 0 ? 1 : -1;
  const phi = Math.atan2(rise, Math.abs(dx));
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const x0 = bx + sx * rr;
  const x1 = bx + sx * rr * Math.cos(phi);
  const y1 = by - rr * Math.sin(phi);
  const d = `M${r1(x0)} ${r1(by)}A${rr} ${rr} 0 0 ${sx > 0 ? 0 : 1} ${r1(x1)} ${r1(y1)}`;
  const lr = rr + 8;
  return { d, lx: bx + sx * lr * Math.cos(phi / 2), ly: by - lr * Math.sin(phi / 2) + 4, anchor: sx > 0 ? 'start' : 'end' };
}

/**
 * Pile whose θ arc is drawn on the elevation: the marked pile when it forms an inclined strut, otherwise the left-most
 * such pile (the tool draws it at the left pile). Piles straight under the column (vertical strut) have no arc.
 */
export function arcPile(r: DesignResult, highlight: string | null | undefined): PileResult | null {
  const inclined = r.piles.filter((p) => p.active && Math.abs(p.x - p.xc) > 0.5 && p.theta > 0 && p.theta < Math.PI / 2 - 1e-6);
  if (!inclined.length) return null;
  const marked = highlight ? inclined.find((p) => p.id === highlight) : undefined;
  if (marked) return marked;
  return [...inclined].sort((a, b) => a.x - b.x || a.y - b.y)[0];
}

/** Width (px) of the plan band of a strut: 5 px plus up to 15 px in proportion to C / C_max. */
export function bandWidth(C: number, Cmax: number): number {
  if (!(Cmax > 0) || !(C > 0)) return 5;
  return 5 + 15 * Math.min(1, C / Cmax);
}

// ── Bars of an elevation or a section ──────────────────────────────────────

/**
 * Bars of a view along h: bars running along h are drawn as lines, bars running across h are cut (dots).
 * Along x: bottom X and bursting X are lines; bottom Y and bursting Y are dots. Along y: the reverse.
 */
export interface LongBarSet {
  botLine: BottomDirection;
  botDot: BottomDirection;
  burLine: BurstLayout;
  burDot: BurstLayout;
}

export const longBars = (r: DesignResult, h: HAxis): LongBarSet =>
  h === 'x'
    ? { botLine: r.bottom.X, botDot: r.bottom.Y, burLine: r.burst.X, burDot: r.burst.Y }
    : { botLine: r.bottom.Y, botDot: r.bottom.X, burLine: r.burst.Y, burDot: r.burst.X };

/** True when neither bursting direction has bars (nothing needed by force and no nominal bars of the standard). */
export const noBurstBars = (r: DesignResult): boolean => !hasBars(r.burst.X) && !hasBars(r.burst.Y);

/** Font size (px) and line pitch of the "no bursting bars" text (class nlab). */
export const NO_BURST_FS = 12;
export const NO_BURST_LH = 16;

/** Lines of the "no bursting bars" text: broken after the colon when wider than `room` px (B–B of a narrow cap). */
export function noBurstLines(text: string, room: number): string[] {
  const cut = text.indexOf(': ');
  return cut > 0 && textWidth(text, NO_BURST_FS) > room ? [text.slice(0, cut + 1), text.slice(cut + 2)] : [text];
}

/**
 * Leader labels of the bars of an elevation or a section along h (tool: drawLong / drawSecB). `dots` = the bars
 * across the view are shown (projection, or a cut inside the covers).
 */
export function longLeaderItems(V: View, r: DesignResult, h: HAxis, dots: boolean, s: DrawingStrings): LeaderItem[] {
  const { botLine, botDot, burLine, burDot } = longBars(r, h);
  const [, hi] = capRange(r, h);
  const xe = V.X(hi - r.input.cover) - 6;
  const items: LeaderItem[] = [];
  if (hasBars(burLine)) {
    const py = V.Y(burLine.z[0]);
    items.push({ px: xe, py, want: py - 26, l1: burstLabel(burLine, s), l2: burstLine2(burLine, s) });
  }
  if (dots && hasBars(burDot)) {
    const py = V.Y(burDot.z[Math.min(1, burDot.z.length - 1)]);
    items.push({ px: V.X(burDot.pos[burDot.pos.length - 1]), py, want: py + 10, l1: burstLabel(burDot, s), l2: burstLine2(burDot, s) });
  }
  const rowL = botLine.rows.find((w) => w.n > 0);
  if (rowL) {
    const py = V.Y(rowL.z);
    items.push({ px: xe, py, want: py + 34, l1: bottomLabel(botLine, s), l2: bottomLine2(botLine, s) });
  }
  const rowD = dots ? botDot.rows.find((w) => w.n > 0 && w.pos.length > 0) : undefined;
  if (rowD) {
    const py = V.Y(rowD.z);
    items.push({ px: V.X(rowD.pos[rowD.pos.length - 1]), py, want: py + 22, l1: bottomLabel(botDot, s), l2: bottomLine2(botDot, s) });
  }
  return items;
}
