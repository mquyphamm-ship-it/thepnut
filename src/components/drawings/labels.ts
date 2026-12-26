/**
 * Texts of the drawing labels built from a DesignResult (pure, no React): bar marks of the leaders, reactions.
 * Numbers are glued to their units with a no-break space; negative numbers use a real minus sign.
 */
import { fmt, NBSP } from '../../core/format';
import type { BottomDirection, BurstLayout, PileResult } from '../../core/types';
import { rowCounts, bottomPitch } from './geom';
import type { DrawingStrings } from './strings';
import { textWidth } from './svgMath';

/** Fixed decimals with a typographic minus sign ("−120"). */
export const num = (v: number, digits = 0): string => fmt(v, digits).replace('-', '−');

/** "2300 kN" */
export const kN = (v: number): string => `${num(v)}${NBSP}kN`;

/** Bottom tie bars along L: "2 hàng × 4Φ25" or "2 hàng (5 + 4)Φ25" (the tool's botLabel). */
export function bottomXLabel(b: BottomDirection, s: DrawingStrings): string {
  const ns = rowCounts(b);
  if (!ns.length) return `${b.n}Φ${b.phi}`;
  return ns.every((n) => n === ns[0]) ? s.bottomRows(ns.length, ns[0], b.phi) : s.bottomRowsMixed(ns.length, ns, b.phi);
}

/** Bottom bars along B: "8Φ25 a350" for one row, the row form otherwise. */
export function bottomYLabel(b: BottomDirection, s: DrawingStrings): string {
  const ns = rowCounts(b);
  if (ns.length > 1) return bottomXLabel(b, s);
  const pitch = bottomPitch(b);
  return pitch !== null ? s.bottomBars(b.n, b.phi, num(pitch)) : `${b.n}Φ${b.phi}`;
}

/** Bursting bars along L: "4 lớp × 6Φ16". */
export const burstXLabel = (b: BurstLayout, s: DrawingStrings): string => s.layers(b.layers, b.perLayer, b.phi);

/**
 * Bursting bars along B: "4 lớp × 26Φ16 a100" over the whole length; by zones over the strut projections
 * "4 lớp × 4Φ16 (2 + 2) a413" — the split per zone, and the pitch when it is the same in every zone.
 */
export function burstYLabel(b: BurstLayout, s: DrawingStrings): string {
  const live = b.zones.filter((zn) => zn.n > 0);
  if (live.length === 0) return b.pitch !== null ? s.layersPitch(b.layers, b.perLayer, b.phi, num(b.pitch)) : s.layers(b.layers, b.perLayer, b.phi);
  const split = live.length > 1 ? ` (${live.map((zn) => zn.n).join(' + ')})` : '';
  const pitches = new Set(live.map((zn) => Math.round(zn.pitch)));
  const base = `${s.layers(b.layers, b.perLayer, b.phi)}${split}`;
  return pitches.size === 1 && live.some((zn) => zn.n > 1) ? `${base} ${s.pitchMark(num(live[0].pitch))}` : base;
}

/** True when a bursting layout has bars to draw. */
export const hasBars = (b: BurstLayout): boolean => b.layers > 0 && b.perLayer > 0 && b.z.length > 0 && b.pos.length > 0;

/**
 * Reaction of the piles that coincide on an elevation: "R = 2300 kN", "R = 1150 kN (×2)" for equal piles one behind
 * the other, "R = 900 … 1400 kN" when they differ; "· kéo" marks a group in tension.
 */
export function reactionLabel(piles: readonly PileResult[], s: DrawingStrings): string {
  if (!piles.length) return '';
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of piles) {
    lo = Math.min(lo, p.R);
    hi = Math.max(hi, p.R);
  }
  const tension = hi < 0 ? ` · ${s.tension}` : '';
  if (hi - lo < 0.5) return `R = ${kN(hi)}${piles.length > 1 ? ` (×${piles.length})` : ''}${tension}`;
  return `R = ${num(lo)} … ${kN(hi)}${tension}`;
}

