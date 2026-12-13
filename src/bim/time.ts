/**
 * Pure 4D time helpers of the BIM workspace: what is built, removed, working and spent at time t (days).
 * Shared by the viewport and the UI so both always agree. No React, no three.js.
 */
import type { Activity, ActivityId, BimCategory, BimElement, BimModel, BimView, SectionBox } from './types';

const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const fin = (v: number) => Number.isFinite(v);

/** Progress of an activity at time t: 0 before its start, 1 after its end. */
export function activityProgress(a: Pick<Activity, 'start' | 'duration'>, t: number): number {
  if (!fin(t)) return 0;
  if (!(a.duration > 0)) return t >= a.start ? 1 : 0;
  return clamp01((t - a.start) / a.duration);
}

/** Progress inside a [from, to] window of an activity's progress p. */
export function windowProgress(p: number, w: readonly [number, number]): number {
  const [a, b] = w;
  if (!(b > a)) return p >= a ? 1 : 0;
  return clamp01((p - a) / (b - a));
}

export function activityById(model: Pick<BimModel, 'activities'>, id: ActivityId): Activity | undefined {
  return model.activities.find((a) => a.id === id);
}

export interface ElementState {
  /** 0 … 1: how far the element is built. */
  built: number;
  /** 0 … 1: how far it has been removed (formwork stripped, pile head cut). */
  removed: number;
  /** built > 0 and removed < 1. */
  present: boolean;
  /** 0 < built < 1 or 0 < removed < 1 (being worked on now). */
  animating: boolean;
}

/** Build / removal state of an element at time t. Elements without an activity are always present. */
export function elementState(model: Pick<BimModel, 'activities'>, el: Pick<BimElement, 'activityId' | 'window' | 'removedBy'>, t: number): ElementState {
  let built = 1;
  if (el.activityId) {
    const a = activityById(model, el.activityId);
    built = a ? windowProgress(activityProgress(a, t), el.window) : 1;
  }
  let removed = 0;
  if (el.removedBy) {
    const r = activityById(model, el.removedBy.activityId);
    removed = r ? windowProgress(activityProgress(r, t), el.removedBy.window) : 0;
  }
  return {
    built,
    removed,
    present: built > 0 && removed < 1,
    animating: (built > 0 && built < 1) || (removed > 0 && removed < 1),
  };
}

/** The activity running at t (the last one whose [start, end) holds t); null before 0 or after the end. */
export function currentActivity(model: Pick<BimModel, 'activities'>, t: number): Activity | null {
  if (!fin(t)) return null;
  let found: Activity | null = null;
  for (const a of model.activities) if (t >= a.start && t < a.start + a.duration) found = a;
  return found;
}

/**
 * The activity in progress that lists this machine, else null (machines leave when their work is done).
 * Half-open [start, end): at the boundary between two activities only the machines of the next one are on site.
 */
export function machineWorking(model: Pick<BimModel, 'activities'>, kind: string, t: number): Activity | null {
  for (const a of model.activities) {
    if (!(a.machines as string[]).includes(kind)) continue;
    if (t >= a.start && t < a.start + a.duration) return a;
  }
  return null;
}

/** Cumulative cost (VND) at t: each activity's cost spread linearly over its duration. Σ at the end = totals.cost. */
export function costAt(model: Pick<BimModel, 'activities'>, t: number): number {
  let sum = 0;
  for (const a of model.activities) sum += a.cost * activityProgress(a, t);
  return sum;
}

export interface Progress4D {
  /** Concrete of the cap poured so far, m³. */
  concreteM3: number;
  /** Steel placed so far, kg (Σ steelKg · built). */
  steelKg: number;
  cost: number;
  /** Elements fully built (every category but site and machine) and the total. */
  built: number;
  total: number;
  /** 0 … 1 */
  load: number;
}

/** Cumulative quantities at t for the status bar. */
export function progressAt(model: BimModel, t: number): Progress4D {
  let concreteM3 = 0;
  let steelKg = 0;
  let built = 0;
  let total = 0;
  for (const el of model.elements) {
    const s = elementState(model, el, t);
    if (el.steelKg) steelKg += el.steelKg * s.built;
    if (el.concreteM3) concreteM3 += el.concreteM3 * s.built;
    if (el.category === 'site' || el.category === 'machine') continue;
    total++;
    if (s.built >= 1) built++;
  }
  const load = activityById(model, 'load');
  return { concreteM3, steelKg, cost: costAt(model, t), built, total, load: load ? activityProgress(load, t) : 0 };
}

