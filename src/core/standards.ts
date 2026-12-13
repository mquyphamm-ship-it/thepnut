/**
 * Materials and detailing rules per design standard (spec §4 and §8.4).
 * Every strength is in MPa, every length in mm. Pure functions, no React.
 */
import type { DesignInput, MaterialRow, MaterialSet, StandardId, Txt } from './types';

// ═════════════════════════════════════════════════════════════════════════════
// Tables
// ═════════════════════════════════════════════════════════════════════════════

export interface TcvnConcrete {
  B: number;
  Rbn: number;
  Rbtn: number;
  Rb: number;
  Rbt: number;
  /** E_b, ×10³ MPa. */
  Eb: number;
}

/** TCVN 5574:2018 Tables 6, 7 and 10 (MPa). */
export const TCVN_CONCRETE: TcvnConcrete[] = [
  { B: 15, Rbn: 11.0, Rbtn: 1.1, Rb: 8.5, Rbt: 0.75, Eb: 24.0 },
  { B: 20, Rbn: 15.0, Rbtn: 1.35, Rb: 11.5, Rbt: 0.9, Eb: 27.5 },
  { B: 25, Rbn: 18.5, Rbtn: 1.55, Rb: 14.5, Rbt: 1.05, Eb: 30.0 },
  { B: 30, Rbn: 22.0, Rbtn: 1.75, Rb: 17.0, Rbt: 1.15, Eb: 32.5 },
  { B: 35, Rbn: 25.5, Rbtn: 1.95, Rb: 19.5, Rbt: 1.3, Eb: 34.5 },
  { B: 40, Rbn: 29.0, Rbtn: 2.1, Rb: 22.0, Rbt: 1.4, Eb: 36.0 },
  { B: 45, Rbn: 32.0, Rbtn: 2.25, Rb: 25.0, Rbt: 1.5, Eb: 37.0 },
  { B: 50, Rbn: 36.0, Rbtn: 2.45, Rb: 27.5, Rbt: 1.6, Eb: 38.0 },
  { B: 55, Rbn: 39.5, Rbtn: 2.6, Rb: 30.0, Rbt: 1.7, Eb: 39.0 },
  { B: 60, Rbn: 43.0, Rbtn: 2.75, Rb: 33.0, Rbt: 1.8, Eb: 39.5 },
];

export interface TcvnSteel {
  grade: number;
  name: string;
  Rsn: number;
  Rs: number;
  Rsw: number;
}

/** TCVN 5574:2018 Table 13 (MPa). */
export const TCVN_STEEL: TcvnSteel[] = [
  { grade: 300, name: 'CB300-V', Rsn: 300, Rs: 260, Rsw: 210 },
  { grade: 400, name: 'CB400-V', Rsn: 400, Rs: 350, Rsw: 280 },
  { grade: 500, name: 'CB500-V', Rsn: 500, Rs: 435, Rsw: 300 },
];

/** EN 1992-1-1 Table 3.1 strength classes: [f_ck, f_ck,cube]. */
export const EC2_CLASSES: [number, number][] = [
  [12, 15], [16, 20], [20, 25], [25, 30], [30, 37], [35, 45], [40, 50],
  [45, 55], [50, 60], [55, 67], [60, 75], [70, 85], [80, 95], [90, 105],
];

/** Usual AS 3600 grades f'_c (MPa). */
const AS_GRADES = [20, 25, 32, 40, 50, 65, 80, 100];

export const tcvnConcreteRow = (B: number): TcvnConcrete | undefined => TCVN_CONCRETE.find((r) => r.B === B);
export const tcvnSteelRow = (grade: number): TcvnSteel | undefined => TCVN_STEEL.find((r) => r.grade === grade);

const nearest = (list: readonly number[], v: number) =>
  list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a), list[0]);

/** Row for any value: the exact class, else the nearest one (validation reports the error). */
function tcvnConcreteAny(B: number): TcvnConcrete {
  const exact = tcvnConcreteRow(B);
  if (exact) return exact;
  const b = Number.isFinite(B) ? nearest(TCVN_CONCRETE.map((r) => r.B), B) : 40;
  return tcvnConcreteRow(b) ?? TCVN_CONCRETE[5];
}
function tcvnSteelAny(grade: number): TcvnSteel {
  const exact = tcvnSteelRow(grade);
  if (exact) return exact;
  const g = Number.isFinite(grade) ? nearest(TCVN_STEEL.map((r) => r.grade), grade) : 400;
  return tcvnSteelRow(g) ?? TCVN_STEEL[1];
}

// ═════════════════════════════════════════════════════════════════════════════
// Labels
// ═════════════════════════════════════════════════════════════════════════════

/** Plain-text number: up to `d` decimals, trailing zeros removed. */
const num = (v: number, d = 3) => {
  if (!Number.isFinite(v)) return '–';
  let s = v.toFixed(d);
  if (s.includes('.')) s = s.replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
};

