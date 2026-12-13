/**
 * Pure helpers of the 4D page UI (no React, no three.js): category / activity colours, the element list (groups,
 * filtering, build phases), cut geometry, chart layouts of the schedule and the cumulative-cost curve.
 *
 * Nothing here derives an engineering value: forces, ratios, quantities and costs come from the model (engine and
 * spec cost model); times come from src/bim/time.ts.
 */
import { niceScale } from '../../components/analysis/model';
import { fmt } from '../../core/format';
import { activityById, buildDays, costAt, currentActivity, elementState, sCurve, stepActivity } from '../time';
import { UNSELECTABLE } from '../types';
import type { Activity, ActivityId, BimCategory, BimElement, BimModel, Lang, SectionBox, V3 } from '../types';
import type { BimAction } from './state';

// ─────────────────────────────────────────────────────────────────────────────
// Colours (CSS variables of src/index.css, plus the few BIM-only ones of bim.css)
// ─────────────────────────────────────────────────────────────────────────────

/** Swatch colour of a category (element list dots). */
export const CATEGORY_COLOR: Record<BimCategory, string> = {
  site: 'var(--bim-site)',
  excavation: 'var(--bim-earth)',
  pile: 'var(--c3-concrete)',
  pileHead: 'var(--hatch)',
  lean: 'var(--ink-3)',
  bottomX: 'var(--s-bot)',
  bottomY: 'var(--s-bot)',
  burstX: 'var(--s-L)',
  burstY: 'var(--s-B)',
  formwork: 'var(--zone-edge)',
  cap: 'var(--c3-concrete)',
  column: 'var(--c3-edge)',
  strut: 'var(--strut)',
  tie: 'var(--tie)',
  node: 'var(--strut)',
  force: 'var(--warn)',
  machine: 'var(--c3-zone)',
};

// ─────────────────────────────────────────────────────────────────────────────
// Elements, categories, filtering
// ─────────────────────────────────────────────────────────────────────────────

/** Lower case, accents removed, đ → d: "Thép ĐÁY" → "thep day". */
export function foldText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
}

/** Symbol markup as plain text, for tooltips and search: 'GĐ · T_{X} = 1673 kN' → 'GĐ · TX = 1673 kN'. */
export const plainMarkup = (s: string): string => s.replace(/[_^]\{([^}]*)\}/g, '$1');

/**
 * True when the element matches the Project Browser filter: every word of the query is found in its mark, id, name
 * (both languages) or tag (symbol markup removed), accents and case ignored. An empty query matches everything.
 */
export function matchesFilter(el: Pick<BimElement, 'id' | 'mark' | 'name' | 'tag'>, query: string): boolean {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = foldText(plainMarkup([el.mark, el.id, el.name.vi, el.name.en, el.tag.vi, el.tag.en].join(' ')));
  return words.every((w) => hay.includes(w));
}

/** Elements that match the filter (model order kept). */
export function filterElements<T extends Pick<BimElement, 'id' | 'mark' | 'name' | 'tag'>>(els: readonly T[], query: string): T[] {
  return query.trim() ? els.filter((e) => matchesFilter(e, query)) : [...els];
}

/** Whether a click on the element may select it (site decor cannot). */
export const isSelectable = (el: Pick<BimElement, 'category'> | undefined | null): boolean => !!el && !UNSELECTABLE.has(el.category);

/** Groups of the rail's element list, by engineering role (site, pit, lean concrete, formwork and machines stay out). */
export type RoleGroup = 'piles' | 'stm' | 'bottom' | 'burst' | 'capCol';
export const ROLE_GROUPS: readonly RoleGroup[] = ['piles', 'stm', 'bottom', 'burst', 'capCol'];
export const ROLE_CATEGORIES: Record<RoleGroup, readonly BimCategory[]> = {
  piles: ['pile'],
  stm: ['strut', 'tie', 'node', 'force'],
  bottom: ['bottomX', 'bottomY'],
  burst: ['burstX', 'burstY'],
  capCol: ['cap', 'column'],
};