/** Samples of the S-curve: cumulative cost at each activity boundary (piecewise linear between them). */
export function sCurve(model: Pick<BimModel, 'activities'>): { t: number; cost: number }[] {
  const ts = new Set<number>([0]);
  for (const a of model.activities) {
    ts.add(a.start);
    ts.add(a.start + a.duration);
  }
  return [...ts].sort((a, b) => a - b).map((t) => ({ t, cost: costAt(model, t) }));
}

/** Rounds mm to the 10-mm step of the section box sliders. */
const r10 = (v: number) => Math.round(v / 10) * 10;

/**
 * Section box around the structure (cap ± margin, from the pile tips shown up to the column top), mm. Every end is on
 * the 10-mm step of the panel's sliders, so the header and the slider thumbs show the same value.
 */
export function defaultSectionBox(model: BimModel): SectionBox {
  const { capX, capY } = model.result.geometry;
  const H = model.result.input.H;
  const m = Math.max(300, 0.15 * Math.max(capX[1] - capX[0], capY[1] - capY[0]));
  return {
    enabled: false,
    x: [r10(capX[0] - m), r10(capX[1] + m)],
    y: [r10(capY[0] - m), r10(capY[1] + m)],
    z: [r10(-1500), r10(H + Math.max(250, 0.32 * H) + 200)],
  };
}

/** Next view in the order of the ribbon (cycles). */
export function nextView(v: BimView, order: readonly BimView[]): BimView {
  const i = order.indexOf(v);
  return order[(i + 1) % order.length];
}

/** Snaps t to the start of the next / previous activity (timeline ‹ › buttons). */
export function stepActivity(model: Pick<BimModel, 'activities'>, t: number, dir: 1 | -1): number {
  const starts = model.activities.map((a) => a.start);
  const end = model.activities.length ? model.activities[model.activities.length - 1].start + model.activities[model.activities.length - 1].duration : 0;
  const marks = [...starts, end];
  if (dir > 0) return marks.find((m) => m > t + 1e-9) ?? end;
  const prev = [...marks].reverse().find((m) => m < t - 1e-9);
  return prev ?? 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// Additive helpers (used by the model's schedule properties, the viewport and the UI)
// ─────────────────────────────────────────────────────────────────────────────

/** End of an activity, days. */
export function activityEnd(a: Pick<Activity, 'start' | 'duration'>): number {
  return a.start + a.duration;
}

/** Days [from, to] of a fraction window of an activity. */
function windowDays(a: Pick<Activity, 'start' | 'duration'>, w: readonly [number, number]): [number, number] {
  return [a.start + w[0] * a.duration, a.start + w[1] * a.duration];
}

/** Days [from, to] during which an element is built; null for elements present from day 0 (site, parked machines). */
export function buildDays(model: Pick<BimModel, 'activities'>, el: Pick<BimElement, 'activityId' | 'window'>): [number, number] | null {
  if (!el.activityId) return null;
  const a = activityById(model, el.activityId);
  return a ? windowDays(a, el.window) : null;
}

/** Days [from, to] during which an element is removed (formwork stripped, pile head cut); null when it stays. */
export function removeDays(model: Pick<BimModel, 'activities'>, el: Pick<BimElement, 'removedBy'>): [number, number] | null {
  if (!el.removedBy) return null;
  const a = activityById(model, el.removedBy.activityId);
  return a ? windowDays(a, el.removedBy.window) : null;
}

/**
 * First element of a category that is being built at t (0 < built < 1) — e.g. the pile under the piling rig, the
 * bar row being placed; null when none is in progress.
 */
export function elementInProgress(model: Pick<BimModel, 'activities' | 'elements'>, category: BimCategory, t: number): BimElement | null {
  for (const el of model.elements) {
    if (el.category !== category) continue;
    const s = elementState(model, el, t);
    if (s.built > 0 && s.built < 1) return el;
  }
  return null;
}
