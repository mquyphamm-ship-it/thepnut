/**
 * Scene model of the 3D view: everything PileCapScene3D draws, computed from a DesignResult with plain math
 * (no React, no WebGL), so it can be unit-tested.
 *
 * Coordinates (project_overview.md §4.1): structural (x, y, z) in mm, z up from the cap soffit, origin = column
 * centre  →  three.js metres, Y up:  to3D(x, y, z) = [x, z, −y] · 0.001.
 */
import { Quaternion, Vector3 } from 'three';
import { strutPoints } from '../../core/engine';
import { ratioStatus, type RatioStatus } from '../../core/format';
import type { DesignResult, PileResult } from '../../core/types';
import type { SectionCuts } from './options';

export const MM = 0.001;
export type V3 = [number, number, number];
export type Quat = [number, number, number, number];

/** The one structural → three.js mapping of the app: [x, z, −y] · 0.001. */
export function to3D(x: number, y: number, z: number): V3 {
  return [x * MM, z * MM, -y * MM];
}

/** Column stub above the cap and pile stubs below it, mm (same as the 2-pile tool). */
export const columnStub = (H: number) => Math.max(250, 0.32 * H);
export const pileStub = (H: number) => Math.max(300, 0.42 * H);

/** Axis-aligned box in three.js space (metres): centre and size along X3, Y3 (up), Z3. */
export interface BoxSpec {
  center: V3;
  size: V3;
}

export interface PileSpec {
  id: string;
  x: number;
  y: number;
  box: BoxSpec;
  /** R ≤ 0: the pile forms no strut. */
  tension: boolean;
  labelAt: V3;
}

/** Widths of the bottle (metres): in-plane w and out-of-plane b at the C-C-T end (0), the C-C-C end (1) and mid-length (m). */
export interface BottleProfile {
  w0: number;
  w1: number;
  wm: number;
  b0: number;
  b1: number;
  bm: number;
}

export interface StrutSpec {
  id: string;
  /** C-C-C sub-node under the column (x_c, y_c, H − a/2). */
  top: V3;
  /** C-C-T node over the pile (x, y, a_bottom). */
  bottom: V3;
  mid: V3;
  length: number;
  /** Turns the local frame of the bottle (axis +Y, out-of-plane +Z) onto the strut: +Y → top→pile head. */
  quaternion: Quat;
  profile: BottleProfile;
  ratio: number;
  status: RatioStatus;
  thetaDeg: number;
  C: number;
  /** Lateral bursting forces of the strut, in its plane and out of it (spec §7), kN. */
  Tin: number;
  Tout: number;
}

/** One straight bar: centre (three space), length (m) and the structural axis it runs along. */
export interface BarSpec {
  center: V3;
  length: number;
  axis: 'x' | 'y';
}
export interface BarGroup {
  phi: number;
  /** Bar radius, m. */
  radius: number;
  bars: BarSpec[];
}

export interface Segment {
  a: V3;
  b: V3;
}

export interface PlaneSpec {
  center: V3;
  width: number;
  height: number;
  /** 'xz' = plane at constant y (A–A, faces Z3); 'yz' = plane at constant x (B–B, faces X3). */
  orient: 'xz' | 'yz';
  /** Structural position of the cut, mm. */
  at: number;
  labelAt: V3;
}

export interface SceneModel {
  /** Structural cap data, mm. */
  capX: [number, number];
  capY: [number, number];
  L: number;
  B: number;
  H: number;
  circular: boolean;
  cap: BoxSpec;
  column: BoxSpec;
  piles: PileSpec[];
  struts: StrutSpec[];
  stm: {
    struts: Segment[];
    /** Links between the C-C-C sub-nodes under the column. */
    topLinks: Segment[];
    /** Bottom ties between pile heads. */
    ties: Segment[];
    nodes: V3[];
    /** m */
    nodeRadius: number;
  };
  bottomX: BarGroup;
  bottomY: BarGroup;
  burstX: BarGroup;
  burstY: BarGroup;
  zone: BoxSpec | null;
  cuts: { aa: PlaneSpec; bb: PlaneSpec };
  /** Clip range of the bottles along Y3 (cap soffit … cap top), m. */
  clip: { min: number; max: number };
  bounds: { min: V3; max: V3; center: V3; radius: number };
  maxStrutRatio: number;
}