/** Elements of the list, per role group, in model order (empty groups included). */
export function roleGroups(model: Pick<BimModel, 'elements'>): Record<RoleGroup, BimElement[]> {
  const out = Object.fromEntries(ROLE_GROUPS.map((g) => [g, [] as BimElement[]])) as Record<RoleGroup, BimElement[]>;
  const groupOf = new Map<BimCategory, RoleGroup>();
  for (const g of ROLE_GROUPS) for (const c of ROLE_CATEGORIES[g]) groupOf.set(c, g);
  for (const el of model.elements) {
    const g = groupOf.get(el.category);
    if (g) out[g].push(el);
  }
  return out;
}

/** Strut-and-tie categories: they appear with the load ("chưa gia tải / đang gia tải / đã gia tải"). */
export const STM_CATEGORIES: ReadonlySet<BimCategory> = new Set<BimCategory>(['strut', 'tie', 'node', 'force']);
/** Bar categories (inside the cap once it is poured). */
export const REBAR_CATEGORIES: ReadonlySet<BimCategory> = new Set<BimCategory>(['bottomX', 'bottomY', 'burstX', 'burstY']);

/**
 * Categories counted as built elements by the timeline counter: the rail's element list without the strut-and-tie
 * model (piles, bars, cap and column), so its "n / n" and the list's "Cấu kiện (n)" count the same things.
 */
export const PHYSICAL_CATEGORIES: ReadonlySet<BimCategory> = new Set<BimCategory>(
  ROLE_GROUPS.flatMap((g) => ROLE_CATEGORIES[g]).filter((c) => !['strut', 'tie', 'node', 'force'].includes(c)),
);

/** Physical elements built at t, and their total. */
export function physicalProgress(model: Pick<BimModel, 'activities' | 'elements'>, t: number): { built: number; total: number } {
  let built = 0;
  let total = 0;
  for (const el of model.elements) {
    if (!PHYSICAL_CATEGORIES.has(el.category)) continue;
    total++;
    const s = elementState(model, el, t);
    if (s.built >= 1 && s.removed <= 0) built++;
  }
  return { built, total };
}

// ─────────────────────────────────────────────────────────────────────────────
// Build phases (Project Browser dimming, Properties 4D group)
// ─────────────────────────────────────────────────────────────────────────────

export type BuildPhase = 'existing' | 'planned' | 'building' | 'built' | 'removing' | 'removed';

/** Phase of an element at t, from elementState (src/bim/time.ts). */
export function elementPhase(model: Pick<BimModel, 'activities'>, el: Pick<BimElement, 'activityId' | 'window' | 'removedBy'>, t: number): BuildPhase {
  const s = elementState(model, el, t);
  if (s.removed >= 1) return 'removed';
  if (s.removed > 0) return 'removing';
  if (!el.activityId) return 'existing';
  if (s.built <= 0) return 'planned';
  if (s.built < 1) return 'building';
  return 'built';
}

/** Phase of every element at t. */
export function elementPhases(model: Pick<BimModel, 'activities' | 'elements'>, t: number): Record<string, BuildPhase> {
  const out: Record<string, BuildPhase> = {};
  for (const el of model.elements) out[el.id] = elementPhase(model, el, t);
  return out;
}

/** A string that changes only when some phase changes (lets the browser skip re-rendering every frame). */
export function phaseSignature(phases: Record<string, BuildPhase>): string {
  let s = '';
  for (const k in phases) s += PHASE_CODE[phases[k]];
  return s;
}

const PHASE_CODE: Record<BuildPhase, string> = { existing: 'e', planned: 'p', building: 'b', built: 'B', removing: 'r', removed: 'R' };

