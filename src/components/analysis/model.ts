/**
 * Pure helpers of the analysis page: check grouping and sorting, the checks closest to their limit, the values shown
 * in the key figures, the poker-vibrator gauge (spec §9), report section summaries, Auto-fix change rows, hotkey
 * steps. No React here, so everything is unit-tested (model.test.ts). Display only: no value is recomputed.
 */
import { PHI_BURST_OPTIONS } from '../../core/defaults';
import { fmt, fmtInt, NBSP, NNBSP, ratioStatus, type RatioStatus } from '../../core/format';
import type { BurstLayout, Check, CheckGroup, CheckStatus, DesignResult, ReportSection } from '../../core/types';

export type DrawingTab = 'plan' | 'elev' | 'secA' | 'secB' | '3d';
export const DRAWING_TABS: DrawingTab[] = ['plan', 'elev', 'secA', 'secB', '3d'];

export const GROUP_ORDER: CheckGroup[] = ['GEOMETRY', 'PILE', 'CCC', 'CCT', 'STRUT', 'BOTTOM', 'BURST', 'DETAILING'];

const STATUS_RANK: Record<CheckStatus, number> = { fail: 0, warn: 1, ok: 2 };

export interface CheckGroupView {
  group: CheckGroup;
  checks: Check[];
  fail: number;
  warn: number;
}

/** "Passing" for the x/y counter: everything that is not a fail (warnings pass). */
export function passCount(checks: Check[]): { pass: number; total: number } {
  let pass = 0;
  for (const c of checks) if (c.status !== 'fail') pass += 1;
  return { pass, total: checks.length };
}

const finiteRatio = (r: number) => (Number.isFinite(r) ? r : Number.MAX_VALUE);

/**
 * Checks grouped by CheckGroup. Groups with failures come first, then groups with warnings, then the spec order;
 * inside a group: fail → warn → ok, then the highest utilisation first, the engine order breaking ties.
 */
export function groupChecks(checks: Check[]): CheckGroupView[] {
  const byGroup = new Map<CheckGroup, { c: Check; i: number }[]>();
  checks.forEach((c, i) => {
    const list = byGroup.get(c.group) ?? [];
    list.push({ c, i });
    byGroup.set(c.group, list);
  });
  const known = new Set<string>(GROUP_ORDER);
  const order = [...GROUP_ORDER, ...[...byGroup.keys()].filter((g) => !known.has(g))];
  const views: (CheckGroupView & { rank: number })[] = [];
  order.forEach((group, rank) => {
    const list = byGroup.get(group);
    if (!list || list.length === 0) return;
    list.sort((a, b) => STATUS_RANK[a.c.status] - STATUS_RANK[b.c.status] || finiteRatio(b.c.ratio) - finiteRatio(a.c.ratio) || a.i - b.i);
    const sorted = list.map((x) => x.c);
    views.push({
      group,
      checks: sorted,
      fail: sorted.filter((c) => c.status === 'fail').length,
      warn: sorted.filter((c) => c.status === 'warn').length,
      rank,
    });
  });
  views.sort((a, b) => Number(b.fail > 0) - Number(a.fail > 0) || Number(b.warn > 0) - Number(a.warn > 0) || a.rank - b.rank);
  return views.map(({ group, checks: list, fail, warn }) => ({ group, checks: list, fail, warn }));
}

/** Colour of the utilisation bar: the check status, refined by the ratio for passing checks (amber from 85 %). */
export function meterStatus(c: Pick<Check, 'status' | 'ratio'>): RatioStatus {
  if (c.status !== 'ok') return c.status;
  const r = ratioStatus(c.ratio);
  return r === 'fail' ? 'warn' : r;
}

/** Decimals for a value of a check, by unit. */
export function digitsFor(unit: string, v: number): number {
  switch (unit) {
    case 'MPa':
      return 2;
    case '°':
      return 2;
    case 'kN':
      return 1;
    case 'mm':
    case 'mm²':
      return 0;
    case '%':
      return Math.abs(v) < 1 ? 3 : 2;
    default:
      return Number.isInteger(Math.round(v * 1e6) / 1e6) ? 0 : 2;
  }
}

