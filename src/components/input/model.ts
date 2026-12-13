/**
 * Pure logic of the input page ("Nhập số liệu"): which field an input error belongs to, pile-table helpers,
 * standard conversion and preset comparison. No React here (the components import it).
 *
 * The engine (validateInput) reports errors as sentences without a field; `inputIssues` re-derives the same rules
 * (spec §3.2) on the normalised input so each message can sit under the field that causes it. The engine's
 * `result.errors` stays the authority: the page lists it as is.
 */
import { normalizeInput } from '../../core/engine';
import { fmtInt } from '../../core/format';
import { capExtents, minPileSpacing, numberPiles, pileBounds, USES_SY } from '../../core/piles';
import { concreteLabel, detailingRules, STANDARDS, steelLabel, tcvnConcreteRow, tcvnSteelRow, convertConcrete, convertSteel } from '../../core/standards';
import type { Check, CheckStatus, DesignInput, DesignResult, Lang, PileXY, StandardId, Txt, Warning } from '../../core/types';

// ─────────────────────────────────────────────────────────────────────────────
// Sections and fields
// ─────────────────────────────────────────────────────────────────────────────

export type SectionId = 'materials' | 'piles' | 'cap' | 'loads' | 'nodes' | 'burst';
export const SECTION_IDS: readonly SectionId[] = ['materials', 'piles', 'cap', 'loads', 'nodes', 'burst'];

export type FieldKey =
  | 'standard' | 'concreteCap' | 'concretePile' | 'steel' | 'gammaB1' | 'gammaCbPrime'
  | 'arrangement' | 'pileShape' | 'pileType' | 'D' | 'sx' | 'sy' | 'piles'
  | 'ac' | 'bc' | 'edge' | 'L' | 'B' | 'H'
  | 'Nuls' | 'Nsls' | 'Mx' | 'My' | 'pileCapacity'
  | 'aBottom' | 'a' | 'cover' | 'phiBottom' | 'clearBottom' | 'rowPitch'
  | 'phiBurst' | 'clearBurst' | 'sigmaS' | 'sMaxOverride';

/** Fields in form order (used by "go to the first error"). */
export const FIELD_ORDER: readonly FieldKey[] = [
  'standard', 'concreteCap', 'concretePile', 'steel', 'gammaB1', 'gammaCbPrime',
  'arrangement', 'pileShape', 'pileType', 'D', 'sx', 'sy', 'piles',
  'ac', 'bc', 'edge', 'L', 'B', 'H',
  'Nuls', 'Nsls', 'Mx', 'My', 'pileCapacity',
  'aBottom', 'a', 'cover', 'phiBottom', 'clearBottom', 'rowPitch',
  'phiBurst', 'clearBurst', 'sigmaS', 'sMaxOverride',
];

export const FIELD_SECTION: Record<FieldKey, SectionId> = {
  standard: 'materials', concreteCap: 'materials', concretePile: 'materials', steel: 'materials', gammaB1: 'materials', gammaCbPrime: 'materials',
  arrangement: 'piles', pileShape: 'piles', pileType: 'piles', D: 'piles', sx: 'piles', sy: 'piles', piles: 'piles',
  ac: 'cap', bc: 'cap', edge: 'cap', L: 'cap', B: 'cap', H: 'cap',
  Nuls: 'loads', Nsls: 'loads', Mx: 'loads', My: 'loads', pileCapacity: 'loads',
  aBottom: 'nodes', a: 'nodes', cover: 'nodes', phiBottom: 'nodes', clearBottom: 'nodes', rowPitch: 'nodes',
  phiBurst: 'burst', clearBurst: 'burst', sigmaS: 'burst', sMaxOverride: 'burst',
};

/** DOM id of a field's control (the <Field id>), of a section, and of a pile-table cell. */
export const fieldDomId = (k: FieldKey) => `ip-f-${k}`;
export const sectionDomId = (s: SectionId) => `ip-s-${s}`;
export const pileCellId = (row: number, axis: 'x' | 'y') => `ip-pile-${row}-${axis}`;

// ─────────────────────────────────────────────────────────────────────────────
// Field-level issues
// ─────────────────────────────────────────────────────────────────────────────

const t = (vi: string, en: string): Txt => ({ vi, en });
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const sgn = (v: number) => (v > 0.5 ? 1 : v < -0.5 ? -1 : 0);
const mm = (v: number) => (isNum(v) ? String(Math.round(v)) : '–');

