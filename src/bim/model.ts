/**
 * Builds the BIM 4D model of one pile cap from an engine result (contract: src/bim/types.ts).
 *
 * Engineering values are read from the engine result untouched:
 *   - forces, stresses, θ, node checks, bar counts / positions / layers, lengths and quantities → calculate();
 *   - statuses and clauses → result.checks, matched by id (spec §10), never recomputed here;
 *   - costs → the spec §13 cost model of src/core/optimizer.ts (costOf, concreteRate, EXCAVATION_FACTOR,
 *     DEFAULT_VN_COST_RATES), split over the activities so that Σ = costOf(result).total.
 * Geometry reuses buildSceneModel() of the analysis 3D view (cap, column, struts, STM lines, nodes, bar spacing), so the
 * BIM view matches it exactly. The schedule, site, machines, pile length drawn below the cap, cut-off, lean concrete and
 * working space are ILLUSTRATIVE demo assumptions, listed in BimModel.assumptions; they never feed the design.
 *
 * Pure functions: no React, no three.js objects, no randomness (the trees use a seeded generator).
 */
import { buildSceneModel, MM, to3D, type BoxSpec, type SceneModel, type StrutSpec } from '../components/viewer3d/model';
import { fmt, money, NBSP } from '../core/format';
import { concreteRate, costOf, DEFAULT_VN_COST_RATES, EXCAVATION_FACTOR } from '../core/optimizer';
import type { BarRow, BottomDirection, BurstComponent, BurstLayout, Check, CheckStatus, DesignResult, PileResult, PileType, Txt } from '../core/types';
import {
  ACTIVITY_ORDER,
  type Activity,
  type ActivityId,
  type Arrow3,
  type Bar3,
  type BimCategory,
  type BimElement,
  type BimGeometry,
  type BimModel,
  type BimProp,
  type BimSite,
  type Bounds3,
  type Box3,
  type MachineKind,
  type PropGroup,
  type V3,
} from './types';

// ═════════════════════════════════════════════════════════════════════════════
// Demo assumptions (illustrative, listed in BimModel.assumptions)
// ═════════════════════════════════════════════════════════════════════════════

/** Pile length drawn below the cap soffit (3D only), mm. */
export const PILE_LENGTH_MM: Readonly<Record<PileType, number>> = { PRECAST: 12000, PHC: 15000, BORED: 22000 };
/** Pile length left above the soffit and removed by "đập đầu cọc", mm. */
export const CUT_OFF_MM: Readonly<Record<PileType, number>> = { PRECAST: 300, PHC: 300, BORED: 800 };
/** Lean concrete: thickness and overhang beyond the cap faces, mm. */
export const LEAN_MM = 100;
export const LEAN_OVERHANG_MM = 100;
/** Plywood side formwork thickness, mm. */
export const FORMWORK_MM = 18;
/** Natural ground above the cap top, mm. */
export const GROUND_ABOVE_CAP_MM = 500;
/** Pit: working space beyond the cap faces at the floor (m) and side slope (horizontal run per metre of depth). */
export const WORKING_SPACE_M = 0.8;
export const PIT_SLOPE = 0.5;
/** Site layout, m. */
export const FENCE_MARGIN_M = 9;
export const ROAD_WIDTH_M = 7;
export const GATE_WIDTH_M = 6;
export const TALLEST_MACHINE_M = 14;
/** Office container [length X, height, depth Z], m. */
export const OFFICE_SIZE_M: V3 = [6, 2.6, 2.4];
/** Days per pile for the piling activity. */
export const PILE_DAYS: Readonly<Record<PileType, number>> = { PRECAST: 0.5, PHC: 0.5, BORED: 1.5 };
/** Productivity rates of the illustrative schedule. */
export const PRODUCTIVITY = {
  excavationM3PerDay: 150,
  pileHeadDaysPerPile: 0.25,
  bottomKgPerDay: 1000,
  burstKgPerDay: 800,
  formworkM2PerDay: 40,
  concreteM3PerDay: 200,
} as const;
/** Fixed durations, days. */
export const FIXED_DAYS = { setup: 1, lean: 0.5, strip: 2, column: 2, load: 1 } as const;
/** Plan radius of each machine (station clearance), m. */
export const MACHINE_RADIUS_M: Readonly<Record<MachineKind, number>> = {
  excavator: 3.2,
  dumpTruck: 3.4,
  pileRig: 3.6,
  drillRig: 3.6,
  crane: 3.8,
  mixerTruck: 3.4,
  pumpTruck: 3.8,
};

/** Duration rounded UP to a multiple of 0.5 day, at least 0.5. */
export const roundHalfDay = (days: number): number => (Number.isFinite(days) ? Math.max(0.5, Math.ceil(days * 2 - 1e-9) / 2) : 0.5);

// ═════════════════════════════════════════════════════════════════════════════
// Small helpers
// ═════════════════════════════════════════════════════════════════════════════

/**
 * Glues a number to the unit that follows it with a no-break space (spec §14: no line break between a number and its
 * unit) in literal texts such as "0.8 m", "100 mm", "0.5 ngày", "150 m³/day".
 */
const glue = (s: string) => s.replace(/(\d) (?=(?:mm|m|m²|m³|kg|kN|MPa|ngày|days?)(?![\p{L}\d]))/gu, `$1${NBSP}`);
const T = (vi: string, en: string): Txt => ({ vi: glue(vi), en: glue(en) });
const fin = (v: number) => Number.isFinite(v);
const fin0 = (v: number) => (Number.isFinite(v) ? v : 0);
const deg = (rad: number) => (rad * 180) / Math.PI;
/** Number + unit glued with a no-break space. */
const nu = (v: number, digits: number, unit: string) => `${fmt(v, digits)}${NBSP}${unit}`;
const mm = (v: number) => nu(v, 0, 'mm');
const kN = (v: number) => nu(v, 1, 'kN');
const MPa = (v: number) => nu(v, 2, 'MPa');
const m = (v: number, d = 2) => nu(v, d, 'm');
const degTxt = (v: number) => `${fmt(v, 2)}°`;
const moneyTxt = (v: number): Txt => ({ vi: money(v, 'vi'), en: money(v, 'en') });
/** The §13 excavation factor as text ("1.25"), so the labels follow optimizer.ts EXCAVATION_FACTOR. */
const EXC = fmt(EXCAVATION_FACTOR, 2);
/** A day number: one decimal on half days, two otherwise (staggered windows end on quarter or third days). */
const dayNum = (d: number) => (Number.isInteger(Math.round(d * 2 * 1e6) / 1e6) ? fmt(d, 1) : fmt(d, 2));
const daysTxt = (d: [number, number]): Txt => ({
  vi: `ngày ${dayNum(d[0])} – ${dayNum(d[1])}`,
  en: `day ${dayNum(d[0])} – ${dayNum(d[1])}`,
});
const yesNo = (v: boolean, yes: Txt, no: Txt): Txt => (v ? yes : no);
/** π·φ²/4, mm² (the engine's bar area). */
const aPhi = (d: number) => (Math.PI * d * d) / 4;
/** The engine's steel mass formula: length × count × area × 7850 kg/m³ (engine.ts quantities). */
const steelKgOf = (barLength: number, count: number, area: number) => Math.max(0, barLength) * count * area * 7850 * 1e-9;

/**
 * "Is bursting steel needed" text of one bursting component, from the engine's own `required` flag. The engine sets
 * required = T > T_b,cr/2 OR the standard always requires bursting steel (ACI 318-19 23.5), so a required component
 * with T ≤ T_b,cr/2 must not be labelled "T > T_b,cr/2". A component that is not required alone may still get steel:
 * the engine decides each direction on the side sum (spec §15), so the text says "this component alone", worded like
 * the analysis report. Symbols use the braced markup of renderSymbol.
 */
export function burstNeedTxt(c: Pick<BurstComponent, 'T' | 'half' | 'required'>): Txt {
  if (!c.required) {
    return T(
      'Riêng thành phần này chưa cần thép (T ≤ T_{b,cr}/2) — xem tổng hợp theo phía',
      'This component alone needs no steel (T ≤ T_{b,cr}/2) — see the totals per side',
    );
  }
  return c.T > c.half
    ? T('Cần thép (T > T_{b,cr}/2)', 'Steel needed (T > T_{b,cr}/2)')
    : T('Cần thép: tiêu chuẩn luôn yêu cầu (T ≤ T_{b,cr}/2)', 'Steel needed: always required by the standard (T ≤ T_{b,cr}/2)');
}

/**
 * Engine-written text (check titles, warnings, layout notes) made safe for renderSymbol, which the Properties panel and
 * the 3D tags apply: a bare subscript such as "ρ_min", "f_ck" or "T_b,cr" is braced ("ρ_{min}"), so the whole word is
 * subscripted rather than its first letter, and a possessive "'s" gets a typographic apostrophe (renderSymbol turns
 * ASCII apostrophes into primes). Wording and numbers are unchanged.
 */