/** Width of a leader's text block (px): first line 14 px, second line 12 px, plus the gap to the elbow. */
export const leaderWidth = (l: { l1: string; l2: string }): number => Math.max(textWidth(l.l1, 14), textWidth(l.l2, 12)) + 10;

/** Ids of a group of piles: "P1, P3". */
export const pileIds = (piles: readonly PileResult[]): string => piles.map((p) => p.id).join(', ');

/** Reaction value(s) of a group without the unit, for accessible names: "2300" or "900 … 1400". */
export function reactionValue(piles: readonly PileResult[]): string {
  if (!piles.length) return '';
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of piles) {
    lo = Math.min(lo, p.R);
    hi = Math.max(hi, p.R);
  }
  return hi - lo < 0.5 ? num(hi) : `${num(lo)} … ${num(hi)}`;
}

/**
 * Strut force of the piles whose struts coincide on a drawing: "C = 2844 kN", "C = 3228 kN (×2)" for equal struts,
 * "C = 1614 … 3040 kN" when they differ. Piles without a strut are ignored.
 */
export function strutForceLabel(piles: readonly PileResult[]): string {
  const act = piles.filter((p) => p.active);
  if (!act.length) return '';
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of act) {
    lo = Math.min(lo, p.C);
    hi = Math.max(hi, p.C);
  }
  if (hi - lo < 0.5) return `C = ${kN(hi)}${act.length > 1 ? ` (×${act.length})` : ''}`;
  return `C = ${num(lo)} … ${kN(hi)}`;
}

/** Column load: "N_{ULS} = 4600 kN". */
/** "593 kN" for equal values, "560 … 593 kN" when the piles of a group differ. */
function kNRange(vals: number[]): string {
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  return hi - lo < 0.5 ? kN(hi) : `${num(lo)} … ${kN(hi)}`;
}

/**
 * Lateral (bursting) forces of a strut, shown beside its compression C (user request 26/12/2026): the transverse
 * tension perpendicular to the strut axis, in the plane of the strut and out of it (spec §7, engine p.burst):
 * "T_{in} = 593 kN · T_{out} = 203 kN".
 */
export function strutBurstLabel(piles: readonly PileResult[]): string {
  const act = piles.filter((p) => p.active);
  if (!act.length) return '';
  return `T_{in} = ${kNRange(act.map((p) => p.burst.inPlane.T))} · T_{out} = ${kNRange(act.map((p) => p.burst.outPlane.T))}`;
}

export const axialLabel = (N: number): string => `N_{ULS} = ${kN(N)}`;

/** Column moment: "M_{y} = 300 kN·m". */
export const momentLabel = (axis: 'x' | 'y', M: number): string => `M_{${axis}} = ${num(M)}${NBSP}kN·m`;

/**
 * Strut angle of a pile: "θ = 53.96°". When the drawing shows a projection of the strut (it leaves the drawing
 * plane), the true angle is marked: "θ = 44.20° (thực)".
 */
export function thetaLabel(p: PileResult, s: DrawingStrings, projected: boolean): string {
  const deg = (p.theta * 180) / Math.PI;
  return `θ = ${num(deg, 2)}°${projected ? ` (${s.trueAngle})` : ''}`;
}

/** Bar label of a bottom direction (X: rows, Y: bars and pitch). */
export const bottomLabel = (b: BottomDirection, s: DrawingStrings): string => (b.dir === 'X' ? bottomXLabel(b, s) : bottomYLabel(b, s));

/** Second leader line of a bottom direction: tie bars along L, bars along B (nominal when T_Y = 0). */
export const bottomLine2 = (b: BottomDirection, s: DrawingStrings): string =>
  b.dir === 'X' ? s.bottomX2 : b.T > 0 ? s.bottomY2 : s.bottomY2Nominal;

/** Bar label of a bursting direction. */
export const burstLabel = (b: BurstLayout, s: DrawingStrings): string => (b.dir === 'X' ? burstXLabel(b, s) : burstYLabel(b, s));

/** Second leader line of a bursting direction. */
export const burstLine2 = (b: BurstLayout, s: DrawingStrings): string => (b.dir === 'X' ? s.burstX2 : b.zones.some((zn) => zn.n > 0) ? s.burstY2Zones : s.burstY2);