const MSG = {
  required: t('Bắt buộc nhập.', 'Required.'),
  positive: t('Phải lớn hơn 0.', 'Must be greater than 0.'),
  notNegative: t('Không được âm.', 'Must not be negative.'),
  number: t('Nhập 0 nếu không có mô men.', 'Enter 0 when there is no moment.'),
  edge: t('Phải ≥ 0.', 'Must be ≥ 0.'),
  tcvnClass: t('Chọn một cấp trong bảng B15…B60.', 'Pick a class from B15…B60.'),
  tcvnSteel: t('Chọn CB300-V, CB400-V hoặc CB500-V.', 'Pick CB300-V, CB400-V or CB500-V.'),
  emptyOrPositive: t('Để trống hoặc nhập số dương.', 'Leave empty or enter a positive number.'),
  fewPiles: t('Cần ít nhất 2 cọc.', 'At least 2 piles are needed.'),
  badXY: t('Thiếu tọa độ.', 'Coordinate missing.'),
  outside: t('Nằm ngoài đài.', 'Outside the cap.'),
  inward: t('Nằm trong nút dưới cột (l ≤ 0).', 'Inside the column sub-node (l ≤ 0).'),
};

export interface InputIssues {
  /** One message per field (the first rule that fails). */
  fields: Partial<Record<FieldKey, Txt>>;
  /** Problems of single piles, by pile id (coordinate table of CUSTOM layouts). */
  piles: Record<string, Txt[]>;
  /** Pile ids drawn red in the plan preview (overlap, outside the cap, inside the column sub-node). */
  badPiles: ReadonlySet<string>;
  /** The column does not fit in the cap. */
  columnOutside: boolean;
  bySection: Record<SectionId, number>;
  /** First field with a problem, in form order. */
  first: FieldKey | null;
  count: number;
}

const cache = new WeakMap<DesignResult, InputIssues>();

/** Field-level view of the input errors of a result (memoised per result object). */
export function inputIssues(result: DesignResult): InputIssues {
  const hit = cache.get(result);
  if (hit) return hit;
  const issues = computeIssues(result);
  cache.set(result, issues);
  return issues;
}