const numText = (v: number, digits: number) => (digits === 0 ? fmtInt(v) : fmt(v, digits));

/** A unit after its number: degrees glued ("53.96°"), every other unit after a no-break space ("19.04 MPa"). */
export const unitSuffix = (unit: string): string => (!unit ? '' : unit === '°' ? '°' : `${NBSP}${unit}`);

/** "18.40 ≤ 19.04 MPa" (or ">" when it fails), the unit glued to the capacity. Format only. */
export function checkValueText(c: Pick<Check, 'demand' | 'capacity' | 'unit' | 'ratio' | 'status'>): string {
  const d = digitsFor(c.unit, Math.max(Math.abs(c.demand), Math.abs(c.capacity)));
  const over = !Number.isFinite(c.ratio) || c.ratio > 1 + 1e-9;
  const op = over ? '>' : '≤';
  return `${numText(c.demand, d)} ${op} ${numText(c.capacity, d)}${unitSuffix(c.unit)}`;
}

/** Utilisation in percent, "97 %" with a no-break space ("∞" when the capacity is zero). */
export function ratioPct(ratio: number): string {
  if (!Number.isFinite(ratio)) return '∞';
  return `${Math.round(ratio * 100)}${NBSP}%`;
}

/**
 * A check title with its short last part glued on: 'Nút C-C-C · mặt thanh chống A3 · P1' keeps 'A3 · P1' together, so
 * a wrapped title never ends on a lone '· P1' (no-break spaces; display only). Longer last parts are left as they are.
 */
export function glueTitleTail(title: string): string {
  return title.replace(/(\S) · (\S{1,3})$/u, `$1${NBSP}·${NBSP}$2`);
}

/** The chosen C-C-T option is a choice, not a ratio: it never ranks among the utilisations. */
const ranksByRatio = (c: Check) => c.id !== 'cct.chosen' && !Number.isNaN(c.ratio);

/**
 * The n checks closest to their limit: the highest finite ratios first, the engine order breaking ties (display only;
 * a check with an infinite ratio already fails and leads its group instead).
 */
export function nearestLimit(checks: Check[], n = 4): Check[] {
  return checks
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => ranksByRatio(c) && Number.isFinite(c.ratio))
    .sort((a, b) => b.c.ratio - a.c.ratio || a.i - b.i)
    .slice(0, Math.max(0, n))
    .map(({ c }) => c);
}

/** The check of a group that uses the most of its limit (an infinite ratio counts as the highest); null without ratios. */
export function groupPeak(checks: Check[]): Check | null {
  let peak: Check | null = null;
  for (const c of checks) {
    if (!ranksByRatio(c)) continue;
    if (!peak || c.ratio > peak.ratio) peak = c;
  }
  return peak;
}

// ─────────────────────────────────────────────────────────────────────────────
// Summary tiles
// ─────────────────────────────────────────────────────────────────────────────

export interface StmSummary {
  nActive: number;
  thetaMin: number; // degrees
  thetaMax: number;
  Cmax: number;
  Rmax: number;
  TX: number;
  TY: number;
}

export function stmSummary(result: DesignResult): StmSummary {
  const active = result.piles.filter((p) => p.active);
  const deg = (r: number) => (r * 180) / Math.PI;
  const thetas = active.map((p) => deg(p.theta));
  return {
    nActive: active.length,
    thetaMin: thetas.length ? Math.min(...thetas) : NaN,
    thetaMax: thetas.length ? Math.max(...thetas) : NaN,
    Cmax: active.length ? Math.max(...active.map((p) => p.C)) : 0,
    Rmax: result.piles.length ? Math.max(...result.piles.map((p) => p.R)) : 0,
    TX: result.bottom.X.T,
    TY: result.bottom.Y.T,
  };
}

/** Bursting summary of one bar direction: provided bars, or the largest force vs half the cracking force. */
export interface BurstSummary {
  provided: boolean;
  layers: number;
  perLayer: number;
  phi: number;
  Aforce: number;
  prov: number;
  pitch: number | null;
  governs: BurstLayout['governs'];
  required: boolean;
  /** Largest component force that feeds this direction and its 0.5·T_b,cr (for the "not required" line). */
  Tmax: number;
  halfAtMax: number;
}