/** Day range [from, to] of a fraction window of an activity; null when the activity does not exist. */
export function windowDays(model: Pick<BimModel, 'activities'>, activityId: ActivityId, w: readonly [number, number]): [number, number] | null {
  const a = activityById(model, activityId);
  if (!a) return null;
  return [a.start + w[0] * a.duration, a.start + w[1] * a.duration];
}

// ─────────────────────────────────────────────────────────────────────────────
// Time
// ─────────────────────────────────────────────────────────────────────────────

/** Time the workspace opens at: the end of the 'column' activity (finished cap and column in the pit, before the loading), else the end of 'pour', else the end. */
export function introTime(model: Pick<BimModel, 'activities' | 'duration'>): number {
  // The finished cap and column in the pit, formwork stripped, no machine in front of it, just before the loading.
  const done = activityById(model, 'column') ?? activityById(model, 'pour');
  return done ? done.start + done.duration : model.duration;
}

/** End of the 'load' activity ("Xem truyền lực"), else the end of the schedule. */
export function loadEndTime(model: Pick<BimModel, 'activities' | 'duration'>): number {
  const load = activityById(model, 'load');
  return load ? load.start + load.duration : model.duration;
}

export const clampT = (t: number, duration: number): number => (!Number.isFinite(t) ? 0 : t < 0 ? 0 : t > duration ? duration : t);

/**
 * A schedule day of a build / removal window: one decimal on half days, two otherwise (staggered element windows end
 * on quarter or third days, which one decimal would collapse to "4.6 – 4.6"). Same rule as the model's schedule text.
 */
export const dayNum = (d: number): string => (Number.isInteger(Math.round(d * 2 * 1e6) / 1e6) ? fmt(d, 1) : fmt(d, 2));

/**
 * Target time of a key pressed on the 4D scrubber (role slider): ←/↓ and →/↑ move 0.5 day (Shift: 5 days),
 * PageDown/PageUp jump to the previous / next activity start, Home/End to the ends. null = not a slider key.
 */
export function scrubKeyTarget(model: Pick<BimModel, 'activities' | 'duration'>, t: number, key: string, shift = false): number | null {
  const d = shift ? 5 : 0.5;
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return clampT(t - d, model.duration);
    case 'ArrowRight':
    case 'ArrowUp':
      return clampT(t + d, model.duration);
    case 'PageDown':
      return stepActivity(model, t, -1);
    case 'PageUp':
      return stepActivity(model, t, 1);
    case 'Home':
      return 0;
    case 'End':
      return model.duration;
    default:
      return null;
  }
}

/**
 * Action of a key pressed on the focused 4D scrubber: Space plays / pauses (a click or drag on the track leaves the
 * focus there, and the page's Space shortcut leaves sliders alone), the slider keys seek (scrubKeyTarget).
 * null = not handled.
 */
export function scrubKeyAction(
  model: Pick<BimModel, 'activities' | 'duration'>,
  t: number,
  e: { key: string; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; repeat?: boolean },
): BimAction | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key === ' ') return e.repeat ? null : { type: 'togglePlay' };
  const next = scrubKeyTarget(model, t, e.key, !!e.shiftKey);
  return next == null ? null : { type: 'seek', t: next };
}