const fin = (v: number) => Number.isFinite(v);
const posOr = (v: number, fallback: number) => (fin(v) && v > 0 ? v : fallback);

function boxFrom(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): BoxSpec {
  return {
    center: to3D((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
    size: [Math.abs(x1 - x0) * MM, Math.abs(z1 - z0) * MM, Math.abs(y1 - y0) * MM],
  };
}

const Y_UP = new Vector3(0, 1, 0);
const Z_AXIS = new Vector3(0, 0, 1);

/**
 * Orientation of a bottle strut (project_overview.md §4.3): Quaternion.setFromUnitVectors(Y, dir) with dir the unit
 * vector from the top sub-node to the pile head. A roll about Y — also setFromUnitVectors, (0, 0, 1) → e₂ — comes first
 * so that the local +Z axis (out-of-plane width b) lands on the horizontal normal e₂ of the strut plane; the tilt turns
 * about e₂ itself, so it keeps that alignment, and the local X axis (in-plane width w) ends up in the strut plane.
 */
export function strutQuaternion(top: V3, bottom: V3, ux: number, uy: number): Quat {
  const dir = new Vector3(bottom[0] - top[0], bottom[1] - top[1], bottom[2] - top[2]);
  const len = dir.length();
  if (!(len > 0) || !fin(len)) return [0, 0, 0, 1];
  dir.divideScalar(len);
  // Plan normal of the strut plane: (−u_y, u_x) in structural plan → three.js (−u_y, 0, −u_x).
  const e2 = new Vector3(fin(uy) ? -uy : 0, 0, fin(ux) ? -ux : 0);
  if (e2.lengthSq() < 1e-12) e2.set(0, 0, 1);
  e2.normalize();
  const roll = new Quaternion().setFromUnitVectors(Z_AXIS, e2);
  const tilt = new Quaternion().setFromUnitVectors(Y_UP, dir);
  const q = tilt.multiply(roll); // apply roll first, then tilt
  return [q.x, q.y, q.z, q.w];
}

/** Bottle widths (mm → m) from the strut and node geometry, generalised from the tool's bottleW(). */
export function bottleProfile(p: PileResult): BottleProfile {
  const w0 = posOr(p.cct.a12, 100);
  const w1 = posOr(p.ws, 100);
  const wm = Math.max(posOr(p.burst.inPlane.bef, 0), w0, w1);
  const bPerp = posOr(p.bPerp, 100);
  const bm = Math.max(posOr(p.burst.outPlane.bSpread, 0), bPerp);
  const b0 = Math.min(posOr(p.cct.b, 100), bm);
  const b1 = Math.min(bPerp, bm);
  return { w0: w0 * MM, w1: w1 * MM, wm: wm * MM, b0: b0 * MM, b1: b1 * MM, bm: bm * MM };
}

interface P2 {
  x: number;
  y: number;
}

/** Convex hull (Andrew's monotone chain), counter-clockwise, collinear points dropped. Returns indices. */
export function convexHull(pts: P2[]): number[] {
  const idx = pts.map((_, i) => i).sort((a, b) => pts[a].x - pts[b].x || pts[a].y - pts[b].y);
  const uniq: number[] = [];
  for (const i of idx) {
    const last = uniq[uniq.length - 1];
    if (last === undefined || Math.hypot(pts[i].x - pts[last].x, pts[i].y - pts[last].y) > 1e-6) uniq.push(i);
  }
  if (uniq.length < 3) return uniq;
  const cross = (o: number, a: number, b: number) =>
    (pts[a].x - pts[o].x) * (pts[b].y - pts[o].y) - (pts[a].y - pts[o].y) * (pts[b].x - pts[o].x);
  const lower: number[] = [];
  for (const i of uniq) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], i) <= 1e-9) lower.pop();
    lower.push(i);
  }
  const upper: number[] = [];
  for (let k = uniq.length - 1; k >= 0; k--) {
    const i = uniq[k];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], i) <= 1e-9) upper.pop();
    upper.push(i);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/**
 * Links drawn as STM ties between points: neighbours in the same row (same y) and in the same column (same x), plus
 * the edges of the convex hull (P3, custom layouts). Index pairs, no duplicates.
 */