function computeIssues(result: DesignResult): InputIssues {
  const n = result.input;
  const fields: Partial<Record<FieldKey, Txt>> = {};
  const piles: Record<string, Txt[]> = {};
  const badPiles = new Set<string>();
  let columnOutside = false;
  const add = (k: FieldKey, m: Txt) => {
    if (!fields[k]) fields[k] = m;
  };
  const pileIssue = (id: string, m: Txt) => {
    (piles[id] ??= []).push(m);
    badPiles.add(id);
  };
  const positive = (k: FieldKey, v: unknown) => {
    if (!isNum(v)) add(k, MSG.required);
    else if (v <= 0) add(k, MSG.positive);
  };

  // ── Values (engine: first block of validateInput) ──
  positive('concreteCap', n.concreteCap);
  positive('concretePile', n.concretePile);
  positive('steel', n.steel);
  positive('D', n.D);
  if (n.arrangement !== 'CUSTOM') positive('sx', n.sx);
  if (USES_SY[n.arrangement]) positive('sy', n.sy);
  positive('ac', n.ac);
  positive('bc', n.bc);
  if (!n.autoSize) {
    positive('L', n.L);
    positive('B', n.B);
  }
  positive('H', n.H);
  positive('Nuls', n.Nuls);
  positive('aBottom', n.aBottom);
  positive('a', n.a);
  positive('cover', n.cover);
  positive('phiBottom', n.phiBottom);
  positive('clearBottom', n.clearBottom);
  positive('rowPitch', n.rowPitch);
  positive('phiBurst', n.phiBurst);
  positive('clearBurst', n.clearBurst);
  positive('sigmaS', n.sigmaS);
  if (!isNum(n.Nsls)) add('Nsls', MSG.required);
  else if (n.Nsls < 0) add('Nsls', MSG.notNegative);
  if (!isNum(n.Mx)) add('Mx', MSG.number);
  if (!isNum(n.My)) add('My', MSG.number);
  if (n.autoSize && !(isNum(n.edge) && n.edge >= 0)) add('edge', isNum(n.edge) ? MSG.edge : MSG.required);
  if (n.pileCapacity !== null && !(isNum(n.pileCapacity) && n.pileCapacity > 0)) add('pileCapacity', MSG.emptyOrPositive);
  if (n.sMaxOverride !== null && !(isNum(n.sMaxOverride) && n.sMaxOverride > 0)) add('sMaxOverride', MSG.emptyOrPositive);
  if (n.standard === 'TCVN') {
    if (isNum(n.concreteCap) && !tcvnConcreteRow(n.concreteCap)) add('concreteCap', MSG.tcvnClass);
    if (isNum(n.concretePile) && !tcvnConcreteRow(n.concretePile)) add('concretePile', MSG.tcvnClass);
    if (isNum(n.steel) && !tcvnSteelRow(n.steel)) add('steel', MSG.tcvnSteel);
    positive('gammaB1', n.gammaB1);
    if (n.boredPileReduction) positive('gammaCbPrime', n.gammaCbPrime);
  }

  // ── Geometry (engine: second block, only reached when every value is valid) ──
  if (Object.keys(fields).length === 0) geometry();

  // ── Reactions: the only engine error left after validateInput is "fewer than 2 piles in compression" ──
  if (!result.ok && Object.keys(fields).length === 0 && result.errors.length > 0) {
    const xs = n.piles.map((p) => p.x);
    const ys = n.piles.map((p) => p.y);
    const xg = xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
    const yg = ys.reduce((a, b) => a + b, 0) / Math.max(1, ys.length);
    const nActive = result.piles.filter((p) => p.R > 0).length;
    const m = t(`Chỉ ${nActive} cọc chịu nén: giảm mô men.`, `Only ${nActive} pile(s) in compression: reduce the moment.`);
    if (n.Mx !== 0 || Math.abs(yg) > 0.5) add('Mx', m);
    if (n.My !== 0 || Math.abs(xg) > 0.5) add('My', m);
    if (!fields.Mx && !fields.My) add('Nuls', m);
  }

  function geometry() {
    const list = n.piles;
    const custom = n.arrangement === 'CUSTOM';
    if (list.length < 2) add(custom ? 'piles' : 'arrangement', MSG.fewPiles);
    const bad = list.filter((p) => !(isNum(p.x) && isNum(p.y)));
    if (bad.length) {
      for (const p of bad) pileIssue(p.id, MSG.badXY);
      add('piles', t(`Nhập đủ tọa độ x, y của ${bad.map((p) => p.id).join(', ')}.`, `Enter x and y of ${bad.map((p) => p.id).join(', ')}.`));
      return;
    }
    const z = n.H - n.a / 2 - n.aBottom;
    if (!(z > 0)) add('H', t(`z = H − a/2 − a_{bottom} = ${mm(z)} mm ≤ 0: tăng H.`, `z = H − a/2 − a_{bottom} = ${mm(z)} mm ≤ 0: increase H.`));

    const { capX, capY } = capExtents(n);
    const tol = 0.5;
    const colOutX = -n.ac / 2 < capX[0] - tol || n.ac / 2 > capX[1] + tol;
    const colOutY = -n.bc / 2 < capY[0] - tol || n.bc / 2 > capY[1] + tol;
    if (colOutX || colOutY) columnOutside = true;
    const colMsg = t('Cột vượt ra ngoài đài.', 'The column sticks out of the cap.');
    if (colOutX) add(n.autoSize ? 'ac' : 'L', colMsg);
    if (colOutY) add(n.autoSize ? 'bc' : 'B', colMsg);

    const r = n.D / 2;
    const outX: string[] = [];
    const outY: string[] = [];
    for (const p of list) {
      const ox = p.x - r < capX[0] - tol || p.x + r > capX[1] + tol;
      const oy = p.y - r < capY[0] - tol || p.y + r > capY[1] + tol;
      if (ox) outX.push(p.id);
      if (oy) outY.push(p.id);
      if (ox || oy) pileIssue(p.id, MSG.outside);
    }
    const outMsg = (ids: string[]) => t(`Cọc ${ids.join(', ')} nằm ngoài đài.`, `Pile ${ids.join(', ')} is outside the cap.`);
    if (outX.length) add(n.autoSize ? 'edge' : 'L', outMsg(outX));
    if (outY.length) add(n.autoSize ? 'edge' : 'B', outMsg(outY));

    // Overlaps
    let overlapX = false;
    let overlapY = false;
    const pairs: string[] = [];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const dx = Math.abs(list[i].x - list[j].x);
        const dy = Math.abs(list[i].y - list[j].y);
        const hit = n.pileShape === 'CIRCULAR' ? Math.hypot(dx, dy) < n.D - 1e-6 : dx < n.D - 1e-6 && dy < n.D - 1e-6;
        if (!hit) continue;
        pairs.push(`${list[i].id}–${list[j].id}`);
        pileIssue(list[i].id, t(`Chồng lên ${list[j].id}.`, `Overlaps ${list[j].id}.`));
        pileIssue(list[j].id, t(`Chồng lên ${list[i].id}.`, `Overlaps ${list[i].id}.`));
        if (dx > 0.5) overlapX = true;
        if (dy > 0.5) overlapY = true;
      }
    }
    if (pairs.length) {
      if (custom) add('piles', t(`Cọc chồng lên nhau: ${pairs.join(', ')}.`, `Overlapping piles: ${pairs.join(', ')}.`));
      else {
        const m = t('Cọc chồng lên nhau: tăng khoảng cách hoặc giảm D.', 'Piles overlap: increase the spacing or reduce D.');
        if (overlapX || !USES_SY[n.arrangement]) add('sx', m);
        if (overlapY && USES_SY[n.arrangement]) add('sy', m);
        if (!overlapX && !overlapY) add('D', m);
      }
    }

    // Struts must leave the column sub-node outwards (l_i > 0)
    const inward: string[] = [];
    let inwardX = false;
    let inwardY = false;
    for (const p of list) {
      const sx = sgn(p.x);
      const sy = sgn(p.y);
      if (sx === 0 && sy === 0) continue;
      const dx = p.x - (sx * n.ac) / 4;
      const dy = p.y - (sy * n.bc) / 4;
      const inX = sx !== 0 && sx * dx < -0.5;
      const inY = sy !== 0 && sy * dy < -0.5;
      const tiny = Math.hypot(dx, dy) < 0.5;
      if (inX || inY || tiny) {
        inward.push(p.id);
        pileIssue(p.id, MSG.inward);
        if (inX || tiny) inwardX = true;
        if (inY) inwardY = true;
      }
    }
    if (inward.length) {
      if (custom) add('piles', t(`Cọc ${inward.join(', ')} nằm trong nút dưới cột: cần |x| > a_{c}/4 hoặc |y| > b_{c}/4.`, `Pile ${inward.join(', ')} lies within the column sub-node: need |x| > a_{c}/4 or |y| > b_{c}/4.`));
      else {
        const m = t('Cọc quá gần tâm cột (l ≤ 0): tăng khoảng cách hoặc giảm cột.', 'Piles too close to the column centre (l ≤ 0): increase the spacing or reduce the column.');
        if (inwardX || !USES_SY[n.arrangement]) add('sx', m);
        if (inwardY && USES_SY[n.arrangement]) add('sy', m);
      }
    }
  }

  const bySection = { materials: 0, piles: 0, cap: 0, loads: 0, nodes: 0, burst: 0 } as Record<SectionId, number>;
  let first: FieldKey | null = null;
  let count = 0;
  for (const k of FIELD_ORDER) {
    if (!fields[k]) continue;
    bySection[FIELD_SECTION[k]] += 1;
    count += 1;
    first ??= k;
  }
  return { fields, piles, badPiles, columnOutside, bySection, first, count };
}

