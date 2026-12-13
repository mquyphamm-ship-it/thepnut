/**
 * Drawing geometry derived from a DesignResult (pure, no React):
 * strut frames, bottle outlines (projection and sections), cut defaults and quick positions, bar labels.
 *
 * Coordinates: x along L, y along B, z up from the cap soffit; plan origin = column centre (types.ts).
 */
import { strutPoints } from '../../core/engine';
import type { BottomDirection, DesignResult, PileResult } from '../../core/types';
import { clamp, distinct } from './svgMath';

export type V3 = [number, number, number];
export type P2 = [number, number];

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
};

/** Strut of one active pile in 3D: bottom = pile centre at z = a_bottom, top = sub-node at z = H − a/2. */
export interface StrutFrame {
  pile: PileResult;
  bottom: V3;
  top: V3;
  /** Unit vector bottom → top. */
  e: V3;
  len: number;
  /** In-plane width direction (⟂ e, in the vertical plane of the strut). */
  n1: V3;
  /** Out-of-plane width direction (horizontal, ⟂ plan direction u). */
  n2: V3;
}

export function strutFrame(p: PileResult, r: DesignResult): StrutFrame {
  const { top, bottom } = strutPoints(p, r);
  const d: V3 = [top[0] - bottom[0], top[1] - bottom[1], top[2] - bottom[2]];
  const len = Math.hypot(d[0], d[1], d[2]) || 1;
  const e: V3 = [d[0] / len, d[1] / len, d[2] / len];
  const n2: V3 = unit([-p.uy, p.ux, 0]);
  let n1 = unit(cross(e, n2));
  if (n1[0] === 0 && n1[1] === 0 && n1[2] === 0) n1 = [1, 0, 0];
  return { pile: p, bottom: [bottom[0], bottom[1], bottom[2]], top: [top[0], top[1], top[2]], e, len, n1, n2 };
}

/**
 * Illustrative bottle widths at parameter t (0 = C-C-T node at the pile, 1 = C-C-C node), generalising the tool's bottleW:
 * in-plane w from a12 (C-C-T strut face) to w_s (C-C-C) bulging to max(b_ef, …); out-of-plane b from the C-C-T breadth
 * to b_⊥ bulging to the spread width b_spread (P2: B).
 */
export function bottleWidths(p: PileResult, t: number): { w: number; b: number } {
  const w0 = Math.max(0, p.cct.a12);
  const w1 = Math.max(0, p.ws);
  const wm = Math.max(p.burst.inPlane.bef, w0, w1);
  const bm = p.burst.outPlane.bSpread > 0 ? p.burst.outPlane.bSpread : Math.max(p.cct.b, p.bPerp);
  const b0 = Math.min(Math.max(0, p.cct.b), bm);
  const b1 = Math.min(Math.max(0, p.bPerp), bm);
  const s = Math.sin(Math.PI * t);
  return { w: w0 + (w1 - w0) * t + (wm - (w0 + w1) / 2) * s, b: b0 + (b1 - b0) * t + (bm - (b0 + b1) / 2) * s };
}

const at = (f: StrutFrame, t: number): V3 => [
  f.bottom[0] + f.e[0] * f.len * t,
  f.bottom[1] + f.e[1] * f.len * t,
  f.bottom[2] + f.e[2] * f.len * t,
];

/**
 * Outline of the bottle projected on the XZ plane (elevation, looking from −y), as a closed polygon (x, z).
 * Half-width = shadow of the elliptical cross-section: √((w/2·n1'·m)² + (b/2·n2'·m)²), m = normal of the projected axis.
 * For a strut in the XZ plane (P2) this is exactly the tool's outline.
 */
export function projectedBottleXZ(f: StrutFrame, steps = 40): P2[] {
  const ex = f.e[0];
  const ez = f.e[2];
  const l2 = Math.hypot(ex, ez) || 1;
  const mx = -ez / l2;
  const mz = ex / l2;
  const k1 = f.n1[0] * mx + f.n1[2] * mz;
  const k2 = f.n2[0] * mx + f.n2[2] * mz;
  const a: P2[] = [];
  const b: P2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const c = at(f, t);
    const q = bottleWidths(f.pile, t);
    const hw = Math.hypot((q.w / 2) * k1, (q.b / 2) * k2);
    a.push([c[0] + mx * hw, c[2] + mz * hw]);
    b.push([c[0] - mx * hw, c[2] - mz * hw]);
  }
  return a.concat(b.reverse());
}

