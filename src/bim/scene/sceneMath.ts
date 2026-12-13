/**
 * Pure math of the BIM 4D viewport (no React, no WebGL), unit-tested in sceneMath.test.ts.
 *
 * Everything the viewport animates is a function of the model and the time t (days) through src/bim/time.ts:
 * pile driving, the excavated depth, the drop of bar rows, the machine placements and poses. Engineering values
 * (ratios, statuses, quantities) are read from the elements, never recomputed here.
 *
 * Coordinates: three.js metres, Y up (to3D(x, y, z) = [x, z, −y] · 0.001 of src/components/viewer3d/model.ts).
 * A heading h is a rotation about +Y; h = 0 faces +X, so the forward vector is (cos h, 0, −sin h).
 */
import { FOV_DEG, VIEW_ANGLES, cameraBasis, fitDistance } from '../../components/viewer3d/camera';
import type { Palette3D } from '../../components/viewer3d/palette';
import { ratioStatus } from '../../core/format';
import type { CheckStatus } from '../../core/types';
import { activityById, activityProgress, currentActivity, elementState, machineWorking, windowProgress } from '../time';
import { UNSELECTABLE } from '../types';
import type {
  Activity,
  ActivityId,
  BimCategory,
  BimElement,
  BimModel,
  BimSite,
  BimView,
  Bounds3,
  Box3,
  MachineKind,
  PointerMm,
  SectionBox,
  V3,
  Visibility,
} from '../types';

export const MM = 0.001;
/** A pile starts with its head this far above the natural ground, m. */
export const PILE_RISE = 1.5;
/** Bar rows and layers are lowered from this height into place, m. */
export const BAR_DROP = 1.2;
/** Jack strokes of the hydraulic pile press per pile. */
export const PRESS_STROKES = 5;
/** Share of a pile window spent moving the rig and lifting the pile into it (the pile does not sink yet). */
export const PILE_SETUP = 0.15;
/** Dig cycles of the excavator per activity (from the progress; the clock adds idle cycles while playing). */
export const DIG_CYCLES = 4;

// ─────────────────────────────────────────────────────────────────────────────
// Scalars and easing
// ─────────────────────────────────────────────────────────────────────────────

const fin = (v: number) => Number.isFinite(v);
export const clamp01 = (v: number): number => (!(v > 0) ? 0 : v >= 1 ? 1 : v);
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * clamp01(t)) - 1) / 2;
}

/** Angle wrapped to (−π, π]. */
export function wrapAngle(a: number): number {
  if (!fin(a)) return 0;
  let r = a % (2 * Math.PI);
  if (r <= -Math.PI) r += 2 * Math.PI;
  if (r > Math.PI) r -= 2 * Math.PI;
  return r;
}

/** Fractional part in [0, 1) (also for negative values). */
export const frac = (v: number): number => (fin(v) ? v - Math.floor(v) : 0);

/**
 * Idle phase offset (in cycles) of a periodic motion driven by the clock while the timeline plays. When playback stops
 * the offset settles on the nearest whole cycle, so the pose becomes the pure function of t again.
 */
export function stepIdlePhase(offset: number, dt: number, playing: boolean, rate: number): number {
  const d = fin(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
  if (playing) return offset + rate * d;
  const target = Math.round(offset);
  const next = offset + (target - offset) * Math.min(1, d * 6);
  return Math.abs(next - target) < 1e-4 ? target : next;
}

/** Glow (emissive intensity) of a machine beacon at rest: a steady soft light, also under reduced motion. */
export const BEACON_REST = 0.35;

/** Emissive intensity of a beacon `s` seconds into playback: 0.3 + 0.4·max(0, sin 4s), a slow pulse (≈ 1.6 s period). */
export const beaconGlow = (s: number): number => 0.3 + 0.4 * Math.max(0, Math.sin(s * 4));

// ─────────────────────────────────────────────────────────────────────────────
// 4D motion of the structure
// ─────────────────────────────────────────────────────────────────────────────

/** Height above its final place of a bar row (or a lifted element) while built goes 0 → 1, m. */
export function dropOffset(built: number, height = BAR_DROP): number {
  return height * (1 - easeInOutCubic(built));
}

/**
 * Hydraulic pile press: the jack pushes the pile down in `strokes` strokes; during the first `duty` share of a stroke
 * it presses (pile moves), then it opens and rides back up (pile still).
 *   pile: 0 … 1 of the pressed length · jack: 1 = top of the stroke, 0 = bottom.
 */
export function pressCycle(u: number, strokes = PRESS_STROKES, duty = 0.8): { pile: number; jack: number } {
  const n = Math.max(1, Math.round(strokes));
  const x = clamp01(u) * n;
  const i = Math.min(n - 1, Math.floor(x));
  const f = x - i;
  if (f < duty) {
    const g = easeInOutSine(f / duty);
    return { pile: (i + g) / n, jack: 1 - g };
  }
  const g = easeInOutSine((f - duty) / (1 - duty));
  return { pile: (i + 1) / n, jack: g };
}

/** Press progress of a pile from its build progress (the first PILE_SETUP share is the set-up). */
export const pressProgress = (built: number): number => clamp01((built - PILE_SETUP) / (1 - PILE_SETUP));

/** Height of a pile above its final position while it is driven, m (`rise` at built = 0, 0 at built = 1). */
export function pileDriveOffset(built: number, rise: number): number {
  if (!(rise > 0)) return 0;
  return rise * (1 - pressCycle(pressProgress(built)).pile);
}

export interface WorkCursor {
  /** Element (index into the windows) worked on or about to be. */
  index: number;
  /** Element worked on before (−1: none, the machine comes from its station). */
  prev: number;
  /** 0 … 1 of the move from `prev` to `index` (1 = in place). */
  travel: number;
  phase: 'before' | 'work' | 'gap' | 'after';
}

/**
 * Which element of an activity is being worked on at activity progress p, from the elements' windows (any order).
 * Between two windows the machine moves to the next element; when windows touch, it moves during the first
 * `setupShare` of the next window.
 */
export function workCursor(windows: readonly (readonly [number, number])[], p: number, setupShare = PILE_SETUP): WorkCursor | null {
  if (!windows.length) return null;
  const order = windows.map((_, i) => i).sort((a, b) => windows[a][0] - windows[b][0] || a - b);
  const first = order[0];
  const a0 = windows[first][0];
  if (p < a0) return { index: first, prev: -1, travel: a0 > 0 ? clamp01(p / a0) : 1, phase: 'before' };
  for (let k = 0; k < order.length; k++) {
    const i = order[k];
    const [a, b] = windows[i];
    const prev = k > 0 ? order[k - 1] : -1;
    if (p >= a && p <= b) {
      let travel = 1;
      if (prev >= 0 && a - windows[prev][1] < 1e-6) travel = b > a ? clamp01((p - a) / (setupShare * (b - a))) : 1;
      return { index: i, prev, travel, phase: 'work' };
    }
    if (k + 1 < order.length) {
      const j = order[k + 1];
      const a2 = windows[j][0];
      if (p > b && p < a2) return { index: j, prev: i, travel: clamp01((p - b) / (a2 - b)), phase: 'gap' };
    }
  }
  const last = order[order.length - 1];
  return { index: last, prev: order.length > 1 ? order[order.length - 2] : -1, travel: 1, phase: 'after' };
}

/** Load factor 0 … 1 at t (progress of the 'load' activity). */
export function loadFactor(model: Pick<BimModel, 'activities'>, t: number): number {
  const a = activityById(model, 'load');
  return a ? activityProgress(a, t) : 0;
}

/** Plan position (three X, Z) of a pile-like element, null when it has no point geometry. */
export function planXZ(el: Pick<BimElement, 'geometry'>): [number, number] | null {
  const g = el.geometry;
  if (g.kind === 'box') return [g.box.center[0], g.box.center[2]];
  if (g.kind === 'cylinder') return [g.center[0], g.center[2]];
  return null;
}

/** Top (three Y) of a box or cylinder element, null otherwise. */
export function topY(el: Pick<BimElement, 'geometry'>): number | null {
  const g = el.geometry;
  if (g.kind === 'box') return g.box.center[1] + g.box.size[1] / 2;
  if (g.kind === 'cylinder') return g.center[1] + g.height / 2;
  return null;
}

/** Piles of the piling activity in its element order. */
export function pilingPiles(model: Pick<BimModel, 'activities' | 'byId'>): BimElement[] {
  const act = activityById(model, 'piling');
  if (!act) return [];
  return act.elementIds.map((id) => model.byId[id]).filter((e): e is BimElement => !!e && e.category === 'pile');
}

/**
 * Offset [dx, dy, dz] of every pile being driven at t (keyed by engine pile id, shared by the pile and its cut-off
 * head): it starts with its head PILE_RISE above the ground, rides in with the rig during the set-up and is pressed down.
 */
export function pileMotion(model: Pick<BimModel, 'activities' | 'byId' | 'elements' | 'site'>, t: number): Map<string, V3> {
  const out = new Map<string, V3>();
  const act = activityById(model, 'piling');
  if (!act) return out;
  const piles = pilingPiles(model);
  if (!piles.length) return out;
  const p = activityProgress(act, t);
  const cur = workCursor(piles.map((e) => e.window), p);
  for (let i = 0; i < piles.length; i++) {
    const el = piles[i];
    const s = elementState(model, el, t);
    if (!(s.built > 0) || s.built >= 1) continue;
    const key = el.pileId ?? el.id;
    const top = pileTopY(model, el);
    const rise = top === null ? 0 : model.site.groundY + PILE_RISE - top;
    const dy = pileDriveOffset(s.built, rise);
    let dx = 0;
    let dz = 0;
    if (cur && cur.index === i && cur.prev >= 0 && cur.travel < 1) {
      const a = planXZ(piles[cur.prev]);
      const b = planXZ(el);
      if (a && b) {
        const k = 1 - easeInOutSine(cur.travel);
        dx = (a[0] - b[0]) * k;
        dz = (a[1] - b[1]) * k;
      }
    }
    out.set(key, [dx, dy, dz]);
  }
  return out;
}

/** Highest point of a pile and its cut-off head, three Y. */
export function pileTopY(model: Pick<BimModel, 'elements'>, pile: BimElement): number | null {
  let top = topY(pile);
  if (pile.pileId) {
    for (const e of model.elements) {
      if (e.category !== 'pileHead' || e.pileId !== pile.pileId) continue;
      const y = topY(e);
      if (y !== null && (top === null || y > top)) top = y;
    }
  }
  return top;
}

// ─────────────────────────────────────────────────────────────────────────────
// Headings and frames
// ─────────────────────────────────────────────────────────────────────────────

/** Heading (rad about +Y, 0 = +X) from one point to another in plan. */
export function headingTo(from: V3, to: V3): number {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  if (Math.abs(dx) < 1e-12 && Math.abs(dz) < 1e-12) return 0;
  return Math.atan2(-dz, dx);
}

/** Local offset (machine frame: +X forward, +Y up, +Z right) turned by a heading, as Object3D.rotation.y does. */
export function rotY(local: V3, heading: number): V3 {
  const c = Math.cos(heading);
  const s = Math.sin(heading);
  return [local[0] * c + local[2] * s, local[1], -local[0] * s + local[2] * c];
}

export function localToWorld(origin: V3, heading: number, local: V3): V3 {
  const r = rotY(local, heading);
  return [origin[0] + r[0], origin[1] + r[1], origin[2] + r[2]];
}

/**
 * Quaternion [x, y, z, w] turning +Y onto the direction d (as Quaternion.setFromUnitVectors((0, 1, 0), d̂)): the
 * frame of a unit cylinder drawn from one point to another.
 */
export function quatFromY(d: V3): [number, number, number, number] {
  const len = Math.hypot(d[0], d[1], d[2]);
  if (!(len > 0)) return [0, 0, 0, 1];
  const dx = d[0] / len;
  const dy = d[1] / len;
  const dz = d[2] / len;
  const r = dy + 1;
  if (r < 1e-8) return [0, 0, 1, 0];
  const n = Math.hypot(dz, dx, r);
  return [dz / n, 0, -dx / n, r / n];
}

/** Mid-point, orientation and length of a tube between two points. */
export function tubeBetween(a: V3, b: V3): { mid: V3; quat: [number, number, number, number]; length: number } {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  return { mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], quat: quatFromY(d), length: Math.hypot(d[0], d[1], d[2]) };
}