// ─────────────────────────────────────────────────────────────────────────────
// Pile spacing rule (spec §9, TCVN 10304:2025 8.13)
// ─────────────────────────────────────────────────────────────────────────────

export interface SpacingRule {
  /** Required (TCVN) or recommended (other standards) minimum centre spacing, mm. */
  need: number;
  /** Smallest centre spacing of the current layout, mm (Infinity for < 2 piles). */
  actual: number;
  /** TCVN makes it a check (fail); other standards only warn. */
  mandatory: boolean;
  ok: boolean;
  rule: Txt;
  clause: string | null;
}

export function spacingRule(n: DesignInput): SpacingRule {
  const actual = minPileSpacing(n.piles.filter((p) => isNum(p.x) && isNum(p.y)));
  const D = isNum(n.D) ? n.D : NaN;
  if (n.standard === 'TCVN') {
    const bored = n.pileType === 'BORED';
    const need = bored ? D + 1000 : 3 * D;
    return {
      need,
      actual,
      mandatory: true,
      ok: !(actual < need - 1e-9),
      rule: bored ? t('s ≥ D + 1000 (hở thông thủy ≥ 1000 mm)', 's ≥ D + 1000 (clear gap ≥ 1000 mm)') : t('s ≥ 3D', 's ≥ 3D'),
      clause: 'TCVN 10304:2025 8.13',
    };
  }
  const need = 2.5 * D;
  return { need, actual, mandatory: false, ok: !(actual < need - 1e-9), rule: t('khuyến nghị s ≥ 2.5D', 'recommended s ≥ 2.5D'), clause: null };
}

// ─────────────────────────────────────────────────────────────────────────────
// Coordinate table helpers (CUSTOM layouts)
// ─────────────────────────────────────────────────────────────────────────────

export const MAX_PILES = 36;

const round = (v: number) => {
  const r = Math.round(v);
  return r === 0 ? 0 : r;
};