export const braceMarkup = (s: string): string =>
  s.replace(/(?<=[\p{L}\d])_(?!\{)([\p{L}\d]+(?:,[\p{L}\d]+)*)/gu, '_{$1}').replace(/(?<=\p{L})'s(?![\p{L}\d])/gu, '’s');
const braceTxt = (t: Txt): Txt => ({ vi: braceMarkup(t.vi), en: braceMarkup(t.en) });
/**
 * The engine's steel label for display ('B500 · fyk = 500 MPa' → 'B500 · f_{yk} = 500 MPa'): the strength symbol in
 * the report's markup (drawn with its subscript), the number glued to its unit. Wording and values unchanged.
 */
const steelTxt = (label: string): string => glue(label.replace(/\bf(yk|yd)\b/g, 'f_{$1}'));

const STATUS_RANK: Record<CheckStatus, number> = { ok: 0, warn: 1, fail: 2 };
const worse = (a: CheckStatus | undefined, b: CheckStatus | undefined): CheckStatus | undefined =>
  a === undefined ? b : b === undefined ? a : STATUS_RANK[b] > STATUS_RANK[a] ? b : a;

/** Unit placement of a check value: '°' glued, '' none, others with a no-break space. */
const unitSuffix = (unit: string) => (unit === '' ? '' : unit === '°' ? '°' : `${NBSP}${unit}`);
const checkDigits = (unit: string, v: number, all: number[]): number => {
  switch (unit) {
    case 'MPa':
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
      return all.every((x) => Number.isInteger(Math.round(x * 1e6) / 1e6)) ? 0 : 2;
  }
};
/** "18.40 ≤ 19.04 MPa" — the engine's demand and capacity ("> " when the check fails by ratio). */
function checkValue(c: Check): string {
  const d = checkDigits(c.unit, Math.max(Math.abs(c.demand), Math.abs(c.capacity)), [c.demand, c.capacity]);
  const op = !fin(c.ratio) || c.ratio > 1 + 1e-9 ? '>' : '≤';
  return `${fmt(c.demand, d)} ${op} ${fmt(c.capacity, d)}${unitSuffix(c.unit)}`;
}

// ── Story tags of the load path (display copy built from engine values only) ──

/** C‑C‑C with non-breaking hyphens (U+2011): a node name never breaks over two lines. */
const CCC = 'C‑C‑C';
const barsOf = (n: number, phi: number) => `${n}Φ${fmt(phi, 0)}`;

/** Tie tag: "T = 1673 kN · 8Φ25" (the loaded direction); "T_{X} = … · T_{Y} = … · 8Φ25 · 10Φ20" when both carry force. */
function tieTag(bX: BottomDirection, bY: BottomDirection): Txt {
  const loaded = [bX, bY].filter((b) => b.T > 0 && b.n > 0);
  if (loaded.length === 2) {
    const s = `T_{X} = ${nu(bX.T, 0, 'kN')} · T_{Y} = ${nu(bY.T, 0, 'kN')} · ${barsOf(bX.n, bX.phi)} · ${barsOf(bY.n, bY.phi)}`;
    return T(s, s);
  }
  const b = loaded[0] ?? bX;
  const s = `T = ${nu(b.T, 0, 'kN')} · ${barsOf(b.n, b.phi)}`;
  return T(s, s);
}

/** Node tag: "C‑C‑C · σ = 18.40 ≤ 19.04 MPa", the governing (largest ratio) of the given node stress checks. */
function nodeTag(checks: ReadonlyMap<string, Check>, ids: readonly string[], nodes: number): Txt {
  let gov: Check | undefined;
  for (const id of ids) {
    const c = checks.get(id);
    if (c && fin(c.ratio) && (!gov || c.ratio > gov.ratio)) gov = c;
  }
  if (gov) {
    const s = `${CCC} · σ = ${checkValue(gov)}`;
    return T(s, s);
  }
  return T(`${CCC} · ${nodes} nút`, `${CCC} · ${nodes} node${nodes === 1 ? '' : 's'}`);
}

/**
 * Bursting-force tag of a pile's strut: "T_{L} = 593 kN · 4 lớp × 6Φ16" when the strut lies along L (its splitting
 * force is held by the L bars, the X layout) or along B (the B bars); a diagonal strut shows its in-plane and
 * out-of-plane forces.
 */
function forceTag(p: PileResult, result: DesignResult): Txt {
  const bIn = p.burst.inPlane;
  const alongX = Math.abs(p.uy) < 1e-6;
  const alongY = !alongX && Math.abs(p.ux) < 1e-6;
  if (!alongX && !alongY) {
    const s = `T_{in} = ${nu(bIn.T, 0, 'kN')} · T_{out} = ${nu(p.burst.outPlane.T, 0, 'kN')}`;
    return T(s, s);
  }
  const side = alongX ? 'L' : 'B';
  const l: BurstLayout = result.burst[alongX ? 'X' : 'Y'];
  const head = `T_{${side}} = ${nu(bIn.T, 0, 'kN')}`;
  if (!(l.layers > 0 && l.perLayer > 0)) return T(`${head} · chưa cần thép`, `${head} · no bars needed`);
  const bars = barsOf(l.perLayer, l.phi);
  return T(`${head} · ${l.layers} lớp × ${bars}`, `${head} · ${l.layers} layer${l.layers === 1 ? '' : 's'} × ${bars}`);
}

interface PropOpts {
  symbol?: string;
  status?: CheckStatus;
  clause?: string;
}
function prop(group: PropGroup, label: Txt, value: string | Txt, o: PropOpts = {}): BimProp {
  const p: BimProp = { group, label, value };
  if (o.symbol) p.symbol = o.symbol;
  if (o.status) p.status = o.status;
  if (o.clause) p.clause = o.clause;
  return p;
}

const PILE_TYPE_LABEL: Record<PileType, Txt> = {
  PRECAST: T('Cọc BTCT đúc sẵn (ép)', 'Precast RC pile (jacked)'),
  PHC: T('Cọc ống ly tâm PHC', 'PHC spun pile'),
  BORED: T('Cọc khoan nhồi', 'Bored pile'),
};

const MACHINE_NAME: Record<MachineKind, Txt> = {
  excavator: T('Máy đào', 'Excavator'),
  dumpTruck: T('Xe ben', 'Dump truck'),
  pileRig: T('Máy ép cọc', 'Pile jacking rig'),
  drillRig: T('Máy khoan cọc nhồi', 'Bored-pile drilling rig'),
  crane: T('Cần trục phục vụ', 'Service crane'),
  mixerTruck: T('Xe bồn trộn bê tông', 'Concrete mixer truck'),
  pumpTruck: T('Xe bơm bê tông', 'Concrete pump truck'),
};
const MACHINE_MARK: Record<MachineKind, string> = {
  excavator: 'MĐ',
  dumpTruck: 'XB',
  pileRig: 'MÉC',
  drillRig: 'MKN',
  crane: 'CẨU',
  mixerTruck: 'XBT',
  pumpTruck: 'XBB',
};

// ═════════════════════════════════════════════════════════════════════════════
// Geometry helpers (three.js metres)
// ═════════════════════════════════════════════════════════════════════════════

/** Structural box (mm) → three.js Box3 (same as viewer3d boxFrom). */
function boxMm(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box3 {
  return {
    center: to3D((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
    size: [Math.abs(x1 - x0) * MM, Math.abs(z1 - z0) * MM, Math.abs(y1 - y0) * MM],
  };
}
const copyBox = (b: BoxSpec): Box3 => ({ center: [...b.center], size: [...b.size] });

/** Vertical pile segment from z0 to z1 (mm): box for square piles, cylinder for circular ones. */
function pileGeometry(p: PileResult, D: number, circular: boolean, z0: number, z1: number): BimGeometry {
  if (circular) return { kind: 'cylinder', center: to3D(p.x, p.y, (z0 + z1) / 2), radius: (D / 2) * MM, height: (z1 - z0) * MM };
  return { kind: 'box', box: boxMm(p.x - D / 2, p.x + D / 2, p.y - D / 2, p.y + D / 2, z0, z1) };
}

function boundsOf(min: V3, max: V3): Bounds3 {
  return {
    min,
    max,
    center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
    radius: Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2,
  };
}
function boundsOfBoxes(boxes: Box3[]): Bounds3 {
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const b of boxes) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], b.center[k] - b.size[k] / 2);
      max[k] = Math.max(max[k], b.center[k] + b.size[k] / 2);
    }
  }
  return boundsOf(min, max);
}

const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const scale3 = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const unit3 = (a: V3): V3 | null => {
  const l = len3(a);
  return l > 1e-9 && fin(l) ? scale3(a, 1 / l) : null;
};

/**
 * Bursting arrows at the strut mid (project_overview.md §4.4): in-plane pair ±n, n = normalize(dir × (dir × Y_up)),
 * for T_in; out-of-plane pair along the horizontal normal of the strut plane for T_out. Zero forces are skipped.
 */
function burstArrows(s: StrutSpec, p: PileResult, scale: number): Arrow3[] {
  const dir = unit3(sub3(s.bottom, s.top)) ?? [0, -1, 0];
  // A vertical strut (pile under the column) has no unique plane: use its plan vector u (engine default (1, 0)).
  const nIn = unit3(cross3(dir, cross3(dir, [0, 1, 0]))) ?? unit3([fin0(p.ux), 0, -fin0(p.uy)]) ?? [1, 0, 0];
  const nOut = unit3([-fin0(p.uy), 0, -fin0(p.ux)]) ?? [0, 0, 1];
  const out: Arrow3[] = [];
  const pair = (n: V3, force: number, plane: 'in' | 'out') => {
    if (!(force > 0) || !fin(force)) return;
    const length = force * scale;
    for (const sg of [1, -1]) out.push({ origin: [...s.mid], dir: scale3(n, sg), length, force, plane });
  };
  pair(nIn, p.burst.inPlane.T, 'in');
  pair(nOut, p.burst.outPlane.T, 'out');
  return out;
}

// ═════════════════════════════════════════════════════════════════════════════
// Site layout (illustrative)
// ═════════════════════════════════════════════════════════════════════════════

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
const grow = (r: Rect, d: number): Rect => ({ x0: r.x0 - d, x1: r.x1 + d, z0: r.z0 - d, z1: r.z1 + d });
/** Distance from a point to a rectangle (0 inside). */
const distToRect = (x: number, z: number, r: Rect) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));

/** mulberry32: small deterministic generator (no Math.random). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Heading (rad about +Y, 0 = facing +X, three.js rotation.y) that faces from (x, z) towards (tx, tz). */
const headingTo = (x: number, z: number, tx: number, tz: number) => Math.atan2(-(tz - z), tx - x);

interface Placed {
  x: number;
  z: number;
  r: number;
  kinds: MachineKind[];
}

/**
 * Machines on site at the same time (they share an activity of the schedule, activityMachines): only these must stand
 * clear of each other. Machines never on site together may use the same ground (the excavator and the pump both
 * work from the road side, days apart).
 */
export function machinesTogether(a: MachineKind, b: MachineKind): boolean {
  if (a === b) return true;
  for (const id of ACTIVITY_ORDER) {
    for (const type of ['PRECAST', 'BORED'] as const) {
      const ms = activityMachines(id, type);
      if (ms.includes(a) && ms.includes(b)) return true;
    }
  }
  return false;
}

/**
 * Machine stations: on the ground outside the pit top edge, inside the fence, clear of the office and of the machines
 * on site at the same time (machinesTogether), as close as possible to a preferred spot per machine (grid search,
 * 0.25 m, windowed around the spot). pileRig and drillRig share the rig's parking spot (a cap uses only one of them).
 * The default camera looks from the front-left (−X, +Z): the machines work from the left (rig), right (crane) and the
 * road side behind the pit (−Z: pump and mixer, then excavator and dump truck, which come in by the gate), never from
 * the front, where they would stand between the camera and the pit.
 */
function placeStations(top: Rect, fence: Rect, office: Rect, groundY: number, capX: number, capZ: number): BimSite['stations'] {
  const cx = (top.x0 + top.x1) / 2;
  const cz = (top.z0 + top.z1) / 2;
  const rad = MACHINE_RADIUS_M;
  const gap = 0.6;
  const slots: { kinds: MachineKind[]; anchor: [number, number] }[] = [
    { kinds: ['pileRig', 'drillRig'], anchor: [top.x0 - Math.max(rad.pileRig, rad.drillRig) - gap, cz] },
    { kinds: ['crane'], anchor: [top.x1 + rad.crane + gap, cz] },
    { kinds: ['pumpTruck'], anchor: [cx, top.z0 - rad.pumpTruck - gap] },
    // the mixer pulls up beside the pump on the road side; the office sits in the +X corner of that side
    { kinds: ['mixerTruck'], anchor: [cx - rad.pumpTruck - rad.mixerTruck - 1, top.z0 - rad.mixerTruck - gap] },
    { kinds: ['excavator'], anchor: [cx, top.z0 - rad.excavator - gap] },
    // the dump truck is loaded beside the excavator (on the gate side of it)
    { kinds: ['dumpTruck'], anchor: [cx + rad.excavator + rad.dumpTruck + 1, top.z0 - rad.dumpTruck - gap] },
  ];
  const placed: Placed[] = [];
  const out = {} as BimSite['stations'];
  /** Placed machines on site at the same time as one of `kinds` (the ones a new station must keep clear of). */
  const blockersOf = (kinds: readonly MachineKind[]) => placed.filter((q) => q.kinds.some((a) => kinds.some((b) => machinesTogether(a, b))));
  const ok = (x: number, z: number, r: number, area: Rect | null, blockers: readonly Placed[]) => {
    if (distToRect(x, z, top) < r + 0.5) return false;
    if (area && (x < area.x0 + r || x > area.x1 - r || z < area.z0 + r || z > area.z1 - r)) return false;
    if (distToRect(x, z, office) < r + 0.5) return false;
    for (const q of blockers) if (Math.hypot(q.x - x, q.z - z) < q.r + r + 0.5) return false;
    return true;
  };
  /** Closest valid node of the area's 0.25 m lattice to the anchor, scanning only nodes within ±half of it. */
  const scan = (anchor: [number, number], r: number, area: Rect, bounded: boolean, half: number, blockers: readonly Placed[]) => {
    const step = 0.25;
    const i0 = Math.max(0, Math.ceil((anchor[0] - half - area.x0) / step));
    const i1 = Math.min(Math.floor((area.x1 - area.x0) / step), Math.floor((anchor[0] + half - area.x0) / step));
    const j0 = Math.max(0, Math.ceil((anchor[1] - half - area.z0) / step));
    const j1 = Math.min(Math.floor((area.z1 - area.z0) / step), Math.floor((anchor[1] + half - area.z0) / step));
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let i = i0; i <= i1; i++) {
      const x = area.x0 + i * step;
      for (let j = j0; j <= j1; j++) {
        const z = area.z0 + j * step;
        const d = (x - anchor[0]) ** 2 + (z - anchor[1]) ** 2;
        if (d >= bestD) continue;
        if (!ok(x, z, r, bounded ? area : null, blockers)) continue;
        best = [x, z];
        bestD = d;
      }
    }
    return { best, bestD };
  };
  /**
   * Closest valid lattice node to the anchor. Growing windows keep the cost bounded on oversized sites (a km-long cap
   * typed by mistake used to freeze the page: the full scan is quadratic in the site size). A window result within
   * `half` of the anchor is the global optimum of the lattice, so normal sites get exactly the full-scan answer.
   */
  const search = (anchor: [number, number], r: number, area: Rect, bounded: boolean, blockers: readonly Placed[]): [number, number] | null => {
    let found: [number, number] | null = null;
    for (const half of [20, 60, 180]) {
      const { best, bestD } = scan(anchor, r, area, bounded, half, blockers);
      if (best && bestD <= half * half) return best;
      if (best) found = best; // a larger window only improves on the smaller one
    }
    return found;
  };
  const inner = grow(fence, -0.3);
  for (const slot of slots) {
    const r = Math.max(...slot.kinds.map((k) => rad[k]));
    const blockers = blockersOf(slot.kinds);
    const at = search(slot.anchor, r, inner, true, blockers) ?? search(slot.anchor, r, grow(fence, 20), false, blockers) ?? slot.anchor;
    placed.push({ x: at[0], z: at[1], r, kinds: slot.kinds });
    for (const k of slot.kinds) out[k] = { position: [at[0], groundY, at[1]], heading: headingTo(at[0], at[1], capX, capZ) };
  }
  return out;
}