// ─────────────────────────────────────────────────────────────────────────────
// Machines
// ─────────────────────────────────────────────────────────────────────────────

/** Distance from the rig origin to its tool (press tower / kelly bar), along +X of the rig, m. */
export const RIG_TOOL_OFFSET: Record<'pileRig' | 'drillRig', number> = { pileRig: 0, drillRig: 3.4 };

/** Approximate envelope of each machine (length along +X, height, width), m — for framing a machine. */
export const MACHINE_SIZE: Record<MachineKind, V3> = {
  excavator: [9.5, 3.4, 3.2],
  dumpTruck: [7.6, 3.4, 2.5],
  pileRig: [10.5, 6.2, 7.2],
  drillRig: [7, 21, 4.2],
  crane: [11.5, 14, 2.8],
  mixerTruck: [8.6, 3.9, 2.5],
  pumpTruck: [10.5, 9, 2.5],
};

export interface MachinePlacement {
  kind: MachineKind;
  activity: Activity;
  /** Progress of the activity, 0 … 1. */
  progress: number;
  position: V3;
  heading: number;
}

/**
 * Where a machine stands at t, null when it does not work (machineWorking): at its station, the pile rigs over the
 * pile being installed (moving from pile to pile between the pile windows).
 */
export function machinePlacement(model: Pick<BimModel, 'activities' | 'byId' | 'site'>, kind: MachineKind, t: number): MachinePlacement | null {
  const activity = machineWorking(model, kind, t);
  if (!activity) return null;
  const station = model.site.stations[kind];
  if (!station || !station.position.every(fin)) return null;
  const progress = activityProgress(activity, t);
  const heading = fin(station.heading) ? station.heading : 0;
  let position: V3 = [station.position[0], station.position[1], station.position[2]];
  if (kind === 'pileRig' || kind === 'drillRig') {
    const piles = activity.elementIds.map((id) => model.byId[id]).filter((e): e is BimElement => !!e && e.category === 'pile');
    const cur = workCursor(piles.map((e) => e.window), progress);
    if (cur) {
      const off = rotY([RIG_TOOL_OFFSET[kind], 0, 0], heading);
      const toolAt = (i: number): [number, number] => {
        const xz = i >= 0 ? planXZ(piles[i]) : null;
        return xz ?? [station.position[0] + off[0], station.position[2] + off[2]];
      };
      const a = toolAt(cur.prev);
      const b = toolAt(cur.index);
      const k = easeInOutSine(cur.travel);
      const tool: [number, number] = [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
      position = [tool[0] - off[0], model.site.groundY, tool[1] - off[2]];
    }
  }
  return { kind, activity, progress, position, heading };
}

/** Element worked on by an activity at t (built or removed by it), with its window progress. */
export function workTarget(model: Pick<BimModel, 'activities' | 'byId'>, activity: Activity, t: number): { el: BimElement; progress: number; cursor: WorkCursor } | null {
  const p = activityProgress(activity, t);
  const els: BimElement[] = [];
  const wins: [number, number][] = [];
  for (const id of activity.elementIds) {
    const el = model.byId[id];
    if (!el || el.category === 'machine' || el.category === 'site') continue;
    if (el.activityId === activity.id) wins.push(el.window);
    else if (el.removedBy?.activityId === activity.id) wins.push(el.removedBy.window);
    else continue;
    els.push(el);
  }
  const cursor = workCursor(wins, p);
  if (!cursor) return null;
  return { el: els[cursor.index], progress: windowProgress(p, wins[cursor.index]), cursor };
}

export interface ExcavatorPose {
  /** Swing of the house about +Y relative to the tracks, rad. */
  swing: number;
  /** Boom elevation above the horizontal, rad. */
  boom: number;
  /** Stick angle relative to the boom, rad (negative = folded down). */
  stick: number;
  /** Bucket angle relative to the stick, rad (negative = curled). */
  bucket: number;
  /** Soil in the bucket, 0 … 1. */
  load: number;
}

/** Excavator dimensions, m: boom pivot (x, y) on the house, boom, stick and bucket lengths. */
export const EXCAVATOR = { pivot: [0.9, 1.9] as [number, number], boom: 5.7, stick: 2.9, bucket: 1.0 };

type ExcKey = 'boom' | 'stick' | 'bucket';
const DIG_START: Record<ExcKey, number> = { boom: -0.05, stick: -1.0, bucket: -0.6 };
const DIG_END: Record<ExcKey, number> = { boom: 0.05, stick: -2.0, bucket: -1.9 };
const LIFTED: Record<ExcKey, number> = { boom: 0.75, stick: -1.3, bucket: -1.9 };
const DUMPED: Record<ExcKey, number> = { boom: 0.75, stick: -1.3, bucket: -0.4 };

function mixPose(a: Record<ExcKey, number>, b: Record<ExcKey, number>, k: number): Record<ExcKey, number> {
  return { boom: lerp(a.boom, b.boom, k), stick: lerp(a.stick, b.stick, k), bucket: lerp(a.bucket, b.bucket, k) };
}

/**
 * Dig cycle of the excavator at a phase (in cycles; only the fractional part matters):
 * dig (0–0.35) · lift and swing to the truck (0.35–0.55) · dump (0.55–0.68) · swing back and lower (0.68–1).
 */
export function excavatorPose(phase: number, dumpSwing: number): ExcavatorPose {
  const f = frac(phase);
  const swing = wrapAngle(dumpSwing);
  if (f < 0.35) {
    const k = easeInOutSine(f / 0.35);
    return { swing: 0, ...mixPose(DIG_START, DIG_END, k), load: k };
  }
  if (f < 0.55) {
    const k = easeInOutSine((f - 0.35) / 0.2);
    return { swing: swing * k, ...mixPose(DIG_END, LIFTED, k), load: 1 };
  }
  if (f < 0.68) {
    const k = easeInOutSine((f - 0.55) / 0.13);
    return { swing, ...mixPose(LIFTED, DUMPED, k), load: 1 - k };
  }
  const k = easeInOutSine((f - 0.68) / 0.32);
  return { swing: swing * (1 - k), ...mixPose(DUMPED, DIG_START, k), load: 0 };
}

/** Bucket tip of the excavator in the house frame (x forward, y up from the ground), m. */
export function excavatorTip(pose: Pick<ExcavatorPose, 'boom' | 'stick' | 'bucket'>): [number, number] {
  const [px, py] = EXCAVATOR.pivot;
  const a1 = pose.boom;
  const a2 = a1 + pose.stick;
  const a3 = a2 + pose.bucket;
  return [
    px + EXCAVATOR.boom * Math.cos(a1) + EXCAVATOR.stick * Math.cos(a2) + EXCAVATOR.bucket * Math.cos(a3),
    py + EXCAVATOR.boom * Math.sin(a1) + EXCAVATOR.stick * Math.sin(a2) + EXCAVATOR.bucket * Math.sin(a3),
  ];
}

export interface CraneAim {
  /** World heading of the boom, rad. */
  yaw: number;
  /** Boom elevation, rad. */
  luff: number;
  /** Telescoped boom length, m. */
  length: number;
  /** Boom tip, world. */
  tip: V3;
}

/**
 * Telescopic boom from a pivot, slewed towards `target` and telescoped so that its tip stands over it at the preferred
 * elevation `luff` (≈ 54°, a working crane's attitude); within [min, max] length, elevation clamped to 0.25 … 1.35.
 */
export function craneAim(pivot: V3, target: V3, opts: { min?: number; max?: number; luff?: number } = {}): CraneAim {
  const min = opts.min ?? 9;
  const max = opts.max ?? 32;
  const pref = clamp(opts.luff ?? 0.95, 0.25, 1.35);
  const yaw = headingTo(pivot, target);
  const horiz = Math.hypot(target[0] - pivot[0], target[2] - pivot[2]);
  const length = clamp(horiz / Math.cos(pref), min, max);
  const luff = clamp(Math.acos(clamp(horiz / length, 0, 1)), 0.25, 1.35);
  const fwd = rotY([1, 0, 0], yaw);
  const r = length * Math.cos(luff);
  return { yaw, luff, length, tip: [pivot[0] + fwd[0] * r, pivot[1] + length * Math.sin(luff), pivot[2] + fwd[2] * r] };
}

export interface PumpBoomPose {
  /** World heading of the boom, rad. */
  yaw: number;
  /** Absolute elevation of the three sections, rad. */
  angles: [number, number, number];
  /** Joints in the vertical plane of the boom: (r, y) from the pivot. */
  joints: [number, number][];
  /** Tip of the boom, world. */
  tip: V3;
  /** True when the tip reaches the target. */
  reached: boolean;
}

/**
 * Three-section concrete pump boom: section 1 at a fixed elevation, sections 2 and 3 solved as a two-link arm
 * (elbow up) so that the tip reaches `target`; out of reach the arm stretches towards it.
 */
export function pumpBoomPose(pivot: V3, target: V3, lens: [number, number, number] = [7.5, 6.5, 6], firstAngle = 1.05): PumpBoomPose {
  const [l1, l2, l3] = lens;
  const yaw = headingTo(pivot, target);
  const horiz = Math.hypot(target[0] - pivot[0], target[2] - pivot[2]);
  const ty = target[1] - pivot[1];
  const a1 = firstAngle;
  const p1: [number, number] = [l1 * Math.cos(a1), l1 * Math.sin(a1)];
  const dr = horiz - p1[0];
  const dyy = ty - p1[1];
  const dist = Math.hypot(dr, dyy);
  const lo = Math.abs(l2 - l3) + 1e-6;
  const hi = l2 + l3 - 1e-6;
  const reached = dist >= lo && dist <= hi;
  const d = clamp(dist, lo, hi);
  const toTarget = Math.atan2(dyy, dr);
  const cosB = clamp((l2 * l2 + d * d - l3 * l3) / (2 * l2 * d), -1, 1);
  const a2 = toTarget + Math.acos(cosB);
  const p2: [number, number] = [p1[0] + l2 * Math.cos(a2), p1[1] + l2 * Math.sin(a2)];
  const aim: [number, number] = reached ? [horiz, ty] : [p1[0] + (dr / (dist || 1)) * d, p1[1] + (dyy / (dist || 1)) * d];
  const a3 = Math.atan2(aim[1] - p2[1], aim[0] - p2[0]);
  const p3: [number, number] = [p2[0] + l3 * Math.cos(a3), p2[1] + l3 * Math.sin(a3)];
  const fwd = rotY([1, 0, 0], yaw);
  return {
    yaw,
    angles: [a1, a2, a3],
    joints: [[0, 0], p1, p2, p3],
    tip: [pivot[0] + fwd[0] * p3[0], pivot[1] + p3[1], pivot[2] + fwd[2] * p3[0]],
    reached,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Site: pit, ground, fence, road
// ─────────────────────────────────────────────────────────────────────────────

/** Plan rectangle, three X / Z. */
export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export const grow = (r: Rect, d: number): Rect => ({ x0: r.x0 - d, x1: r.x1 + d, z0: r.z0 - d, z1: r.z1 + d });

/** Full depth of the pit (natural ground → floor), m. */
export function pitDepth(site: Pick<BimSite, 'pit' | 'groundY'>): number {
  return Math.max(0, site.groundY - site.pit.floorY);
}

/** Top edge of the pit at the ground (the floor grown by slope · full depth). */
export function pitTopRect(site: Pick<BimSite, 'pit' | 'groundY'>): Rect {
  const { pit } = site;
  return grow({ x0: pit.x0, x1: pit.x1, z0: pit.z0, z1: pit.z1 }, Math.max(0, pit.slope) * pitDepth(site));
}

/**
 * Pit at an excavation progress 0 … 1: the floor lowers linearly from the ground to pit.floorY; the walls keep the
 * slope, so the current floor is the final floor grown by slope · (remaining depth).
 */
export function pitAt(site: Pick<BimSite, 'pit' | 'groundY'>, built: number): { top: Rect; topY: number; floor: Rect; floorY: number; depth: number } {
  const D = pitDepth(site);
  const depth = D * clamp01(built);
  const { pit } = site;
  const floor = grow({ x0: pit.x0, x1: pit.x1, z0: pit.z0, z1: pit.z1 }, Math.max(0, pit.slope) * (D - depth));
  return { top: pitTopRect(site), topY: site.groundY, floor, floorY: site.groundY - depth, depth };
}

/**
 * Writes the four sloped walls (two triangles each, 24 vertices, wound to face the inside of the pit) into `out`
 * (length ≥ 72) and returns it. Allocation-free so it can run every frame.
 */
export function fillPitWalls(out: Float32Array, top: Rect, topY: number, floor: Rect, floorY: number): Float32Array {
  // Corners counter-clockwise seen from above (+Y): (x0,z1) → (x1,z1) → (x1,z0) → (x0,z0).
  const tx = [top.x0, top.x1, top.x1, top.x0];
  const tz = [top.z1, top.z1, top.z0, top.z0];
  const bx = [floor.x0, floor.x1, floor.x1, floor.x0];
  const bz = [floor.z1, floor.z1, floor.z0, floor.z0];
  let k = 0;
  const put = (x: number, y: number, z: number) => {
    out[k++] = x;
    out[k++] = y;
    out[k++] = z;
  };
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    // Counter-clockwise seen from inside the pit: (top_i, bottom_j, bottom_i) and (top_i, top_j, bottom_j).
    put(tx[i], topY, tz[i]);
    put(bx[j], floorY, bz[j]);
    put(bx[i], floorY, bz[i]);
    put(tx[i], topY, tz[i]);
    put(tx[j], topY, tz[j]);
    put(bx[j], floorY, bz[j]);
  }
  return out;
}

/** Corners of a rectangle in THREE.Shape coordinates for a mesh rotated −π/2 about X (shape (x, y) → world (x, 0, −y)). */
export function rectShapePoints(r: Rect): [number, number][] {
  return [
    [r.x0, -r.z0],
    [r.x1, -r.z0],
    [r.x1, -r.z1],
    [r.x0, -r.z1],
  ];
}

export interface FenceLayout {
  /** Post positions (X, Z). */
  posts: [number, number][];
  /** Panels between posts: centre (X, Z), length, direction. */
  panels: { x: number; z: number; length: number; along: 'x' | 'z' }[];
  /** The two gate posts (X, Z). */
  gatePosts: [number, number][];
  /** Z of the fence edge that holds the gate. */
  gateZ: number;
}

/**
 * Posts every ~`spacing` m round the fence rectangle and panels between them, with the gate gap on the edge that faces
 * the road (the Z edge nearest the road centre).
 */
export function fenceLayout(site: Pick<BimSite, 'fence' | 'gate' | 'road'>, spacing = 2.5): FenceLayout {
  const { fence, gate, road } = site;
  const roadZ = (road.z0 + road.z1) / 2;
  const gateZ = Math.abs(roadZ - fence.z1) <= Math.abs(roadZ - fence.z0) ? fence.z1 : fence.z0;
  const g0 = gate.x - gate.width / 2;
  const g1 = gate.x + gate.width / 2;
  const posts: [number, number][] = [];
  const panels: FenceLayout['panels'] = [];
  const gatePosts: [number, number][] = [];
  const edge = (fixed: number, from: number, to: number, along: 'x' | 'z', hasGate: boolean) => {
    const len = Math.abs(to - from);
    if (!(len > 0)) return;
    const n = Math.max(1, Math.round(len / spacing));
    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    let stations: number[] = [];
    for (let i = 0; i <= n; i++) stations.push(lo + (len * i) / n);
    let gapLo = Infinity;
    let gapHi = -Infinity;
    if (hasGate && g1 > lo && g0 < hi) {
      gapLo = Math.max(lo, g0);
      gapHi = Math.min(hi, g1);
      stations = stations.filter((s) => s <= gapLo - 0.3 || s >= gapHi + 0.3);
      stations.push(gapLo, gapHi);
      stations.sort((a, b) => a - b);
    }
    const at = (s: number): [number, number] => (along === 'x' ? [s, fixed] : [fixed, s]);
    // Corner posts belong to the X edges only (the Z edges skip their ends).
    for (const s of stations) {
      const corner = Math.abs(s - lo) < 1e-9 || Math.abs(s - hi) < 1e-9;
      if (along === 'z' && corner) continue;
      if (s === gapLo || s === gapHi) gatePosts.push(at(s));
      else posts.push(at(s));
    }
    for (let i = 1; i < stations.length; i++) {
      const a = stations[i - 1];
      const b = stations[i];
      if (!(b - a > 1e-6)) continue;
      const m = (a + b) / 2;
      if (m > gapLo && m < gapHi) continue;
      const [x, z] = at(m);
      panels.push({ x, z, length: b - a, along });
    }
  };
  edge(fence.z0, fence.x0, fence.x1, 'x', gateZ === fence.z0);
  edge(fence.z1, fence.x0, fence.x1, 'x', gateZ === fence.z1);
  edge(fence.x0, fence.z0, fence.z1, 'z', false);
  edge(fence.x1, fence.z0, fence.z1, 'z', false);
  return { posts, panels, gatePosts, gateZ };
}

/** White centre-line dashes along the long side of the road. */
export function roadDashes(road: Rect, dash = 3, gap = 3): { x: number; z: number; length: number; along: 'x' | 'z' }[] {
  const lx = road.x1 - road.x0;
  const lz = road.z1 - road.z0;
  const along: 'x' | 'z' = lx >= lz ? 'x' : 'z';
  const len = Math.max(lx, lz);
  const n = Math.floor(len / (dash + gap));
  if (!(n > 0)) return [];
  const used = n * (dash + gap) - gap;
  const start = (along === 'x' ? road.x0 : road.z0) + (len - used) / 2 + dash / 2;
  const cx = (road.x0 + road.x1) / 2;
  const cz = (road.z0 + road.z1) / 2;
  const out: { x: number; z: number; length: number; along: 'x' | 'z' }[] = [];
  for (let i = 0; i < n; i++) {
    const s = start + i * (dash + gap);
    out.push(along === 'x' ? { x: s, z: cz, length: dash, along } : { x: cx, z: s, length: dash, along });
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Coordinates, section box
// ─────────────────────────────────────────────────────────────────────────────

/** Inverse of to3D: three.js metres → structural mm (x, y, z). */
export function toStructuralMm(p: V3): PointerMm {
  const z0 = (v: number) => (v === 0 ? 0 : v);
  return { x: z0(p[0] / MM), y: z0(-p[2] / MM), z: z0(p[1] / MM) };
}

/** Section box in three.js metres (centre and size). */
export function sectionBox3(box: SectionBox): Box3 {
  const x0 = Math.min(box.x[0], box.x[1]) * MM;
  const x1 = Math.max(box.x[0], box.x[1]) * MM;
  const y0 = Math.min(box.z[0], box.z[1]) * MM;
  const y1 = Math.max(box.z[0], box.z[1]) * MM;
  const zA = -Math.max(box.y[0], box.y[1]) * MM;
  const zB = -Math.min(box.y[0], box.y[1]) * MM;
  return { center: [(x0 + x1) / 2, (y0 + y1) / 2, (zA + zB) / 2], size: [x1 - x0, y1 - y0, zB - zA] };
}

/**
 * The six clipping planes of a section box, normals pointing inside (three.js keeps n·p + constant ≥ 0):
 * x → X, z → Y, y → −Z, mm → m.
 */
export function sectionPlanes(box: SectionBox): { normal: V3; constant: number }[] {
  const b = sectionBox3(box);
  const [cx, cy, cz] = b.center;
  const [hx, hy, hz] = [b.size[0] / 2, b.size[1] / 2, b.size[2] / 2];
  return [
    { normal: [1, 0, 0], constant: -(cx - hx) },
    { normal: [-1, 0, 0], constant: cx + hx },
    { normal: [0, 1, 0], constant: -(cy - hy) },
    { normal: [0, -1, 0], constant: cy + hy },
    { normal: [0, 0, 1], constant: -(cz - hz) },
    { normal: [0, 0, -1], constant: cz + hz },
  ];
}

/** True when a three.js point is inside a section box (with a small tolerance, m). */
export function insideSectionBox(p: V3, box: SectionBox, eps = 1e-4): boolean {
  return sectionPlanes(box).every((pl) => pl.normal[0] * p[0] + pl.normal[1] * p[1] + pl.normal[2] * p[2] + pl.constant >= -eps);
}

/**
 * Part of a bounds the section box keeps (three.js metres), null when the box clips it away entirely: the hover /
 * selection tag of a fully clipped element is hidden, the tag of a partly clipped one sits on what is left.
 */
export function clipToSectionBox(b: Pick<Bounds3, 'min' | 'max'>, box: SectionBox, eps = 1e-4): Bounds3 | null {
  const s = sectionBox3(box);
  const min: V3 = [0, 0, 0];
  const max: V3 = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const lo = s.center[k] - s.size[k] / 2;
    const hi = s.center[k] + s.size[k] / 2;
    if (!(b.max[k] >= lo - eps && b.min[k] <= hi + eps)) return null;
    min[k] = Math.max(b.min[k], lo);
    max[k] = Math.min(b.max[k], hi);
    if (max[k] < min[k]) max[k] = min[k];
  }
  return boundsOf(min, max);
}

/** A face of the section box that cuts the cap: its centre and size (0 along its normal), the axis of its normal. */
export interface CutFace {
  center: V3;
  size: V3;
  axis: 0 | 1 | 2;
}

/**
 * The faces of a section box that cut through the cap (`cap`, three.js metres) — the cut planes of A–A and B–B —
 * each spanning the cap plus `margin` m, within the box. The faces at the box's far limits cut nothing and are left
 * out: drawn whole they ran off every side of the screen.
 */
export function cutFaces(box: SectionBox, cap: Pick<Bounds3, 'min' | 'max'>, margin = 0.3, eps = 1e-4): CutFace[] {
  if (!box.enabled) return [];
  const s = sectionBox3(box);
  const lo = [0, 1, 2].map((k) => s.center[k] - s.size[k] / 2);
  const hi = [0, 1, 2].map((k) => s.center[k] + s.size[k] / 2);
  const out: CutFace[] = [];
  for (const k of [0, 1, 2] as const) {
    for (const v of [lo[k], hi[k]]) {
      if (!(v > cap.min[k] + eps && v < cap.max[k] - eps)) continue;
      const min: V3 = [v, v, v];
      const max: V3 = [v, v, v];
      let empty = false;
      for (const j of [0, 1, 2]) {
        if (j === k) continue;
        min[j] = Math.max(cap.min[j] - margin, lo[j]);
        max[j] = Math.min(cap.max[j] + margin, hi[j]);
        if (!(max[j] > min[j])) empty = true;
      }
      if (empty) continue;
      out.push({ center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]], axis: k });
    }
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Status, visibility, picking
// ─────────────────────────────────────────────────────────────────────────────

/** Status of an element from the engine: its status, else its ratio, else ok. */
export function statusOf(el: Pick<BimElement, 'status' | 'ratio'>): CheckStatus {
  if (el.status) return el.status;
  if (typeof el.ratio === 'number') return ratioStatus(el.ratio);
  return 'ok';
}

export function statusColor3(status: CheckStatus, palette: Pick<Palette3D, 'ok' | 'warn' | 'bad'>): string {
  return status === 'fail' ? palette.bad : status === 'warn' ? palette.warn : palette.ok;
}

/**
 * Status that colours a strut: its utilisation ratio σ/σ_lim from the engine (spec: "tô màu thanh chống theo tỷ số
 * sử dụng"; the analysis viewer uses ratioStatus(p.strut.ratio) too). The element status is the worst of every
 * check of the strut (θ, nodes…) and would paint a lightly used strut red; it is used only when there is no ratio.
 */
export function strutStatus(el: Pick<BimElement, 'status' | 'ratio'>): CheckStatus {
  if (typeof el.ratio === 'number') return ratioStatus(el.ratio);
  return el.status ?? 'ok';
}

/**
 * Strut colour by status, as the analysis viewer (viewer3d/scene.ts strutColor): ok = the strut blue of the
 * drawings (never green, which reads as a bursting bar along B), warn = amber, fail = red.
 */
export function strutColor3(status: CheckStatus, palette: Pick<Palette3D, 'strut' | 'warn' | 'bad'>): string {
  return status === 'fail' ? palette.bad : status === 'warn' ? palette.warn : palette.strut;
}

/** Category visible, not temporarily hidden, and inside the isolation (when there is one). */
export function elementVisible(
  el: Pick<BimElement, 'id' | 'category'>,
  visibility: Visibility,
  hiddenIds: ReadonlySet<string>,
  isolateIds: ReadonlySet<string> | null,
): boolean {
  if (!visibility[el.category]) return false;
  if (hiddenIds.has(el.id)) return false;
  if (isolateIds && !isolateIds.has(el.id)) return false;
  return true;
}

export interface PickInfo {
  /** Element id under the pointer, null for decor that belongs to no element. */
  id: string | null;
  /** False for UNSELECTABLE categories and decor. */
  selectable: boolean;
  /** Drawn translucent or as edges only: what is behind it shows through. */
  seeThrough: boolean;
}

/**
 * Element picked from the hits under the pointer (nearest first): the first opaque selectable element, unless an
 * opaque unselectable surface (the ground) hides it; a see-through element (X-ray concrete) is picked only when no
 * opaque element shows through it.
 */
export function pickElement(hits: readonly PickInfo[]): string | null {
  let firstSeeThrough: string | null = null;
  for (const h of hits) {
    if (!h.selectable || !h.id) {
      if (h.seeThrough) continue;
      break;
    }
    if (!h.seeThrough) return h.id;
    if (firstSeeThrough === null) firstSeeThrough = h.id;
  }
  return firstSeeThrough;
}

export const isSelectable = (el: Pick<BimElement, 'category'>): boolean => !UNSELECTABLE.has(el.category);

/** Scene-graph node as three.js Object3D / Group see it (structural, so this module stays free of three). */
export interface OrderNode {
  children: OrderNode[];
  renderOrder: number;
  isGroup?: boolean;
  /** `ownOrder`: a group that keeps its own layer (the strut-and-tie overlay drawn over the ghosted concrete). */
  userData?: { ownOrder?: boolean };
}

/**
 * Copies a layer order onto every Group nested under `node`. three.js sorts translucent objects by the renderOrder
 * of their NEAREST Group ancestor, so an element group's X-ray layer (ground → soil → formwork → concrete) would be
 * lost under its inner groups (site parts, pit, formwork panels) without this. A group flagged `ownOrder` keeps its
 * order, and so does everything under it. Allocation-free.
 */
export function propagateGroupOrder(node: OrderNode, order: number): void {
  for (const c of node.children) {
    if (c.isGroup && c.userData?.ownOrder) {
      propagateGroupOrder(c, c.renderOrder);
      continue;
    }
    if (c.isGroup && c.renderOrder !== order) c.renderOrder = order;
    propagateGroupOrder(c, order);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Bounds and camera framing
// ─────────────────────────────────────────────────────────────────────────────

export function boundsOf(min: V3, max: V3): Bounds3 {
  const center: V3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  return { min, max, center, radius: Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2 };
}

class Acc {
  min: V3 = [Infinity, Infinity, Infinity];
  max: V3 = [-Infinity, -Infinity, -Infinity];
  add(p: V3, r = 0) {
    for (let k = 0; k < 3; k++) {
      if (!fin(p[k])) continue;
      this.min[k] = Math.min(this.min[k], p[k] - r);
      this.max[k] = Math.max(this.max[k], p[k] + r);
    }
  }
  box(b: Box3) {
    this.add([b.center[0] - b.size[0] / 2, b.center[1] - b.size[1] / 2, b.center[2] - b.size[2] / 2]);
    this.add([b.center[0] + b.size[0] / 2, b.center[1] + b.size[1] / 2, b.center[2] + b.size[2] / 2]);
  }
  result(): Bounds3 | null {
    if (!this.min.every(fin) || !this.max.every(fin)) return null;
    return boundsOf(this.min, this.max);
  }
}

/** Bounds of an element's geometry (machines: around `machineAt`, else their station). */
export function elementBounds(el: Pick<BimElement, 'geometry'>, site: BimSite, machineAt?: { position: V3; heading: number } | null): Bounds3 | null {
  const g = el.geometry;
  const acc = new Acc();
  switch (g.kind) {
    case 'site':
      return site.siteBounds;
    case 'pit': {
      const top = pitTopRect(site);
      acc.add([top.x0, site.pit.floorY, top.z0]);
      acc.add([top.x1, site.groundY, top.z1]);
      break;
    }
    case 'box':
      acc.box(g.box);
      break;
    case 'cylinder':
      acc.add([g.center[0] - g.radius, g.center[1] - g.height / 2, g.center[2] - g.radius]);
      acc.add([g.center[0] + g.radius, g.center[1] + g.height / 2, g.center[2] + g.radius]);
      break;
    case 'panels':
      for (const b of g.boxes) acc.box(b);
      break;
    case 'bars':
      for (const b of g.bars) {
        const h = b.length / 2;
        acc.add(b.axis === 'x' ? [b.center[0] - h, b.center[1], b.center[2]] : [b.center[0], b.center[1], b.center[2] - h], g.radius);
        acc.add(b.axis === 'x' ? [b.center[0] + h, b.center[1], b.center[2]] : [b.center[0], b.center[1], b.center[2] + h], g.radius);
      }
      break;
    case 'strut': {
      const w = Math.max(g.profile.wm, g.profile.bm, g.profile.w0, g.profile.w1) / 2;
      acc.add(g.top, w);
      acc.add(g.bottom, w);
      break;
    }
    case 'segments':
      for (const s of g.segments) {
        acc.add(s.a, g.radius);
        acc.add(s.b, g.radius);
      }
      break;
    case 'spheres':
      for (const c of g.centers) acc.add(c, g.radius);
      break;
    case 'arrows':
      for (const a of g.arrows) {
        acc.add(a.origin);
        acc.add([a.origin[0] + a.dir[0] * a.length, a.origin[1] + a.dir[1] * a.length, a.origin[2] + a.dir[2] * a.length]);
      }
      break;
    case 'machine': {
      const at = machineAt ?? site.stations[g.machine];
      if (!at) return null;
      const [len, h, w] = MACHINE_SIZE[g.machine];
      const r = Math.max(len, w) / 2;
      acc.add([at.position[0] - r, at.position[1], at.position[2] - r]);
      acc.add([at.position[0] + r, at.position[1] + h, at.position[2] + r]);
      break;
    }
  }
  return acc.result();
}

export interface Framing {
  target: V3;
  theta: number;
  phi: number;
  distance: number;
}

/** View angle of the 'site' framing: the iso direction, a little higher. */
export const SITE_ANGLE = { theta: -0.62, phi: 0.98 };

/**
 * View angle of the BIM 'iso' framing. The analysis viewer's 3D angle (φ = 1.12, 26° above the horizon) puts the
 * camera below the ground of the pit, so the walls fill the picture; the BIM view looks down into the pit instead
 * (≈ 36° above the horizon) and keeps some room around the structure.
 */
export const ISO_ANGLE = { theta: -0.62, phi: 0.95 };
const ISO_MARGIN = 1.08;
/** Height kept above the natural ground in the 'iso' work area (a worker, the bar rows lowered into place), m. */
export const WORK_HEADROOM = 1.8;

/**
 * Work area of the 'iso' view: the structure and the whole pit up to its top edge, plus WORK_HEADROOM above the
 * ground — the construction is seen in its pit, with the machines at the edge partly in frame (framing only the cap
 * put the camera a few metres from the rigs and workers, which then filled the picture).
 */
export function workBounds(site: Pick<BimSite, 'structureBounds' | 'pit' | 'groundY'>): Bounds3 {
  const s = site.structureBounds;
  const top = pitTopRect(site);
  return boundsOf(
    [Math.min(s.min[0], top.x0), Math.min(s.min[1], site.pit.floorY), Math.min(s.min[2], top.z0)],
    [Math.max(s.max[0], top.x1), Math.max(s.max[1], site.groundY + WORK_HEADROOM), Math.max(s.max[2], top.z1)],
  );
}

/**
 * The drawing views (Bằng / Đứng / Cạnh): they read like a plan or an elevation of the structure, so the scene leaves
 * out the machines (a machine at work filled the frame) and the site decor (fence, trees, gate, office, workers).
 */
export const DRAWING_VIEWS: ReadonlySet<BimView> = new Set<BimView>(['top', 'front', 'side']);
export const isDrawingView = (view: BimView): boolean => DRAWING_VIEWS.has(view);
/**
 * The elevations (Đứng / Cạnh) look horizontally at the structure, below the natural ground: they also leave out the
 * ground itself (seen from underneath it was black bands with the piles in the sky); a ground line marks its level.
 */
export const isElevationView = (view: BimView): boolean => view === 'front' || view === 'side';

/** Height the orbiting camera keeps above the natural ground, m. */
export const GROUND_CLEARANCE = 0.3;
/** Steepest limit of the orbit (rad from straight down) when the target is so deep that the ground cannot be cleared. */
const MIN_MAX_POLAR = 0.35;

/**
 * Largest polar angle of the orbit (OrbitControls.maxPolarAngle) that keeps the camera above the natural ground plus
 * `clearance` for a target at `targetY` seen from `distance`: at most horizontal (π/2), so an orbit never shows the
 * underside of the one-sided ground with the piles hanging into the sky.
 */
export function groundMaxPolar(targetY: number, distance: number, groundY: number, clearance = GROUND_CLEARANCE): number {
  if (!fin(targetY) || !fin(groundY) || !(distance > 0)) return Math.PI / 2;
  const need = (groundY + clearance - targetY) / distance;
  return clamp(Math.acos(clamp(need, -1, 1)), MIN_MAX_POLAR, Math.PI / 2);
}

/**
 * Room the overlay cards take over the canvas (the chapter card top-left, a card on the right): a framing moves its
 * subject's centre by `shift` px (right, down) on a canvas of `width` × `height` px, and fits the subject in the
 * canvas less twice that shift, so the card does not cover it.
 */
export interface FrameRoom {
  width: number;
  height: number;
  shift: readonly [number, number];
}

/**
 * Framing of the bounds `b` seen from (θ, φ) with a margin, centred on the canvas — or, with `room`, fitted in the
 * canvas less the cards' room and moved by room.shift px (the target moves the other way in the camera plane).
 */
export function fitFraming(b: Bounds3, theta: number, phi: number, aspect: number, fovDeg: number, margin: number, room?: FrameRoom | null): Framing {
  const center: V3 = [b.center[0], b.center[1], b.center[2]];
  const sx = room && fin(room.shift[0]) ? room.shift[0] : 0;
  const sy = room && fin(room.shift[1]) ? room.shift[1] : 0;
  if (!room || !(room.width > 0) || !(room.height > 0) || (!sx && !sy)) {
    return { target: center, theta, phi, distance: fitDistance(b.min, b.max, b.center, theta, phi, fovDeg, aspect, margin) };
  }
  const fx = Math.max(0.3, 1 - (2 * Math.abs(sx)) / room.width);
  const fy = Math.max(0.3, 1 - (2 * Math.abs(sy)) / room.height);
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const fovIn = (2 * Math.atan(tanV * fy) * 180) / Math.PI;
  const distance = fitDistance(b.min, b.max, b.center, theta, phi, fovIn, (aspect * fx) / fy, margin);
  // world size of a pixel at the target
  const k = (2 * distance * tanV) / room.height;
  const { right, up } = cameraBasis(theta, phi);
  const target: V3 = [0, 1, 2].map((i) => center[i] - right[i] * sx * k + up[i] * sy * k) as V3;
  return { target, theta, phi, distance };
}

/**
 * Camera framing of a named view: iso frames the work area (workBounds), top/front/side the structure, site the whole
 * site. The 3D views (iso, site) leave the overlay cards their `room`; the drawing views stay centred.
 */
export function viewFraming(view: BimView, site: Pick<BimSite, 'structureBounds' | 'siteBounds' | 'pit' | 'groundY'>, aspect: number, fovDeg = FOV_DEG, room?: FrameRoom | null): Framing {
  const b = view === 'site' ? site.siteBounds : view === 'iso' ? workBounds(site) : site.structureBounds;
  const a = view === 'site' ? SITE_ANGLE : view === 'iso' ? ISO_ANGLE : VIEW_ANGLES[view];
  const margin = view === 'site' ? 1.0 : view === 'iso' ? ISO_MARGIN : 1.12;
  return fitFraming(b, a.theta, a.phi, aspect, fovDeg, margin, isDrawingView(view) ? null : room);
}

/** Margin of the 'load' close-up: the cap, the column stub and the pile heads with the strut-and-tie model. */
const LOAD_MARGIN = 1.15;
/**
 * View angle of the 'load' close-up: turned a little more to the front than the iso view (θ −0.45), so both struts and
 * the tie read side by side; φ is steepened by pitClearPhi until the line of sight clears the near pit rim.
 */
export const LOAD_ANGLE = { theta: -0.45, phi: ISO_ANGLE.phi };
/**
 * Machines left out of the follow framing: the crane's boom (≈ 14 m) and the mixer parked behind the pump would push
 * the camera far from the work.
 */
const FOLLOW_SKIP: ReadonlySet<MachineKind> = new Set<MachineKind>(['crane', 'mixerTruck']);
/** Margin around the chapter's subject (about 25 % free). */
export const SUBJECT_MARGIN = 1.25;
/**
 * Least share of the picture's shorter side (its height on a landscape canvas) the chapter's subject spans on screen
 * when the machines at work are framed with it: a machine that does not fit then leaves the frame rather than
 * shrinking the subject.
 */
export const SUBJECT_MIN_SHARE = 0.35;

/**
 * Share of the picture's shorter side the box spans on screen seen from a framing: its projected extent across that
 * side (its height on a landscape canvas, its width on a portrait one) over the side's length. A box reaching behind
 * the eye spans it all (1).
 */
export function screenShare(b: Bounds3, f: Framing, aspect: number, fovDeg = FOV_DEG): number {
  const { right, up, back } = cameraBasis(f.theta, f.phi);
  const eye: V3 = [f.target[0] + back[0] * f.distance, f.target[1] + back[1] * f.distance, f.target[2] + back[2] * f.distance];
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 1;
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const tanH = tanV * a;
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const x of [b.min[0], b.max[0]]) {
    for (const y of [b.min[1], b.max[1]]) {
      for (const z of [b.min[2], b.max[2]]) {
        const v = [x - eye[0], y - eye[1], z - eye[2]];
        const depth = -(v[0] * back[0] + v[1] * back[1] + v[2] * back[2]);
        if (!(depth > 1e-6)) return 1;
        const sx = (v[0] * right[0] + v[1] * right[1] + v[2] * right[2]) / (depth * tanH);
        const sy = (v[0] * up[0] + v[1] * up[1] + v[2] * up[2]) / (depth * tanV);
        x0 = Math.min(x0, sx);
        x1 = Math.max(x1, sx);
        y0 = Math.min(y0, sy);
        y1 = Math.max(y1, sy);
      }
    }
  }
  // normalised device coordinates run −1 … 1 across each side
  return a >= 1 ? (y1 - y0) / 2 : (x1 - x0) / 2;
}

/** Close-up of the load path: the structure (cap, column stub, pile heads) seen over the near pit rim. */
export function loadFraming(site: Pick<BimSite, 'structureBounds' | 'pit' | 'groundY'>, aspect: number, fovDeg = FOV_DEG, room?: FrameRoom | null): Framing {
  const b = site.structureBounds;
  const phi = pitClearPhi(b.center, LOAD_ANGLE.theta, LOAD_ANGLE.phi, site);
  return fitFraming(b, LOAD_ANGLE.theta, phi, aspect, fovDeg, LOAD_MARGIN, room);
}

/** Activities whose subject reaches above the natural ground: the setting out and the piles driven from it. */
const GROUND_WORKS: ReadonlySet<ActivityId> = new Set<ActivityId>(['setup', 'piling']);

/**
 * The engineering subject of an activity, which the chapter camera frames: the work area (the structure, the pit
 * outline and a person's height above the ground) while the piles are set out and driven; the whole pit, up to its top
 * edge, while it is dug; then the structure over the pit floor for the works in the pit (pile heads, lean concrete,
 * bars, formwork, concrete, column) — the cap is the subject, not the machines around the pit. Both start at the pit
 * floor: the pile lengths under it are in the ground, out of sight.
 */
export function chapterSubject(site: Pick<BimSite, 'structureBounds' | 'pit' | 'groundY'>, activityId: ActivityId): Bounds3 {
  if (GROUND_WORKS.has(activityId)) return workBounds(site);
  const s = site.structureBounds;
  const dig = activityId === 'excavation';
  const r = dig ? pitTopRect(site) : site.pit;
  const floor = site.pit.floorY;
  const top = dig ? site.groundY : s.max[1];
  return boundsOf(
    [Math.min(s.min[0], r.x0), floor, Math.min(s.min[2], r.z0)],
    [Math.max(s.max[0], r.x1), Math.max(top, floor), Math.max(s.max[2], r.z1)],
  );
}

/**
 * Activity the schedule camera frames at t: the running one, or the last one (the load) at the very end of the
 * schedule (End, or the end of playback), where the load path stays in view. Null before 0 and after the end.
 */
export function followActivity(model: Pick<BimModel, 'activities'>, t: number): Activity | null {
  const a = currentActivity(model, t);
  if (a) return a;
  const last = model.activities[model.activities.length - 1];
  return last && fin(t) && Math.abs(t - (last.start + last.duration)) <= 1e-6 ? last : null;
}

/**
 * Key of the schedule camera's framing at t: a new key flies the camera (while it follows the schedule). The end of
 * the schedule has its own key, so End flies to the load close-up even from the start of the load.
 */
export function followKey(model: Pick<BimModel, 'activities'>, t: number): string | null {
  const a = followActivity(model, t);
  if (!a) return null;
  return currentActivity(model, t) ? a.id : `${a.id}:end`;
}

/**
 * Framing of the camera that follows the 4D schedule (the chapter camera): the chapter's engineering subject
 * (chapterSubject: the work area, the pit, then the structure over the pit floor) seen over the near pit rim with about 25 % around
 * it, the machines at work as a second weight — framed with it while the subject spans SUBJECT_MIN_SHARE of the
 * picture's shorter side (screenShare), else the camera backs away from the subject toward them only that far — and
 * a close-up of the structure while the load runs and at the end, so the strut-and-tie load path reads. `room` keeps
 * the subject clear of the overlay cards.
 * Null before 0 / after the end.
 */
export function followFraming(model: Pick<BimModel, 'activities' | 'byId' | 'site'>, t: number, aspect: number, fovDeg = FOV_DEG, room?: FrameRoom | null): Framing | null {
  const activity = followActivity(model, t);
  if (!activity) return null;
  const { site } = model;
  if (activity.id === 'load') return loadFraming(site, aspect, fovDeg, room);
  const subject = chapterSubject(site, activity.id);
  const theta = ISO_ANGLE.theta;
  const phi = pitClearPhi(subject.center, theta, ISO_ANGLE.phi, site);
  const near = fitFraming(subject, theta, phi, aspect, fovDeg, SUBJECT_MARGIN, room);
  const acc = new Acc();
  acc.add(subject.min);
  acc.add(subject.max);
  let machines = false;
  // Machines are framed over the whole activity (the rig travels between the piles): at its start, middle and end.
  const mid = activity.start + activity.duration / 2;
  const end = activity.start + activity.duration * 0.999;
  for (const kind of activity.machines as MachineKind[]) {
    if (FOLLOW_SKIP.has(kind)) continue;
    const el = model.byId[`machine:${kind}`];
    if (!el) continue;
    for (const at of [activity.start, mid, end]) {
      const pl = machinePlacement(model, kind, at);
      const b = pl ? elementBounds(el, site, pl) : null;
      if (!b) continue;
      acc.add(b.min);
      acc.add(b.max);
      machines = true;
    }
  }
  const all = machines ? acc.result() : null;
  if (!all) return near;
  const wide = fitFraming(all, theta, phi, aspect, fovDeg, ISO_MARGIN, room);
  if (!(wide.distance > near.distance)) return near;
  // a pit being dug reads by its outline at the ground (its floor lies inside it), not by the box down to its floor
  const g = site.groundY;
  const seen = activity.id === 'excavation' ? boundsOf([subject.min[0], g, subject.min[2]], [subject.max[0], g, subject.max[2]]) : subject;
  const share = (f: Framing) => screenShare(seen, f, aspect, fovDeg);
  if (share(wide) >= SUBJECT_MIN_SHARE) return wide;
  // a subject already under its least share at the near framing stays there
  if (!(share(near) > SUBJECT_MIN_SHARE)) return near;
  // between the two, as far toward the machines as the subject keeps SUBJECT_MIN_SHARE (its share falls as the camera
  // backs away)
  const at = (k: number): Framing => ({
    target: [lerp(near.target[0], wide.target[0], k), lerp(near.target[1], wide.target[1], k), lerp(near.target[2], wide.target[2], k)],
    theta,
    phi,
    distance: lerp(near.distance, wide.distance, k),
  });
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const k = (lo + hi) / 2;
    if (share(at(k)) >= SUBJECT_MIN_SHARE) lo = k;
    else hi = k;
  }
  return at(lo);
}

/**
 * Polar angle (from straight down) of a fly-to at a target in the pit: at most the angle whose line of sight from the
 * target, towards the camera (azimuth θ), still clears the top edge of the pit — a shallow view of a narrow pit only
 * shows its near wall and the ground. Targets above the ground or outside the pit keep φ.
 */
export function pitClearPhi(target: V3, theta: number, phi: number, site: Pick<BimSite, 'pit' | 'groundY'>): number {
  const depth = site.groundY - target[1];
  if (!(depth > 0) || !fin(phi)) return phi;
  const top = pitTopRect(site);
  const [x, , z] = target;
  if (x < top.x0 || x > top.x1 || z < top.z0 || z > top.z1) return phi;
  // Plan distance from the target to the pit edge along the direction of the camera (sin θ, cos θ).
  const dx = Math.sin(theta);
  const dz = Math.cos(theta);
  let s = Infinity;
  if (dx > 1e-9) s = Math.min(s, (top.x1 - x) / dx);
  if (dx < -1e-9) s = Math.min(s, (top.x0 - x) / dx);
  if (dz > 1e-9) s = Math.min(s, (top.z1 - z) / dz);
  if (dz < -1e-9) s = Math.min(s, (top.z0 - z) / dz);
  if (!fin(s)) return phi;
  return Math.min(phi, Math.max(0.12, 0.9 * Math.atan2(s, depth)));
}

/** Length of a pile framed by a fly-to: its head (the rest is underground, hidden by the soil). */
export const PILE_FOCUS_M = 2;

/**
 * Bounds a fly-to frames for an element: its bounds (elementBounds), but only the top PILE_FOCUS_M of a pile, below
 * the natural ground — framing a whole 12–22 m pile aimed the camera at a point deep underground, behind the fence.
 */
export function focusBounds(el: Pick<BimElement, 'geometry' | 'category'>, site: BimSite, machineAt?: { position: V3; heading: number } | null): Bounds3 | null {
  const b = elementBounds(el, site, machineAt);
  if (!b || el.category !== 'pile') return b;
  const top = Math.min(b.max[1], site.groundY);
  return boundsOf([b.min[0], Math.min(top, Math.max(b.min[1], top - PILE_FOCUS_M)), b.min[2]], [b.max[0], top, b.max[2]]);
}

/**
 * Bounds a fly-to frames for an element at t, null when the element is not in the scene then: a machine that does not
 * work at t (machines are drawn only at work — flying to its parking station framed an empty spot), or an element not
 * built yet or already removed (the camera framed bare ground). The site is always there.
 */
export function focusBoundsAt(model: Pick<BimModel, 'activities' | 'byId' | 'elements' | 'site'>, el: BimElement, t: number): Bounds3 | null {
  const g = el.geometry;
  if (g.kind === 'machine') {
    const at = machinePlacement(model, g.machine, t);
    return at ? focusBounds(el, model.site, at) : null;
  }
  if (el.category !== 'site' && !elementState(model, el, t).present) return null;
  const b = focusBounds(el, model.site);
  return b && (el.category === 'pile' || el.category === 'pileHead') ? (drivenFocus(model, el, b, t) ?? b) : b;
}

/** Plan distance (m) within which a working piling rig is framed with a pile: a close-up camera would stand in it. */
export const RIG_CLEAR = 3;

/**
 * Fly-to bounds of a pile (or its head) while the piling rig works next to it: the pile where it hangs now (driven),
 * with the rig over or beside it. A close-up of the pile alone put the camera inside the rig (pontoons,
 * counterweights) with the pile cut off the frame. Null when no rig works within RIG_CLEAR of the pile at t.
 */
function drivenFocus(model: Pick<BimModel, 'activities' | 'byId' | 'elements' | 'site'>, el: BimElement, b: Bounds3, t: number): Bounds3 | null {
  const off = (el.pileId ? pileMotion(model, t).get(el.pileId) : undefined) ?? [0, 0, 0];
  const lo: V3 = [b.min[0] + off[0], b.min[1] + off[1], b.min[2] + off[2]];
  const hi: V3 = [b.max[0] + off[0], b.max[1] + off[1], b.max[2] + off[2]];
  const acc = new Acc();
  acc.add(lo);
  acc.add(hi);
  let near = false;
  for (const kind of ['pileRig', 'drillRig'] as const) {
    const at = machinePlacement(model, kind, t);
    const rb = at ? elementBounds({ geometry: { kind: 'machine', machine: kind } }, model.site, at) : null;
    if (!rb) continue;
    const apart = Math.max(rb.min[0] - hi[0], lo[0] - rb.max[0], rb.min[2] - hi[2], lo[2] - rb.max[2]);
    if (apart > RIG_CLEAR) continue;
    near = true;
    acc.add(rb.min);
    acc.add(rb.max);
  }
  return near ? acc.result() : null;
}

/**
 * Elements hidden inside the cap concrete or under the lean concrete (piles, pile heads, bar rows and layers, the
 * strut-and-tie model): while one is selected the concrete is ghosted, as during the load simulation, so it shows.
 */
export const EMBEDDED_CATEGORIES: ReadonlySet<BimCategory> = new Set<BimCategory>(['pile', 'pileHead', 'bottomX', 'bottomY', 'burstX', 'burstY', 'strut', 'tie', 'node', 'force']);

/**
 * Concrete drawn ghosted (translucent) at t: while the load runs, or while a selected embedded element stands in the
 * scene with the lean concrete or the cap around it.
 */
export function concreteGhosted(model: Pick<BimModel, 'activities' | 'elements'>, t: number, selected: BimElement | null | undefined): boolean {
  if (loadFactor(model, t) > 0) return true;
  if (!selected || !EMBEDDED_CATEGORIES.has(selected.category)) return false;
  // a selected strut-and-tie element not loaded yet is drawn as a ghost inside the cap (plannedStm): it shows too
  const st = elementState(model, selected, t);
  if (!st.present && !plannedStm(selected, st)) return false;
  return model.elements.some((e) => (e.category === 'cap' || e.category === 'lean') && elementState(model, e, t).present);
}

/**
 * Fly-to framing of an element's bounds, keeping the current view direction. With `minCameraY` (the natural ground
 * plus a margin) a camera looking down stays above it: an element in the pit is then seen over the pit edge rather
 * than from inside the soil.
 */
export function focusFraming(b: Bounds3, theta: number, phi: number, aspect: number, fovDeg = FOV_DEG, minCameraY?: number): Framing {
  let d = Math.max(fitDistance(b.min, b.max, b.center, theta, phi, fovDeg, aspect, 1.6), 2.5);
  const up = Math.cos(phi);
  if (minCameraY !== undefined && fin(minCameraY) && up > 0.05) d = Math.max(d, (minCameraY - b.center[1]) / up);
  return { target: [b.center[0], b.center[1], b.center[2]], theta, phi, distance: d };
}

// ─────────────────────────────────────────────────────────────────────────────
// Labels
// ─────────────────────────────────────────────────────────────────────────────

/** One run of a hover tag: plain text or a subscript. */
export interface TextRun {
  text: string;
  sub: boolean;
}

/** Subscript body written without braces: letters and digits, commas only between them ('b,cr', 'req', 'X'). */
const BARE_SUB = /^[\p{L}\p{N}]+(?:,[\p{L}\p{N}]+)*/u;

/**
 * Splits the symbol markup of a hover tag into plain and subscript runs (rendered as real subscripts, never as raw
 * underscores and braces): 'T_{X} = 1673 kN' → T · X (sub) · ' = 1673 kN'. As in src/ui/symbol.tsx braces group the
 * subscript; without braces it is the run of letters and digits after '_' ('A_req', 'T_b,cr/2'). An underscore with
 * nothing to subscript stays text.
 */
export function subscriptRuns(src: string): TextRun[] {
  const out: TextRun[] = [];
  let text = '';
  const push = (t: string, sub: boolean) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last && last.sub === sub) last.text += t;
    else out.push({ text: t, sub });
  };
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '_' && i + 1 < src.length) {
      let body = '';
      let next = i + 1;
      if (src[i + 1] === '{') {
        const end = src.indexOf('}', i + 2);
        body = end < 0 ? src.slice(i + 2) : src.slice(i + 2, end);
        next = end < 0 ? src.length : end + 1;
      } else {
        const m = BARE_SUB.exec(src.slice(i + 1));
        if (m) {
          body = m[0];
          next = i + 1 + body.length;
        }
      }
      if (body) {
        push(text, false);
        text = '';
        push(body, true);
        i = next;
        continue;
      }
    }
    text += ch;
    i += 1;
  }
  push(text, false);
  return out;
}