/** Next free id "Pn" (one more than the largest number used). */
export function nextPileId(piles: readonly PileXY[]): string {
  let max = 0;
  for (const p of piles) {
    const m = /^P(\d+)$/.exec(p.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  let k = Math.max(max, piles.length) + 1;
  const used = new Set(piles.map((p) => p.id));
  while (used.has(`P${k}`)) k += 1;
  return `P${k}`;
}

/**
 * A free spot for a new pile: one spacing `s` beside an existing pile (±x or ±y), at least `s` from every pile,
 * as close as possible to the column centre. Falls back to the right of the group.
 */
export function freePilePosition(piles: readonly PileXY[], s: number): { x: number; y: number } {
  const pts = piles.filter((p) => isNum(p.x) && isNum(p.y));
  const step = isNum(s) && s > 0 ? s : 1200;
  if (pts.length === 0) return { x: 0, y: 0 };
  let best: { x: number; y: number; d: number } | null = null;
  for (const p of pts) {
    for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]] as const) {
      const c = { x: round(p.x + dx), y: round(p.y + dy) };
      if (pts.some((q) => Math.hypot(q.x - c.x, q.y - c.y) < step - 1)) continue;
      const d = Math.hypot(c.x, c.y);
      if (!best || d < best.d - 1e-6) best = { ...c, d };
    }
  }
  if (best) return { x: best.x, y: best.y };
  const xMax = Math.max(...pts.map((p) => p.x));
  return { x: round(xMax + step), y: 0 };
}

/** Adds one pile at a free spot (see freePilePosition). */
export function addPile(piles: readonly PileXY[], s: number): PileXY[] {
  const pos = freePilePosition(piles, s);
  return [...piles, { id: nextPileId(piles), ...pos }];
}

/** Shifts the group so that its centroid sits under the column centre (coordinates rounded to 1 mm). */
export function centrePiles(piles: readonly PileXY[]): PileXY[] {
  const pts = piles.filter((p) => isNum(p.x) && isNum(p.y));
  if (pts.length === 0) return [...piles];
  const xg = pts.reduce((a, p) => a + p.x, 0) / pts.length;
  const yg = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  return piles.map((p) => ({ id: p.id, x: isNum(p.x) ? round(p.x - xg) : p.x, y: isNum(p.y) ? round(p.y - yg) : p.y }));
}

/** Renumbers P1…Pn by rows (y ascending, then x), like the generated layouts. */
export function renumberPiles(piles: readonly PileXY[]): PileXY[] {
  return numberPiles(piles.filter((p) => isNum(p.x) && isNum(p.y))).concat(
    piles.filter((p) => !(isNum(p.x) && isNum(p.y))).map((p, i, arr) => ({ ...p, id: `P${piles.length - arr.length + i + 1}` })),
  );
}