/** Ticks of a day axis: multiples of 1, 2, 5, 10, 20, 50… days, at most `maxTicks` + 1 of them. */
export function dayTicks(duration: number, maxTicks: number): number[] {
  if (!(duration > 0)) return [0];
  const n = Math.max(1, Math.floor(maxTicks));
  const raw = duration / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = Math.max(1, (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag);
  const out: number[] = [];
  for (let v = 0; v <= duration + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Section box (structural mm)
// ─────────────────────────────────────────────────────────────────────────────

export interface RangeMm {
  x: [number, number];
  y: [number, number];
  z: [number, number];
}

/** three.js metres → structural mm (inverse of to3D: [x, z, −y]·0.001). */
export const toMm = (p: V3): [number, number, number] => [p[0] * 1000, -p[2] * 1000, p[1] * 1000];

class BoundsAcc {
  x: [number, number] = [Infinity, -Infinity];
  y: [number, number] = [Infinity, -Infinity];
  z: [number, number] = [Infinity, -Infinity];
  /** Adds a three-space point (m) grown by `pad` metres. */
  add(p: V3, pad = 0) {
    const [x, y, z] = toMm(p);
    const d = pad * 1000;
    this.x = [Math.min(this.x[0], x - d), Math.max(this.x[1], x + d)];
    this.y = [Math.min(this.y[0], y - d), Math.max(this.y[1], y + d)];
    this.z = [Math.min(this.z[0], z - d), Math.max(this.z[1], z + d)];
  }
  /** Adds a three-space box (centre, size; m). */
  addBox(center: V3, size: V3) {
    this.add([center[0] - size[0] / 2, center[1] - size[1] / 2, center[2] - size[2] / 2]);
    this.add([center[0] + size[0] / 2, center[1] + size[1] / 2, center[2] + size[2] / 2]);
  }
  result(): RangeMm | null {
    const ok = [this.x, this.y, this.z].every(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b >= a);
    return ok ? { x: this.x, y: this.y, z: this.z } : null;
  }
}

/** Extent of an element in structural mm; null for site decor, the pit and machines (no useful box). */
export function elementBoundsMm(el: Pick<BimElement, 'geometry'>): RangeMm | null {
  const g = el.geometry;
  const acc = new BoundsAcc();
  switch (g.kind) {
    case 'box':
      acc.addBox(g.box.center, g.box.size);
      break;
    case 'cylinder':
      acc.addBox(g.center, [2 * g.radius, g.height, 2 * g.radius]);
      break;
    case 'panels':
      for (const b of g.boxes) acc.addBox(b.center, b.size);
      break;
    case 'bars':
      for (const b of g.bars) {
        const half = b.length / 2;
        const along: V3 = b.axis === 'x' ? [half, 0, 0] : [0, 0, half];
        acc.add([b.center[0] - along[0], b.center[1], b.center[2] - along[2]], g.radius);
        acc.add([b.center[0] + along[0], b.center[1], b.center[2] + along[2]], g.radius);
      }
      break;
    case 'strut':
      acc.add(g.top);
      acc.add(g.bottom);
      break;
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
    default:
      return null;
  }
  return acc.result();
}

const round10 = (v: number) => Math.round(v / 10) * 10;

/** Section box around an extent with a margin (mm), switched on. */
export function fitSectionBox(bounds: RangeMm, margin = 150): SectionBox {
  return {
    enabled: true,
    x: [round10(bounds.x[0] - margin), round10(bounds.x[1] + margin)],
    y: [round10(bounds.y[0] - margin), round10(bounds.y[1] + margin)],
    z: [round10(bounds.z[0] - margin), round10(bounds.z[1] + margin)],
  };
}

const union = (a: [number, number], b: [number, number]): [number, number] => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];

/**
 * Slider limits of the section box, mm: the structure framing of the site, the default box and the pit floor,
 * grown by 500 mm and rounded to 50 mm.
 */
export function sectionLimits(model: Pick<BimModel, 'site'>, base: SectionBox): RangeMm {
  const sb = model.site.structureBounds;
  const acc = new BoundsAcc();
  acc.add(sb.min);
  acc.add(sb.max);
  const p = model.site.pit;
  acc.add([p.x0, p.floorY, p.z0]);
  acc.add([p.x1, p.floorY, p.z1]);
  const r = acc.result() ?? { x: base.x, y: base.y, z: base.z };
  const grow = ([a, b]: [number, number]): [number, number] => [Math.floor((a - 500) / 50) * 50, Math.ceil((b + 500) / 50) * 50];
  return { x: grow(union(r.x, base.x)), y: grow(union(r.y, base.y)), z: grow(union(r.z, base.z)) };
}

/** Keeps a [min, max] pair inside the limits with at least `gap` between them; `moved` says which end the user moved. */
export function clampRange(v: [number, number], limits: [number, number], moved: 0 | 1, gap = 50): [number, number] {
  let [a, b] = v;
  const [lo, hi] = limits;
  a = Math.min(Math.max(a, lo), hi);
  b = Math.min(Math.max(b, lo), hi);
  if (b - a < gap) {
    if (moved === 0) a = Math.max(lo, b - gap);
    else b = Math.min(hi, a + gap);
    if (b - a < gap) {
      if (moved === 0) b = Math.min(hi, a + gap);
      else a = Math.max(lo, b - gap);
    }
  }
  return [a, b];
}

// ─────────────────────────────────────────────────────────────────────────────
// Isolating a group
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Day to move to when an isolated group has nothing on site at t (struts and ties before the loading, the cap
 * before the pour…): the end of the group's construction, so isolating it never leaves an empty viewport.
 * null when some element of the group is present at t (the day stays).
 */
export function quickGroupRevealTime(model: Pick<BimModel, 'activities' | 'byId' | 'duration'>, ids: ReadonlySet<string>, t: number): number | null {
  let end = -Infinity;
  for (const id of ids) {
    const el = model.byId[id];
    if (!el) continue;
    if (elementState(model, el, t).present) return null;
    const d = buildDays(model, el);
    if (d) end = Math.max(end, d[1]);
  }
  return Number.isFinite(end) ? clampT(end, model.duration) : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Charts: the schedule bars and the cumulative-cost curve
// ─────────────────────────────────────────────────────────────────────────────

export interface GanttGeometry {
  width: number;
  height: number;
  /** Left edge and width of the bar area, px. */
  x0: number;
  plotW: number;
  top: number;
  rowH: number;
  /** Column x positions, px: wbs and name are start anchors, durEnd and costEnd end anchors. */
  col: { wbs: number; name: number; durEnd: number; costEnd: number };
  /** Characters of an activity name that fit its column (longer names end with an ellipsis; the row title has it all). */
  nameChars: number;
  rows: { activity: Activity; y: number; x: number; w: number }[];
  ticks: { t: number; x: number }[];
  x: (t: number) => number;
}

/** Task row height, px: 24, down to 20 so that all the tasks fit a short drawer (1366 × 768) without scrolling. */
export const GANTT_ROW_H = { max: 24, min: 20 } as const;

/** Row height that fits `n` rows (under the heading strip `top`) into a body `bodyH` px tall, within GANTT_ROW_H. */
export function fitRowHeight(bodyH: number, n: number, top: number): number {
  if (!(bodyH > 0) || n <= 0) return GANTT_ROW_H.max;
  return Math.min(GANTT_ROW_H.max, Math.max(GANTT_ROW_H.min, Math.floor((bodyH - top - 6) / n)));
}

/** The task the schedule keeps in view at t: the running one, else the last one started (the load, at the end). */
export function focusActivityId(model: Pick<BimModel, 'activities'>, t: number): string | null {
  const cur = currentActivity(model, t);
  if (cur) return cur.id;
  let last: string | null = null;
  for (const a of model.activities) if (a.start <= t + 1e-9) last = a.id;
  return last;
}

/** Width of the task-name column, px: on the narrowest drawer, and at most (the longest names, 44 characters). */
export const GANTT_NAME_W = { min: 200, max: 310 } as const;
/** Average advance of a 12 px task-name character, px (Be Vietnam Pro, Vietnamese and English text). */
export const NAME_CHAR_PX = 6.8;

/**
 * Layout of the schedule chart for a container `width` px wide. The '#' column is 24 px from x = 8; the name column
 * starts clear of it and grows with the width (GANTT_NAME_W); the duration and cost columns follow it, and the bar area
 * gets what is left, starting far enough after the 'Chi phí' heading for its first day tick ('0', centred on x0) to
 * read on its own. Rows are 24 px: the twelve tasks fit the drawer at its usual height.
 */
export function ganttLayout(activities: readonly Activity[], duration: number, width: number, rowH = 24): GanttGeometry {
  const W = Math.max(520, Math.round(width));
  const nameW = Math.round(Math.min(GANTT_NAME_W.max, GANTT_NAME_W.min + (W - 520) * 0.4));
  const name = 40;
  const durEnd = name + nameW + 66;
  const costEnd = durEnd + 86;
  const col = { wbs: 8, name, durEnd, costEnd };
  const x0 = costEnd + 18;
  const right = 14;
  const plotW = Math.max(120, W - x0 - right);
  const top = 24;
  const d = duration > 0 ? duration : 1;
  const x = (t: number) => x0 + (Math.min(Math.max(t, 0), d) / d) * plotW;
  const rows = activities.map((a, i) => ({ activity: a, y: top + i * rowH, x: x(a.start), w: Math.max(1.5, x(a.start + a.duration) - x(a.start)) }));
  const ticks = dayTicks(d, Math.max(2, Math.floor(plotW / 64))).map((t) => ({ t, x: x(t) }));
  // the bar area keeps its 120 px minimum: a narrow drawer scrolls rather than squeezing the bars past the edge
  return { width: Math.max(W, x0 + plotW + right), height: top + activities.length * rowH + 6, x0, plotW, top, rowH, col, nameChars: Math.floor(nameW / NAME_CHAR_PX), rows, ticks, x };
}

export interface SCurveGeometry {
  width: number;
  height: number;
  m: { l: number; r: number; t: number; b: number };
  plotW: number;
  plotH: number;
  /** Polyline of the planned cumulative cost. */
  path: string;
  /** Area under the curve from 0 to t (spent so far). */
  area: string;
  yTicks: { v: number; y: number }[];
  xTicks: { t: number; x: number }[];
  yStep: number;
  x: (t: number) => number;
  y: (v: number) => number;
  total: number;
}

/**
 * Layout of the cumulative-cost curve (VND against days) for a container `width` px wide. The top margin holds the
 * axis title above the plot (left-anchored at m.l); the bottom margin holds the tick labels and, under them, the
 * centred day-axis title.
 */
export function sCurveLayout(model: Pick<BimModel, 'activities' | 'duration'>, t: number, width: number, height = 220): SCurveGeometry {
  const W = Math.max(280, Math.round(width));
  const H = Math.max(160, Math.round(height));
  const m = { l: 46, r: 16, t: 30, b: 44 };
  const plotW = W - m.l - m.r;
  const plotH = H - m.t - m.b;
  const pts = sCurve(model);
  const d = model.duration > 0 ? model.duration : 1;
  const total = pts.length ? pts[pts.length - 1].cost : 0;
  const ys = niceScale(total, 4);
  const x = (tt: number) => m.l + (Math.min(Math.max(tt, 0), d) / d) * plotW;
  const y = (v: number) => m.t + plotH - (Math.max(0, v) / ys.max) * plotH;
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.cost).toFixed(1)}`).join('');
  // area under the curve up to t: the samples before t, then the interpolated point at t
  const tc = Math.min(Math.max(t, 0), d);
  const before = pts.filter((p) => p.t < tc);
  const curve = [...before.map((p) => [x(p.t), y(p.cost)] as const), [x(tc), y(costAt(model, tc))] as const];
  const area = tc > 0 ? `M${x(0).toFixed(1)},${y(0).toFixed(1)}${curve.map(([px, py]) => `L${px.toFixed(1)},${py.toFixed(1)}`).join('')}L${x(tc).toFixed(1)},${y(0).toFixed(1)}Z` : '';
  const yTicks: { v: number; y: number }[] = [];
  for (let v = 0; v <= ys.max + 1e-6; v += ys.step) yTicks.push({ v, y: y(v) });
  const xTicks = dayTicks(d, Math.max(2, Math.floor(plotW / 56))).map((tt) => ({ t: tt, x: x(tt) }));
  return { width: W, height: H, m, plotW, plotH, path, area, yTicks, xTicks, yStep: ys.step, x, y, total };
}

export interface LabelPos {
  x: number;
  /** Baseline. */
  y: number;
  anchor: 'start' | 'end';
}

/**
 * Position of the S-curve's current-value label (`labelW` px wide), clear of the curve. The cumulative cost never
 * decreases, so the curve runs above-right and below-left of the current point: the label goes below-right of it,
 * else above-left, else above-right / below-left when the curve does not cross it there, all inside the chart;
 * failing that, beside the point and lifted above the curve.
 */
export function sCurveLabelPos(model: Pick<BimModel, 'activities' | 'duration'>, g: Pick<SCurveGeometry, 'width' | 'm' | 'plotW' | 'plotH' | 'x' | 'y'>, t: number, labelW: number): LabelPos {
  const d = model.duration > 0 ? model.duration : 1;
  const GAP = 8;
  const ASC = 9;
  const DESC = 3;
  const cx = g.x(t);
  const cy = g.y(costAt(model, Math.min(Math.max(t, 0), d)));
  const curveY = (px: number) => g.y(costAt(model, ((Math.min(Math.max(px, g.m.l), g.m.l + g.plotW) - g.m.l) / (g.plotW || 1)) * d));
  const left = g.m.l + 2;
  const right = g.width - 4;
  const top = 4;
  const bottom = g.m.t + g.plotH - 3;
  const span = (c: LabelPos): [number, number] => (c.anchor === 'start' ? [c.x, c.x + labelW] : [c.x - labelW, c.x]);
  const fits = (c: LabelPos) => {
    const [x1, x2] = span(c);
    return x1 >= left && x2 <= right && c.y - ASC >= top && c.y + DESC <= bottom;
  };
  // the curve is monotone: over [x1, x2] it spans the pixel rows curveY(x2) … curveY(x1)
  const clear = (c: LabelPos) => {
    const [x1, x2] = span(c);
    return curveY(x2) > c.y + DESC || curveY(x1) < c.y - ASC;
  };
  const candidates: LabelPos[] = [
    { x: cx + GAP, y: cy + GAP + ASC, anchor: 'start' },
    { x: cx - GAP, y: cy - GAP, anchor: 'end' },
    { x: cx + GAP, y: cy - GAP, anchor: 'start' },
    { x: cx - GAP, y: cy + GAP + ASC, anchor: 'end' },
  ];
  for (const c of candidates) if (fits(c) && clear(c)) return c;
  const anchor = cx + GAP + labelW <= right ? 'start' : 'end';
  const x = anchor === 'start' ? cx + GAP : cx - GAP;
  const [x1, x2] = span({ x, y: 0, anchor });
  const y = Math.max(top + ASC, Math.min(cy - GAP, Math.min(curveY(x1), curveY(x2)) - DESC - 3));
  return { x, y, anchor };
}

/** Day under a pointer at `px` (px from the left of an axis starting at x0, plotW wide). */
export function dayAtPx(px: number, x0: number, plotW: number, duration: number): number {
  if (!(plotW > 0) || !(duration > 0)) return 0;
  return clampT(((px - x0) / plotW) * duration, duration);
}

// ─────────────────────────────────────────────────────────────────────────────
// Misc
// ─────────────────────────────────────────────────────────────────────────────

/** Shortens a label to `max` characters with an ellipsis (SVG text does not truncate). */
export const ellipsis = (s: string, max: number): string => (s.length > max ? `${s.slice(0, Math.max(1, max - 1)).trimEnd()}…` : s);

/** Text of a Txt or a plain string. */
export const textOf = (v: string | { vi: string; en: string } | undefined | null, lang: Lang): string =>
  v == null ? '' : typeof v === 'string' ? v : (v[lang] ?? v.vi ?? '');