/** The mark and the values of a 3D label: 'S-P1' in bold on the first line, the values (with subscripts) on the second. */
export interface TagText {
  head: string | null;
  body: TextRun[];
}

/** A mark: short, no '=' and no number with a unit ('P1', 'S-P1', 'TĐX-1', 'C‑C‑C', 'HM'). */
const isMark = (s: string): boolean => s.length > 0 && s.length <= 14 && !s.includes('=') && !/\d\s?(mm|m|kN|MPa|kg|m²|m³|%)(?![\p{L}])/u.test(s);

/**
 * Splits a tag text ('S-P1 · θ = 53.96° · C = 2844 kN') into its mark ('S-P1') and the values after the first ' · ',
 * as subscript runs. A text that starts with a value ('T = 1673 kN · 8Φ25') has no mark.
 */
export function tagParts(text: string): TagText {
  const src = text.trim();
  const i = src.indexOf(' · ');
  const first = i < 0 ? src : src.slice(0, i);
  if (!isMark(first)) return { head: null, body: subscriptRuns(src) };
  return { head: first, body: i < 0 ? [] : subscriptRuns(src.slice(i + 3)) };
}

/** Status dot of a 3D label: a strut in the strut colour of its ratio (blue when ok), others by their engine status. */
export type TagDot = 'strut' | CheckStatus;