/**
 * Section of a bottle by the vertical plane {axis} = v (axis 0 = x for B–B, 1 = y for A–A).
 * Returns closed polygons in the plane's coordinates (other horizontal axis, z).
 * - Strut nearly parallel to the plane (|e_axis| < 0.35): for each t, the cross-section ellipse cut by the plane gives
 *   two points (reduces to the tool's √(1 − f²) narrowing for P2 in A–A).
 * - Otherwise: the cross-section at the crossing point slid along e onto the plane (the tool's ellipse in B–B).
 */
export function bottleSection(f: StrutFrame, axis: 0 | 1, v: number, steps = 40): P2[][] {
  const o = axis === 0 ? 1 : 0;
  const ea = f.e[axis];
  const out: P2[][] = [];
  if (Math.abs(ea) < 0.35) {
    let A: P2[] = [];
    let B: P2[] = [];
    const flush = () => {
      if (A.length >= 2) out.push(A.concat(B.reverse()));
      A = [];
      B = [];
    };
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const c = at(f, t);
      const q = bottleWidths(f.pile, t);
      const ca = (q.w / 2) * f.n1[axis];
      const cb = (q.b / 2) * f.n2[axis];
      const R = Math.hypot(ca, cb);
      const D = v - c[axis];
      if (R < 1e-9 || Math.abs(D) > R) {
        flush();
        continue;
      }
      const phi0 = Math.atan2(cb, ca);
      const dl = Math.acos(clamp(D / R, -1, 1));
      for (const [phi, list] of [[phi0 + dl, A], [phi0 - dl, B]] as const) {
        const cs = Math.cos(phi) * (q.w / 2);
        const sn = Math.sin(phi) * (q.b / 2);
        list.push([c[o] + cs * f.n1[o] + sn * f.n2[o], c[2] + cs * f.n1[2] + sn * f.n2[2]]);
      }
    }
    flush();
    return out;
  }
  const t = (v - f.bottom[axis]) / (ea * f.len);
  if (!(t >= -0.02 && t <= 1.02)) return out;
  const tc = clamp(t, 0, 1);
  const c = at(f, tc);
  const q = bottleWidths(f.pile, tc);
  const poly: P2[] = [];
  for (let i = 0; i < 48; i++) {
    const phi = (i / 48) * Math.PI * 2;
    const cs = Math.cos(phi) * (q.w / 2);
    const sn = Math.sin(phi) * (q.b / 2);
    const P: V3 = [c[0] + cs * f.n1[0] + sn * f.n2[0], c[1] + cs * f.n1[1] + sn * f.n2[1], c[2] + cs * f.n1[2] + sn * f.n2[2]];
    const s = (v - P[axis]) / ea;
    poly.push([P[o] + s * f.e[o], P[2] + s * f.e[2]]);
  }
  out.push(poly);
  return out;
}

/** SVG path of a polygon given a mapping. */
export function pathOf(poly: readonly P2[], X: (x: number) => number, Y: (z: number) => number): string {
  if (!poly.length) return '';
  const r = (v: number) => Math.round(v * 10) / 10;
  return `M${poly.map(([x, z]) => `${r(X(x))} ${r(Y(z))}`).join('L')}Z`;
}

// ── Drawability ────────────────────────────────────────────────────────────

const pos = (v: number) => Number.isFinite(v) && v > 0;

/** True when the plan geometry (cap, column, piles) can be drawn, even if the design has input errors. */
export function planDrawable(r: DesignResult): boolean {
  const { input, geometry } = r;
  const [x0, x1] = geometry.capX;
  const [y0, y1] = geometry.capY;
  return (
    pos(input.D) && pos(input.ac) && pos(input.bc) &&
    Number.isFinite(x0) && Number.isFinite(x1) && Number.isFinite(y0) && Number.isFinite(y1) &&
    x1 - x0 > 1 && y1 - y0 > 1 && r.piles.length > 0 &&
    r.piles.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
  );
}