export function concreteLabel(standard: StandardId, value: number): string {
  switch (standard) {
    case 'EC2': {
      const c = EC2_CLASSES.find(([fck]) => fck === value);
      return c ? `C${c[0]}/${c[1]}` : `fck = ${num(value, 1)} MPa`;
    }
    case 'TCVN':
      return `B${num(value, 1)}`;
    case 'AS3600':
    case 'ACI318':
    default:
      return `f'c = ${num(value, 1)} MPa`;
  }
}

export function steelLabel(standard: StandardId, value: number): string {
  switch (standard) {
    case 'EC2':
      return `B${num(value, 0)} · fyk = ${num(value, 1)} MPa`;
    case 'TCVN':
      return tcvnSteelRow(value)?.name ?? `Rs,n = ${num(value, 1)} MPa`;
    case 'AS3600':
      if (value === 500) return 'D500N';
      if (value === 250) return 'R250N';
      return `fsy = ${num(value, 1)} MPa`;
    case 'ACI318':
    default: {
      const grades: Record<number, number> = { 280: 40, 420: 60, 520: 75, 550: 80 };
      const g = grades[value];
      return g ? `Grade ${g} (fy = ${value} MPa)` : `fy = ${num(value, 1)} MPa`;
    }
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// Standard catalogue (form choices, symbols)
// ═════════════════════════════════════════════════════════════════════════════

export interface StandardInfo {
  id: StandardId;
  name: Txt;
  short: string;
  /** Symbol of the concrete input: 'f_{ck}' | 'B' | "f'_{c}". */
  concreteSymbol: string;
  concreteUnit: 'MPa' | '';
  concreteOptions: { value: number; label: string }[];
  pileConcreteOptions: { value: number; label: string }[];
  steelSymbol: string;
  steelOptions: { value: number; label: string }[];
  /** False for TCVN: the concrete class must come from the table. */
  allowCustomConcrete: boolean;
}

const opts = (standard: StandardId, values: number[], label: (s: StandardId, v: number) => string) =>
  values.map((value) => ({ value, label: label(standard, value) }));

const ACI_STEEL_LABEL = (_s: StandardId, v: number) =>
  ({ 280: 'Grade 40 (280)', 420: 'Grade 60 (420)', 520: 'Grade 75 (520)' } as Record<number, string>)[v] ?? `${v} MPa`;

export const STANDARDS: Record<StandardId, StandardInfo> = {
  EC2: {
    id: 'EC2',
    name: { vi: 'EN 1992-1-1:2004 (Eurocode 2)', en: 'EN 1992-1-1:2004 (Eurocode 2)' },
    short: 'EC2',
    concreteSymbol: 'f_{ck}',
    concreteUnit: 'MPa',
    concreteOptions: opts('EC2', [25, 30, 35, 40, 45, 50], concreteLabel),
    pileConcreteOptions: opts('EC2', [25, 30, 35, 40, 45, 50, 60], concreteLabel),
    steelSymbol: 'f_{yk}',
    steelOptions: opts('EC2', [400, 500], (_s, v) => `B${v}`),
    allowCustomConcrete: true,
  },
  TCVN: {
    id: 'TCVN',
    name: { vi: 'TCVN 5574:2018 · TCVN 10304:2025', en: 'TCVN 5574:2018 · TCVN 10304:2025' },
    short: 'TCVN',
    concreteSymbol: 'B',
    concreteUnit: '',
    // TCVN allows no custom value, so the whole table B15…B60 is offered.
    concreteOptions: opts('TCVN', TCVN_CONCRETE.map((r) => r.B), concreteLabel),
    pileConcreteOptions: opts('TCVN', TCVN_CONCRETE.map((r) => r.B), concreteLabel),
    steelSymbol: 'R_{s,n}',
    steelOptions: TCVN_STEEL.map((s) => ({ value: s.grade, label: s.name })),
    allowCustomConcrete: false,
  },
  AS3600: {
    id: 'AS3600',
    name: { vi: 'AS 3600-2009', en: 'AS 3600-2009' },
    short: 'AS 3600',
    concreteSymbol: "f'_{c}",
    concreteUnit: 'MPa',
    concreteOptions: opts('AS3600', [25, 32, 40, 50, 65], (_s, v) => `${v} MPa`),
    pileConcreteOptions: opts('AS3600', [25, 32, 40, 50, 65, 80], (_s, v) => `${v} MPa`),
    steelSymbol: 'f_{sy}',
    steelOptions: opts('AS3600', [400, 500], (_s, v) => (v === 500 ? 'D500N' : `${v} MPa`)),
    allowCustomConcrete: true,
  },
  ACI318: {
    id: 'ACI318',
    name: { vi: 'ACI 318-19', en: 'ACI 318-19' },
    short: 'ACI 318',
    concreteSymbol: "f'_{c}",
    concreteUnit: 'MPa',
    concreteOptions: opts('ACI318', [28, 35, 42, 50], (_s, v) => `${v} MPa`),
    pileConcreteOptions: opts('ACI318', [28, 35, 42, 50, 55], (_s, v) => `${v} MPa`),
    steelSymbol: 'f_{y}',
    steelOptions: opts('ACI318', [280, 420, 520], ACI_STEEL_LABEL),
    allowCustomConcrete: true,
  },
};

// ═════════════════════════════════════════════════════════════════════════════
// Conversions between standards (spec §4: B ≈ f_ck,cube ⇒ f_ck ≈ 0.8·B; f'_c ≈ f_ck)
// ═════════════════════════════════════════════════════════════════════════════

/**
 * Approximate concrete value in another standard's notation.
 * TCVN → nearest class B15…B60; EC2 → nearest EC2 class f_ck; AS → nearest usual grade; ACI → whole MPa.
 */
export function convertConcrete(value: number, from: StandardId, to: StandardId): number {
  if (from === to || !Number.isFinite(value)) return value;
  const cyl = from === 'TCVN' ? 0.8 * value : value;
  switch (to) {
    case 'TCVN':
      return nearest(TCVN_CONCRETE.map((r) => r.B), cyl / 0.8);
    case 'EC2':
      return nearest(EC2_CLASSES.map(([f]) => f), cyl);
    case 'AS3600':
      return nearest(AS_GRADES, cyl);
    case 'ACI318':
    default:
      return Math.round(cyl);
  }
}

/** Approximate steel value in another standard's notation: the nearest choice of the target standard. */
export function convertSteel(value: number, from: StandardId, to: StandardId): number {
  if (from === to || !Number.isFinite(value)) return value;
  return nearest(STANDARDS[to].steelOptions.map((o) => o.value), value);
}

// ═════════════════════════════════════════════════════════════════════════════
// Materials (spec §4)
// ═════════════════════════════════════════════════════════════════════════════

const pos = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);

/** AS 3600 7.2.3: β_s = 1/(1 + 0.66·cot²θ), limited to [0.3; 1]. θ in rad. */
export function asBetaS(theta: number): number {
  const s = Math.sin(theta);
  if (!(s > 0)) return 0.3;
  const cot = Math.cos(theta) / s;
  return Math.min(1, Math.max(0.3, 1 / (1 + 0.66 * cot * cot)));
}

/** ACI 318-19 Table 23.4.3: β_s = 0.75 with distributed reinforcement per 23.5, else 0.4. */
export const aciBetaS = (distributed: boolean) => (distributed ? 0.75 : 0.4);

type RowSpec = [key: string, symbol: string, vi: string, en: string, formula: string, substitution: string, value: number, unit: string, clause?: string];
const rows = (specs: RowSpec[]): MaterialRow[] =>
  specs.map(([key, symbol, vi, en, formula, substitution, value, unit, clause]) => ({
    key, symbol, label: { vi, en }, formula, substitution, value, unit, ...(clause ? { clause } : {}),
  }));

function ec2Materials(input: DesignInput): MaterialSet {
  const fck = pos(input.concreteCap);
  const fckp = pos(input.concretePile);
  const fyk = pos(input.steel);
  const f1cd = (0.85 * fck) / 1.5;
  const nu = 1 - fck / 250;
  const f2cd = nu * f1cd;
  const f1cdp = (0.85 * fckp) / 1.5;
  const nup = 1 - fckp / 250;
  const f2cdp = nup * f1cdp;
  const head = Math.min(f2cd, f2cdp);
  const strut = 0.6 * nu * f1cd;
  const fct = 0.36 * Math.sqrt(fck);
  const fyd = fyk / 1.15;
  const fydB = 0.8 * fyd;
  const capLabel = concreteLabel('EC2', fck);
  const pileLabel = concreteLabel('EC2', fckp);
  return {
    standard: 'EC2',
    capLabel,
    pileLabel,
    steelLabel: steelLabel('EC2', fyk),
    fcdCap: f1cd,
    fcdPile: f1cdp,
    fckCap: fck,
    fckPile: fckp,
    nuCap: nu,
    nuPile: nup,
    fct,
    fydTie: fyd,
    fydBurst: fydB,
    limits: { ccc: f2cd, cct: f2cd, pileHead: head, strut },
    rows: rows([
      ['fck', 'f_{ck}', 'Bê tông đài, cột · cường độ đặc trưng', 'Cap and column concrete · characteristic strength', capLabel, '', fck, 'MPa', 'EN 1992-1-1 3.1.2'],
      ['f1cd', 'f_{1cd}', 'Cường độ chịu nén tính toán', 'Design compressive strength', '0.85·f_{ck}/1.5', `0.85·${num(fck)}/1.5`, f1cd, 'MPa', 'EN 1992-1-1 3.1.6'],
      ['nu', "ν'", 'Hệ số giảm cường độ bê tông nứt', 'Strength reduction for cracked concrete', '1 − f_{ck}/250', `1 − ${num(fck)}/250`, nu, '', 'EN 1992-1-1 6.5.2 (6.57N)'],
      ['f2cd', 'f_{2cd}', 'Giới hạn ứng suất nút', 'Node stress limit', "ν'·f_{1cd}", `${num(nu)}·${num(f1cd)}`, f2cd, 'MPa', 'EN 1992-1-1 6.5.4(4)a'],
      ['fckp', 'f_{ck,p}', 'Bê tông cọc · cường độ đặc trưng', 'Pile concrete · characteristic strength', pileLabel, '', fckp, 'MPa', 'EN 1992-1-1 3.1.2'],
      ['f2cdp', 'f_{2cd,p}', 'Giới hạn ứng suất nút · bê tông cọc', 'Node stress limit · pile concrete', "(1 − f_{ck,p}/250)·0.85·f_{ck,p}/1.5", `${num(nup)}·${num(f1cdp)}`, f2cdp, 'MPa', 'EN 1992-1-1 6.5.4(4)a'],
      ['f2cdHead', 'f_{2cd,đầu cọc}', 'Giới hạn mặt đầu cọc', 'Pile-head face limit', 'min(f_{2cd}; f_{2cd,p})', `min(${num(f2cd)}; ${num(f2cdp)})`, head, 'MPa'],
      ['strut', 'σ_{Rd,max}', 'Giới hạn ứng suất thanh chống', 'Strut stress limit', "0.6·ν'·f_{1cd}", `0.6·${num(nu)}·${num(f1cd)}`, strut, 'MPa', 'EN 1992-1-1 6.5.2 (6.56)'],
      ['fct', "f'_{ct}", 'Cường độ chịu kéo (lực nứt T_b,cr)', 'Tensile strength (cracking force T_b,cr)', '0.36·√f_{ck}', `0.36·√${num(fck)}`, fct, 'MPa', 'AS 3600-2009 3.1.1.3'],
      ['fyk', 'f_{yk}', 'Cốt thép · cường độ đặc trưng', 'Reinforcement · characteristic strength', steelLabel('EC2', fyk), '', fyk, 'MPa'],
      ['fyd', 'f_{yd}', 'Cốt thép · cường độ tính toán', 'Reinforcement · design strength', 'f_{yk}/1.15', `${num(fyk)}/1.15`, fyd, 'MPa', 'EN 1992-1-1 3.2.7'],
      ['fydb', 'f_{yd,b}', 'Thép bursting · cường độ tính toán (φ_st = 0.8)', 'Bursting bars · design strength (φ_st = 0.8)', '0.8·f_{yd}', `0.8·${num(fyd)}`, fydB, 'MPa', 'AS 3600-2009 2.2.2'],
    ]),
  };
}

function tcvnMaterials(input: DesignInput): MaterialSet {
  const c = tcvnConcreteAny(input.concreteCap);
  const p = tcvnConcreteAny(input.concretePile);
  const s = tcvnSteelAny(input.steel);
  const g = pos(input.gammaB1) || 1;
  const fcd = g * c.Rb;
  const fcdp = g * p.Rb;
  const nu = 1 - c.Rbn / 250;
  const nup = 1 - p.Rbn / 250;
  const node = nu * fcd;
  const reduce = input.boredPileReduction && input.pileType === 'BORED';
  const gcb = reduce ? 0.85 * (pos(input.gammaCbPrime) || 1) : 1;
  const nodeP = nup * fcdp * gcb;
  const head = Math.min(node, nodeP);
  const strut = 0.6 * nu * fcd;
  const fct = g * c.Rbtn;
  const capLabel = `B${c.B}`;
  const pileLabel = `B${p.B}`;
  const pileRows: RowSpec[] = [
    ['Bp', 'B_{p}', 'Bê tông cọc · cấp độ bền', 'Pile concrete · strength class', pileLabel, '', p.B, '', 'TCVN 5574:2018 6.1.2'],
    ['Rbp', 'R_{b,p}', 'Bê tông cọc · cường độ chịu nén tính toán', 'Pile concrete · design compressive strength', 'Bảng 7', '', p.Rb, 'MPa', 'TCVN 5574:2018 Bảng 7'],
  ];
  if (reduce) {
    pileRows.push(['gcb', "γ_{cb}·γ'_{cb}", 'Hệ số điều kiện làm việc cọc khoan nhồi', 'Bored-pile working-condition factor', "0.85·γ'_{cb}", `0.85·${num(input.gammaCbPrime)}`, gcb, '', 'TCVN 10304:2025 7.1.5.3']);
  }
  pileRows.push([
    'head', 'R_{b,đầu cọc}', 'Giới hạn mặt đầu cọc', 'Pile-head face limit',
    reduce ? "min(ν'·γ_{b1}·R_{b}; ν'_{p}·γ_{b1}·R_{b,p}·γ_{cb}·γ'_{cb})" : "min(ν'·γ_{b1}·R_{b}; ν'_{p}·γ_{b1}·R_{b,p})",
    `min(${num(node)}; ${num(nodeP)})`, head, 'MPa',
  ]);
  return {
    standard: 'TCVN',
    capLabel,
    pileLabel,
    steelLabel: s.name,
    fcdCap: fcd,
    fcdPile: fcdp,
    fckCap: c.Rbn,
    fckPile: p.Rbn,
    nuCap: nu,
    nuPile: nup,
    fct,
    fydTie: s.Rs,
    fydBurst: s.Rsw,
    limits: { ccc: node, cct: node, pileHead: head, strut },
    rows: rows([
      ['B', 'B', 'Bê tông đài, cột · cấp độ bền', 'Cap and column concrete · strength class', capLabel, '', c.B, '', 'TCVN 5574:2018 6.1.2'],
      ['Rbn', 'R_{b,n}', 'Cường độ chịu nén tiêu chuẩn', 'Normative compressive strength', 'Bảng 6', '', c.Rbn, 'MPa', 'TCVN 5574:2018 Bảng 6'],
      ['Rbtn', 'R_{bt,n}', 'Cường độ chịu kéo tiêu chuẩn', 'Normative tensile strength', 'Bảng 6', '', c.Rbtn, 'MPa', 'TCVN 5574:2018 Bảng 6'],
      ['Rb', 'R_{b}', 'Cường độ chịu nén tính toán', 'Design compressive strength', 'Bảng 7', '', c.Rb, 'MPa', 'TCVN 5574:2018 Bảng 7'],
      ['Rbt', 'R_{bt}', 'Cường độ chịu kéo tính toán', 'Design tensile strength', 'Bảng 7', '', c.Rbt, 'MPa', 'TCVN 5574:2018 Bảng 7'],
      ['gb1', 'γ_{b1}', 'Hệ số điều kiện làm việc', 'Working-condition factor', 'γ_{b1}', '', g, '', 'TCVN 5574:2018 6.1.2.3'],
      ['fcd', 'γ_{b1}·R_{b}', 'Cường độ nén dùng trong mô hình giàn ảo', 'Compressive strength used by the STM', 'γ_{b1}·R_{b}', `${num(g)}·${num(c.Rb)}`, fcd, 'MPa'],
      ['nu', "ν'", 'Hệ số giảm cường độ bê tông nứt', 'Strength reduction for cracked concrete', '1 − R_{b,n}/250', `1 − ${num(c.Rbn)}/250`, nu, ''],
      ['node', 'R_{b,nút}', 'Giới hạn ứng suất nút', 'Node stress limit', "ν'·γ_{b1}·R_{b}", `${num(nu)}·${num(fcd)}`, node, 'MPa'],
      ...pileRows,
      ['strut', 'R_{b,chống}', 'Giới hạn ứng suất thanh chống', 'Strut stress limit', "0.6·ν'·γ_{b1}·R_{b}", `0.6·${num(nu)}·${num(fcd)}`, strut, 'MPa'],
      ['fct', 'f_{ct}', 'Cường độ chịu kéo (lực nứt T_b,cr)', 'Tensile strength (cracking force T_b,cr)', 'γ_{b1}·R_{bt,n}', `${num(g)}·${num(c.Rbtn)}`, fct, 'MPa'],
      ['Rs', 'R_{s}', `Cốt thép ${s.name} · cường độ chịu kéo tính toán`, `${s.name} bars · design tensile strength`, 'Bảng 13', '', s.Rs, 'MPa', 'TCVN 5574:2018 Bảng 13'],
      ['Rsw', 'R_{sw}', 'Cốt thép ngang (bursting) · cường độ tính toán', 'Transverse (bursting) bars · design strength', 'Bảng 13', '', s.Rsw, 'MPa', 'TCVN 5574:2018 Bảng 13'],
    ]),
  };
}

function asMaterials(input: DesignInput): MaterialSet {
  const fc = pos(input.concreteCap);
  const fcp = pos(input.concretePile);
  const fsy = pos(input.steel);
  const phiSt = 0.6;
  const phiTie = 0.8;
  const ccc = phiSt * 1.0 * 0.9 * fc;
  const cct = phiSt * 0.8 * 0.9 * fc;
  const head = phiSt * 0.8 * 0.9 * Math.min(fc, fcp);
  const strut = phiSt * 0.9 * fc;
  const fct = 0.36 * Math.sqrt(fc);
  const capLabel = concreteLabel('AS3600', fc);
  const pileLabel = concreteLabel('AS3600', fcp);
  return {
    standard: 'AS3600',
    capLabel,
    pileLabel,
    steelLabel: steelLabel('AS3600', fsy),
    fcdCap: 0.9 * fc,
    fcdPile: 0.9 * fcp,
    fckCap: fc,
    fckPile: fcp,
    nuCap: 1,
    nuPile: 1,
    fct,
    fydTie: phiTie * fsy,
    fydBurst: phiTie * fsy,
    limits: { ccc, cct, pileHead: head, strut },
    rows: rows([
      ['fc', "f'_{c}", 'Bê tông đài, cột · cường độ đặc trưng', 'Cap and column concrete · characteristic strength', capLabel, '', fc, 'MPa', 'AS 3600-2009 3.1.1'],
      ['fcd', "0.9·f'_{c}", 'Cường độ nén hữu hiệu', 'Effective compressive strength', "0.9·f'_{c}", `0.9·${num(fc)}`, 0.9 * fc, 'MPa', 'AS 3600-2009 7.2.3'],
      ['phist', 'φ_{st}', 'Hệ số giảm độ bền · thanh chống, nút', 'Capacity reduction factor · struts and nodes', '0.6', '', phiSt, '', 'AS 3600-2009 2.2.2'],
      ['ccc', 'φ_{st}·β_{n}·0.9f\'_{c}', 'Giới hạn nút C-C-C (β_n = 1.0)', 'C-C-C node limit (β_n = 1.0)', "φ_{st}·β_{n}·0.9·f'_{c}", `0.6·1.0·0.9·${num(fc)}`, ccc, 'MPa', 'AS 3600-2009 7.4.2'],
      ['cct', 'φ_{st}·β_{n}·0.9f\'_{c}', 'Giới hạn nút C-C-T (β_n = 0.8)', 'C-C-T node limit (β_n = 0.8)', "φ_{st}·β_{n}·0.9·f'_{c}", `0.6·0.8·0.9·${num(fc)}`, cct, 'MPa', 'AS 3600-2009 7.4.2'],
      ['fcp', "f'_{c,p}", 'Bê tông cọc · cường độ đặc trưng', 'Pile concrete · characteristic strength', pileLabel, '', fcp, 'MPa'],
      ['head', 'σ_{lim,đầu cọc}', 'Giới hạn mặt đầu cọc (β_n = 0.8)', 'Pile-head face limit (β_n = 0.8)', "φ_{st}·0.8·0.9·min(f'_{c}; f'_{c,p})", `0.6·0.8·0.9·${num(Math.min(fc, fcp))}`, head, 'MPa', 'AS 3600-2009 7.4.2'],
      ['strut', "φ_{st}·0.9f'_{c}", 'Giới hạn thanh chống (nhân thêm β_s)', 'Strut limit (times β_s)', "φ_{st}·β_{s}·0.9·f'_{c}, β_{s} = 1/(1 + 0.66·cot²θ) ∈ [0.3; 1]", `0.6·β_{s}·0.9·${num(fc)}`, strut, 'MPa', 'AS 3600-2009 7.2.2–7.2.3'],
      ['fct', "f'_{ct}", 'Cường độ chịu kéo (lực nứt T_b,cr)', 'Tensile strength (cracking force T_b,cr)', "0.36·√f'_{c}", `0.36·√${num(fc)}`, fct, 'MPa', 'AS 3600-2009 3.1.1.3'],
      ['fsy', 'f_{sy}', 'Cốt thép · giới hạn chảy', 'Reinforcement · yield strength', steelLabel('AS3600', fsy), '', fsy, 'MPa', 'AS 3600-2009 3.2.1'],
      ['fyd', 'φ·f_{sy}', 'Thép giằng, thép bursting (φ = 0.8)', 'Ties and bursting bars (φ = 0.8)', '0.8·f_{sy}', `0.8·${num(fsy)}`, phiTie * fsy, 'MPa', 'AS 3600-2009 2.2.2'],
    ]),
  };
}

function aciMaterials(input: DesignInput): MaterialSet {
  const fc = pos(input.concreteCap);
  const fcp = pos(input.concretePile);
  const fy = pos(input.steel);
  const phi = 0.75;
  const ccc = phi * 0.85 * 1.0 * fc;
  const cct = phi * 0.85 * 0.8 * fc;
  const head = phi * 0.85 * 0.8 * Math.min(fc, fcp);
  const strut = phi * 0.85 * fc;
  const fct = 0.36 * Math.sqrt(fc);
  const capLabel = concreteLabel('ACI318', fc);
  const pileLabel = concreteLabel('ACI318', fcp);
  return {
    standard: 'ACI318',
    capLabel,
    pileLabel,
    steelLabel: steelLabel('ACI318', fy),
    fcdCap: 0.85 * fc,
    fcdPile: 0.85 * fcp,
    fckCap: fc,
    fckPile: fcp,
    nuCap: 1,
    nuPile: 1,
    fct,
    fydTie: phi * fy,
    fydBurst: phi * fy,
    limits: { ccc, cct, pileHead: head, strut },
    rows: rows([
      ['fc', "f'_{c}", 'Bê tông đài, cột · cường độ đặc trưng', 'Cap and column concrete · specified strength', capLabel, '', fc, 'MPa', 'ACI 318-19 19.2.1'],
      ['phi', 'φ', 'Hệ số giảm độ bền (giàn ảo)', 'Strength reduction factor (STM)', '0.75', '', phi, '', 'ACI 318-19 21.2.1'],
      ['ccc', "φ·0.85·β_{n}·f'_{c}", 'Giới hạn nút C-C-C (β_n = 1.0)', 'C-C-C node limit (β_n = 1.0)', "φ·0.85·β_{n}·f'_{c}", `0.75·0.85·1.0·${num(fc)}`, ccc, 'MPa', 'ACI 318-19 23.9.2'],
      ['cct', "φ·0.85·β_{n}·f'_{c}", 'Giới hạn nút C-C-T (β_n = 0.8)', 'C-C-T node limit (β_n = 0.8)', "φ·0.85·β_{n}·f'_{c}", `0.75·0.85·0.8·${num(fc)}`, cct, 'MPa', 'ACI 318-19 23.9.2'],
      ['fcp', "f'_{c,p}", 'Bê tông cọc · cường độ đặc trưng', 'Pile concrete · specified strength', pileLabel, '', fcp, 'MPa'],
      ['head', 'σ_{lim,đầu cọc}', 'Giới hạn mặt đầu cọc (β_n = 0.8)', 'Pile-head face limit (β_n = 0.8)', "φ·0.85·0.8·min(f'_{c}; f'_{c,p})", `0.75·0.85·0.8·${num(Math.min(fc, fcp))}`, head, 'MPa', 'ACI 318-19 23.9.2'],
      ['strut', "φ·0.85·f'_{c}", 'Giới hạn thanh chống (nhân thêm β_s)', 'Strut limit (times β_s)', "φ·0.85·β_{s}·f'_{c}, β_{s} = 0.75 (có thép 23.5) | 0.4", `0.75·0.85·β_{s}·${num(fc)}`, strut, 'MPa', 'ACI 318-19 23.4.3'],
      ['fct', 'f_{ct}', 'Cường độ chịu kéo (lực nứt T_b,cr, mượn AS 3600)', 'Tensile strength (cracking force T_b,cr, from AS 3600)', "0.36·√f'_{c}", `0.36·√${num(fc)}`, fct, 'MPa', 'AS 3600-2009 3.1.1.3'],
      ['fy', 'f_{y}', 'Cốt thép · giới hạn chảy', 'Reinforcement · yield strength', steelLabel('ACI318', fy), '', fy, 'MPa', 'ACI 318-19 20.2.2'],
      ['fyd', 'φ·f_{y}', 'Thép giằng, thép bursting', 'Ties and bursting bars', '0.75·f_{y}', `0.75·${num(fy)}`, phi * fy, 'MPa', 'ACI 318-19 23.7.2'],
    ]),
  };
}

/** Material values of the selected standard (spec §4). Never throws; invalid values give zeros or the nearest table row. */
export function resolveMaterials(input: DesignInput): MaterialSet {
  switch (input.standard) {
    case 'TCVN':
      return tcvnMaterials(input);
    case 'AS3600':
      return asMaterials(input);
    case 'ACI318':
      return aciMaterials(input);
    case 'EC2':
    default:
      return ec2Materials(input);
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// Detailing rules (spec §8.4)
// ═════════════════════════════════════════════════════════════════════════════

export interface DetailingRules {
  standard: StandardId;
  /** Minimum ratio of one bursting layer A_layer/(W·s_v); θmin = smallest strut angle (rad). */
  burstRhoMin(thetaMin: number): number;
  burstRhoClause: string | null;
  /** Bursting bars are always provided (TCVN H ≥ 700, ACI) even when T ≤ 0.5·T_b,cr. */
  burstNominal: boolean;
  /** ACI: bursting is always required (23.5.1). */
  burstAlwaysRequired: boolean;
  burstSMaxH: number;
  burstSMaxHClause: string;
  burstSMaxV: number;
  /** Minimum clear gap between bars in one layer / row, mm. */
  clearMinH(phi: number): number;
  /** Minimum clear gap between layers, mm. */
  clearMinV(phi: number): number;
  clearClause: string;
  /** Minimum area of bottom tie steel, mm²; b = width, d = effective depth, h = cap depth. */
  bottomAmin(b: number, d: number, h: number, concrete: number, steel: number): number;
  bottomAminFormula: string;
  bottomAminClause: string;
  bottomSMax: number;
  bottomSMaxClause: string;
  coverMin(phi: number): number;
  /** ACI: warn when the cover is below this value (cast against soil). */
  coverWarn: number | null;
  coverClause: string;
}

/** EN 1992-1-1 Table 3.1: f_ctm. */
export const ec2Fctm = (fck: number) =>
  fck <= 50 ? 0.3 * Math.pow(Math.max(fck, 0), 2 / 3) : 2.12 * Math.log(1 + (fck + 8) / 10);

export function detailingRules(standard: StandardId, H: number): DetailingRules {
  switch (standard) {
    case 'TCVN': {
      const thick = H >= 700;
      return {
        standard,
        burstRhoMin: () => (thick ? 0.0005 : 0),
        burstRhoClause: thick ? 'TCVN 5574:2018 10.4.14' : null,
        burstNominal: thick,
        burstAlwaysRequired: false,
        burstSMaxH: 400,
        burstSMaxHClause: 'TCVN 5574:2018 10.3.3.3',
        burstSMaxV: Math.min(1000, H / 3),
        clearMinH: (phi) => (thick ? Math.max(phi, 25, 2.5 * phi) : Math.max(phi, 25)),
        clearMinV: (phi) => Math.max(phi, 50),
        clearClause: 'TCVN 5574:2018 10.3.2',
        bottomAmin: (b, d) => 0.001 * b * d,
        bottomAminFormula: 'μ_{min}·b·h_{0}, μ_{min} = 0.1 %',
        bottomAminClause: 'TCVN 5574:2018 10.3.3.1',
        bottomSMax: 400,
        bottomSMaxClause: 'TCVN 5574:2018 10.3.3.3',
        coverMin: (phi) => Math.max(40, phi),
        coverWarn: null,
        coverClause: 'TCVN 5574:2018 10.3.1 (Bảng 19)',
      };
    }
    case 'AS3600':
      return {
        standard,
        burstRhoMin: () => 0,
        burstRhoClause: null,
        burstNominal: false,
        burstAlwaysRequired: false,
        burstSMaxH: 300,
        burstSMaxHClause: 'AS 3600-2009 7.2.4',
        burstSMaxV: 300,
        clearMinH: (phi) => Math.max(phi, 25),
        clearMinV: (phi) => Math.max(phi, 25),
        clearClause: 'AS 3600-2009 8.1.9',
        bottomAmin: (b, d, h, fc, fsy) => (d > 0 && fsy > 0 ? 0.2 * (h / d) ** 2 * ((0.6 * Math.sqrt(Math.max(fc, 0))) / fsy) * b * d : 0),
        bottomAminFormula: "0.20·(D/d)²·(0.6·√f'_{c}/f_{sy})·b·d",
        bottomAminClause: 'AS 3600-2009 8.1.6.1',
        bottomSMax: 300,
        bottomSMaxClause: 'AS 3600-2009 9.4.1',
        coverMin: (phi) => phi,
        coverWarn: null,
        coverClause: 'AS 3600-2009 4.10.3',
      };
    case 'ACI318':
      return {
        standard,
        burstRhoMin: (thetaMin) => {
          const s = Math.sin(thetaMin);
          return s > 0 ? 0.0025 / (s * s) : 0.0025;
        },
        burstRhoClause: 'ACI 318-19 23.5.3',
        burstNominal: true,
        burstAlwaysRequired: true,
        burstSMaxH: 300,
        burstSMaxHClause: 'ACI 318-19 23.5.2',
        burstSMaxV: 300,
        clearMinH: (phi) => Math.max(phi, 25),
        clearMinV: (phi) => Math.max(phi, 25),
        clearClause: 'ACI 318-19 25.2.1',
        bottomAmin: (b, _d, h) => 0.0018 * b * h,
        bottomAminFormula: '0.0018·b·h',
        bottomAminClause: 'ACI 318-19 8.6.1.1',
        bottomSMax: Math.min(2 * H, 450),
        bottomSMaxClause: 'ACI 318-19 8.7.2.2',
        coverMin: (phi) => phi,
        coverWarn: 75,
        coverClause: 'ACI 318-19 20.5.1.3.1',
      };
    case 'EC2':
    default:
      return {
        standard: 'EC2',
        burstRhoMin: () => 0,
        burstRhoClause: null,
        burstNominal: false,
        burstAlwaysRequired: false,
        burstSMaxH: 300,
        burstSMaxHClause: 'EN 1992-1-1 9.7(2)',
        burstSMaxV: 300,
        clearMinH: (phi) => Math.max(phi, 20, 25),
        clearMinV: (phi) => Math.max(phi, 20, 25),
        clearClause: 'EN 1992-1-1 8.2(2)',
        bottomAmin: (b, d, _h, fck, fyk) => (fyk > 0 ? Math.max((0.26 * ec2Fctm(fck)) / fyk, 0.0013) * b * d : 0.0013 * b * d),
        bottomAminFormula: '0.26·f_{ctm}/f_{yk}·b·d ≥ 0.0013·b·d',
        bottomAminClause: 'EN 1992-1-1 9.2.1.1',
        bottomSMax: Math.min(3 * H, 400),
        bottomSMaxClause: 'EN 1992-1-1 9.3.1.1',
        coverMin: (phi) => phi,
        coverWarn: null,
        coverClause: 'EN 1992-1-1 4.4.1.2',
      };
  }
}