export function tagDot(el: Pick<BimElement, 'category' | 'status' | 'ratio'>): TagDot | null {
  if (el.category === 'strut') {
    const s = strutStatus(el);
    return s === 'ok' ? 'strut' : s;
  }
  return el.status ?? null;
}

/** Where a strut's label sits: its mid-point, kept inside the cap (soffit … top, `capY`) where the bottle is drawn. */
export function strutTagPoint(mid: V3, capY: readonly [number, number] | null): V3 {
  if (!capY || !(capY[1] > capY[0])) return [mid[0], mid[1], mid[2]];
  return [mid[0], clamp(mid[1], capY[0], capY[1]), mid[2]];
}

/** Categories of the strut-and-tie model (shown by the load simulation). */
export const STM_CATEGORIES: ReadonlySet<BimCategory> = new Set<BimCategory>(['strut', 'tie', 'node', 'force']);

/**
 * A strut-and-tie element that is not loaded yet (before the load, or scrubbed back): when it is selected, the scene
 * still draws it whole as a ghost, so the selection shows where it will be.
 */
export function plannedStm(el: Pick<BimElement, 'category'>, state: { built: number; removed: number; present: boolean }): boolean {
  return STM_CATEGORIES.has(el.category) && !state.present && !(state.built > 0) && !(state.removed > 0);
}