/** True when elevations and sections can be drawn (a computed design). */
export function sectionDrawable(r: DesignResult): boolean {
  return r.ok && planDrawable(r) && pos(r.input.H) && pos(r.geometry.z);
}

// ── Stubs (lengths of the column / pile stubs shown above and below the cap, as the tool) ──

export const stubColumn = (H: number): number => Math.max(250, 0.32 * H);
export const stubPile = (H: number): number => Math.max(300, 0.42 * H);

// ── Piles and cuts ─────────────────────────────────────────────────────────

/** Does the vertical plane {axis} = v cut the pile? Returns the cut extent along the other horizontal axis. */
export function pileCut(p: { x: number; y: number }, D: number, circular: boolean, axis: 0 | 1, v: number): [number, number] | null {
  const ca = axis === 0 ? p.x : p.y;
  const co = axis === 0 ? p.y : p.x;
  const d = Math.abs(v - ca);
  if (d > D / 2 + 1e-9) return null;
  const h = circular ? Math.sqrt(Math.max(0, (D / 2) ** 2 - d * d)) : D / 2;
  return h > 0.5 ? [co - h, co + h] : null;
}

/** Default position of the A–A cut: the middle of the cap (as the tool: y = B/2). */
export function defaultCutY(r: DesignResult): number {
  return (r.geometry.capY[0] + r.geometry.capY[1]) / 2;
}

/** Default position of the B–B cut: the centre of the left-most pile (as the tool). */
export function defaultCutX(r: DesignResult): number {
  const act = r.piles.filter((p) => p.active);
  const list = act.length ? act : r.piles;
  if (!list.length) return 0;
  return Math.min(...list.map((p) => p.x));
}

export function effectiveCutY(r: DesignResult, stored: number | null): number {
  const [lo, hi] = r.geometry.capY;
  return clamp(stored ?? defaultCutY(r), lo, hi);
}

export function effectiveCutX(r: DesignResult, stored: number | null): number {
  const [lo, hi] = r.geometry.capX;
  return clamp(stored ?? defaultCutX(r), lo, hi);
}

/** Quick positions of the A–A cut. */
export function quickY(r: DesignResult): { mid: number; edge: number; out: number; rows: number[] } {
  const { input } = r;
  const [lo, hi] = r.geometry.capY;
  const X = r.burst.X;
  const edge = X.perLayer > 0 && X.pos.length ? X.pos[0] : lo + input.cover + input.phiBurst / 2;
  const straddle = r.piles.some((p) => Math.abs(p.y) < input.D / 2);
  const face = Math.max(input.bc / 2, straddle ? input.D / 2 : 0);
  const out = clamp((face + hi) / 2, lo, hi);
  return { mid: (lo + hi) / 2, edge: clamp(edge, lo, hi), out, rows: distinct(r.piles.map((p) => p.y)) };
}

/** Quick positions of the B–B cut; the strut middle uses the given pile, or the left-most active pile. */
export function quickX(r: DesignResult, pileId?: string | null): { piles: number[]; strut: number; col: number } {
  const act = r.piles.filter((p) => p.active);
  const ref =
    act.find((p) => p.id === pileId && p.l > 0) ??
    [...act].filter((p) => p.l > 0).sort((a, b) => a.x - b.x || a.y - b.y)[0] ??
    act[0];
  const strut = ref ? (ref.x + ref.xc) / 2 : 0;
  const [lo, hi] = r.geometry.capX;
  return { piles: distinct(r.piles.map((p) => p.x)), strut: clamp(strut, lo, hi), col: clamp(0, lo, hi) };
}

/** Next value of a cycling quick button: the first one after `current`, wrapping around. */
export function cycleNext(values: readonly number[], current: number): number {
  if (!values.length) return current;
  const i = values.findIndex((v) => Math.abs(v - current) < 0.5);
  return i < 0 ? values[0] : values[(i + 1) % values.length];
}

// ── Bars ───────────────────────────────────────────────────────────────────

/** Per-row bar counts of a bottom direction (rows with n > 0). */
export function rowCounts(b: BottomDirection): number[] {
  return b.rows.filter((w) => w.n > 0).map((w) => w.n);
}