export function burstSummary(result: DesignResult, dir: 'X' | 'Y'): BurstSummary {
  const bl = result.burst[dir];
  let Tmax = 0;
  let halfAtMax = 0;
  for (const p of result.piles) {
    if (!p.active) continue;
    // spec §7: X bars take A_in·|u_x| + A_out·|u_y|, Y bars A_in·|u_y| + A_out·|u_x|
    const ax = Math.abs(p.ux);
    const ay = Math.abs(p.uy);
    const comps = [
      { c: p.burst.inPlane, w: dir === 'X' ? ax : ay },
      { c: p.burst.outPlane, w: dir === 'X' ? ay : ax },
    ];
    for (const { c, w } of comps) {
      if (w < 1e-6) continue;
      if (c.T > Tmax) {
        Tmax = c.T;
        halfAtMax = c.half;
      }
    }
  }
  return {
    provided: bl.perLayer > 0 && bl.layers > 0,
    layers: bl.layers,
    perLayer: bl.perLayer,
    phi: bl.phi,
    Aforce: bl.Aforce,
    prov: bl.prov,
    pitch: bl.pitch,
    governs: bl.governs,
    required: bl.required,
    Tmax,
    halfAtMax,
  };
}

/** Number of bars in each bottom row, e.g. [4, 4]. */
export const bottomRowCounts = (result: DesignResult, dir: 'X' | 'Y'): number[] => result.bottom[dir].rows.map((r) => r.n);

// ─────────────────────────────────────────────────────────────────────────────
// Poker vibrator gauge (spec §9, document of 06/11 §3.4)
// ─────────────────────────────────────────────────────────────────────────────

export type VibratorStatus = 'ok' | 'warn' | 'fail' | 'none';

export interface VibratorState {
  /** Smallest vertical clear gap between bursting layers, s_v − Φ (null when no direction has 2 layers). */
  clearV: number | null;
  /** Smallest horizontal clear gap between bursting bars of one layer (null when no layer has 2 bars). */
  clearH: number | null;
  status: VibratorStatus;
  phi: number;
}

/** Thresholds: green when clearV ≥ 120 and clearH ≥ 150; red when either < 100; amber otherwise. */
export const VIB_LIMITS = { red: 100, vGreen: 120, hGreen: 150 } as const;

export function vibratorGauge(X: BurstLayout, Y: BurstLayout): VibratorState {
  let clearV: number | null = null;
  let clearH: number | null = null;
  let phi = 0;
  for (const bl of [X, Y]) {
    if (bl.perLayer <= 0 || bl.layers <= 0) continue;
    phi = Math.max(phi, bl.phi);
    if (bl.layers > 1 && bl.clearV !== null && Number.isFinite(bl.clearV)) clearV = clearV === null ? bl.clearV : Math.min(clearV, bl.clearV);
    if (bl.perLayer > 1 && bl.clearH !== null && Number.isFinite(bl.clearH)) clearH = clearH === null ? bl.clearH : Math.min(clearH, bl.clearH);
  }
  let status: VibratorStatus;
  if (clearV === null && clearH === null) status = 'none';
  else if ((clearV !== null && clearV < VIB_LIMITS.red) || (clearH !== null && clearH < VIB_LIMITS.red)) status = 'fail';
  else if ((clearV === null || clearV >= VIB_LIMITS.vGreen) && (clearH === null || clearH >= VIB_LIMITS.hGreen)) status = 'ok';
  else status = 'warn';
  return { clearV, clearH, status, phi };
}

/** Status of a single gap against its green threshold (for the individual gauges). */
export function gapStatus(gap: number | null, green: number): VibratorStatus {
  if (gap === null) return 'none';
  if (gap < VIB_LIMITS.red) return 'fail';
  return gap >= green ? 'ok' : 'warn';
}

// ─────────────────────────────────────────────────────────────────────────────
// Hotkey steps
// ─────────────────────────────────────────────────────────────────────────────