/** Group centroid, or null when it sits under the column centre (|x|, |y| ≤ 1 mm). */
export function eccentricCentroid(piles: readonly PileXY[]): { x: number; y: number } | null {
  const pts = piles.filter((p) => isNum(p.x) && isNum(p.y));
  if (pts.length === 0) return null;
  const x = pts.reduce((a, p) => a + p.x, 0) / pts.length;
  const y = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  return Math.abs(x) > 1 || Math.abs(y) > 1 ? { x, y } : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Standards
// ─────────────────────────────────────────────────────────────────────────────

export const STANDARD_TABS: { value: StandardId; label: string }[] = [
  { value: 'EC2', label: 'EC2' },
  { value: 'TCVN', label: 'TCVN 5574' },
  { value: 'AS3600', label: 'AS 3600' },
  { value: 'ACI318', label: 'ACI 318' },
];

/** Short label of a steel value: the option label of the standard when it has one ("B500", "CB500-V", "D500N"). */
export function steelShort(standard: StandardId, value: number): string {
  return STANDARDS[standard].steelOptions.find((o) => o.value === value)?.label ?? steelLabel(standard, value);
}

/** Short label of a concrete value: "C40/50", "B40", "f'c = 40 MPa". */
export const concreteShort = (standard: StandardId, value: number) => concreteLabel(standard, value);

export interface MaterialConversion {
  patch: Pick<DesignInput, 'standard' | 'concreteCap' | 'concretePile' | 'steel'>;
  changes: { what: 'cap' | 'pile' | 'steel'; from: string; to: string }[];
}

/** Moves the material values of `input` to another standard's notation (spec §4: B ≈ f_ck,cube; f'c ≈ f_ck). */
export function convertMaterials(input: DesignInput, to: StandardId): MaterialConversion {
  const from = input.standard;
  const cap = convertConcrete(input.concreteCap, from, to);
  const pile = convertConcrete(input.concretePile, from, to);
  const steel = convertSteel(input.steel, from, to);
  return {
    patch: { standard: to, concreteCap: cap, concretePile: pile, steel },
    changes: [
      { what: 'cap', from: concreteShort(from, input.concreteCap), to: concreteShort(to, cap) },
      { what: 'pile', from: concreteShort(from, input.concretePile), to: concreteShort(to, pile) },
      { what: 'steel', from: steelShort(from, input.steel), to: steelShort(to, steel) },
    ],
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Presets
// ─────────────────────────────────────────────────────────────────────────────

/** JSON of the normalised input without its name (NaN and null both print as null). */
const signature = (input: DesignInput) => {
  const { name: _name, ...rest } = normalizeInput(input);
  void _name;
  return JSON.stringify(rest);
};

// ─────────────────────────────────────────────────────────────────────────────
// Page-level helpers (validation panel, hints, presets)
// ─────────────────────────────────────────────────────────────────────────────

/** Number of blocking input errors, counted like the top bar: at least 1 while the result is not ok. */
export function blockingCount(result: DesignResult): number {
  return result.ok ? 0 : Math.max(1, result.errors.length);
}

/** Fields that carry an issue, in form order (the "fields to fix" of the validation panel). */
export function issueFields(issues: InputIssues): FieldKey[] {
  return FIELD_ORDER.filter((k) => !!issues.fields[k]);
}

export interface InputNotices {
  /** Engine warnings of level warn / error (they do not block the analysis). */
  warnings: Warning[];
  /** Engine notes (level info). */
  notes: Warning[];
}

/** Engine warnings split for the validation panel. An invalid input has none (the engine stops before them). */
export function inputNotices(result: DesignResult): InputNotices {
  const warnings: Warning[] = [];
  const notes: Warning[] = [];
  for (const w of result.warnings) (w.level === 'info' ? notes : warnings).push(w);
  return { warnings, notes };
}

/** Smallest strut angle over the piles in compression, degrees; null when there is none (invalid input). */
export function thetaMinDeg(result: DesignResult): number | null {
  let min = Infinity;
  for (const p of result.piles) if (p.active && isNum(p.theta) && p.theta < min) min = p.theta;
  return Number.isFinite(min) ? (min * 180) / Math.PI : null;
}

/** Centre-to-centre span of the pile group along x and y, mm (0 for no usable pile). */
export function pileSpans(piles: readonly Pick<PileXY, 'x' | 'y'>[]): { x: number; y: number } {
  const pts = piles.filter((p) => isNum(p.x) && isNum(p.y));
  if (pts.length === 0) return { x: 0, y: 0 };
  const b = pileBounds(pts);
  return { x: b.xMax - b.xMin, y: b.yMax - b.yMin };
}

/** Design self-weight of the cap, kN: 1.1 × 25 kN/m³ × L·B·H (the engine shares it between the piles); NaN when unknown. */
export function capSelfWeight(n: Pick<DesignInput, 'L' | 'B' | 'H'>): number {
  return isNum(n.L) && isNum(n.B) && isNum(n.H) ? 1.1 * 25 * n.L * n.B * n.H * 1e-9 : NaN;
}

/** Side of the square equivalent to a circular pile, D_eff = (√π / 2)·D (the engine's C-C-T node width). */
export const equivalentSquare = (D: number) => (Math.sqrt(Math.PI) / 2) * D;

/** Id of the first preset that describes the same design as `input` (name ignored), or null. */
export function matchingPreset(input: DesignInput, presets: readonly { id: string; input: DesignInput }[]): string | null {
  const sig = signature(input);
  for (const p of presets) if (signature(p.input) === sig) return p.id;
  return null;
}

/**
 * The design name to show next to results. While the design is still a preset, the preset's title in the page
 * language ("2-pile tool example (θ ≈ 54°)" in English), the same name the preset row shows. Once it no longer matches
 * that preset, the stored name gets "(đã sửa)" / "(modified)", so "Ví dụ tool 2 cọc" never sits next to a 4-pile cap.
 * Any other name is shown as typed. Display only; the stored name is kept.
 */
export function displayName(input: DesignInput, presets: readonly { id: string; input: DesignInput; title?: Txt }[], lang: Lang): string {
  const name = (input.name ?? '').trim();
  if (!name) return '';
  const named = presets.find((p) => p.input.name === name);
  if (!named) return name;
  if (matchingPreset(input, presets) === named.id) return named.title?.[lang] || name;
  return `${name} ${lang === 'en' ? '(modified)' : '(đã sửa)'}`;
}

/**
 * A clause reference on one line: 'EN 1992-1-1 8.2(2)' with no-break spaces, so a hint never ends a line on the
 * standard and starts the next one on the clause number. Display only.
 */
export const clauseRef = (clause: string): string => clause.replace(/ /g, '\u00a0');

// ─────────────────────────────────────────────────────────────────────────────
// Section readouts: engine checks first, the rules of standards.ts only while the input is invalid
// ─────────────────────────────────────────────────────────────────────────────

const STATUS_RANK: Record<CheckStatus, number> = { ok: 0, warn: 1, fail: 2 };

/** Engine check by id; null when the input is invalid (no checks) or the check does not apply. */
export function findCheck(result: DesignResult, id: string): Check | null {
  return result.checks.find((c) => c.id === id) ?? null;
}

/** The worst check whose id starts with `prefix` (fail > warn > ok, then the larger ratio); null when there is none. */
export function worstCheck(result: DesignResult, prefix: string): Check | null {
  let worst: Check | null = null;
  for (const c of result.checks) {
    if (!c.id.startsWith(prefix)) continue;
    if (!worst || STATUS_RANK[c.status] > STATUS_RANK[worst.status] || (c.status === worst.status && c.ratio > worst.ratio)) worst = c;
  }
  return worst;
}

export interface SpacingStatus {
  /** Required (TCVN) or recommended minimum centre spacing, mm. */
  need: number;
  /** Smallest centre spacing of the layout, mm. */
  actual: number;
  status: CheckStatus;
  rule: Txt;
  clause: string | null;
}

/**
 * Pile spacing line of group 2 (spec §9): the engine's 'pile.spacing' check when the input is valid (need = demand,
 * actual = capacity, its status and clause), else spacingRule() on the normalised input. null for < 2 usable piles.
 */
export function spacingStatus(result: DesignResult): SpacingStatus | null {
  const rule = spacingRule(result.input);
  const c = findCheck(result, 'pile.spacing');
  if (c) return { need: c.demand, actual: c.capacity, status: c.status, rule: rule.rule, clause: c.clause ?? rule.clause };
  if (!isNum(rule.actual) || !isNum(rule.need)) return null;
  return { need: rule.need, actual: rule.actual, status: rule.ok ? 'ok' : rule.mandatory ? 'fail' : 'warn', rule: rule.rule, clause: rule.clause };
}

export interface CoverStatus {
  /** Minimum cover, mm. */
  min: number;
  clause: string;
  status: CheckStatus;
  note: Txt | null;
}

/**
 * Minimum cover (spec §8.4): the engine's 'det.cover' check when available; while the input is invalid, the rule of
 * standards.ts for max(Φ bottom, Φ bursting), as the engine applies it. null when the diameters are unknown.
 */
export function coverStatus(result: DesignResult): CoverStatus | null {
  const c = findCheck(result, 'det.cover');
  if (c) return { min: c.demand, clause: c.clause ?? '', status: c.status, note: c.note ?? null };
  const n = result.input;
  const phi = Math.max(n.phiBottom, n.phiBurst);
  if (!isNum(phi) || phi <= 0) return null;
  const rules = detailingRules(n.standard, isNum(n.H) ? n.H : 0);
  const min = rules.coverMin(phi);
  return { min, clause: rules.coverClause, status: isNum(n.cover) && n.cover < min - 1e-9 ? 'fail' : 'ok', note: null };
}

export interface DetailRule {
  value: number;
  clause: string;
}

/** Minimum clear gap between bars of one row / layer for a bar diameter (standards.ts, spec §8.4); null for a bad Φ. */
export function clearGapRule(input: Pick<DesignInput, 'standard' | 'H'>, phi: number): DetailRule | null {
  if (!isNum(phi) || phi <= 0) return null;
  const r = detailingRules(input.standard, isNum(input.H) ? input.H : 0);
  return { value: r.clearMinH(phi), clause: r.clearClause };
}

/** Maximum horizontal pitch of the bursting bars of the standard (used while sMaxOverride is empty). */
export function burstPitchRule(input: Pick<DesignInput, 'standard' | 'H'>): DetailRule {
  const r = detailingRules(input.standard, isNum(input.H) ? input.H : 0);
  return { value: r.burstSMaxH, clause: r.burstSMaxHClause };
}

export interface ThetaStatus {
  /** Smallest strut angle, degrees. */
  deg: number;
  /** Worst 'geo.theta.*' check: warn below 30°, fail below 25°. */
  status: CheckStatus;
  note: Txt | null;
  pileId: string | null;
}

/** Smallest strut angle with the status of the engine's θ checks; null when the input is invalid. */
export function thetaStatus(result: DesignResult): ThetaStatus | null {
  const deg = thetaMinDeg(result);
  if (deg === null) return null;
  const c = worstCheck(result, 'geo.theta.');
  return { deg, status: c?.status ?? 'ok', note: c?.note ?? null, pileId: c?.pileId ?? null };
}

/** The engine's pile-capacity check ('pile.capacity'); null when R_d is empty or the input is invalid. */
export const capacityCheck = (result: DesignResult): Check | null => findCheck(result, 'pile.capacity');

/**
 * Terms of the automatic cap size of spec §3.1, e.g. "1900 + 400 + 2·150" for L = span + D + 2·edge.
 * The span term is left out when it is 0 (one pile row: B = D + 2·edge). Empty string for unknown values.
 */
export function autoDimExpr(span: number, D: number, edge: number): string {
  if (!isNum(span) || !isNum(D) || !isNum(edge)) return '';
  const parts: string[] = [];
  if (span > 0.5) parts.push(fmtInt(span));
  parts.push(fmtInt(D), `2·${fmtInt(edge)}`);
  return parts.join(' + ');
}

export interface QuickBars {
  layers: number;
  perLayer: number;
  phi: number;
  /** Needed by the forces (false = nominal bars of the standard). */
  required: boolean;
}

/** One-glance result of the engine for the input page: nothing here is computed, only picked from the result. */
export interface QuickResult {
  thetaMin: number | null;
  bottom: { n: number; phi: number; rows: number; fit: boolean };
  /** null = no bursting bars along this direction. */
  burstX: QuickBars | null;
  burstY: QuickBars | null;
  allOk: boolean;
  failCount: number;
  passed: number;
  total: number;
}

function quickBars(result: DesignResult, dir: 'X' | 'Y'): QuickBars | null {
  const b = result.burst[dir];
  if (!(b.layers > 0 && b.perLayer > 0)) return null;
  return { layers: b.layers, perLayer: b.perLayer, phi: b.phi, required: b.required };
}

/** Quick result of a valid design; null while the input has errors. */
export function quickResult(result: DesignResult): QuickResult | null {
  if (!result.ok) return null;
  const bx = result.bottom.X;
  return {
    thetaMin: thetaMinDeg(result),
    bottom: { n: bx.n, phi: bx.phi, rows: bx.rows.length, fit: bx.fit },
    burstX: quickBars(result, 'X'),
    burstY: quickBars(result, 'Y'),
    allOk: result.allOk,
    failCount: result.failCount,
    passed: result.checks.filter((c) => c.status !== 'fail').length,
    total: result.checks.length,
  };
}

/**
 * Pile-spacing advice for the input check (spec §9) that the engine gives only as a check: below 2.5D the EC2,
 * AS 3600 and ACI 318 modes get a 'warn' 'pile.spacing' check but no Warning, whereas the TCVN 10304 8.13 rule also
 * comes as the warning SPACING_TCVN10304 (already listed). null when the spacing passes, the input is invalid or
 * the engine warning exists.
 */
export function spacingAdvice(result: DesignResult): SpacingStatus | null {
  if (!result.ok) return null;
  const sp = spacingStatus(result);
  if (!sp || sp.status === 'ok') return null;
  if (result.warnings.some((w) => w.code === 'SPACING_TCVN10304')) return null;
  return sp;
}

/** Patch that leaves a CUSTOM layout for a generated one (the engine regenerates the coordinates anyway). */
export function arrangementPatch(input: DesignInput, normalised: DesignInput, to: DesignInput['arrangement']): Partial<DesignInput> {
  // CUSTOM starts from the coordinates on screen (the generated layout), copied so the table can edit them.
  if (to === 'CUSTOM') return { arrangement: 'CUSTOM', piles: normalised.piles.map((p) => ({ id: p.id, x: p.x, y: p.y })) };
  return { arrangement: to, piles: input.arrangement === 'CUSTOM' ? [] : input.piles };
}

export interface ArrangementSwitch {
  patch: Partial<DesignInput>;
  /** 'save' = keep the current input for "Hoàn tác"; 'keep' = leave the undo notice as it is; 'clear' = drop it. */
  undo: 'save' | 'keep' | 'clear';
}

/**
 * Picking another layout in group 2. Leaving CUSTOM saves the typed coordinates for "Hoàn tác"; moving between the
 * generated layouts keeps that undo (the arrow keys of the picker walk through them); coming back to CUSTOM while
 * the undo is pending restores the typed coordinates instead of copying the generated ones.
 */
export function arrangementSwitch(input: DesignInput, normalised: DesignInput, to: DesignInput['arrangement'], saved: DesignInput | null): ArrangementSwitch {
  if (input.arrangement === 'CUSTOM') return { patch: arrangementPatch(input, normalised, to), undo: 'save' };
  if (to === 'CUSTOM' && saved && saved.arrangement === 'CUSTOM') {
    return { patch: { arrangement: 'CUSTOM', piles: saved.piles.map((p) => ({ id: p.id, x: p.x, y: p.y })) }, undo: 'clear' };
  }
  return { patch: arrangementPatch(input, normalised, to), undo: 'keep' };
}