export function tieLinks(pts: P2[], tol = 1): [number, number][] {
  const out: [number, number][] = [];
  const seen = new Set<string>();
  const add = (i: number, j: number) => {
    if (i === j) return;
    const k = i < j ? `${i}-${j}` : `${j}-${i}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push(i < j ? [i, j] : [j, i]);
  };
  const chain = (key: 'x' | 'y', along: 'x' | 'y') => {
    const groups: number[][] = [];
    for (let i = 0; i < pts.length; i++) {
      const g = groups.find((gr) => Math.abs(pts[gr[0]][key] - pts[i][key]) <= tol);
      if (g) g.push(i);
      else groups.push([i]);
    }
    for (const g of groups) {
      g.sort((a, b) => pts[a][along] - pts[b][along]);
      for (let k = 1; k < g.length; k++) {
        if (Math.abs(pts[g[k]][along] - pts[g[k - 1]][along]) > tol) add(g[k - 1], g[k]);
      }
    }
  };
  chain('y', 'x');
  chain('x', 'y');
  const hull = convexHull(pts);
  if (hull.length >= 3) {
    for (let k = 0; k < hull.length; k++) add(hull[k], hull[(k + 1) % hull.length]);
  } else if (hull.length === 2 && out.length === 0) {
    add(hull[0], hull[1]);
  }
  return out;
}

/** Same point within 1 mm (structural). */
function dedupe(points: { x: number; y: number; z: number }[]): { x: number; y: number; z: number }[] {
  const out: { x: number; y: number; z: number }[] = [];
  for (const p of points) {
    if (!out.some((q) => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) <= 1)) out.push(p);
  }
  return out;
}

const mid3 = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Builds the scene model; null when the result cannot be drawn (invalid input, no piles, non-finite geometry).
 * `cuts` places the section planes (defaults as the tool: A–A at mid-width, B–B through the left-most pile).
 */
export function buildSceneModel(result: DesignResult, cuts?: SectionCuts | null): SceneModel | null {
  if (!result || !result.ok) return null;
  const inp = result.input;
  const { H, cover, ac, bc, D } = inp;
  const capX = result.geometry.capX;
  const capY = result.geometry.capY;
  const L = capX[1] - capX[0];
  const B = capY[1] - capY[0];
  if (![H, cover, ac, bc, D, L, B].every(fin) || !(H > 0 && L > 0 && B > 0 && D > 0) || result.piles.length === 0) return null;
  const circular = inp.pileShape === 'CIRCULAR';
  const colH = columnStub(H);
  const pileH = pileStub(H);
  const xMid = (capX[0] + capX[1]) / 2;
  const yMid = (capY[0] + capY[1]) / 2;

  const cap = boxFrom(capX[0], capX[1], capY[0], capY[1], 0, H);
  const column = boxFrom(-ac / 2, ac / 2, -bc / 2, bc / 2, H, H + colH);
  const piles: PileSpec[] = result.piles
    .filter((p) => fin(p.x) && fin(p.y))
    .map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      box: boxFrom(p.x - D / 2, p.x + D / 2, p.y - D / 2, p.y + D / 2, -pileH, 0),
      tension: !p.active,
      labelAt: to3D(p.x, p.y, -pileH - 60),
    }));

  // ── struts ────────────────────────────────────────────────────────────────
  const struts: StrutSpec[] = [];
  for (const p of result.piles) {
    if (!p.active) continue;
    const { top, bottom } = strutPoints(p, result);
    if (![...top, ...bottom].every(fin)) continue;
    const t3 = to3D(top[0], top[1], top[2]);
    const b3 = to3D(bottom[0], bottom[1], bottom[2]);
    const length = Math.hypot(b3[0] - t3[0], b3[1] - t3[1], b3[2] - t3[2]);
    if (!(length > 0)) continue;
    const ratio = fin(p.strut.ratio) ? p.strut.ratio : Infinity;
    struts.push({
      id: p.id,
      top: t3,
      bottom: b3,
      mid: mid3(t3, b3),
      length,
      quaternion: strutQuaternion(t3, b3, p.ux, p.uy),
      profile: bottleProfile(p),
      ratio,
      status: ratioStatus(ratio),
      thetaDeg: fin(p.theta) ? (p.theta * 180) / Math.PI : 0,
      C: fin(p.C) ? p.C : 0,
      Tin: fin(p.burst.inPlane.T) ? p.burst.inPlane.T : 0,
      Tout: fin(p.burst.outPlane.T) ? p.burst.outPlane.T : 0,
    });
  }

  // ── STM lines and nodes ───────────────────────────────────────────────────
  const active = result.piles.filter((p) => p.active && fin(p.x) && fin(p.y));
  const zTop = H - inp.a / 2;
  const zBot = inp.aBottom;
  const stmStruts: Segment[] = struts.map((s) => ({ a: s.top, b: s.bottom }));
  const tops = dedupe(active.map((p) => ({ x: p.xc, y: p.yc, z: zTop })).filter((p) => fin(p.x) && fin(p.y)));
  const topLinks: Segment[] = tieLinks(tops).map(([i, j]) => ({ a: to3D(tops[i].x, tops[i].y, zTop), b: to3D(tops[j].x, tops[j].y, zTop) }));
  const ties: Segment[] = active.length >= 2
    ? tieLinks(active).map(([i, j]) => ({ a: to3D(active[i].x, active[i].y, zBot), b: to3D(active[j].x, active[j].y, zBot) }))
    : [];
  const nodes: V3[] = [...tops.map((t) => to3D(t.x, t.y, zTop)), ...active.map((p) => to3D(p.x, p.y, zBot))];

  // ── bars ──────────────────────────────────────────────────────────────────
  const lenX = (L - 2 * cover) * MM;
  const lenY = (B - 2 * cover) * MM;
  const group = (phi: number): BarGroup => ({ phi, radius: (posOr(phi, 10) / 2) * MM, bars: [] });
  const bottomX = group(result.bottom.X.phi);
  const bottomY = group(result.bottom.Y.phi);
  const burstX = group(result.burst.X.phi);
  const burstY = group(result.burst.Y.phi);
  if (lenX > 0) {
    for (const row of result.bottom.X.rows) {
      if (!fin(row.z)) continue;
      for (const y of row.pos) if (fin(y)) bottomX.bars.push({ center: to3D(xMid, y, row.z), length: lenX, axis: 'x' });
    }
    if (result.burst.X.perLayer > 0) {
      for (const z of result.burst.X.z) {
        if (!fin(z)) continue;
        for (const y of result.burst.X.pos) if (fin(y)) burstX.bars.push({ center: to3D(xMid, y, z), length: lenX, axis: 'x' });
      }
    }
  }
  if (lenY > 0) {
    for (const row of result.bottom.Y.rows) {
      if (!fin(row.z)) continue;
      for (const x of row.pos) if (fin(x)) bottomY.bars.push({ center: to3D(x, yMid, row.z), length: lenY, axis: 'y' });
    }
    if (result.burst.Y.perLayer > 0) {
      for (const z of result.burst.Y.z) {
        if (!fin(z)) continue;
        for (const x of result.burst.Y.pos) if (fin(x)) burstY.bars.push({ center: to3D(x, yMid, z), length: lenY, axis: 'y' });
      }
    }
  }

  // ── bursting zone ─────────────────────────────────────────────────────────
  const zn = result.geometry.zone;
  const zone = fin(zn.zTop) && fin(zn.zBot) && zn.zTop > zn.zBot ? boxFrom(capX[0], capX[1], capY[0], capY[1], zn.zBot, zn.zTop) : null;

  // ── section planes ────────────────────────────────────────────────────────
  const leftPile = piles.reduce<PileSpec | null>((m, p) => (m === null || p.x < m.x ? p : m), null);
  const yA = clamp(cuts?.y != null && fin(cuts.y) ? cuts.y : yMid, capY[0], capY[1]);
  const xB = clamp(cuts?.x != null && fin(cuts.x) ? cuts.x : (leftPile?.x ?? xMid), capX[0], capX[1]);
  const cutH = H * 1.12;
  const aa: PlaneSpec = {
    center: to3D(xMid, yA, H / 2),
    width: L * 1.08 * MM,
    height: cutH * MM,
    orient: 'xz',
    at: yA,
    labelAt: to3D(capX[0] - L * 0.04, yA, H * 1.06),
  };
  const bb: PlaneSpec = {
    center: to3D(xB, yMid, H / 2),
    width: B * 1.3 * MM,
    height: cutH * MM,
    orient: 'yz',
    at: xB,
    labelAt: to3D(xB, capY[0] - B * 0.15, H * 1.06),
  };

  // ── bounds ────────────────────────────────────────────────────────────────
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const b of [cap, column, ...piles.map((p) => p.box)]) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], b.center[k] - b.size[k] / 2);
      max[k] = Math.max(max[k], b.center[k] + b.size[k] / 2);
    }
  }
  const center: V3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const radius = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2;

  return {
    capX: [capX[0], capX[1]],
    capY: [capY[0], capY[1]],
    L,
    B,
    H,
    circular,
    cap,
    column,
    piles,
    struts,
    stm: { struts: stmStruts, topLinks, ties, nodes, nodeRadius: Math.max(16, H * 0.016) * MM },
    bottomX,
    bottomY,
    burstX,
    burstY,
    zone,
    cuts: { aa, bb },
    clip: { min: 0, max: H * MM },
    bounds: { min, max, center, radius },
    maxStrutRatio: struts.reduce((m, s) => Math.max(m, s.ratio), 0),
  };
}

/** The 12 edges of a box. */
export function boxEdges(b: BoxSpec): Segment[] {
  const [cx, cy, cz] = b.center;
  const [hx, hy, hz] = [b.size[0] / 2, b.size[1] / 2, b.size[2] / 2];
  const c = (sx: number, sy: number, sz: number): V3 => [cx + sx * hx, cy + sy * hy, cz + sz * hz];
  const out: Segment[] = [];
  for (const sy of [-1, 1]) {
    out.push({ a: c(-1, sy, -1), b: c(1, sy, -1) }, { a: c(1, sy, -1), b: c(1, sy, 1) }, { a: c(1, sy, 1), b: c(-1, sy, 1) }, { a: c(-1, sy, 1), b: c(-1, sy, -1) });
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) out.push({ a: c(sx, -1, sz), b: c(sx, 1, sz) });
  return out;
}

/** Outline of a vertical cylinder inscribed in a box: two 16-gons and four generatrices. */
export function cylinderEdges(b: BoxSpec, sides = 16): Segment[] {
  const [cx, cy, cz] = b.center;
  const r = Math.min(b.size[0], b.size[2]) / 2;
  const h = b.size[1] / 2;
  const at = (k: number, y: number): V3 => {
    const a = (k / sides) * Math.PI * 2;
    return [cx + r * Math.cos(a), y, cz + r * Math.sin(a)];
  };
  const out: Segment[] = [];
  for (const y of [cy - h, cy + h]) for (let k = 0; k < sides; k++) out.push({ a: at(k, y), b: at(k + 1, y) });
  for (let k = 0; k < sides; k += sides / 4) out.push({ a: at(k, cy - h), b: at(k, cy + h) });
  return out;
}

/** Wireframe of a model (ghost preview): concrete outlines, strut axes and ties. */
export function wireframeSegments(m: SceneModel): Segment[] {
  const out: Segment[] = [...boxEdges(m.cap), ...boxEdges(m.column)];
  for (const p of m.piles) out.push(...(m.circular ? cylinderEdges(p.box) : boxEdges(p.box)));
  out.push(...m.stm.struts, ...m.stm.ties);
  return out;
}

/** Flat [x, y, z, x, y, z, …] positions of segments for a LineSegments geometry. */
export function segmentPositions(segments: Segment[]): Float32Array {
  const out = new Float32Array(segments.length * 6);
  segments.forEach((s, i) => out.set([...s.a, ...s.b], i * 6));
  return out;
}