export type StoryCategory = 'node' | 'strut' | 'tie' | 'force';

/**
 * The load-path story told by the in-scene labels while the load runs, beat by beat (load fraction): the C‑C‑C node
 * under the column, then the struts, the tie between the pile heads, and the bursting forces.
 */
export const STORY_BEATS: readonly { category: StoryCategory; at: number }[] = [
  { category: 'node', at: 0.05 },
  { category: 'strut', at: 0.2 },
  { category: 'tie', at: 0.5 },
  { category: 'force', at: 0.7 },
];

/**
 * Anchor of an element's story label: the highest node centre (the C‑C‑C node), a strut's mid-point inside the cap,
 * the mid-point of the longest tie, the tip of the highest in-plane bursting arrow (it points up and out of the bottle,
 * clear of the strut's own label at the bottle's mid-point).
 * Null for anything else (node links, other categories).
 */
export function storyAnchor(el: Pick<BimElement, 'category' | 'geometry'>, capY: readonly [number, number] | null): V3 | null {
  const g = el.geometry;
  switch (el.category) {
    case 'node': {
      if (g.kind !== 'spheres' || !g.centers.length) return null;
      const top = g.centers.reduce((a, c) => (c[1] > a[1] ? c : a), g.centers[0]);
      return [top[0], top[1] + g.radius, top[2]];
    }
    case 'strut':
      return g.kind === 'strut' ? strutTagPoint(g.mid, capY) : null;
    case 'tie': {
      if (g.kind !== 'segments' || !g.segments.length) return null;
      const len = (s: { a: V3; b: V3 }) => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]);
      const s = g.segments.reduce((a, c) => (len(c) > len(a) ? c : a), g.segments[0]);
      return [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2 + g.radius, (s.a[2] + s.b[2]) / 2];
    }
    case 'force': {
      if (g.kind !== 'arrows' || !g.arrows.length) return null;
      const tip = (a: (typeof g.arrows)[number]): V3 => [a.origin[0] + a.dir[0] * a.length, a.origin[1] + a.dir[1] * a.length, a.origin[2] + a.dir[2] * a.length];
      const pool = g.arrows.some((a) => a.plane === 'in') ? g.arrows.filter((a) => a.plane === 'in') : g.arrows;
      return pool.map(tip).reduce((a, c) => (c[1] > a[1] ? c : a));
    }
    default:
      return null;
  }
}

export interface StoryLabel {
  id: string;
  /** Anchor of the label (three.js metres). */
  at: V3;
  /** Index of its beat in STORY_BEATS. */
  beat: number;
  /** The label of the latest beat (fades in); earlier beats settle at 0.7. */
  current: boolean;
}

/** Story labels at t: none before the load starts; each beat's labels once the load fraction reaches it. */
export function storyLabels(model: Pick<BimModel, 'activities' | 'elements'>, t: number, capY: readonly [number, number] | null): StoryLabel[] {
  const p = loadFactor(model, t);
  if (!(p > 0)) return [];
  let reached = -1;
  STORY_BEATS.forEach((b, i) => {
    if (p >= b.at) reached = i;
  });
  if (reached < 0) return [];
  const out: StoryLabel[] = [];
  for (const el of model.elements) {
    const beat = STORY_BEATS.findIndex((b) => b.category === el.category);
    if (beat < 0 || beat > reached) continue;
    const at = storyAnchor(el, capY);
    if (at) out.push({ id: el.id, at, beat, current: beat === reached });
  }
  return out;
}