function buildSite(result: DesignResult, scene: SceneModel): BimSite {
  const type = result.input.pileType;
  const H = scene.H;
  const groundY = (H + GROUND_ABOVE_CAP_MM) * MM;
  const floorY = -LEAN_MM * MM;
  const [cx0, cx1] = scene.capX;
  const [cy0, cy1] = scene.capY;
  const floor: Rect = { x0: cx0 * MM - WORKING_SPACE_M, x1: cx1 * MM + WORKING_SPACE_M, z0: -cy1 * MM - WORKING_SPACE_M, z1: -cy0 * MM + WORKING_SPACE_M };
  const top = grow(floor, PIT_SLOPE * (groundY - floorY));
  const fence = grow(top, FENCE_MARGIN_M);
  const road: Rect = { x0: fence.x0 - 10, x1: fence.x1 + 10, z0: fence.z0 - 0.5 - ROAD_WIDTH_M, z1: fence.z0 - 0.5 };
  const gateX = (fence.x0 + fence.x1) / 2;
  // Office container in the fence corner on the road side, +X end (next to the gate, clear of it).
  const [ol, oh, od] = OFFICE_SIZE_M;
  const officeRect: Rect = { x0: fence.x1 - 0.5 - ol, x1: fence.x1 - 0.5, z0: fence.z0 + 0.5, z1: fence.z0 + 0.5 + od };
  const office: Box3 = {
    center: [(officeRect.x0 + officeRect.x1) / 2, groundY + oh / 2, (officeRect.z0 + officeRect.z1) / 2],
    size: [ol, oh, od],
  };
  const capCx = ((cx0 + cx1) / 2) * MM;
  const capCz = (-(cy0 + cy1) / 2) * MM;
  const stations = placeStations(top, fence, officeRect, groundY, capCx, capCz);

  // Trees: 14–20, along the far side of the road and outside the other three fence sides (deterministic).
  const rnd = seeded(Math.round(scene.L * 7 + scene.B * 13 + H * 31 + result.piles.length * 101 + 20261213));
  const count = 14 + Math.floor(rnd() * 7);
  const lines: { a: [number, number]; b: [number, number]; share: number }[] = [
    { a: [road.x0 + 3, road.z0 - 2.5], b: [road.x1 - 3, road.z0 - 2.5], share: 0.4 },
    { a: [fence.x0 - 2.5, fence.z1 + 2.5], b: [fence.x1 + 2.5, fence.z1 + 2.5], share: 0.25 },
    { a: [fence.x0 - 2.5, fence.z0 + 1], b: [fence.x0 - 2.5, fence.z1], share: 0.175 },
    { a: [fence.x1 + 2.5, fence.z0 + 1], b: [fence.x1 + 2.5, fence.z1], share: 0.175 },
  ];
  const perLine = lines.map((l) => Math.floor(l.share * count));
  for (let k = 0; perLine.reduce((s, v) => s + v, 0) < count; k++) perLine[k % lines.length]++;
  const trees: BimSite['trees'] = [];
  lines.forEach((l, li) => {
    const k = perLine[li];
    const dx = l.b[0] - l.a[0];
    const dz = l.b[1] - l.a[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    for (let i = 0; i < k; i++) {
      const s = (i + 0.5 + (rnd() - 0.5) * 0.5) / k;
      const off = (rnd() - 0.5) * 1.2;
      trees.push({ at: [l.a[0] + dx * s + nx * off, groundY, l.a[1] + dz * s + nz * off], scale: 0.8 + rnd() * 0.5 });
    }
  });

  // Framing: cap + column stub + the top 1.5 m of the piles; the whole site.
  const D = result.input.D;
  const structureBounds = boundsOfBoxes([
    scene.cap,
    scene.column,
    ...result.piles.map((p) => boxMm(p.x - D / 2, p.x + D / 2, p.y - D / 2, p.y + D / 2, -1500, 0)),
  ]);
  const siteBounds = boundsOf(
    [Math.min(fence.x0, road.x0), floorY, Math.min(fence.z0, road.z0)],
    [Math.max(fence.x1, road.x1), groundY + TALLEST_MACHINE_M, Math.max(fence.z1, road.z1)],
  );

  return {
    groundY,
    pit: { ...floor, floorY, slope: PIT_SLOPE },
    fence,
    gate: { x: gateX, width: GATE_WIDTH_M },
    road,
    office,
    trees,
    stations,
    pileLengthMm: PILE_LENGTH_MM[type],
    cutOffMm: CUT_OFF_MM[type],
    leanMm: LEAN_MM,
    structureBounds,
    siteBounds,
  };
}

// ═════════════════════════════════════════════════════════════════════════════
// Activities (names, machines)
// ═════════════════════════════════════════════════════════════════════════════

function activityName(id: ActivityId, type: PileType): Txt {
  switch (id) {
    case 'setup':
      return T('Chuẩn bị mặt bằng, định vị tim cọc', 'Site setup, pile setting-out');
    case 'piling':
      return type === 'BORED'
        ? T('Khoan cọc nhồi', 'Boring the piles')
        : type === 'PHC'
          ? T('Ép cọc PHC', 'Jacking the PHC piles')
          : T('Ép cọc', 'Jacking the piles');
    case 'excavation':
      return T('Đào đất hố móng', 'Excavating the foundation pit');
    case 'pileHead':
      return T('Đập đầu cọc, vệ sinh đầu cọc', 'Cutting and cleaning pile heads');
    case 'lean':
      return T('Bê tông lót', 'Lean concrete');
    case 'bottom':
      return T('Lắp thép giằng đáy', 'Placing the bottom tie bars');
    case 'burst':
      return T('Lắp thép bursting', 'Placing the bursting bars');
    case 'formwork':
      return T('Lắp ván khuôn thành đài', 'Erecting the cap side formwork');
    case 'pour':
      return T('Đổ bê tông đài', 'Pouring the cap concrete');
    case 'strip':
      return T('Bảo dưỡng, tháo ván khuôn', 'Curing, stripping the formwork');
    case 'column':
      return T('Thi công cột đoạn chờ', 'Building the column stub');
    case 'load':
      return T('Truyền lực qua giàn ảo (mô phỏng)', 'Load path through the truss');
  }
}

function activityMachines(id: ActivityId, type: PileType): MachineKind[] {
  switch (id) {
    case 'piling':
      return type === 'BORED' ? ['drillRig', 'crane'] : ['pileRig', 'crane'];
    case 'excavation':
      return ['excavator', 'dumpTruck'];
    case 'bottom':
    case 'burst':
      return ['crane'];
    case 'pour':
      return ['mixerTruck', 'pumpTruck'];
    default:
      return [];
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// The model
// ═════════════════════════════════════════════════════════════════════════════

/** BimModel of a valid result; null when result.ok is false or the geometry cannot be drawn. */
export function buildBimModel(result: DesignResult): BimModel | null {
  if (!result || !result.ok) return null;
  const scene = buildSceneModel(result);
  if (!scene) return null;

  const inp = result.input;
  const q = result.quantities;
  const { H, D, cover, ac, bc } = inp;
  const type = inp.pileType;
  const circular = scene.circular;
  const [capX0, capX1] = scene.capX;
  const [capY0, capY1] = scene.capY;
  const L = scene.L;
  const B = scene.B;
  const xMid = (capX0 + capX1) / 2;
  const yMid = (capY0 + capY1) / 2;
  const n = result.piles.length;
  const rates = DEFAULT_VN_COST_RATES;

  // ── engine checks by id (statuses and clauses are never recomputed) ───────
  const checks = new Map<string, Check>(result.checks.map((c) => [c.id, c]));
  const has = (id: string) => checks.has(id);
  const checkProp = (group: PropGroup, id: string, label?: Txt, symbol?: string): BimProp | null => {
    const c = checks.get(id);
    if (!c) return null;
    return prop(group, label ?? braceTxt(c.title), checkValue(c), { symbol, status: c.status, clause: c.clause });
  };
  const pushCheck = (rows: BimProp[], group: PropGroup, id: string, label?: Txt, symbol?: string) => {
    const p = checkProp(group, id, label, symbol);
    if (p) rows.push(p);
  };
  /** Worst status and the largest finite ratio of the engine checks of an element. */
  const govern = (ids: string[]): { checkIds: string[]; status?: CheckStatus; ratio?: number } => {
    const found = ids.filter(has);
    let status: CheckStatus | undefined;
    let ratio: number | undefined;
    for (const id of found) {
      const c = checks.get(id) as Check;
      status = worse(status, c.status);
      if (fin(c.ratio)) ratio = ratio === undefined ? c.ratio : Math.max(ratio, c.ratio);
    }
    return { checkIds: found, status, ratio };
  };
  const applyGovern = (el: BimElement, ids: string[]) => {
    const g = govern(ids);
    if (g.checkIds.length) el.checkIds = g.checkIds;
    if (g.status) el.status = g.status;
    if (g.ratio !== undefined) el.ratio = g.ratio;
  };

  // ── cost model of spec §13 split over the activities ──────────────────────
  const concreteM3 = Math.max(0, fin0(q.concreteM3));
  const bottomKg = Math.max(0, fin0(q.bottomSteelKg));
  const burstKg = Math.max(0, fin0(q.burstSteelKg));
  const formworkM2 = Math.max(0, fin0(q.formworkM2));
  const excavationM3 = EXCAVATION_FACTOR * concreteM3;
  const concretePrice = concreteRate(rates, inp.standard, inp.concreteCap);
  const rebarPrice = fin0(rates.rebarPerKg);
  const cost: Record<ActivityId, number> = {
    setup: 0,
    piling: 0,
    excavation: excavationM3 * fin0(rates.excavationPerM3),
    pileHead: 0,
    lean: 0,
    bottom: bottomKg * rebarPrice,
    burst: burstKg * rebarPrice,
    formwork: formworkM2 * fin0(rates.formworkPerM2),
    pour: concreteM3 * concretePrice,
    strip: 0,
    column: 0,
    load: 0,
  };
  const costTotal = costOf(result, rates).total;

  const site = buildSite(result, scene);
  const pileLength = site.pileLengthMm;
  const cutOff = site.cutOffMm;
  const pitDepth = site.groundY - site.pit.floorY;

  const elements: BimElement[] = [];
  const base = (
    id: string,
    category: BimCategory,
    mark: string,
    name: Txt,
    tag: Txt,
    activityId: ActivityId | null,
    window: [number, number],
    geometry: BimGeometry,
  ): BimElement => {
    const el: BimElement = { id, category, mark, name, tag, activityId, window, geometry, props: [] };
    elements.push(el);
    return el;
  };
  // The mark is shown once, in the selection card head: the identity group starts with the element type.
  const identity = (el: BimElement, kind: Txt) => {
    el.props.push(prop('identity', T('Loại cấu kiện', 'Element type'), kind));
  };
  const illustrative = T('Giả định minh họa, không thuộc lõi tính toán.', 'Illustrative assumption, not part of the calculation core.');

  // ── site ──────────────────────────────────────────────────────────────────
  {
    const el = base('site', 'site', 'MB', T('Công trường', 'Construction site'), T('Mặt bằng thi công (minh họa)', 'Site layout (illustrative)'), null, [0, 1], { kind: 'site' });
    identity(el, T('Mặt bằng, đường, rào, lán trại, cây xanh', 'Ground, road, fence, office, trees'));
    const f = site.fence;
    el.props.push(
      prop('geometry', T('Mặt đất tự nhiên trên đỉnh đài', 'Natural ground above the cap top'), mm(GROUND_ABOVE_CAP_MM)),
      prop('geometry', T('Rào công trường', 'Site fence'), `${fmt(f.x1 - f.x0, 1)} × ${fmt(f.z1 - f.z0, 1)}${NBSP}m`),
      prop('geometry', T('Đường tạm (bề rộng)', 'Access road (width)'), m(ROAD_WIDTH_M, 1)),
      prop('geometry', T('Lán chỉ huy (dài × rộng × cao)', 'Site office (length × width × height)'), `${fmt(OFFICE_SIZE_M[0], 1)} × ${fmt(OFFICE_SIZE_M[2], 1)} × ${fmt(OFFICE_SIZE_M[1], 1)}${NBSP}m`),
      prop('identity', T('Ghi chú', 'Note'), illustrative),
    );
  }

  // ── excavation ────────────────────────────────────────────────────────────
  {
    const pit = site.pit;
    // The tag shows the drawn pit (depth and floor); the §13 cost volume is a different quantity, kept in Properties.
    const floorTxt = `${fmt(pit.x1 - pit.x0, 2)} × ${fmt(pit.z1 - pit.z0, 2)}${NBSP}m`;
    const el = base(
      'excavation',
      'excavation',
      'HM',
      T('Hố đào móng', 'Foundation pit'),
      { vi: `HM · sâu ${m(pitDepth)} · đáy ${floorTxt}`, en: `HM · depth ${m(pitDepth)} · floor ${floorTxt}` },
      'excavation',
      [0, 1],
      { kind: 'pit' },
    );
    identity(el, T('Hố đào (mái dốc)', 'Sloped pit'));
    const g = PIT_SLOPE * pitDepth;
    el.props.push(
      prop('geometry', T(`Đáy hố (gồm khoảng thao tác ${WORKING_SPACE_M} m)`, `Pit floor (incl. ${WORKING_SPACE_M} m working space)`), floorTxt),
      prop('geometry', T('Miệng hố', 'Pit top'), `${fmt(pit.x1 - pit.x0 + 2 * g, 2)} × ${fmt(pit.z1 - pit.z0 + 2 * g, 2)}${NBSP}m`),
      prop('geometry', T('Chiều sâu đào (minh họa)', 'Excavation depth (illustrative)'), m(pitDepth)),
      prop('geometry', T('Mái dốc', 'Side slope'), `1 : ${fmt(PIT_SLOPE, 1)}`),
      // the label names the quantity once; the §13 formula is its reference line (no "V … V" repeat)
      prop('quantities', T('Khối lượng đào (tính tiền)', 'Excavation volume (costed)'), nu(excavationM3, 2, 'm³'), { symbol: 'V', clause: `${EXC}·V_{c} · §13` }),
      prop('quantities', T('Chi phí đào đất (đơn giá §13)', 'Excavation cost (§13 rates)'), moneyTxt(cost.excavation)),
    );
  }

  // ── piles and pile heads ──────────────────────────────────────────────────
  const capCheck = has('pile.capacity') ? (checks.get('pile.capacity') as Check) : null;
  const pileEls: BimElement[] = [];
  const headEls: BimElement[] = [];
  result.piles.forEach((p, i) => {
    const w: [number, number] = [i / n, (i + 1) / n];
    const el = base(
      `pile:${p.id}`,
      'pile',
      p.id,
      T(`Cọc ${p.id}`, `Pile ${p.id}`),
      p.active
        ? T(`${p.id} · R = ${nu(p.R, 0, 'kN')}`, `${p.id} · R = ${nu(p.R, 0, 'kN')}`)
        : T(`${p.id} · R = ${nu(p.R, 0, 'kN')} · chịu kéo`, `${p.id} · R = ${nu(p.R, 0, 'kN')} · tension`),
      'piling',
      w,
      pileGeometry(p, D, circular, -pileLength, 0),
    );
    el.pileId = p.id;
    identity(el, PILE_TYPE_LABEL[type]);
    el.props.push(
      prop('identity', T('Hình dạng', 'Shape'), circular ? T('Tròn', 'Circular') : T('Vuông', 'Square')),
      prop('identity', T('Bê tông cọc', 'Pile concrete'), result.materials.pileLabel),
      // the label already holds the coordinate letter: no symbol after it ("x … x")
      prop('geometry', T('Tọa độ x (từ tâm cột)', 'x (from the column centre)'), mm(p.x)),
      prop('geometry', T('Tọa độ y (từ tâm cột)', 'y (from the column centre)'), mm(p.y)),
      prop('geometry', circular ? T('Đường kính cọc', 'Pile diameter') : T('Cạnh cọc', 'Pile side'), mm(D), { symbol: 'D' }),
      prop('geometry', T('Chiều dài cọc vẽ dưới đáy đài (minh họa)', 'Pile length drawn below the soffit (illustrative)'), mm(pileLength)),
      prop('forces', T('Phản lực tính toán', 'Design reaction'), kN(p.R), { symbol: 'R' }),
      prop('forces', T('Phản lực tiêu chuẩn', 'Service reaction'), kN(p.Rsls), { symbol: 'R_{SLS}' }),
      prop(
        'forces',
        inp.includeSelfWeight ? T('Phản lực kiểm tra sức chịu tải (có trọng lượng đài)', 'Reaction for the capacity check (with cap weight)') : T('Phản lực kiểm tra sức chịu tải', 'Reaction for the capacity check'),
        kN(p.Rcheck),
        { symbol: 'R_{check}' },
      ),
      prop(
        'forces',
        T('Làm việc', 'Behaviour'),
        yesNo(p.active, T('Chịu nén — tạo thanh chống', 'Compression — forms a strut'), T('Chịu kéo hoặc không chịu lực — không có thanh chống', 'Tension or unloaded — no strut')),
      ),
    );
    if (p.active) {
      el.props.push(
        prop('forces', T('Góc thanh chống', 'Strut angle'), degTxt(deg(p.theta)), { symbol: 'θ' }),
        prop('forces', T('Lực nén thanh chống', 'Strut force'), kN(p.C), { symbol: 'C' }),
        prop('forces', T('Lực kéo ngang tại đầu cọc', 'Horizontal tie force at the pile head'), kN(p.T), { symbol: 'T' }),
      );
    }
    if (capCheck && inp.pileCapacity !== null) {
      if (capCheck.pileId === p.id) pushCheck(el.props, 'checks', 'pile.capacity', undefined, 'R_{check}');
      else el.props.push(prop('checks', T('Sức chịu tải cọc (cọc quyết định khác)', 'Pile capacity (governed by another pile)'), `${fmt(p.Rcheck, 1)} / ${kN(inp.pileCapacity)}`, { symbol: 'R_{check}/R_{d}' }));
    }
    pushCheck(el.props, 'checks', `cct.${p.id}.A1`, undefined, 'σ_{1}');
    pushCheck(el.props, 'checks', `cct.${p.id}.loc`);
    pushCheck(el.props, 'checks', 'pile.spacing', undefined, 's_{min}');
    pushCheck(el.props, 'checks', 'det.concrete.pile');
    const ids = [`cct.${p.id}.A1`, `cct.${p.id}.loc`, 'pile.spacing', 'det.concrete.pile'];
    if (capCheck?.pileId === p.id) ids.unshift('pile.capacity');
    applyGovern(el, ids);
    if (!p.active) {
      const warning = result.warnings.find((x) => x.code === 'PILE_TENSION' && x.text.en.includes(`Pile ${p.id} `));
      el.props.push(
        prop(
          'checks',
          T('Cọc chịu kéo', 'Pile in tension'),
          warning ? braceTxt(warning.text) : T('Cọc chịu kéo hoặc không chịu lực: không tạo thanh chống; cần liên kết cọc – đài chịu kéo.', 'Pile in tension or unloaded: no strut; the pile–cap connection must resist tension.'),
          { status: 'warn', clause: 'TCVN 10304:2025 8.8' },
        ),
      );
      el.status = worse(el.status, 'warn');
    }
    pileEls.push(el);

    const head = base(
      `pileHead:${p.id}`,
      'pileHead',
      `ĐC-${p.id}`,
      T(`Đầu cọc ${p.id} (đoạn đập bỏ)`, `Pile ${p.id} cut-off`),
      T(`ĐC-${p.id} · đập ${mm(cutOff)}`, `ĐC-${p.id} · cut ${mm(cutOff)}`),
      'piling',
      w,
      pileGeometry(p, D, circular, 0, cutOff),
    );
    head.pileId = p.id;
    head.removedBy = { activityId: 'pileHead', window: w };
    identity(head, T('Đoạn cọc trên cao độ đáy đài', 'Pile length above the cap soffit'));
    head.props.push(
      prop('geometry', T('Chiều dài đập bỏ (minh họa)', 'Cut-off length (illustrative)'), mm(cutOff)),
      prop('geometry', circular ? T('Đường kính cọc', 'Pile diameter') : T('Cạnh cọc', 'Pile side'), mm(D), { symbol: 'D' }),
    );
    headEls.push(head);
  });
  // Category order: all piles, then all pile heads (elements were pushed interleaved).
  reorder(elements, [...pileEls, ...headEls]);

  // ── lean concrete ─────────────────────────────────────────────────────────
  {
    const o = LEAN_OVERHANG_MM;
    const leanM3 = (L + 2 * o) * (B + 2 * o) * LEAN_MM * 1e-9;
    const el = base(
      'lean',
      'lean',
      'BTL',
      T('Bê tông lót', 'Lean concrete'),
      T(`BTL · ${mm(LEAN_MM)}`, `BTL · ${mm(LEAN_MM)}`),
      'lean',
      [0, 1],
      { kind: 'box', box: boxMm(capX0 - o, capX1 + o, capY0 - o, capY1 + o, -LEAN_MM, 0) },
    );
    identity(el, T('Lớp bê tông lót đáy đài', 'Blinding under the cap'));
    el.props.push(
      prop('geometry', T(`Kích thước (đài + ${o} mm mỗi bên)`, `Size (cap + ${o} mm each side)`), `${fmt(L + 2 * o, 0)} × ${fmt(B + 2 * o, 0)}${NBSP}mm`),
      prop('geometry', T('Chiều dày (minh họa)', 'Thickness (illustrative)'), mm(LEAN_MM)),
      prop('quantities', T('Thể tích (minh họa, ngoài mô hình chi phí)', 'Volume (illustrative, outside the cost model)'), nu(leanM3, 2, 'm³')),
    );
  }

  // ── bars ──────────────────────────────────────────────────────────────────
  const lenX = (L - 2 * cover) * MM;
  const lenY = (B - 2 * cover) * MM;
  const radiusOf = { bottomX: scene.bottomX.radius, bottomY: scene.bottomY.radius, burstX: scene.burstX.radius, burstY: scene.burstY.radius };
  /** Bars of one row / layer at elevation z (mm), exactly as buildSceneModel lays them out. */
  const barsAt = (axis: 'x' | 'y', z: number, pos: number[]): Bar3[] => {
    const len = axis === 'x' ? lenX : lenY;
    if (!(len > 0) || !fin(z)) return [];
    const out: Bar3[] = [];
    for (const c of pos) {
      if (!fin(c)) continue;
      out.push(axis === 'x' ? { center: to3D(xMid, c, z), length: lenX, axis: 'x' } : { center: to3D(c, yMid, z), length: lenY, axis: 'y' });
    }
    return out;
  };
  const dirTxt = (d: 'X' | 'Y') => (d === 'X' ? T('Phương X — thanh chạy dọc L', 'X — bars along L') : T('Phương Y — thanh chạy dọc B', 'Y — bars along B'));

  // Bottom rows: X bottom-up, then Y bottom-up (spec §8.4: Y on top of the X rows).
  const bottomEls: BimElement[] = [];
  const bottomRowsOf = (b: BottomDirection) =>
    b.rows
      .map((row, i) => ({ row, i }))
      .filter((r) => r.row.n > 0)
      .sort((a, c) => a.row.z - c.row.z || a.i - c.i);
  const bottomGovern = (b: BottomDirection): Txt => {
    // No tie force: X keeps the engine's minimum of 1 bar (s_max is only checked, spec §6); Y follows the maximum
    // spacing (spec §8.4: n ≥ ⌈(L − 2·cover − φ)/s_max⌉ + 1).
    if (b.T <= 0) {
      return b.dir === 'X'
        ? T('Thép cấu tạo tối thiểu (không có lực giằng)', 'Nominal minimum bars (no tie force)')
        : T('Thép cấu tạo theo bước tối đa (không có lực giằng)', 'Nominal bars at the maximum spacing (no tie force)');
    }
    const nArea = Math.max(1, Math.ceil(b.Adesign / aPhi(b.phi) - 1e-9));
    if (b.n > nArea) return T('Bước thanh tối đa', 'Maximum bar spacing');
    return b.Areq >= b.Amin
      ? T('Lực giằng A_{req} = T/f_{yd}', 'Tie force A_{req} = T/f_{yd}')
      : T('Diện tích tối thiểu A_{min} của tiêu chuẩn', 'Minimum area A_{min} of the standard');
  };
  const bottomRowProps = (el: BimElement, b: BottomDirection, row: BarRow, k: number, rowsCount: number, kg: number) => {
    const pitch = row.pos.length > 1 ? row.pos[1] - row.pos[0] : null;
    el.props.push(
      prop('identity', T('Phương', 'Direction'), dirTxt(b.dir)),
      prop('identity', T('Hàng (đánh số từ dưới lên)', 'Row (numbered bottom-up)'), `${k + 1} / ${rowsCount}`),
      prop('geometry', T('Đường kính', 'Diameter'), mm(b.phi), { symbol: 'Φ' }),
      prop('geometry', T('Số thanh trong hàng', 'Bars in the row'), `${row.n}Φ${fmt(b.phi, 0)}`, { symbol: 'n' }),
      prop('geometry', T('Cao độ tim thanh (từ đáy đài)', 'Bar centre level (from the soffit)'), mm(row.z), { symbol: 'z' }),
      prop('geometry', T('Bước thanh', 'Bar pitch'), pitch === null ? '–' : mm(pitch), { symbol: 's' }),
      prop('geometry', T('Khoảng hở giữa các thanh', 'Clear gap between bars'), row.clear === null ? '–' : mm(row.clear), { symbol: 'c_{l}' }),
      prop('geometry', T('Chiều dài một thanh (kể cả móc 2 × 10Φ)', 'Length of one bar (incl. 2 × 10Φ hooks)'), mm(b.barLength), { symbol: 'l_{bar}' }),
      prop('quantities', T('Khối lượng thép của hàng', 'Steel of the row'), nu(kg, 1, 'kg'), { symbol: 'm' }),
    );
  };
  for (const dir of ['X', 'Y'] as const) {
    const b = result.bottom[dir];
    const cat: BimCategory = dir === 'X' ? 'bottomX' : 'bottomY';
    const axis = dir === 'X' ? 'x' : 'y';
    const rows = bottomRowsOf(b);
    const area = aPhi(b.phi);
    rows.forEach(({ row }, k) => {
      const mark = `TĐ${dir}-${k + 1}`;
      const kg = steelKgOf(b.barLength, row.n, area);
      const el = base(
        `${cat}:R${k + 1}`,
        cat,
        mark,
        T(`Thép đáy ${dir} · hàng ${k + 1}`, `Bottom bars ${dir} · row ${k + 1}`),
        T(`${mark} · ${row.n}Φ${fmt(b.phi, 0)} · z = ${mm(row.z)}`, `${mark} · ${row.n}Φ${fmt(b.phi, 0)} · z = ${mm(row.z)}`),
        'bottom',
        [0, 1],
        { kind: 'bars', phi: b.phi, radius: radiusOf[cat], bars: barsAt(axis, row.z, row.pos) },
      );
      el.steelKg = kg;
      el.listName = T(`Hàng ${k + 1} · phương ${dir}`, `Row ${k + 1} · ${dir}`);
      identity(el, T('Thép giằng đáy', 'Bottom tie bars'));
      bottomRowProps(el, b, row, k, rows.length, kg);
      el.props.push(prop('checks', T('Quy tắc quyết định số thanh', 'Rule governing the bar count'), bottomGovern(b)));
      // Demand first, like the engine's "demand ≤ capacity" rows and the tie element.
      el.props.push(
        prop('checks', T('A_{s} thiết kế / A_{s} bố trí (cả phương)', 'A_{s} design / provided (whole direction)'), `${fmt(b.Adesign, 0)} / ${nu(b.prov, 0, 'mm²')}`, {
          symbol: 'A_{s}/A_{s,prov}',
          status: govern([`bottom.${dir}.area`, `bottom.${dir}.rho`]).status,
        }),
      );
      for (const id of ['fit', 'area', 'rho', 'spacing']) pushCheck(el.props, 'checks', `bottom.${dir}.${id}`);
      el.props.push(prop('quantities', T('Chi phí thép (đơn giá §13)', 'Steel cost (§13 rates)'), moneyTxt(kg * rebarPrice)));
      applyGovern(el, ['fit', 'area', 'rho', 'spacing'].map((s) => `bottom.${dir}.${s}`));
      bottomEls.push(el);
    });
  }
  bottomEls.forEach((el, k) => (el.window = [k / bottomEls.length, (k + 1) / bottomEls.length]));


  // Bursting layers: one element per layer, numbered bottom-up per direction; built X + Y merged by elevation.
  const burstEls: { el: BimElement; z: number; dir: 'X' | 'Y'; k: number }[] = [];
  const burstGovern = (bl: BurstLayout): Txt => {
    const note = bl.notes.find((x) => x.en.startsWith('Bars per layer governed'));
    if (note) return braceTxt(note);
    switch (bl.governs) {
      case 'force':
        return T('Lực bursting', 'Bursting force');
      case 'ratio':
        return T('Hàm lượng tối thiểu ρ_{min}', 'Minimum ratio ρ_{min}');
      case 'spacing':
        return T('Bước ngang tối đa s_{max,h}', 'Maximum pitch s_{max,h}');
      default:
        return T('Không cần', 'Not needed');
    }
  };
  for (const dir of ['X', 'Y'] as const) {
    const bl = result.burst[dir];
    if (!(bl.perLayer > 0) || !(bl.layers > 0)) continue;
    const cat: BimCategory = dir === 'X' ? 'burstX' : 'burstY';
    const axis = dir === 'X' ? 'x' : 'y';
    const layers = bl.z.map((z, i) => ({ z, i })).sort((a, c) => a.z - c.z || a.i - c.i);
    layers.forEach(({ z }, k) => {
      const mark = `B${dir}-${k + 1}`;
      const kg = steelKgOf(bl.barLength, bl.perLayer, bl.Ab);
      const el = base(
        `${cat}:L${k + 1}`,
        cat,
        mark,
        T(`Thép bursting ${dir} · lớp ${k + 1}`, `Bursting bars ${dir} · layer ${k + 1}`),
        T(`${mark} · ${bl.perLayer}Φ${fmt(bl.phi, 0)} · z = ${mm(z)}`, `${mark} · ${bl.perLayer}Φ${fmt(bl.phi, 0)} · z = ${mm(z)}`),
        'burst',
        [0, 1],
        { kind: 'bars', phi: bl.phi, radius: radiusOf[cat], bars: barsAt(axis, z, bl.pos) },
      );
      el.steelKg = kg;
      el.listName = T(`Lớp ${k + 1} · phương ${dir}`, `Layer ${k + 1} · ${dir}`);
      identity(el, dir === 'X' ? T('Thép chống bứt tách phương L', 'Anti-bursting bars along L') : T('Thép chống bứt tách phương B', 'Anti-bursting bars along B'));
      el.props.push(
        prop('identity', T('Phương', 'Direction'), dirTxt(dir)),
        prop('identity', T('Lớp (đánh số từ dưới lên)', 'Layer (numbered bottom-up)'), `${k + 1} / ${layers.length}`),
        prop('geometry', T('Đường kính', 'Diameter'), mm(bl.phi), { symbol: 'Φ' }),
        prop('geometry', T('Số thanh mỗi lớp', 'Bars per layer'), `${bl.perLayer}Φ${fmt(bl.phi, 0)}`, { symbol: 'n' }),
        prop('geometry', T('Cao độ tim lớp (từ đáy đài)', 'Layer level (from the soffit)'), mm(z), { symbol: 'z' }),
        prop('geometry', T('Bước ngang', 'Horizontal pitch'), bl.pitch === null ? '–' : mm(bl.pitch), { symbol: 's_{h}' }),
        prop('geometry', T('Khoảng hở ngang', 'Horizontal clear gap'), bl.clearH === null ? '–' : mm(bl.clearH), { symbol: 'c_{l,h}' }),
        prop('geometry', T('Bước đứng giữa các lớp', 'Vertical pitch between layers'), bl.layers > 1 ? mm(bl.sv) : '–', { symbol: 's_{v}' }),
        prop('geometry', T('Khoảng hở đứng', 'Vertical clear gap'), bl.clearV === null ? '–' : mm(bl.clearV), { symbol: 'c_{l,v}' }),
        prop('geometry', T('Chiều dài một thanh (kể cả móc 2 × 10Φ)', 'Length of one bar (incl. 2 × 10Φ hooks)'), mm(bl.barLength), { symbol: 'l_{bar}' }),
        prop('quantities', T('Khối lượng thép của lớp', 'Steel of the layer'), nu(kg, 1, 'kg'), { symbol: 'm' }),
        prop('quantities', T('Chi phí thép (đơn giá §13)', 'Steel cost (§13 rates)'), moneyTxt(kg * rebarPrice)),
        prop('checks', T('Quy tắc quyết định số thanh', 'Rule governing the bar count'), burstGovern(bl)),
        // Demand first: the force demand (the analysis page's "A cần"), then the design target, which also covers the
        // pitch and ratio rules and so may equal the provided area, then the provided area.
        prop('checks', T('A cần theo lực (cả phương)', 'A required by the forces (whole direction)'), nu(bl.Aforce, 0, 'mm²'), { symbol: 'A_{force}' }),
        prop('checks', T('A thiết kế / A bố trí (cả phương, gồm quy tắc bước và hàm lượng)', 'A design / provided (whole direction, incl. pitch and ratio rules)'), `${fmt(bl.Adesign, 0)} / ${nu(bl.prov, 0, 'mm²')}`, {
          symbol: 'A_{design}/A_{prov}',
          status: govern([`burst.${dir}.area`, `burst.${dir}.rho`]).status,
        }),
      );
      const ids = ['fit', 'area', 'rho', 'sMaxH', 'clearV'].map((s) => `burst.${dir}.${s}`);
      for (const id of ids) pushCheck(el.props, 'checks', id);
      pushCheck(el.props, 'checks', 'burst.zone');
      applyGovern(el, [...ids, 'burst.zone']);
      burstEls.push({ el, z, dir, k });
    });
  }
  {
    const order = [...burstEls].sort((a, c) => a.z - c.z || (a.dir === c.dir ? a.k - c.k : a.dir === 'X' ? -1 : 1));
    order.forEach((b, k) => (b.el.window = [k / order.length, (k + 1) / order.length]));
  }

  // ── formwork ──────────────────────────────────────────────────────────────
  {
    const t = FORMWORK_MM;
    const el = base(
      'formwork',
      'formwork',
      'VK',
      T('Ván khuôn thành đài', 'Cap side formwork'),
      T(`VK · ${nu(formworkM2, 1, 'm²')}`, `VK · ${nu(formworkM2, 1, 'm²')}`),
      'formwork',
      [0, 1],
      {
        kind: 'panels',
        boxes: [
          boxMm(capX0 - t, capX0, capY0 - t, capY1 + t, 0, H),
          boxMm(capX1, capX1 + t, capY0 - t, capY1 + t, 0, H),
          boxMm(capX0, capX1, capY0 - t, capY0, 0, H),
          boxMm(capX0, capX1, capY1, capY1 + t, 0, H),
        ],
      },
    );
    el.removedBy = { activityId: 'strip', window: [0.6, 1] };
    identity(el, T('Ván ép phủ phim 18 mm (minh họa)', '18 mm film-faced plywood (illustrative)'));
    el.props.push(
      prop('geometry', T('Chu vi × chiều cao', 'Perimeter × height'), `2·(${fmt(L, 0)} + ${fmt(B, 0)}) × ${fmt(H, 0)}${NBSP}mm`),
      prop('quantities', T('Diện tích ván khuôn (theo kết quả tính)', 'Formwork area (from the calculation)'), nu(formworkM2, 2, 'm²'), { symbol: 'A_{vk}' }),
      prop('quantities', T('Chi phí ván khuôn (đơn giá §13)', 'Formwork cost (§13 rates)'), moneyTxt(cost.formwork)),
    );
  }

  // ── cap ───────────────────────────────────────────────────────────────────
  {
    const el = base(
      'cap',
      'cap',
      'Đ1',
      T('Đài cọc Đ1', 'Pile cap Đ1'),
      T(`Đ1 · ${fmt(L, 0)} × ${fmt(B, 0)} × ${fmt(H, 0)}${NBSP}mm · ${result.materials.capLabel}`, `Đ1 · ${fmt(L, 0)} × ${fmt(B, 0)} × ${fmt(H, 0)}${NBSP}mm · ${result.materials.capLabel}`),
      'pour',
      [0, 1],
      { kind: 'box', box: copyBox(scene.cap) },
    );
    el.concreteM3 = q.concreteM3;
    identity(el, T(`Đài ${n} cọc, bê tông toàn khối`, `${n}-pile cap, cast in place`));
    el.props.push(
      prop('identity', T('Bê tông', 'Concrete'), result.materials.capLabel),
      prop('identity', T('Cốt thép', 'Reinforcement'), steelTxt(result.materials.steelLabel)),
      // the label already says L × B × H: no symbol repeating it
      prop('geometry', T('Kích thước L × B × H', 'Size L × B × H'), `${fmt(L, 0)} × ${fmt(B, 0)} × ${fmt(H, 0)}${NBSP}mm`),
      prop('geometry', T('Cánh tay đòn giàn ảo', 'Lever arm of the truss'), mm(result.geometry.z), { symbol: 'z' }),
      // a range is written as the drawings and the chapter card write it: an en dash with no spaces (calculation note's decimals)
      prop('geometry', T('Vùng rải bursting', 'Bursting zone'), `${fmt(result.geometry.zone.zBot, 1)}–${fmt(result.geometry.zone.zTop, 1)}${NBSP}mm`),
      // V_c with the calculation note's 2 decimals (the chapter card and the timeline show the same 2.37 m³)
      prop('quantities', T('Thể tích bê tông (theo kết quả tính)', 'Concrete volume (from the calculation)'), nu(q.concreteM3, 2, 'm³'), { symbol: 'V' }),
      prop('quantities', T('Diện tích ván khuôn (theo kết quả tính)', 'Formwork area (from the calculation)'), nu(q.formworkM2, 2, 'm²')),
      prop('quantities', T('Thép đáy + bursting (theo kết quả tính)', 'Bottom + bursting steel (from the calculation)'), nu(bottomKg + burstKg, 1, 'kg')),
      prop('quantities', T('Chi phí bê tông (đơn giá §13)', 'Concrete cost (§13 rates)'), moneyTxt(cost.pour)),
      prop('checks', T('Trạng thái tổng', 'Overall status'), result.allOk ? T('Đạt', 'Pass') : T(`Không đạt · ${result.failCount} mục`, `Fail · ${result.failCount} item${result.failCount === 1 ? '' : 's'}`), {
        status: result.allOk ? 'ok' : 'fail',
      }),
    );
    const ids = ['ccc.A1', 'ccc.A2x', 'ccc.A2y', 'ccc.loc', 'cct.chosen', 'burst.zone', 'det.cover', 'det.concrete'];
    for (const id of ids) pushCheck(el.props, 'checks', id);
    applyGovern(el, ids);
  }

  // ── column ────────────────────────────────────────────────────────────────
  {
    const el = base(
      'column',
      'column',
      'C1',
      T('Cột C1 (đoạn chờ)', 'Column C1 (stub)'),
      T(`C1 · ${fmt(ac, 0)} × ${fmt(bc, 0)}${NBSP}mm · N = ${nu(inp.Nuls, 0, 'kN')}`, `C1 · ${fmt(ac, 0)} × ${fmt(bc, 0)}${NBSP}mm · N = ${nu(inp.Nuls, 0, 'kN')}`),
      'column',
      [0, 1],
      { kind: 'box', box: copyBox(scene.column) },
    );
    identity(el, T('Cột bê tông cốt thép', 'RC column'));
    el.props.push(
      prop('geometry', T('Tiết diện a_{c} × b_{c}', 'Section a_{c} × b_{c}'), `${fmt(ac, 0)} × ${fmt(bc, 0)}${NBSP}mm`, { symbol: 'a_{c}×b_{c}' }),
      prop('geometry', T('Đoạn cột vẽ trên đỉnh đài (minh họa)', 'Stub drawn above the cap (illustrative)'), m(scene.column.size[1])),
      prop('forces', T('Lực dọc tính toán', 'Design axial force'), kN(inp.Nuls), { symbol: 'N_{ULS}' }),
      prop('forces', T('Lực dọc tiêu chuẩn', 'Service axial force'), kN(inp.Nsls), { symbol: 'N_{SLS}' }),
      prop('forces', T('Mô men quanh trục x', 'Moment about x'), nu(inp.Mx, 1, 'kN·m'), { symbol: 'M_{x}' }),
      prop('forces', T('Mô men quanh trục y', 'Moment about y'), nu(inp.My, 1, 'kN·m'), { symbol: 'M_{y}' }),
    );
    pushCheck(el.props, 'checks', 'ccc.A1', undefined, 'σ_{1}');
    pushCheck(el.props, 'checks', 'ccc.loc');
    applyGovern(el, ['ccc.A1', 'ccc.loc']);
  }

  // ── struts and bursting forces (one per active pile) ──────────────────────
  const strutSpecs = new Map(scene.struts.map((s) => [s.id, s]));
  const activePiles = result.piles.filter((p) => p.active && strutSpecs.has(p.id));
  let tMax = 0;
  for (const p of activePiles) tMax = Math.max(tMax, fin0(p.burst.inPlane.T), fin0(p.burst.outPlane.T));
  const arrowScale = tMax > 0 ? (0.35 * H * MM) / tMax : 0;
  const strutEls: BimElement[] = [];
  const forceEls: BimElement[] = [];
  for (const p of activePiles) {
    const s = strutSpecs.get(p.id) as StrutSpec;
    const th = deg(p.theta);
    const el = base(
      `strut:${p.id}`,
      'strut',
      `S-${p.id}`,
      T(`Thanh chống ${p.id}`, `Strut ${p.id}`),
      T(`S-${p.id} · θ = ${degTxt(th)} · C = ${nu(p.C, 0, 'kN')}`, `S-${p.id} · θ = ${degTxt(th)} · C = ${nu(p.C, 0, 'kN')}`),
      'load',
      [0, 1],
      { kind: 'strut', top: [...s.top], bottom: [...s.bottom], mid: [...s.mid], length: s.length, quaternion: [...s.quaternion], profile: { ...s.profile } },
    );
    el.pileId = p.id;
    identity(el, T('Thanh chống bê tông dạng chai (giàn ảo)', 'Bottle-shaped concrete strut (STM)'));
    const thetaCheck = checks.get(`geo.theta.${p.id}`);
    const flexCheck = checks.get(`geo.flex.${p.id}`);
    const strutCheck = checks.get(`strut.${p.id}`);
    el.props.push(
      prop('identity', T('Cọc', 'Pile'), p.id),
      prop('geometry', T('Góc thanh chống với phương ngang', 'Strut angle to the horizontal'), degTxt(th), { symbol: 'θ', status: thetaCheck?.status, clause: thetaCheck?.clause }),
      prop('geometry', T('Chiều dài hình chiếu bằng', 'Plan length'), nu(p.l, 1, 'mm'), { symbol: 'l', status: flexCheck?.status, clause: flexCheck?.clause }),
      prop('geometry', T('Chiều dài thanh chống', 'Strut length'), nu(p.Lstrut, 1, 'mm'), { symbol: 'L_{strut}' }),
      prop('geometry', T('Bề rộng thanh chống', 'Strut width'), nu(p.strut.Ws, 1, 'mm'), { symbol: 'W_{s}' }),
      prop('geometry', T('Bề rộng nút C‑C‑T (vuông góc)', 'C‑C‑T node breadth'), nu(p.strut.b, 1, 'mm'), { symbol: 'b' }),
      prop('geometry', T('Bề rộng thanh chống tại nút C‑C‑C', 'Strut width at the C‑C‑C node'), nu(p.ws, 1, 'mm'), { symbol: 'w_{s}' }),
      prop('forces', T('Lực nén thanh chống', 'Strut force'), kN(p.C), { symbol: 'C' }),
      prop('forces', T('Lực kéo ngang tại đầu cọc', 'Horizontal tie force'), kN(p.T), { symbol: 'T' }),
      prop('forces', T('Thành phần theo x / y', 'Components along x / y'), `${fmt(p.Tx, 1)} / ${kN(p.Ty)}`, { symbol: 'T_{x}/T_{y}' }),
      prop('checks', T('Ứng suất thanh chống', 'Strut stress'), MPa(p.strut.sigma), { symbol: 'σ', status: strutCheck?.status, clause: strutCheck?.clause }),
      prop('checks', T('Giới hạn ứng suất thanh chống', 'Strut stress limit'), MPa(p.strut.limit), { symbol: 'σ_{lim}' }),
      prop('checks', T('Tỷ số sử dụng', 'Utilisation'), fmt(p.strut.ratio, 3), { symbol: 'σ/σ_{lim}', status: strutCheck?.status, clause: strutCheck?.clause }),
    );
    if (p.strut.betaS !== undefined) el.props.push(prop('checks', T('Hệ số hiệu quả thanh chống', 'Strut efficiency factor'), fmt(p.strut.betaS, 3), { symbol: 'β_{s}' }));
    pushCheck(el.props, 'checks', `cct.${p.id}.A1`, undefined, 'σ_{1}');
    pushCheck(el.props, 'checks', `cct.${p.id}.A2`, undefined, 'σ_{2}');
    pushCheck(el.props, 'checks', `ccc.A3.${p.id}`, undefined, 'σ_{3}');
    const bIn = p.burst.inPlane;
    const bOut = p.burst.outPlane;
    el.props.push(
      prop('forces', T('Bursting trong mặt phẳng', 'In-plane bursting'), kN(bIn.T), { symbol: 'T_{in}' }),
      prop('forces', T('Nửa lực gây nứt (trong mặt phẳng)', 'Half cracking force (in-plane)'), kN(bIn.half), { symbol: 'T_{b,cr}/2' }),
      prop('forces', T('Thép bursting trong mặt phẳng', 'In-plane bursting steel'), burstNeedTxt(bIn)),
      prop('forces', T('Diện tích quy đổi ngang (trong mặt phẳng)', 'Horizontal-equivalent area (in-plane)'), nu(bIn.Ah, 1, 'mm²'), { symbol: 'A_{in,h}' }),
      prop('forces', T('Bursting ngoài mặt phẳng', 'Out-of-plane bursting'), kN(bOut.T), { symbol: 'T_{out}' }),
      prop('forces', T('Nửa lực gây nứt (ngoài mặt phẳng)', 'Half cracking force (out-of-plane)'), kN(bOut.half), { symbol: 'T_{b,cr}/2' }),
      prop('forces', T('Thép bursting ngoài mặt phẳng', 'Out-of-plane bursting steel'), burstNeedTxt(bOut)),
      prop('forces', T('Diện tích ngang (ngoài mặt phẳng)', 'Horizontal area (out-of-plane)'), nu(bOut.Ah, 1, 'mm²'), { symbol: 'A_{out,h}' }),
    );
    applyGovern(el, [`strut.${p.id}`, `geo.theta.${p.id}`, `geo.flex.${p.id}`, `ccc.A3.${p.id}`, `cct.${p.id}.A1`, `cct.${p.id}.A2`]);
    el.ratio = p.strut.ratio;
    strutEls.push(el);

    const f = base(
      `force:${p.id}`,
      'force',
      `F-${p.id}`,
      T(`Lực bursting ${p.id}`, `Bursting forces ${p.id}`),
      forceTag(p, result),
      'load',
      [0, 1],
      { kind: 'arrows', arrows: burstArrows(s, p, arrowScale) },
    );
    f.pileId = p.id;
    identity(f, T('Lực kéo bứt tách ngang thanh chống (ULS)', 'Transverse bursting tension of the strut (ULS)'));
    f.props.push(
      prop('forces', T('Trong mặt phẳng thanh chống', 'In the plane of the strut'), kN(bIn.T), { symbol: 'T_{in}' }),
      prop('forces', T('Trạng thái sử dụng (trong mặt phẳng)', 'Service (in-plane)'), kN(bIn.Tsls), { symbol: 'T_{SLS}' }),
      prop('forces', T('Nửa lực gây nứt (trong mặt phẳng)', 'Half cracking force (in-plane)'), kN(bIn.half), { symbol: 'T_{b,cr}/2' }),
      prop('forces', T('Thép trong mặt phẳng', 'In-plane steel'), burstNeedTxt(bIn)),
      prop('forces', T('Ngoài mặt phẳng thanh chống', 'Out of the plane of the strut'), kN(bOut.T), { symbol: 'T_{out}' }),
      prop('forces', T('Trạng thái sử dụng (ngoài mặt phẳng)', 'Service (out-of-plane)'), kN(bOut.Tsls), { symbol: 'T_{SLS}' }),
      prop('forces', T('Nửa lực gây nứt (ngoài mặt phẳng)', 'Half cracking force (out-of-plane)'), kN(bOut.half), { symbol: 'T_{b,cr}/2' }),
      prop('forces', T('Thép ngoài mặt phẳng', 'Out-of-plane steel'), burstNeedTxt(bOut)),
    );
    forceEls.push(f);
  }

  // ── STM ties, nodes, links ────────────────────────────────────────────────
  const nodeR = scene.stm.nodeRadius;
  {
    const bX = result.bottom.X;
    const bY = result.bottom.Y;
    const barsTxt = (b: BottomDirection): Txt => {
      const rows = b.rows.filter((r) => r.n > 0).length;
      return { vi: `${b.n}Φ${fmt(b.phi, 0)} · ${rows} hàng`, en: `${b.n}Φ${fmt(b.phi, 0)} · ${rows} row${rows === 1 ? '' : 's'}` };
    };
    const el = base(
      'tie',
      'tie',
      'GĐ',
      T('Thanh giằng đáy (giàn ảo)', 'Bottom ties (STM)'),
      tieTag(bX, bY),
      'load',
      [0, 1],
      { kind: 'segments', segments: scene.stm.ties.map((sg) => ({ a: [...sg.a], b: [...sg.b] })), radius: nodeR * 0.45 },
    );
    el.listName = T('Thanh giằng đáy', 'Bottom ties');
    identity(el, T('Thanh kéo của giàn ảo giữa các đầu cọc', 'STM tension ties between the pile heads'));
    el.props.push(
      prop('forces', T('Lực giằng đáy theo x', 'Bottom tie force along x'), kN(bX.T), { symbol: 'T_{X}' }),
      prop('forces', T('Lực giằng đáy theo y', 'Bottom tie force along y'), kN(bY.T), { symbol: 'T_{Y}' }),
      prop('quantities', T('Thép phương X: A_{s} thiết kế / bố trí', 'X steel: A_{s} design / provided'), `${fmt(bX.Adesign, 0)} / ${nu(bX.prov, 0, 'mm²')}`, { symbol: 'A_{s,X}' }),
      prop('quantities', T('Thép phương X', 'X bars'), barsTxt(bX), { symbol: 'n_{X}' }),
      prop('quantities', T('Thép phương Y: A_{s} thiết kế / bố trí', 'Y steel: A_{s} design / provided'), `${fmt(bY.Adesign, 0)} / ${nu(bY.prov, 0, 'mm²')}`, { symbol: 'A_{s,Y}' }),
      prop('quantities', T('Thép phương Y', 'Y bars'), barsTxt(bY), { symbol: 'n_{Y}' }),
    );
    const ids = ['bottom.X.area', 'bottom.X.rho', 'bottom.Y.area', 'bottom.Y.rho'];
    for (const id of ids) pushCheck(el.props, 'checks', id);
    applyGovern(el, ids);
  }
  {
    const el = base(
      'node',
      'node',
      'N',
      T('Nút giàn ảo', 'STM nodes'),
      nodeTag(checks, ['ccc.A1', 'ccc.A2x', 'ccc.A2y', ...activePiles.map((p) => `ccc.A3.${p.id}`)], scene.stm.nodes.length),
      'load',
      [0, 1],
      { kind: 'spheres', centers: scene.stm.nodes.map((c) => [...c] as V3), radius: nodeR },
    );
    identity(el, T('Nút C‑C‑C dưới chân cột và nút C‑C‑T trên đầu cọc', 'C‑C‑C nodes under the column and C‑C‑T nodes over the piles'));
    el.props.push(
      prop('geometry', T('Số nút', 'Nodes'), String(scene.stm.nodes.length)),
      prop('geometry', T('Phương án nút C‑C‑T', 'C‑C‑T node option'), result.cctChosen ? `PA${result.cctChosen}` : T('PA4 (không có phương án đạt)', 'PA4 (no option passes)')),
      prop('geometry', T('Chiều cao mặt lưng nút C‑C‑C', 'Depth of the C‑C‑C back face'), mm(inp.a), { symbol: 'a' }),
      prop('geometry', T('Đáy đài đến tim hàng thép đáy', 'Soffit to the bottom bar row'), mm(inp.aBottom), { symbol: 'a_{bottom}' }),
    );
    const ids = ['ccc.A1', 'ccc.A2x', 'ccc.A2y', 'cct.chosen'];
    for (const p of activePiles) ids.push(`ccc.A3.${p.id}`);
    for (const p of activePiles) ids.push(`cct.${p.id}.A1`, `cct.${p.id}.A2`);
    for (const id of ids) pushCheck(el.props, 'checks', id);
    applyGovern(el, ids);
  }
  if (scene.stm.topLinks.length > 0) {
    const el = base(
      'node:links',
      'node',
      'N-L',
      T('Liên kết các nút con dưới cột', 'Links between the column sub-nodes'),
      T(`N-L · ${scene.stm.topLinks.length} liên kết`, `N-L · ${scene.stm.topLinks.length} link${scene.stm.topLinks.length === 1 ? '' : 's'}`),
      'load',
      [0, 1],
      { kind: 'segments', segments: scene.stm.topLinks.map((sg) => ({ a: [...sg.a], b: [...sg.b] })), radius: nodeR * 0.35 },
    );
    el.listName = T('Liên kết nút con', 'Sub-node links');
    identity(el, T('Thanh nối các nút con C‑C‑C (giàn ảo)', 'STM links between the C‑C‑C sub-nodes'));
    el.props.push(prop('geometry', T('Cao độ (H − a/2)', 'Level (H − a/2)'), mm(H - inp.a / 2), { symbol: 'z' }));
    const ids = ['ccc.A1', 'ccc.A2x', 'ccc.A2y'];
    for (const id of ids) pushCheck(el.props, 'checks', id);
    applyGovern(el, ids);
  }
  // Category order: strut, tie, node, force.
  {
    const nodeEls = elements.filter((e) => e.category === 'tie' || e.category === 'node');
    reorder(elements, [...strutEls, ...nodeEls, ...forceEls]);
  }

  // ── activities ────────────────────────────────────────────────────────────
  const durations: Record<ActivityId, number> = {
    setup: roundHalfDay(FIXED_DAYS.setup),
    piling: roundHalfDay(n * PILE_DAYS[type]),
    excavation: roundHalfDay(Math.max(1, excavationM3 / PRODUCTIVITY.excavationM3PerDay)),
    pileHead: roundHalfDay(Math.max(0.5, PRODUCTIVITY.pileHeadDaysPerPile * n)),
    lean: roundHalfDay(FIXED_DAYS.lean),
    bottom: roundHalfDay(Math.max(0.5, bottomKg / PRODUCTIVITY.bottomKgPerDay)),
    burst: roundHalfDay(Math.max(0.5, burstKg / PRODUCTIVITY.burstKgPerDay)),
    formwork: roundHalfDay(Math.max(0.5, formworkM2 / PRODUCTIVITY.formworkM2PerDay)),
    pour: roundHalfDay(Math.max(0.5, concreteM3 / PRODUCTIVITY.concreteM3PerDay)),
    strip: roundHalfDay(FIXED_DAYS.strip),
    column: roundHalfDay(FIXED_DAYS.column),
    load: roundHalfDay(FIXED_DAYS.load),
  };
  const round = ' Làm tròn lên bội số 0.5 ngày (giả định minh họa).';
  const roundEn = ' Rounded up to a multiple of 0.5 day (illustrative assumption).';
  const typeTxt = PILE_TYPE_LABEL[type];
  const basis: Record<ActivityId, Txt> = {
    setup: T(`${FIXED_DAYS.setup} ngày: dọn mặt bằng, dựng rào, định vị tim ${n} cọc.${round}`, `${FIXED_DAYS.setup} day: clearing, fencing, setting out ${n} piles.${roundEn}`),
    piling: T(
      `${n} cọc × ${fmt(PILE_DAYS[type], 1)} ngày/cọc (${typeTxt.vi}), lần lượt P1…P${n}.${round}`,
      `${n} piles × ${fmt(PILE_DAYS[type], 1)} day/pile (${typeTxt.en}), P1…P${n} in turn.${roundEn}`,
    ),
    excavation: T(
      `Đất đào = ${EXC} × thể tích bê tông đài = ${nu(excavationM3, 2, 'm³')} (mô hình chi phí §13, không phải thể tích hố vẽ) ÷ ${PRODUCTIVITY.excavationM3PerDay} m³/ngày, tối thiểu 1 ngày.${round}`,
      `Excavation = ${EXC} × cap concrete volume = ${nu(excavationM3, 2, 'm³')} (cost model §13, not the drawn pit) ÷ ${PRODUCTIVITY.excavationM3PerDay} m³/day, at least 1 day.${roundEn}`,
    ),
    pileHead: T(`${fmt(PRODUCTIVITY.pileHeadDaysPerPile, 2)} ngày/cọc × ${n} cọc, tối thiểu 0.5 ngày.${round}`, `${fmt(PRODUCTIVITY.pileHeadDaysPerPile, 2)} day/pile × ${n} piles, at least 0.5 day.${roundEn}`),
    lean: T(`${fmt(FIXED_DAYS.lean, 1)} ngày: lớp lót ${LEAN_MM} mm.${round}`, `${fmt(FIXED_DAYS.lean, 1)} day: ${LEAN_MM} mm blinding.${roundEn}`),
    bottom: T(
      `${nu(bottomKg, 1, 'kg')} thép đáy theo kết quả tính ÷ ${PRODUCTIVITY.bottomKgPerDay} kg/ngày, tối thiểu 0.5 ngày.${round}`,
      `${nu(bottomKg, 1, 'kg')} bottom steel from the calculation ÷ ${PRODUCTIVITY.bottomKgPerDay} kg/day, at least 0.5 day.${roundEn}`,
    ),
    burst: burstKg > 0
      ? T(`${nu(burstKg, 1, 'kg')} thép bursting theo kết quả tính ÷ ${PRODUCTIVITY.burstKgPerDay} kg/ngày, tối thiểu 0.5 ngày.${round}`, `${nu(burstKg, 1, 'kg')} bursting steel from the calculation ÷ ${PRODUCTIVITY.burstKgPerDay} kg/day, at least 0.5 day.${roundEn}`)
      : T(`Kết quả tính không bố trí thép bursting (không cần theo lực, tiêu chuẩn không yêu cầu thép cấu tạo): 0.5 ngày kiểm tra.${round}`, `The calculation lays out no bursting bars (not needed for force, no nominal bars in the standard): 0.5 day inspection.${roundEn}`),
    formwork: T(
      `${nu(formworkM2, 2, 'm²')} ván khuôn theo kết quả tính ÷ ${PRODUCTIVITY.formworkM2PerDay} m²/ngày, tối thiểu 0.5 ngày.${round}`,
      `${nu(formworkM2, 2, 'm²')} formwork from the calculation ÷ ${PRODUCTIVITY.formworkM2PerDay} m²/day, at least 0.5 day.${roundEn}`,
    ),
    pour: T(
      `${nu(concreteM3, 2, 'm³')} bê tông theo kết quả tính ÷ ${PRODUCTIVITY.concreteM3PerDay} m³/ngày (xe bơm), tối thiểu 0.5 ngày.${round}`,
      `${nu(concreteM3, 2, 'm³')} concrete from the calculation ÷ ${PRODUCTIVITY.concreteM3PerDay} m³/day (pump), at least 0.5 day.${roundEn}`,
    ),
    strip: T(
      `${FIXED_DAYS.strip} ngày bảo dưỡng trước khi tháo ván khuôn thành (giả định minh họa, không phải yêu cầu của tiêu chuẩn).`,
      `${FIXED_DAYS.strip} days of curing before the side formwork is stripped (illustrative, not a code requirement).`,
    ),
    column: T(`${FIXED_DAYS.column} ngày: thép, ván khuôn, bê tông đoạn cột chờ (minh họa).`, `${FIXED_DAYS.column} days: bars, formwork and concrete of the column stub (illustrative).`),
    load: T(
      `${FIXED_DAYS.load} ngày ảo: lực dọc tính toán của cột (ULS) tăng dần; thanh chống, giằng, nút và lực bursting của lõi tính toán hiện theo tải. Không phải thí nghiệm nén tĩnh.`,
      `${FIXED_DAYS.load} virtual day: the design column load (ULS) ramps up and the struts, ties, nodes and bursting forces of the calculation core appear with it. Not a load test.`,
    ),
  };
  const piecesTxt = T('Số cọc', 'Piles');
  const quantity: Record<ActivityId, Activity['quantity']> = {
    setup: { value: n, digits: 0, unit: '', label: T('Số tim cọc định vị', 'Piles set out') },
    piling: { value: n, digits: 0, unit: '', label: piecesTxt },
    excavation: { value: excavationM3, digits: 1, unit: 'm³', label: T(`Đất đào (${EXC} × thể tích bê tông đài)`, `Excavation (${EXC} × cap concrete volume)`) },
    pileHead: { value: n, digits: 0, unit: '', label: T('Đầu cọc đập', 'Pile heads cut') },
    lean: { value: (L + 2 * LEAN_OVERHANG_MM) * (B + 2 * LEAN_OVERHANG_MM) * LEAN_MM * 1e-9, digits: 2, unit: 'm³', label: T('Bê tông lót (minh họa)', 'Lean concrete (illustrative)') },
    bottom: { value: bottomKg, digits: 1, unit: 'kg', label: T('Thép đáy', 'Bottom steel') },
    burst: { value: burstKg, digits: 1, unit: 'kg', label: T('Thép bursting', 'Bursting steel') },
    formwork: { value: formworkM2, digits: 2, unit: 'm²', label: T('Ván khuôn', 'Formwork') },
    pour: { value: concreteM3, digits: 2, unit: 'm³', label: T('Bê tông đài', 'Cap concrete') },
    strip: { value: formworkM2, digits: 2, unit: 'm²', label: T('Ván khuôn tháo', 'Formwork stripped') },
    column: null,
    load: { value: inp.Nuls, digits: 0, unit: 'kN', label: T('Lực dọc tính toán của cột (ULS)', 'Design column load (ULS)') },
  };
  const activities: Activity[] = [];
  let start = 0;
  ACTIVITY_ORDER.forEach((id, i) => {
    const built = elements.filter((e) => e.activityId === id).sort((a, c) => a.window[0] - c.window[0]);
    const removed = elements.filter((e) => e.removedBy?.activityId === id).sort((a, c) => (a.removedBy?.window[0] ?? 0) - (c.removedBy?.window[0] ?? 0));
    activities.push({
      id,
      wbs: String(i + 1),
      name: activityName(id, type),
      start,
      duration: durations[id],
      machines: activityMachines(id, type),
      quantity: quantity[id],
      cost: cost[id],
      basis: basis[id],
      elementIds: [...built, ...removed].map((e) => e.id),
    });
    start += durations[id];
  });
  const duration = start;

  // ── machines (one per kind used by the schedule) ──────────────────────────
  const kinds: MachineKind[] = [];
  for (const a of activities) for (const k of a.machines) if (!kinds.includes(k)) kinds.push(k);
  for (const k of kinds) {
    const uses = activities.filter((a) => a.machines.includes(k));
    const el = base(
      `machine:${k}`,
      'machine',
      MACHINE_MARK[k],
      MACHINE_NAME[k],
      { vi: `${MACHINE_NAME[k].vi} · ${uses.map((a) => a.name.vi).join(', ')}`, en: `${MACHINE_NAME[k].en} · ${uses.map((a) => a.name.en).join(', ')}` },
      null,
      [0, 1],
      { kind: 'machine', machine: k },
    );
    identity(el, T('Máy thi công (minh họa)', 'Construction machine (illustrative)'));
    for (const a of uses) el.props.push(prop('schedule', a.name, daysTxt([a.start, a.start + a.duration])));
    el.props.push(prop('identity', T('Ghi chú', 'Note'), illustrative));
  }
  // The activity and build / removal window of every other element are not stored as props: the Properties panel
  // shows them once, live, in its 4D schedule group (activityId, window, removedBy).

  // ── category order of BIM_CATEGORIES is kept by construction; byId and totals ──
  const byId: Record<string, BimElement> = {};
  for (const el of elements) byId[el.id] = el;
  const totals = {
    concreteM3: q.concreteM3,
    steelKg: q.bottomSteelKg + q.burstSteelKg,
    cost: costTotal,
    elements: elements.filter((e) => e.category !== 'site' && e.category !== 'machine').length,
  };

  return {
    result,
    elements,
    byId,
    activities,
    duration,
    site,
    totals,
    assumptions: assumptions(type, n),
  };
}

/** Moves `group` (in this order) to the position of its first member inside `list`, keeping the other elements. */
function reorder<E>(list: E[], group: E[]): void {
  const set = new Set(group);
  const first = list.findIndex((e) => set.has(e));
  if (first < 0) return;
  const rest = list.filter((e) => !set.has(e));
  const before = list.slice(0, first).filter((e) => !set.has(e)).length;
  list.splice(0, list.length, ...rest.slice(0, before), ...group, ...rest.slice(before));
}

/**
 * The illustrative assumptions behind the schedule and the site, in plain words for the rail's "Xem giả định" list:
 * one fact per line, under 70 characters, numbers glued to their units.
 */
function assumptions(type: PileType, n: number): Txt[] {
  const P = PRODUCTIVITY;
  const u = (v: number | string, unit: string) => `${v}${NBSP}${unit}`;
  return [
    T('Tiến độ, công trường và máy thi công là minh họa.', 'Schedule, site and machines are illustrative.'),
    T('Chúng không làm thay đổi số liệu thiết kế.', 'They never change the design input.'),
    T('Lực, cốt thép và khối lượng lấy nguyên từ kết quả tính.', 'Forces, bars and quantities come unchanged from the calculation.'),
    T(`Mặt đất cao hơn đỉnh đài ${u(GROUND_ABOVE_CAP_MM, 'mm')}.`, `Ground level ${u(GROUND_ABOVE_CAP_MM, 'mm')} above the cap top.`),
    T(`Cọc vẽ dài ${u(PILE_LENGTH_MM[type], 'mm')} dưới đáy đài, chỉ để hiển thị.`, `Piles drawn ${u(PILE_LENGTH_MM[type], 'mm')} below the soffit, for display only.`),
    T(`Đập đầu cọc ${u(CUT_OFF_MM[type], 'mm')} trên đáy đài.`, `Pile heads cut ${u(CUT_OFF_MM[type], 'mm')} above the soffit.`),
    T(`Bê tông lót dày ${u(LEAN_MM, 'mm')}, rộng hơn đài ${u(LEAN_OVERHANG_MM, 'mm')} mỗi bên.`, `Blinding ${u(LEAN_MM, 'mm')} thick, ${u(LEAN_OVERHANG_MM, 'mm')} wider than the cap each side.`),
    T(`Hố đào chừa ${u(WORKING_SPACE_M, 'm')} mỗi bên, mái dốc 1 : ${PIT_SLOPE}.`, `Pit: ${u(WORKING_SPACE_M, 'm')} working space each side, slope 1 : ${PIT_SLOPE}.`),
    T(`Khối lượng đào tính tiền = ${EXC} × thể tích bê tông đài.`, `Costed excavation = ${EXC} × the cap concrete volume.`),
    T(`Ép hoặc khoan cọc ${u(PILE_DAYS[type], 'ngày')} mỗi cọc, ${n} cọc.`, `Piling ${u(PILE_DAYS[type], 'day')} per pile, ${n} pile${n === 1 ? '' : 's'}.`),
    T(`Đào ${u(P.excavationM3PerDay, 'm³/ngày')}; bê tông ${u(P.concreteM3PerDay, 'm³/ngày')}.`, `Excavation ${u(P.excavationM3PerDay, 'm³/day')}; concrete ${u(P.concreteM3PerDay, 'm³/day')}.`),
    T(`Thép đáy ${u(P.bottomKgPerDay, 'kg/ngày')}; thép bursting ${u(P.burstKgPerDay, 'kg/ngày')}.`, `Bottom bars ${u(P.bottomKgPerDay, 'kg/day')}; bursting bars ${u(P.burstKgPerDay, 'kg/day')}.`),
    T(`Ván khuôn ${u(P.formworkM2PerDay, 'm²/ngày')}; bảo dưỡng ${u(FIXED_DAYS.strip, 'ngày')} rồi tháo.`, `Formwork ${u(P.formworkM2PerDay, 'm²/day')}; ${u(FIXED_DAYS.strip, 'days')} of curing before stripping.`),
    T(`Một tổ đội làm nối tiếp, làm tròn lên ${u('0.5', 'ngày')}.`, `One crew, one task after another, rounded up to ${u('0.5', 'day')}.`),
    T('Chi phí chỉ gồm bê tông, thép, ván khuôn và đào đất (§13).', 'Cost covers concrete, steel, formwork and excavation only (§13).'),
    T('Truyền lực: giàn ảo dưới tải cột ULS, không phải thử tải.', 'Load path: the truss under the ULS column load, not a load test.'),
  ];
}