/** Positions of every bar of a bottom direction, merged over rows. */
export function bottomPositions(b: BottomDirection): number[] {
  return distinct(b.rows.flatMap((w) => (w.n > 0 ? w.pos : [])), 0.5);
}

/** Centre pitch of the first row of a bottom direction, or null for a single bar. */
export function bottomPitch(b: BottomDirection): number | null {
  const w = b.rows.find((row) => row.n > 1);
  return w ? (w.pos[w.pos.length - 1] - w.pos[0]) / (w.n - 1) : null;
}

// ── Projections: piles and struts that coincide on a drawing ───────────────

/** Piles sharing one position along the horizontal axis of an elevation or section. */
export interface PileGroup {
  /** Shared coordinate (x for the elevation and A–A, y for B–B), mm. */
  at: number;
  piles: PileResult[];
  /** At least one pile of the group carries compression (forms a strut). */
  active: boolean;
}

/** Groups piles whose coordinate along `axis` differs by less than `tol`, sorted along the axis. */
export function groupPiles(piles: readonly PileResult[], axis: 'x' | 'y', tol = 1): PileGroup[] {
  const sorted = [...piles].sort((a, b) => a[axis] - b[axis] || a.id.localeCompare(b.id, undefined, { numeric: true }));
  const out: PileGroup[] = [];
  for (const p of sorted) {
    const last = out[out.length - 1];
    if (last && p[axis] - last.at <= tol) last.piles.push(p);
    else out.push({ at: p[axis], piles: [p], active: false });
  }
  for (const g of out) g.active = g.piles.some((p) => p.active);
  return out;
}

/** Active struts whose projections on the XZ plane coincide (same pile x and same sub-node x_c). */
export interface StrutGroup {
  /** x of the pile (bottom node) and of the sub-node under the column (top node), mm. */
  at: number;
  top: number;
  piles: PileResult[];
  /** Largest strut force of the group, kN. */
  C: number;
  /** Every member carries the same force (within 0.5 kN). */
  same: boolean;
}

export function strutGroupsXZ(r: DesignResult): StrutGroup[] {
  const map = new Map<string, StrutGroup>();
  for (const p of r.piles) {
    if (!p.active) continue;
    const key = `${Math.round(p.x)}|${Math.round(p.xc)}`;
    const g = map.get(key);
    if (g) {
      g.piles.push(p);
      g.same = g.same && Math.abs(p.C - g.piles[0].C) < 0.5;
      g.C = Math.max(g.C, p.C);
    } else {
      map.set(key, { at: p.x, top: p.xc, piles: [p], C: p.C, same: true });
    }
  }
  return [...map.values()].sort((a, b) => a.at - b.at || a.top - b.top);
}

/**
 * Plan rectangle of the C-C-C sub-node of an active pile, for drawing only. It mirrors the split of the engine
 * (spec §5.5): d_x = a_c/2 (a_c for a pile on the y axis), d_y likewise, scaled by k = √(A_sub/(d_x·d_y)) with
 * A_sub = w_plan·b_⊥. P2: the two halves of the column.
 */
export function subNodeRect(p: PileResult, r: DesignResult): { x0: number; x1: number; y0: number; y1: number } | null {
  if (!p.active) return null;
  const { ac, bc } = r.input;
  const dx = Math.abs(p.x) > 0.5 ? ac / 2 : ac;
  const dy = Math.abs(p.y) > 0.5 ? bc / 2 : bc;
  const A = p.wPlan * p.bPerp;
  if (!(A > 0) || !(dx > 0) || !(dy > 0)) return null;
  const k = Math.sqrt(A / (dx * dy));
  return { x0: p.xc - (k * dx) / 2, x1: p.xc + (k * dx) / 2, y0: p.yc - (k * dy) / 2, y1: p.yc + (k * dy) / 2 };
}

/** Next pile to mark when a group of coinciding piles is clicked: the one after the marked pile, else the first. */
export function nextInGroup(ids: readonly string[], current: string | null | undefined): string {
  const i = current ? ids.indexOf(current) : -1;
  return ids[(i + 1) % ids.length];
}