/** Next bursting diameter in PHI_BURST_OPTIONS (dir +1 / −1); null at the end of the list. Off-list values snap. */
export function nextPhi(current: number, dir: 1 | -1, options: readonly number[] = PHI_BURST_OPTIONS): number | null {
  const sorted = [...options].sort((a, b) => a - b);
  if (dir > 0) {
    const n = sorted.find((v) => v > current + 1e-9);
    return n ?? null;
  }
  for (let i = sorted.length - 1; i >= 0; i -= 1) if (sorted[i] < current - 1e-9) return sorted[i];
  return null;
}

/** Highest finite utilisation over the strength checks (nodes, struts, steel areas); used by the Auto-fix cards. */
export function maxUtilisation(result: DesignResult): number {
  let max = 0;
  for (const c of result.checks) {
    const strength = c.group === 'CCC' || c.group === 'CCT' || c.group === 'STRUT' || c.id.endsWith('.area');
    if (!strength || c.id === 'cct.chosen' || !Number.isFinite(c.ratio)) continue;
    max = Math.max(max, c.ratio);
  }
  return max;
}

// ─────────────────────────────────────────────────────────────────────────────
// Calculation note
// ─────────────────────────────────────────────────────────────────────────────

const WORST: Record<CheckStatus, number> = { ok: 0, warn: 1, fail: 2 };

/** Summary of a report section for its collapsed header: the number of rows (subsections included) and the worst status. */
export function reportSummary(sec: Pick<ReportSection, 'rows' | 'subsections'>): { rows: number; worst: CheckStatus | null } {
  const all = [...sec.rows, ...(sec.subsections ?? []).flatMap((sub) => sub.rows)];
  let worst: CheckStatus | null = null;
  for (const r of all) if (r.status && (worst === null || WORST[r.status] > WORST[worst])) worst = r.status;
  return { rows: all.length, worst };
}

// ─────────────────────────────────────────────────────────────────────────────
// Auto-fix
// ─────────────────────────────────────────────────────────────────────────────

export interface ChangeDiff {
  label: string;
  from: string;
  to: string;
}

const NUM_ONLY = new RegExp(`^[−+-]?\\d[\\d.,${NNBSP}]*$`);
const NUM_UNIT = new RegExp(`^[−+-]?\\d[\\d.,${NNBSP}]*[ ${NBSP}]+(\\S+)$`);
/** "20 mm" → "20 mm" with a no-break space (NBSP): a value never breaks from its unit. */
const glue = (v: string) => v.replace(new RegExp(`(\\d)[ ${NBSP}]+(?=[^\\s\\d→])`, 'g'), `$1${NBSP}`);

/**
 * One change of an Auto-fix option ("φ thép đáy: 25 → 20 mm") as a diff row: label, old value, new value. A unit
 * written once after the new value also belongs to the old one ("25 mm → 20 mm"). Null when the text is not a change.
 * Display only: the optimizer's text is split, nothing is recomputed.
 */
export function parseChange(text: string): ChangeDiff | null {
  const m = /^(.+?):\s*(.+?)\s*→\s*(.+)$/.exec(text.trim());
  if (!m) return null;
  const label = m[1].trim();
  let from = m[2].trim();
  const to = m[3].trim();
  const unit = NUM_UNIT.exec(to);
  if (unit && NUM_ONLY.test(from)) from = `${from} ${unit[1]}`;
  return { label, from: glue(from), to: glue(to) };
}

/** Index of the point closest to x among sorted xs (binary search). */
export function nearestIndex(xs: number[], x: number): number {
  if (xs.length === 0) return -1;
  let lo = 0;
  let hi = xs.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid;
  }
  return Math.abs(xs[lo] - x) <= Math.abs(xs[hi] - x) ? lo : hi;
}

/** Contiguous index ranges [from, to] of points that fail (for the hatched bands of the cost chart). */
export function failRanges(ok: boolean[]): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  ok.forEach((good, i) => {
    if (!good && start < 0) start = i;
    if (good && start >= 0) {
      out.push([start, i - 1]);
      start = -1;
    }
  });
  if (start >= 0) out.push([start, ok.length - 1]);
  return out;
}

/** "Nice" axis maximum and step for a value range starting at 0. */
export function niceScale(max: number, ticks = 4): { max: number; step: number } {
  if (!Number.isFinite(max) || max <= 0) return { max: 1, step: 0.25 };
  const raw = max / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  return { max: Math.ceil(max / step - 1e-9) * step, step };
}
