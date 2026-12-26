/**
 * Calculation core: N-pile cap, strut-and-tie model and bursting reinforcement (spec §3–§10).
 * For a 2-pile cap in EC2 with square piles it reproduces the reference tool (src/core/reference/dai2cocReference.ts).
 *
 * Pure functions, no React. calculate() normalises its input and never throws: invalid input gives
 * result.ok = false with result.errors, and every number of the result stays finite
 * (only Check.ratio may be Infinity, when a capacity is 0).
 */
import { REFERENCE_INPUT } from './defaults';
import { capExtents, generatePiles, minPileSpacing, USES_SY } from './piles';
import { aciBetaS, asBetaS, detailingRules, resolveMaterials, tcvnConcreteRow, tcvnSteelRow, type DetailingRules } from './standards';
import type {
  BarRow,
  BottomDirection,
  BurstComponent,
  BurstLayout,
  BurstZone,
  CctOption,
  Check,
  CheckGroup,
  CheckStatus,
  DesignInput,
  DesignResult,
  MaterialSet,
  PileResult,
  PileXY,
  StandardId,
  StressCheck,
  Txt,
  Warning,
} from './types';

// ═════════════════════════════════════════════════════════════════════════════
// Small helpers (same rounding helpers as the reference tool)
// ═════════════════════════════════════════════════════════════════════════════

/** Side tolerance for "x ≥ 0" / "x ≤ 0" groupings, mm (spec §5.4). */
const EPS = 1;
const STEEL_DENSITY = 7850; // kg/m³
const ceilE = (x: number) => Math.ceil(x - 1e-9);
const floorE = (x: number) => Math.floor(x + 1e-9);
const aPhi = (d: number) => (Math.PI * d * d) / 4;
const spread = (a: number, b: number, n: number): number[] => {
  if (n <= 0) return [];
  if (n === 1) return [(a + b) / 2];
  const o: number[] = [];
  for (let i = 0; i < n; i++) o.push(a + (i * (b - a)) / (n - 1));
  return o;
};
/** Division that returns `fallback` instead of ±Infinity/NaN. */
const div = (a: number, b: number, fallback = 0) => (Number.isFinite(b) && b !== 0 ? a / b : fallback);
const fin = (v: number) => (Number.isFinite(v) ? v : 0);
/** Sign with a 0.5 mm dead band, so that sign(0) = 0 (spec §5.2). */
const sgn = (v: number) => (v > 0.5 ? 1 : v < -0.5 ? -1 : 0);
const deg = (rad: number) => (rad * 180) / Math.PI;
const ok = (sigma: number, limit: number) => sigma <= limit * (1 + 1e-12);
const txt = (vi: string, en: string): Txt => ({ vi, en });
const f1 = (v: number, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '–');

function stress(A: number, F: number, limit: number): StressCheck {
  const sigma = div(F * 1e3, A);
  return { A, F, sigma, limit, ratio: div(sigma, limit), ok: ok(sigma, limit) };
}
const zeroStress = (): StressCheck => ({ A: 0, F: 0, sigma: 0, limit: 0, ratio: 0, ok: true });
const zeroBurst = (): BurstComponent => ({
  T: 0, Tsls: 0, bef: 0, aLoad: 0, bSpread: 0, Tcr: 0, half: 0, required: false, Auls: 0, Asls: 0, A: 0, Ah: 0,
});

// ═════════════════════════════════════════════════════════════════════════════
// Normalisation and validation (spec §3)
// ═════════════════════════════════════════════════════════════════════════════

/**
 * The input actually used by the engine: missing fields are taken from REFERENCE_INPUT, piles are regenerated
 * from (arrangement, sx, sy) unless CUSTOM, and L/B are recomputed when autoSize. Nothing is clamped.
 */
export function normalizeInput(input: DesignInput): DesignInput {
  const out = { ...REFERENCE_INPUT } as DesignInput;
  const src = (input ?? {}) as unknown as Record<string, unknown>;
  const dst = out as unknown as Record<string, unknown>;
  for (const key of Object.keys(REFERENCE_INPUT)) {
    if (src[key] !== undefined) dst[key] = src[key];
  }
  out.schema = 2;

  if (out.arrangement !== 'CUSTOM') {
    out.piles = generatePiles(out.arrangement, out.sx, out.sy);
  } else {
    const list = Array.isArray(out.piles) ? out.piles : [];
    const ids = new Set<string>();
    let renumber = false;
    for (const p of list) {
      if (!p || typeof p.id !== 'string' || p.id === '' || ids.has(p.id)) renumber = true;
      else ids.add(p.id);
    }
    out.piles = list.map((p, i): PileXY => ({
      id: renumber ? `P${i + 1}` : p.id,
      x: Number(p?.x),
      y: Number(p?.y),
    }));
  }

  if (out.autoSize) {
    const e = capExtents(out);
    out.L = e.L;
    out.B = e.B;
  }
  return out;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Input errors that can be found without solving the STM (spec §3.2). Expects a normalised input. */
export function validateInput(input: DesignInput): Txt[] {
  const errors: Txt[] = [];
  const oneOf = (v: unknown, list: readonly string[], vi: string, en: string) => {
    if (!list.includes(v as string)) errors.push(txt(`${vi} không hợp lệ: ${String(v)}.`, `Invalid ${en}: ${String(v)}.`));
  };
  oneOf(input.standard, ['EC2', 'TCVN', 'AS3600', 'ACI318'], 'Tiêu chuẩn', 'standard');
  oneOf(input.arrangement, ['P2', 'P3', 'P4', 'P5', 'P6', 'P8', 'P9', 'CUSTOM'], 'Bố trí cọc', 'pile arrangement');
  oneOf(input.pileShape, ['SQUARE', 'CIRCULAR'], 'Hình dạng cọc', 'pile shape');
  oneOf(input.pileType, ['PRECAST', 'PHC', 'BORED'], 'Loại cọc', 'pile type');
  if (errors.length) return errors;
  const positive = (v: unknown, vi: string, en: string) => {
    if (!(isNum(v) && v > 0)) errors.push(txt(`${vi} phải là số dương.`, `${en} must be a positive number.`));
  };
  const s = input.standard;
  const cSym = s === 'EC2' ? 'f_ck' : "f'_c";
  if (s === 'TCVN') {
    positive(input.concreteCap, 'Cấp bê tông đài B', 'Cap concrete class B');
    positive(input.concretePile, 'Cấp bê tông cọc B', 'Pile concrete class B');
  } else {
    positive(input.concreteCap, `${cSym} của đài`, `Cap ${cSym}`);
    positive(input.concretePile, `${cSym} của cọc`, `Pile ${cSym}`);
  }
  const ySym = s === 'TCVN' ? 'R_s,n' : s === 'EC2' ? 'f_yk' : s === 'AS3600' ? 'f_sy' : 'f_y';
  positive(input.steel, `Cường độ thép ${ySym}`, `Steel strength ${ySym}`);
  positive(input.D, 'D (cạnh / đường kính cọc)', 'D (pile side / diameter)');
  if (input.arrangement !== 'CUSTOM') positive(input.sx, 's_x (khoảng cách cọc)', 's_x (pile spacing)');
  if (USES_SY[input.arrangement]) positive(input.sy, 's_y (khoảng cách cọc)', 's_y (pile spacing)');
  positive(input.ac, 'a_c (cột)', 'a_c (column)');
  positive(input.bc, 'b_c (cột)', 'b_c (column)');
  positive(input.L, 'L (chiều dài đài)', 'L (cap length)');
  positive(input.B, 'B (bề rộng đài)', 'B (cap width)');
  positive(input.H, 'H (chiều cao đài)', 'H (cap depth)');
  positive(input.Nuls, 'N_ULS', 'N_ULS');
  positive(input.aBottom, 'a_bottom', 'a_bottom');
  positive(input.a, 'a (mặt lưng nút C-C-C)', 'a (back face of the C-C-C node)');
  positive(input.cover, 'Lớp bảo vệ', 'Cover');
  positive(input.phiBottom, 'φ thép đáy', 'Bottom bar φ');
  positive(input.clearBottom, 'Khoảng hở thép đáy', 'Bottom bar clear gap');
  positive(input.rowPitch, 't (khoảng cách hàng thép đáy)', 't (bottom row pitch)');
  positive(input.phiBurst, 'φ thép bursting', 'Bursting bar φ');
  positive(input.clearBurst, 'Khoảng hở thép bursting', 'Bursting bar clear gap');
  positive(input.sigmaS, 'σ_s', 'σ_s');
  if (!(isNum(input.Nsls) && input.Nsls >= 0)) errors.push(txt('N_SLS phải là số không âm.', 'N_SLS must be zero or positive.'));
  if (!isNum(input.Mx)) errors.push(txt('M_x phải là một số.', 'M_x must be a number.'));
  if (!isNum(input.My)) errors.push(txt('M_y phải là một số.', 'M_y must be a number.'));
  if (input.autoSize && !(isNum(input.edge) && input.edge >= 0)) {
    errors.push(txt('Khoảng cách mép cọc – mép đài phải ≥ 0.', 'Pile-to-edge distance must be ≥ 0.'));
  }
  if (input.pileCapacity !== null && !(isNum(input.pileCapacity) && input.pileCapacity > 0)) {
    errors.push(txt('Sức chịu tải cọc R_d phải là số dương hoặc để trống.', 'Pile capacity R_d must be positive or empty.'));
  }
  if (input.sMaxOverride !== null && !(isNum(input.sMaxOverride) && input.sMaxOverride > 0)) {
    errors.push(txt('Bước ngang tối đa thép bursting phải là số dương hoặc để trống.', 'Maximum bursting bar pitch must be positive or empty.'));
  }
  if (input.standard === 'TCVN') {
    if (isNum(input.concreteCap) && !tcvnConcreteRow(input.concreteCap)) {
      errors.push(txt(`Cấp bê tông đài B${input.concreteCap} không có trong bảng TCVN 5574:2018 (B15…B60).`, `Cap concrete class B${input.concreteCap} is not in the TCVN 5574:2018 table (B15…B60).`));
    }
    if (isNum(input.concretePile) && !tcvnConcreteRow(input.concretePile)) {
      errors.push(txt(`Cấp bê tông cọc B${input.concretePile} không có trong bảng TCVN 5574:2018 (B15…B60).`, `Pile concrete class B${input.concretePile} is not in the TCVN 5574:2018 table (B15…B60).`));
    }
    if (isNum(input.steel) && !tcvnSteelRow(input.steel)) {
      errors.push(txt('Thép TCVN phải là CB300-V, CB400-V hoặc CB500-V (300 | 400 | 500).', 'TCVN steel must be CB300-V, CB400-V or CB500-V (300 | 400 | 500).'));
    }
    positive(input.gammaB1, 'γ_b1', 'γ_b1');
    if (input.boredPileReduction) positive(input.gammaCbPrime, "γ'_cb", "γ'_cb");
  }
  if (errors.length) return errors;

  // Geometry
  const piles = input.piles;
  if (piles.length < 2) errors.push(txt('Cần ít nhất 2 cọc.', 'At least 2 piles are needed.'));
  const badXY = piles.filter((p) => !(isNum(p.x) && isNum(p.y)));
  if (badXY.length) {
    errors.push(txt(`Tọa độ cọc không hợp lệ: ${badXY.map((p) => p.id).join(', ')}.`, `Invalid pile coordinates: ${badXY.map((p) => p.id).join(', ')}.`));
    return errors;
  }
  const z = input.H - input.a / 2 - input.aBottom;
  if (!(z > 0)) {
    errors.push(txt('z = H − a/2 − a_bottom phải lớn hơn 0: tăng H hoặc giảm a, a_bottom.', 'z = H − a/2 − a_bottom must be greater than 0: increase H or reduce a, a_bottom.'));
  }
  const { capX, capY } = capExtents(input);
  const tol = 0.5;
  if (-input.ac / 2 < capX[0] - tol || input.ac / 2 > capX[1] + tol || -input.bc / 2 < capY[0] - tol || input.bc / 2 > capY[1] + tol) {
    errors.push(txt('Cột phải nằm trong đài: tăng L, B hoặc dời cọc.', 'The column must lie inside the cap: increase L, B or move the piles.'));
  }
  const r = input.D / 2;
  const outside = piles.filter((p) => p.x - r < capX[0] - tol || p.x + r > capX[1] + tol || p.y - r < capY[0] - tol || p.y + r > capY[1] + tol);
  if (outside.length) {
    const ids = outside.map((p) => p.id).join(', ');
    errors.push(txt(`Cọc ${ids} nằm ngoài đài: tăng L, B hoặc bật tự tính kích thước.`, `Pile ${ids} is outside the cap: increase L, B or turn on auto-size.`));
  }
  const overlap: string[] = [];
  for (let i = 0; i < piles.length; i++) {
    for (let j = i + 1; j < piles.length; j++) {
      const dx = Math.abs(piles[i].x - piles[j].x);
      const dy = Math.abs(piles[i].y - piles[j].y);
      const hit = input.pileShape === 'CIRCULAR' ? Math.hypot(dx, dy) < input.D - 1e-6 : dx < input.D - 1e-6 && dy < input.D - 1e-6;
      if (hit) overlap.push(`${piles[i].id}–${piles[j].id}`);
    }
  }
  if (overlap.length) errors.push(txt(`Cọc chồng lên nhau: ${overlap.join(', ')}.`, `Overlapping piles: ${overlap.join(', ')}.`));

  // Each strut must leave its sub-node outwards (l_i > 0), unless the pile sits right under the column centre.
  const inward: string[] = [];
  for (const p of piles) {
    const sx = sgn(p.x);
    const sy = sgn(p.y);
    if (sx === 0 && sy === 0) continue; // right under the column centre: vertical strut
    const dx = p.x - (sx * input.ac) / 4;
    const dy = p.y - (sy * input.bc) / 4;
    const inwardX = sx !== 0 && sx * dx < -0.5;
    const inwardY = sy !== 0 && sy * dy < -0.5;
    if (inwardX || inwardY || Math.hypot(dx, dy) < 0.5) inward.push(p.id);
  }
  if (inward.length) {
    errors.push(txt(
      `Cọc ${inward.join(', ')} nằm trong phạm vi nút dưới cột (l_i ≤ 0, cần |x| > a_c/4 hoặc |y| > b_c/4): tăng khoảng cách cọc hoặc giảm kích thước cột.`,
      `Pile ${inward.join(', ')} lies within the column sub-node (l_i ≤ 0, need |x| > a_c/4 or |y| > b_c/4): increase the pile spacing or reduce the column.`,
    ));
  }
  return errors;
}

// ═════════════════════════════════════════════════════════════════════════════
// Clauses per standard
// ═════════════════════════════════════════════════════════════════════════════

const CLAUSES: Record<StandardId, { ccc: string; cct: string; strut: string; burst: string; theta: string }> = {
  EC2: {
    ccc: 'EN 1992-1-1 6.5.4(4)a',
    cct: 'EN 1992-1-1 6.5.4(4)b (k = 1.0, theo tool 20/11)',
    strut: 'EN 1992-1-1 6.5.2(2)',
    burst: 'EN 1992-1-1 6.5.3(3)',
    theta: 'ACI 318-19 23.2.7',
  },
  TCVN: {
    ccc: 'TCVN 5574:2018 (R_b) · EN 1992-1-1 6.5.4',
    cct: 'TCVN 5574:2018 (R_b) · EN 1992-1-1 6.5.4',
    strut: 'TCVN 5574:2018 (R_b) · EN 1992-1-1 6.5.2',
    burst: 'TCVN 5574:2018 (R_bt,n, R_sw) · AS 3600 7.2.4',
    theta: 'ACI 318-19 23.2.7',
  },
  AS3600: {
    ccc: 'AS 3600-2009 7.4.2',
    cct: 'AS 3600-2009 7.4.2',
    strut: 'AS 3600-2009 7.2.2–7.2.3',
    burst: 'AS 3600-2009 7.2.4',
    theta: 'AS 3600-2009 7.2.1 · ACI 318-19 23.2.7',
  },
  ACI318: {
    ccc: 'ACI 318-19 23.9.2',
    cct: 'ACI 318-19 23.9.2',
    strut: 'ACI 318-19 23.4.3',
    burst: 'ACI 318-19 23.5',
    theta: 'ACI 318-19 23.2.7',
  },
};

// ═════════════════════════════════════════════════════════════════════════════
// Results for invalid input
// ═════════════════════════════════════════════════════════════════════════════

function emptyBottom(dir: 'X' | 'Y', phi: number): BottomDirection {
  return { dir, T: 0, Areq: 0, Amin: 0, Adesign: 0, phi: fin(phi), n: 0, rowsMin: 0, rows: [], prov: 0, rho: 0, fit: false, barLength: 0 };
}
function emptyBurst(dir: 'X' | 'Y', phi: number): BurstLayout {
  return {
    dir, zones: [], AforceSides: 0, Aforce: 0, side: '+', contributions: [], required: false, rhoMin: 0, W: 0, Adesign: 0, governs: 'none',
    phi: fin(phi), Ab: fin(aPhi(phi)), layers: 0, perLayer: 0, z: [], pos: [], span: 0, pitch: null, clearH: null,
    sv: 0, clearV: null, sMaxH: 0, sMaxV: 0, prov: 0, rho: 0, fit: false, barLength: 0, notes: [],
  };
}

function emptyResult(input: DesignInput, materials: MaterialSet, errors: Txt[], R?: number[]): DesignResult {
  const piles = Array.isArray(input.piles) ? input.piles : [];
  const n = piles.length || 1;
  const xg = fin(piles.reduce((s, p) => s + fin(p.x), 0) / n);
  const yg = fin(piles.reduce((s, p) => s + fin(p.y), 0) / n);
  let capX: [number, number] = [0, 0];
  let capY: [number, number] = [0, 0];
  try {
    const e = capExtents(input);
    capX = [fin(e.capX[0]), fin(e.capX[1])];
    capY = [fin(e.capY[0]), fin(e.capY[1])];
  } catch {
    // keep zeros
  }
  const z = fin(input.H - input.a / 2 - input.aBottom);
  const pileResults: PileResult[] = piles.map((p, i) => {
    const r = fin(R?.[i] ?? 0);
    return {
      id: String(p.id), x: fin(p.x), y: fin(p.y), R: r, Rsls: 0, Rcheck: r, active: false,
      xc: 0, yc: 0, ex: 0, ey: 0, l: 0, ux: 1, uy: 0, theta: 0, sin: 0, cos: 1, C: 0, T: 0, Tx: 0, Ty: 0,
      Lstrut: 0, lb: 0, wPlan: 0, bPerp: 0, ws: 0, cccA3: zeroStress(),
      cct: { b: 0, wt: 0, A1: zeroStress(), a12: 0, A2: zeroStress() },
      strut: { ...zeroStress(), Ws: 0, b: 0 },
      burst: { inPlane: zeroBurst(), outPlane: zeroBurst() },
    };
  });
  const L = fin(input.L);
  const B = fin(input.B);
  const H = fin(input.H);
  return {
    ok: false,
    errors,
    input,
    materials,
    geometry: {
      z: Math.max(0, z), centroid: { x: xg, y: yg }, sumX2: 0, sumY2: 0, sumXY: 0, capX, capY,
      zone: { zTop: 0, zBot: 0, h: 0 },
    },
    piles: pileResults,
    ccc: { A1: zeroStress(), A2x: zeroStress(), A2y: zeroStress() },
    cctOptions: [],
    cctChosen: null,
    bottom: { X: emptyBottom('X', input.phiBottom), Y: emptyBottom('Y', input.phiBottom) },
    burst: { X: emptyBurst('X', input.phiBurst), Y: emptyBurst('Y', input.phiBurst) },
    checks: [],
    warnings: [],
    allOk: false,
    failCount: 0,
    quantities: {
      concreteM3: Math.max(0, L * B * H * 1e-9),
      bottomSteelKg: 0,
      burstSteelKg: 0,
      formworkM2: Math.max(0, 2 * (L + B) * H * 1e-6),
    },
  };
}

// ═════════════════════════════════════════════════════════════════════════════
// Geometry helpers
// ═════════════════════════════════════════════════════════════════════════════

/** Length of the chord of the rectangle [capX]×[capY] along direction (vx, vy) through point (mx, my). */
function chordLength(mx: number, my: number, vx: number, vy: number, capX: [number, number], capY: [number, number]): number {
  let tMin = -Infinity;
  let tMax = Infinity;
  const slab = (m: number, v: number, lo: number, hi: number) => {
    if (Math.abs(v) < 1e-12) {
      if (m < lo - 1e-9 || m > hi + 1e-9) {
        tMin = 1;
        tMax = 0;
      }
      return;
    }
    const t1 = (lo - m) / v;
    const t2 = (hi - m) / v;
    tMin = Math.max(tMin, Math.min(t1, t2));
    tMax = Math.min(tMax, Math.max(t1, t2));
  };
  slab(mx, vx, capX[0], capX[1]);
  slab(my, vy, capY[0], capY[1]);
  return tMax > tMin ? tMax - tMin : 0;
}

/** Design area A_max of TCVN 5574:2018 8.1.5.2 for a loaded rectangle a1 × a2 centred at (cx, cy), clipped by the cap. */
function localArea(cx: number, cy: number, a1: number, a2: number, capX: [number, number], capY: [number, number]) {
  const extX = Math.max(0, Math.min(a2, cx - a1 / 2 - capX[0], capX[1] - cx - a1 / 2));
  const extY = Math.max(0, Math.min(a1, cy - a2 / 2 - capY[0], capY[1] - cy - a2 / 2));
  return (a1 + 2 * extX) * (a2 + 2 * extY);
}

// ═════════════════════════════════════════════════════════════════════════════
// Bursting layouts (spec §8.1–§8.3)
// ═════════════════════════════════════════════════════════════════════════════

interface Aggregate {
  Aforce: number;
  side: '+' | '-';
  contributions: { pileId: string; A: number }[];
  required: boolean;
  bef: number;
}

/**
 * Sums the horizontal-equivalent bursting areas that bars along one direction must carry (spec §7, last bullet).
 * X bars take A_in,h·|u_x| + A_out,h·|u_y|; Y bars take A_in,h·|u_y| + A_out,h·|u_x|; the governing side is the larger sum.
 * The bars are required when any contributing component needs them (T > 0.5·T_b,cr), or when the side sum of the
 * forces exceeds 0.5·T_b,cr (this reproduces the reference tool, whose B force is the sum of both struts).
 */
function aggregate(piles: PileResult[], dir: 'X' | 'Y', always: boolean, fallbackBef: number): Aggregate {
  let Apos = 0;
  let Aneg = 0;
  let Tpos = 0;
  let Tneg = 0;
  let crPos = 0;
  let crNeg = 0;
  let anyReq = false;
  const pos: { pileId: string; A: number; best: number; w: number; bef: number }[] = [];
  const neg: typeof pos = [];
  for (const p of piles) {
    if (!p.active) continue;
    const wIn = Math.abs(dir === 'X' ? p.ux : p.uy);
    const wOut = Math.abs(dir === 'X' ? p.uy : p.ux);
    const { inPlane, outPlane } = p.burst;
    const A = inPlane.Ah * wIn + outPlane.Ah * wOut;
    const T = inPlane.T * wIn + outPlane.T * wOut;
    const c = dir === 'X' ? p.x : p.y;
    const onPos = c >= -EPS;
    const onNeg = c <= EPS;
    // the component that contributes most decides b_ef of the direction
    const cIn = inPlane.Ah * wIn;
    const cOut = outPlane.Ah * wOut;
    const useIn = cIn > cOut || (cIn === cOut && wIn >= wOut);
    const entry = { pileId: p.id, A, best: Math.max(cIn, cOut), w: Math.max(wIn, wOut), bef: useIn ? inPlane.bef : outPlane.bef };
    for (const [w, comp] of [[wIn, inPlane], [wOut, outPlane]] as const) {
      if (w <= 1e-9) continue;
      if (comp.required) anyReq = true;
      if (onPos) crPos = Math.max(crPos, comp.Tcr);
      if (onNeg) crNeg = Math.max(crNeg, comp.Tcr);
    }
    if (onPos) {
      Apos += A;
      Tpos += T;
      pos.push(entry);
    }
    if (onNeg) {
      Aneg += A;
      Tneg += T;
      neg.push(entry);
    }
  }
  const side: '+' | '-' = Apos >= Aneg ? '+' : '-';
  const list = side === '+' ? pos : neg;
  const required = always || anyReq || Tpos > 0.5 * crPos || Tneg > 0.5 * crNeg;
  let bef = fallbackBef;
  let best = -1;
  let bestW = -1;
  for (const e of list) {
    if (e.best > best || (e.best === best && e.w > bestW)) {
      best = e.best;
      bestW = e.w;
      bef = e.bef;
    }
  }
  return {
    Aforce: Math.max(Apos, Aneg),
    side,
    contributions: list.map((e) => ({ pileId: e.pileId, A: e.A })),
    required,
    bef: bef > 0 ? bef : fallbackBef,
  };
}

interface LayoutCtx {
  input: DesignInput;
  std: DetailingRules;
  capX: [number, number];
  capY: [number, number];
  L: number;
  B: number;
  zone: { zTop: number; zBot: number; h: number };
  rhoMin: number;
}

const governsNote = (g: BurstLayout['governs'], ctx: LayoutCtx, sMaxH: number, userPitch: boolean): Txt | null => {
  switch (g) {
    case 'force':
      return txt('Số thanh mỗi lớp quyết định bởi lực bursting.', 'Bars per layer governed by the bursting force.');
    case 'ratio':
      return txt(
        `Số thanh mỗi lớp quyết định bởi hàm lượng tối thiểu ρ_min = ${f1(ctx.rhoMin * 100, 3)} %${ctx.std.burstRhoClause ? ` (${ctx.std.burstRhoClause})` : ''}.`,
        `Bars per layer governed by the minimum ratio ρ_min = ${f1(ctx.rhoMin * 100, 3)} %${ctx.std.burstRhoClause ? ` (${ctx.std.burstRhoClause})` : ''}.`,
      );
    case 'spacing':
      return userPitch
        ? txt(`Số thanh mỗi lớp quyết định bởi bước ngang tối đa do người dùng đặt: ${f1(sMaxH, 0)} mm.`, `Bars per layer governed by the user's maximum pitch: ${f1(sMaxH, 0)} mm.`)
        : txt(`Số thanh mỗi lớp quyết định bởi bước ngang tối đa ${f1(sMaxH, 0)} mm (${ctx.std.burstSMaxHClause}).`, `Bars per layer governed by the maximum pitch ${f1(sMaxH, 0)} mm (${ctx.std.burstSMaxHClause}).`);
    default:
      return null;
  }
};

function pickGoverns(perF: number, perR: number, perS: number): BurstLayout['governs'] {
  const per = Math.max(perF, perR, perS);
  if (per <= 0) return 'none';
  if (perF === per) return 'force';
  if (perR === per) return 'ratio';
  return 'spacing';
}

/** X bars (along L, spread across B) — spec §8.2, reference tool "thép phương L". */
function layoutX(ctx: LayoutCtx, agg: Aggregate): { layout: BurstLayout; zLow: number; increased: boolean } {
  const { input, std, capY, B, L, zone } = ctx;
  const phi = input.phiBurst;
  const Ab = aPhi(phi);
  const { zTop, zBot, h } = zone;
  const sMaxV = Math.min(200, agg.bef / 4, std.burstSMaxV);
  const n0 = Math.max(1, ceilE(h / sMaxV) + 1);
  const W = B;
  const span = B - 2 * input.cover - phi;
  const clr = Math.max(input.clearBurst, std.clearMinH(phi));
  const nMax = span >= 0 ? floorE(span / (phi + clr)) + 1 : 0;
  const nMaxStd = span >= 0 ? floorE(span / (phi + std.clearMinH(phi))) + 1 : 0;
  const zLow = zBot + phi;
  const svOf = (n: number) => (n > 1 ? (zTop - zLow) / (n - 1) : 0);
  const svRatio = (n: number) => (n > 1 ? svOf(n) : Math.max(h, 0));
  const active = agg.required || std.burstNominal;
  const rho = active ? ctx.rhoMin : 0;
  const sMaxH = std.burstSMaxH;

  const perF = agg.required ? ceilE(agg.Aforce / (n0 * Ab)) : 0;
  const perR = rho > 0 ? ceilE((rho * W * svRatio(n0)) / Ab) : 0;
  const perS = active ? (span > 0 ? ceilE(span / sMaxH) + 1 : 1) : 0;
  let per = Math.max(perF, perR, perS);
  let layers = n0;
  let increased = false;
  const notes: Txt[] = [];
  if (nMax > 0 && per > nMax) {
    const cap = Math.max(nMax, perS);
    if (per > cap) {
      per = cap;
      layers = Math.max(n0, agg.required ? ceilE(agg.Aforce / (per * Ab)) : n0);
      while (rho > 0 && ceilE((rho * W * svRatio(layers)) / Ab) > per && layers < 200) layers++;
      increased = layers > n0;
      notes.push(txt(
        `Vượt số thanh tối đa ${nMax} mỗi lớp (khoảng hở ${f1(clr, 0)} mm): giữ ${per} thanh, tăng lên ${layers} lớp.`,
        `More than ${nMax} bars per layer (clear gap ${f1(clr, 0)} mm): keep ${per} bars and use ${layers} layers.`,
      ));
    }
  }
  const governs = pickGoverns(perF, perR, perS);
  const g = governsNote(governs, ctx, sMaxH, false);
  if (g) notes.unshift(g);
  if (!agg.required && per > 0) {
    notes.push(txt('Không cần theo lực (T ≤ 0.5·T_b,cr): thép cấu tạo theo tiêu chuẩn.', 'Not needed for force (T ≤ 0.5·T_b,cr): nominal bars of the standard.'));
  } else if (!agg.required) {
    notes.push(txt('Không cần thép bursting phương X (T ≤ 0.5·T_b,cr).', 'No X bursting bars needed (T ≤ 0.5·T_b,cr).'));
  }

  const sv = svOf(layers);
  const z: number[] = [];
  for (let i = 0; i < layers; i++) z.push(zTop - i * sv);
  const pos = spread(capY[0] + input.cover + phi / 2, capY[1] - input.cover - phi / 2, per);
  const pitch = per > 1 ? span / (per - 1) : null;
  const clearH = pitch !== null ? pitch - phi : null;
  const prov = layers * per * Ab;
  const svR = svRatio(layers);
  const Adesign = Math.max(agg.required ? agg.Aforce : 0, rho * W * svR * layers, perS * layers * Ab);
  const layout: BurstLayout = {
    dir: 'X',
    zones: [],
    AforceSides: agg.Aforce,
    Aforce: agg.Aforce,
    side: agg.side,
    contributions: agg.contributions,
    required: agg.required,
    rhoMin: ctx.rhoMin,
    W,
    Adesign: per > 0 ? Adesign : 0,
    governs,
    phi,
    Ab,
    layers,
    perLayer: per,
    z,
    pos,
    span,
    pitch,
    clearH,
    sv,
    clearV: layers > 1 ? sv - phi : null,
    sMaxH,
    sMaxV,
    prov,
    rho: per > 0 ? div(per * Ab, W * svR) : 0,
    fit: per === 0 || (nMaxStd > 0 && per <= nMaxStd),
    barLength: L - 2 * input.cover + 20 * phi,
    notes,
  };
  return { layout, zLow, increased };
}

/**
 * Y bars (along B, spread along L) — spec §8.3 for the layers, with the bar count and placement of the user decision
 * of 26/12/2026: "thay vì để kín thép thì chỉ cần đặt thép theo đúng lượng thép yêu cầu và bố trí cách đều trong vùng
 * chịu nứt tách".
 *  - Zones: each compression strut is served over its plan projection along x, from the sub-node under the column
 *    (x_c) to the pile centre (x_i). A strut with x_i = x_c (pile on the column line, strut along y or vertical) is
 *    served over its own width across x: |u_y|·b_⊥ + |u_x|·w_plan, centred on x_i. Struts with the same projection
 *    share the bars (a Y bar runs across B through both sides y ≥ 0 and y ≤ 0): A_zone = max(Σ_{y ≥ 0}; Σ_{y ≤ 0}).
 *    Overlapping projections are merged and their areas added (struts at different x need their own bars).
 *  - Bars per layer = max(force, minimum ratio ρ_min of the standard); the maximum pitch of the standard no longer adds
 *    bars, it is only checked (warning). The ρ_min bars (over the whole L) are shared among the zones by length.
 *  - In a zone of length l with n bars: x = x0 + (i + ½)·l/n (even spacing, half a pitch at each end).
 *  - A maximum pitch set by the user (sMaxOverride, the "t1" of tool 20/11) keeps spec §8.3 as before: bars over the
 *    whole length L, count = max(force, ratio, pitch) — this is the spec §15.1 comparison with the reference tool.
 */
function layoutY(ctx: LayoutCtx, agg: Aggregate, X: BurstLayout, zLowX: number, piles: PileResult[]): BurstLayout {
  const { input, std, capX, L, B, zone } = ctx;
  const phi = input.phiBurst;
  const Ab = aPhi(phi);
  const { zTop, h } = zone;
  const sMaxV = Math.min(200, agg.bef / 4, std.burstSMaxV);
  const n0 = Math.max(1, ceilE(h / sMaxV) + 1);
  const z1 = zLowX - phi;
  let layers = X.layers > 1 && X.sv > 0 ? n0 : 1;
  let dropped = 0;
  while (layers > 1 && z1 + (layers - 1) * X.sv > zTop + 1e-6) {
    layers--;
    dropped++;
  }
  const z: number[] = [];
  for (let i = 0; i < layers; i++) z.push(z1 + i * X.sv);
  const W = L;
  const span = L - 2 * input.cover - phi;
  const userPitch = input.sMaxOverride !== null && input.sMaxOverride > 0;
  const sMaxH = userPitch ? (input.sMaxOverride as number) : std.burstSMaxH;
  const svR = layers > 1 ? X.sv : Math.max(h, 0);
  const active = agg.required || std.burstNominal;
  const rho = active ? ctx.rhoMin : 0;

  // ── zones along L ──
  const lo = capX[0] + input.cover + phi / 2;
  const hi = capX[1] - input.cover - phi / 2;
  const byKey = new Map<string, { x0: number; x1: number; piles: string[]; Apos: number; Aneg: number }>();
  for (const p of userPitch ? [] : piles) {
    if (!p.active) continue;
    const A = p.burst.inPlane.Ah * Math.abs(p.uy) + p.burst.outPlane.Ah * Math.abs(p.ux);
    let x0: number;
    let x1: number;
    if (Math.abs(p.x - p.xc) > EPS) {
      x0 = Math.min(p.xc, p.x);
      x1 = Math.max(p.xc, p.x);
    } else {
      const w = Math.abs(p.uy) * p.bPerp + Math.abs(p.ux) * p.wPlan;
      x0 = p.x - w / 2;
      x1 = p.x + w / 2;
    }
    x0 = Math.max(lo, Math.min(hi, x0));
    x1 = Math.max(lo, Math.min(hi, x1));
    if (!(x1 - x0 > 0)) continue;
    const key = `${Math.round(x0)}:${Math.round(x1)}`;
    const g = byKey.get(key) ?? { x0, x1, piles: [], Apos: 0, Aneg: 0 };
    g.piles.push(p.id);
    if (p.y >= -EPS) g.Apos += A;
    if (p.y <= EPS) g.Aneg += A;
    byKey.set(key, g);
  }
  // overlapping projections are merged: a Y bar there crosses all their struts, which add up on each side of y
  const groups = [...byKey.values()].sort((a, b) => a.x0 - b.x0 || a.x1 - b.x1);
  const merged: typeof groups = [];
  for (const g of groups) {
    const last = merged[merged.length - 1];
    if (last && g.x0 < last.x1 - EPS) {
      last.x1 = Math.max(last.x1, g.x1);
      last.Apos += g.Apos;
      last.Aneg += g.Aneg;
      last.piles.push(...g.piles);
    } else merged.push({ ...g, piles: [...g.piles] });
  }

  const zones: BurstZone[] = merged.map((g) => {
    const A = Math.max(g.Apos, g.Aneg);
    const perF = agg.required && layers > 0 ? ceilE(A / (layers * Ab)) : 0;
    return { x0: g.x0, x1: g.x1, piles: g.piles, A, perF, n: perF, pos: [], pitch: 0 };
  });
  const sumF = zones.reduce((t, zn) => t + zn.perF, 0);
  const perR = rho > 0 ? ceilE((rho * W * svR) / Ab) : 0;
  // the minimum ratio refers to the whole length L: its bars are shared among the zones in proportion to their
  // length, rounded up in each zone, n_zone ≥ ⌈n_ρ·l_zone/Σl⌉ (so Σ n ≥ n_ρ and a symmetric cap stays symmetric)
  const lenSum = zones.reduce((t, zn) => t + (zn.x1 - zn.x0), 0);
  if (perR > 0 && lenSum > 0) {
    for (const zn of zones) zn.n = Math.max(zn.n, ceilE((perR * (zn.x1 - zn.x0)) / lenSum));
  }
  for (const zn of zones) {
    const len = zn.x1 - zn.x0;
    zn.pitch = zn.n > 0 ? len / zn.n : 0;
    zn.pos = Array.from({ length: zn.n }, (_, i) => zn.x0 + (i + 0.5) * zn.pitch);
  }
  const live = zones.filter((zn) => zn.n > 0);
  // the user's maximum pitch (sMaxOverride, "t1" of tool 20/11): spec §8.3 over the whole length L, as before
  const perFull = Math.max(agg.required ? ceilE(agg.Aforce / (layers * Ab)) : 0, perR, active && userPitch ? (span > 0 ? ceilE(span / sMaxH) + 1 : 1) : 0);
  const per = zones.length > 0 ? zones.reduce((t, zn) => t + zn.n, 0) : perFull;
  const pos = zones.length > 0 ? live.flatMap((zn) => zn.pos).sort((a, b) => a - b) : spread(lo, hi, per);
  const governs: BurstLayout['governs'] =
    zones.length > 0
      ? per <= 0 ? 'none' : per > sumF ? 'ratio' : 'force'
      : pickGoverns(agg.required ? ceilE(agg.Aforce / (layers * Ab)) : 0, perR, active && userPitch ? (span > 0 ? ceilE(span / sMaxH) + 1 : 1) : 0);
  const Aforce = zones.length > 0 ? zones.reduce((t, zn) => t + zn.A, 0) : agg.Aforce;

  // the pitch checked against s_max,h: the largest centre pitch inside a zone; the clear gap: the smallest between
  // neighbouring bars of a layer
  const pitch = live.length > 0 ? Math.max(...live.map((zn) => zn.pitch)) : per > 1 ? span / (per - 1) : null;
  let gapMin = Infinity;
  for (let i = 1; i < pos.length; i++) gapMin = Math.min(gapMin, pos[i] - pos[i - 1]);
  const clearH = Number.isFinite(gapMin) ? gapMin - phi : null;
  const clr = Math.max(input.clearBurst, std.clearMinH(phi));

  const notes: Txt[] = [];
  const g = governsNote(governs, ctx, sMaxH, userPitch);
  if (g) notes.push(g);
  if (live.length > 0) {
    notes.push(txt(
      `Rải đều trên hình chiếu thanh chống (từ nút dưới cột đến tim cọc): ${live.map((zn) => `${zn.n} thanh trong x = ${f1(zn.x0, 0)}…${f1(zn.x1, 0)} mm`).join('; ')}.`,
      `Spread evenly over the strut projections (sub-node under the column to pile centre): ${live.map((zn) => `${zn.n} bars over x = ${f1(zn.x0, 0)}…${f1(zn.x1, 0)} mm`).join('; ')}.`,
    ));
  }
  if (dropped > 0) {
    notes.push(txt(`Bỏ ${dropped} lớp vượt mép trên vùng rải.`, `${dropped} layer(s) above the top of the zone dropped.`));
  }
  if (clearH !== null && clearH < clr - 1e-9) {
    notes.push(txt(
      `Khoảng hở ngang ${f1(clearH, 0)} mm nhỏ hơn hở yêu cầu ${f1(clr, 0)} mm.`,
      `Clear gap ${f1(clearH, 0)} mm is below the required ${f1(clr, 0)} mm.`,
    ));
  }
  if (!agg.required && per > 0) {
    notes.push(txt('Không cần theo lực (T ≤ 0.5·T_b,cr): thép cấu tạo theo tiêu chuẩn.', 'Not needed for force (T ≤ 0.5·T_b,cr): nominal bars of the standard.'));
  } else if (!agg.required) {
    notes.push(txt('Không cần thép bursting phương Y (T ≤ 0.5·T_b,cr).', 'No Y bursting bars needed (T ≤ 0.5·T_b,cr).'));
  }
  const Adesign = zones.length > 0
    ? Math.max(agg.required ? Aforce : 0, rho * W * svR * layers)
    : Math.max(agg.required ? agg.Aforce : 0, rho * W * svR * layers, (active && userPitch ? (span > 0 ? ceilE(span / sMaxH) + 1 : 1) : 0) * layers * Ab);
  return {
    dir: 'Y',
    zones,
    AforceSides: agg.Aforce,
    Aforce,
    side: agg.side,
    contributions: agg.contributions,
    required: agg.required,
    rhoMin: ctx.rhoMin,
    W,
    Adesign: per > 0 ? Adesign : 0,
    governs,
    phi,
    Ab,
    layers,
    perLayer: per,
    z,
    pos,
    span,
    pitch,
    clearH,
    sv: layers > 1 ? X.sv : 0,
    clearV: layers > 1 ? X.sv - phi : null,
    sMaxH,
    sMaxV,
    prov: layers * per * Ab,
    rho: per > 0 ? div(per * Ab, W * svR) : 0,
    fit: per === 0 || clearH === null || clearH >= std.clearMinH(phi) - 1e-9,
    barLength: B - 2 * input.cover + 20 * phi,
    notes,
  };
}

// ═════════════════════════════════════════════════════════════════════════════
// Bottom tie steel (spec §6 "Thép đáy", §8.4)
// ═════════════════════════════════════════════════════════════════════════════

function rowsNeeded(n: number, nMaxRow: number): number {
  for (let q = 1; q <= 3; q++) if (nMaxRow > 0 && ceilE(n / q) <= nMaxRow) return q;
  return 0;
}

function bottomRows(n: number, rows: number, z0: number, pitch: number, lo: number, hi: number, span: number, phi: number): BarRow[] {
  const out: BarRow[] = [];
  const base = Math.floor(n / rows);
  const extra = n % rows;
  for (let i = 0; i < rows; i++) {
    const k = base + (i < extra ? 1 : 0);
    out.push({ z: z0 + i * pitch, n: k, pos: spread(lo, hi, k), clear: k > 1 ? span / (k - 1) - phi : null });
  }
  return out;
}

// ═════════════════════════════════════════════════════════════════════════════
// calculate
// ═════════════════════════════════════════════════════════════════════════════

export function calculate(raw: DesignInput): DesignResult {
  const input = normalizeInput(raw);
  const materials = resolveMaterials(input);
  const errors = validateInput(input);
  if (errors.length) return emptyResult(input, materials, errors);

  const { H, a, aBottom, ac, bc, D, Nuls, Nsls, Mx, My, cover, standard } = input;
  const std = detailingRules(standard, H);
  const lim = materials.limits;
  const clause = CLAUSES[standard];
  const { capX, capY, L, B } = capExtents(input);
  const z = H - a / 2 - aBottom;
  const d = H - aBottom;
  const kS = Nsls / Nuls;
  const n = input.piles.length;
  const warnings: Warning[] = [];
  const checks: Check[] = [];

  // ── §5.1 Pile reactions (TCVN 10304:2025 eq. (3)) ────────────────────────
  let xg = 0;
  let yg = 0;
  for (const p of input.piles) {
    xg += p.x;
    yg += p.y;
  }
  xg /= n;
  yg /= n;
  let sumX2 = 0;
  let sumY2 = 0;
  let sumXY = 0;
  for (const p of input.piles) {
    const dx = p.x - xg;
    const dy = p.y - yg;
    sumX2 += dx * dx;
    sumY2 += dy * dy;
    sumXY += dx * dy;
  }
  const Myg = My - (Nuls * xg) / 1e3; // kN·m about the group centroid
  const Mxg = Mx - (Nuls * yg) / 1e3;
  const hasX2 = sumX2 > 1e-6;
  const hasY2 = sumY2 > 1e-6;
  const selfShare = input.includeSelfWeight ? (1.1 * 25 * L * B * H * 1e-9) / n : 0;
  const R = input.piles.map((p) =>
    Nuls / n + (hasY2 ? (Mxg * 1e3 * (p.y - yg)) / sumY2 : 0) + (hasX2 ? (Myg * 1e3 * (p.x - xg)) / sumX2 : 0),
  );
  const activeOf = (r: number) => r > 1e-9 * Nuls;
  const nActive = R.filter(activeOf).length;
  if (nActive < 2) {
    return emptyResult(input, materials, [txt(
      `Chỉ có ${nActive} cọc chịu nén: cần ít nhất 2 cọc chịu nén (giảm mô men hoặc đổi bố trí cọc).`,
      `Only ${nActive} pile(s) in compression: at least 2 are needed (reduce the moments or change the pile layout).`,
    )], R);
  }
  if (hasX2 && hasY2 && Math.abs(sumXY) > 1e-6 * Math.sqrt(sumX2 * sumY2)) {
    warnings.push({ code: 'NOT_PRINCIPAL', level: 'warn', text: txt(
      'Trục x, y không phải trục chính của nhóm cọc (Σx\'y\' ≠ 0): công thức phản lực là gần đúng.',
      'The x, y axes are not principal axes of the pile group (Σx\'y\' ≠ 0): the reaction formula is approximate.',
    ) });
  }
  if ((Mx !== 0 && !hasY2) || (My !== 0 && !hasX2)) {
    warnings.push({ code: 'MOMENT_IGNORED', level: 'warn', text: txt(
      `Các cọc nằm trên một hàng nên mô men ${Mx !== 0 && !hasY2 ? 'M_x' : 'M_y'} không phân phối được vào phản lực cọc.`,
      `The piles lie on one line, so the moment ${Mx !== 0 && !hasY2 ? 'M_x' : 'M_y'} cannot be distributed to the piles.`,
    ) });
  }

  // ── §5.2–5.5 Struts ──────────────────────────────────────────────────────
  let sumRActive = 0;
  for (const r of R) if (activeOf(r)) sumRActive += r;
  const piles: PileResult[] = input.piles.map((p, i) => {
    const r = R[i];
    const active = activeOf(r);
    const sx = sgn(p.x);
    const sy = sgn(p.y);
    const xc = (sx * ac) / 4;
    const yc = (sy * bc) / 4;
    const dxv = p.x - xc;
    const dyv = p.y - yc;
    const ex = Math.abs(dxv);
    const ey = Math.abs(dyv);
    let l = Math.hypot(ex, ey);
    let ux = 1;
    let uy = 0;
    let theta = Math.PI / 2;
    let sin = 1;
    let cos = 0;
    if (l >= 0.5) {
      ux = dxv / l;
      uy = dyv / l;
      theta = Math.atan2(z, l);
      sin = Math.sin(theta);
      cos = Math.cos(theta);
    } else {
      l = 0;
    }
    const C = active ? r / sin : 0;
    const T = active ? (r * cos) / sin : 0;
    const dxN = sx !== 0 ? ac / 2 : ac;
    const dyN = sy !== 0 ? bc / 2 : bc;
    const Asub = active ? (ac * bc * r) / sumRActive : 0;
    const k = Math.sqrt(Asub / (dxN * dyN));
    const wPlan = k * (dxN * Math.abs(ux) + dyN * Math.abs(uy));
    const bPerp = div(Asub, wPlan);
    const ws = wPlan * sin + a * cos;
    const Lstrut = Math.hypot(l, z);
    return {
      id: p.id, x: p.x, y: p.y, R: r, Rsls: r * kS, Rcheck: r + selfShare, active,
      xc, yc, ex, ey, l, ux, uy, theta, sin, cos, C, T, Tx: T * Math.abs(ux), Ty: T * Math.abs(uy),
      Lstrut, lb: Lstrut / 2, wPlan, bPerp, ws,
      cccA3: zeroStress(),
      cct: { b: 0, wt: 0, A1: zeroStress(), a12: 0, A2: zeroStress() },
      strut: { ...zeroStress(), Ws: 0, b: 0 },
      burst: { inPlane: zeroBurst(), outPlane: zeroBurst() },
    };
  });
  const active = piles.filter((p) => p.active);
  const sideSum = (key: 'Tx' | 'Ty') => {
    let sPos = 0;
    let sNeg = 0;
    for (const p of active) {
      const c = key === 'Tx' ? p.x : p.y;
      if (c >= -EPS) sPos += p[key];
      if (c <= EPS) sNeg += p[key];
    }
    return Math.max(sPos, sNeg);
  };
  const TX = sideSum('Tx');
  const TY = sideSum('Ty');

  for (const p of piles) {
    if (!p.active) {
      warnings.push({ code: 'PILE_TENSION', level: 'warn', text: txt(
        `Cọc ${p.id} chịu kéo hoặc không chịu lực (R = ${f1(p.R)} kN): không tạo thanh chống; cần liên kết cọc – đài chịu kéo (TCVN 10304:2025 8.8).`,
        `Pile ${p.id} is in tension or unloaded (R = ${f1(p.R)} kN): no strut; the pile–cap connection must resist tension (TCVN 10304:2025 8.8).`,
      ) });
      continue;
    }
    const th = deg(p.theta);
    if (th < 30) {
      warnings.push({ code: 'THETA_LOW', level: th < 25 ? 'error' : 'warn', text: txt(
        `Thanh chống ${p.id} thoải: θ = ${f1(th, 1)}° < 30°.`,
        `Strut ${p.id} is flat: θ = ${f1(th, 1)}° < 30°.`,
      ) });
    }
    if (p.l > 2 * d) {
      warnings.push({ code: 'FLEXIBLE_CAP', level: 'warn', text: txt(
        `Đài mềm tại ${p.id}: l = ${f1(p.l, 0)} mm > 2d = ${f1(2 * d, 0)} mm; mô hình giàn ảo kém tin cậy.`,
        `Flexible cap at ${p.id}: l = ${f1(p.l, 0)} mm > 2d = ${f1(2 * d, 0)} mm; the strut-and-tie model is less reliable.`,
      ) });
    }
  }

  // ── §6 C-C-C node ────────────────────────────────────────────────────────
  const ccc = {
    A1: stress(ac * bc, Nuls, lim.ccc),
    A2x: stress(a * bc, TX, lim.ccc),
    A2y: TY > 0 ? stress(a * ac, TY, lim.ccc) : { ...zeroStress(), A: a * ac, limit: lim.ccc },
  };

  // ── §6 Bottom steel, X direction (before the C-C-T node) ─────────────────
  const phiB = input.phiBottom;
  const AbB = aPhi(phiB);
  const clrB = Math.max(input.clearBottom, std.clearMinH(phiB));
  const spanBX = B - 2 * cover - phiB;
  const AreqX = (TX * 1e3) / materials.fydTie;
  const AminX = TX > 0 ? std.bottomAmin(B, d, H, input.concreteCap, input.steel) : 0;
  const AdesX = Math.max(AreqX, AminX);
  const nBotX = Math.max(1, ceilE(AdesX / AbB)); // s_max is a check here (bottom.X.spacing), spec §6
  const nMaxRowX = spanBX >= 0 ? floorE(spanBX / (phiB + clrB)) + 1 : 0;
  const rowsMinX = rowsNeeded(nBotX, nMaxRowX);

  // ── §6 C-C-T node: one option shared by all piles (PA1…PA4 of the tool) ───
  const Deff = input.pileShape === 'CIRCULAR' ? (Math.sqrt(Math.PI) / 2) * D : D;
  const t = input.rowPitch;
  const u3 = 2 * aBottom + t;
  const u4 = 2 * aBottom + 2 * t;
  const defs: { id: 1 | 2 | 3 | 4; rows: number; b: number; wt: number }[] = [
    { id: 1, rows: 1, b: Deff, wt: 2 * aBottom },
    { id: 2, rows: 1, b: Deff + 2 * aBottom, wt: 2 * aBottom },
    { id: 3, rows: 2, b: Deff + u3, wt: u3 },
    { id: 4, rows: 3, b: Deff + u4, wt: u4 },
  ];
  const cctOptions: CctOption[] = defs.map((o) => {
    let worst1 = 0;
    let worst2 = 0;
    let allOk = true;
    for (const p of active) {
      const s1 = stress(Deff * o.b, p.R, lim.pileHead);
      const s2 = stress((Deff * p.sin + o.wt * p.cos) * o.b, p.C, lim.cct);
      worst1 = Math.max(worst1, s1.ratio);
      worst2 = Math.max(worst2, s2.ratio);
      if (!s1.ok || !s2.ok) allOk = false;
    }
    return { id: o.id, rows: o.rows, b: o.b, wt: o.wt, considered: rowsMinX > 0 && o.rows >= rowsMinX, ok: allOk, worst1, worst2 };
  });
  const chosenOpt = cctOptions.find((o) => o.considered && o.ok) ?? null;
  const node = chosenOpt ?? cctOptions[3];
  for (const p of piles) {
    const a12 = Deff * p.sin + node.wt * p.cos;
    p.cct = {
      b: node.b,
      wt: node.wt,
      A1: stress(Deff * node.b, p.active ? p.R : 0, lim.pileHead),
      a12,
      A2: stress(a12 * node.b, p.C, lim.cct),
    };
    const Ws = p.lb * p.sin + node.wt * p.cos;
    p.strut = { ...stress(Ws * node.b, p.C, lim.strut), Ws, b: node.b };
  }

  // Bottom X rows follow the chosen node
  const rowsX = node.rows;
  const bottomX: BottomDirection = {
    dir: 'X',
    T: TX,
    Areq: AreqX,
    Amin: AminX,
    Adesign: AdesX,
    phi: phiB,
    n: nBotX,
    rowsMin: rowsMinX,
    rows: bottomRows(nBotX, rowsX, aBottom, t, capY[0] + cover + phiB / 2, capY[1] - cover - phiB / 2, spanBX, phiB),
    prov: nBotX * AbB,
    rho: div(nBotX * AbB, B * d),
    fit: rowsMinX > 0,
    barLength: L - 2 * cover + 20 * phiB,
  };

  // Bottom Y: just above the top X row (spec §8.4, last paragraph)
  const zY0 = aBottom + (rowsX - 1) * t + phiB;
  const dY = H - zY0;
  const spanBY = L - 2 * cover - phiB;
  const AreqY = (TY * 1e3) / materials.fydTie;
  const AminY = TY > 0 ? std.bottomAmin(L, dY, H, input.concreteCap, input.steel) : 0;
  const AdesY = Math.max(AreqY, AminY);
  const nSpacingY = spanBY > 0 ? ceilE(spanBY / std.bottomSMax) + 1 : 1;
  const nBotY = Math.max(1, TY > 0 ? ceilE(AdesY / AbB) : 0, nSpacingY);
  const nMaxRowY = spanBY >= 0 ? floorE(spanBY / (phiB + clrB)) + 1 : 0;
  const rowsMinY = rowsNeeded(nBotY, nMaxRowY);
  const bottomY: BottomDirection = {
    dir: 'Y',
    T: TY,
    Areq: AreqY,
    Amin: AminY,
    Adesign: AdesY,
    phi: phiB,
    n: nBotY,
    rowsMin: rowsMinY,
    rows: bottomRows(nBotY, rowsMinY || 3, zY0, t, capX[0] + cover + phiB / 2, capX[1] - cover - phiB / 2, spanBY, phiB),
    prov: nBotY * AbB,
    rho: div(nBotY * AbB, L * dY),
    fit: rowsMinY > 0,
    barLength: B - 2 * cover + 20 * phiB,
  };

  // ── §7 Bursting forces ───────────────────────────────────────────────────
  const fct = materials.fct;
  const fydB = materials.fydBurst;
  const sigS = input.sigmaS;
  const isAS = standard === 'AS3600';
  for (const p of active) {
    // in the plane of the strut ("phương L" of the tool)
    const aL = Math.min(p.ws, H);
    const Tin = 0.25 * (1 - (0.7 * aL) / H) * p.C;
    const befIn = 0.5 * H + 0.65 * aL;
    const TcrIn = (0.7 * befIn * p.lb * fct) / 1e3;
    const reqIn = std.burstAlwaysRequired || Tin > 0.5 * TcrIn;
    const TslsIn = Tin * kS;
    const AulsIn = (Tin * 1e3) / (p.sin * fydB);
    const AslsIn = ((isAS && reqIn ? Math.max(TslsIn, TcrIn) : TslsIn) * 1e3) / (p.sin * sigS);
    const AIn = Math.max(AulsIn, AslsIn);
    // across the strut ("phương B" of the tool)
    const mx = (p.x + p.xc) / 2;
    const my = (p.y + p.yc) / 2;
    const chord = chordLength(mx, my, -p.uy, p.ux, capX, capY);
    const bSpread = Math.min(chord, p.bPerp + p.lb);
    const Tout = bSpread > p.bPerp ? ((0.25 * (bSpread - p.bPerp)) / bSpread) * p.C : 0;
    const TcrOut = (0.7 * bSpread * p.lb * fct) / 1e3;
    const reqOut = std.burstAlwaysRequired || Tout > 0.5 * TcrOut;
    const TslsOut = Tout * kS;
    const AulsOut = (Tout * 1e3) / fydB;
    const AslsOut = ((isAS && reqOut ? Math.max(TslsOut, TcrOut) : TslsOut) * 1e3) / sigS;
    const AOut = Math.max(AulsOut, AslsOut);
    p.burst = {
      inPlane: {
        T: Tin, Tsls: TslsIn, bef: befIn, aLoad: aL, bSpread: H, Tcr: TcrIn, half: 0.5 * TcrIn, required: reqIn,
        Auls: AulsIn, Asls: AslsIn, A: AIn, Ah: AIn / p.sin,
      },
      outPlane: {
        T: Tout, Tsls: TslsOut, bef: bSpread, aLoad: p.bPerp, bSpread, Tcr: TcrOut, half: 0.5 * TcrOut, required: reqOut,
        Auls: AulsOut, Asls: AslsOut, A: AOut, Ah: AOut,
      },
    };
  }

  // ── §8 Bursting zone and layouts ─────────────────────────────────────────
  const zTop = H - (a / 2 + 0.15 * z);
  const zBot = aBottom + 0.35 * z;
  const zone = { zTop, zBot, h: zTop - zBot };
  let thetaMin = Math.PI / 2;
  for (const p of active) thetaMin = Math.min(thetaMin, p.theta);
  const ctx: LayoutCtx = { input, std, capX, capY, L, B, zone, rhoMin: std.burstRhoMin(thetaMin) };
  const aggX = aggregate(piles, 'X', std.burstAlwaysRequired, B);
  const aggY = aggregate(piles, 'Y', std.burstAlwaysRequired, L);
  const lx = layoutX(ctx, aggX);
  const burstX = lx.layout;
  const burstY = layoutY(ctx, aggY, burstX, lx.zLow, piles);

  // ── Strut limits that depend on θ (AS) or on the bursting steel (ACI) ────
  const aciDistributed =
    burstX.perLayer > 0 && burstY.perLayer > 0 && burstX.fit && burstY.fit &&
    burstX.prov >= burstX.Adesign * (1 - 1e-9) && burstY.prov >= burstY.Adesign * (1 - 1e-9);
  for (const p of piles) {
    let limit = lim.strut;
    let betaS: number | undefined;
    if (standard === 'AS3600') {
      betaS = asBetaS(p.theta);
      limit = lim.strut * betaS;
    } else if (standard === 'ACI318') {
      betaS = aciBetaS(aciDistributed);
      limit = lim.strut * betaS;
    }
    const s = stress(p.strut.Ws * p.strut.b, p.C, limit);
    p.strut = betaS === undefined ? { ...s, Ws: p.strut.Ws, b: p.strut.b } : { ...s, Ws: p.strut.Ws, b: p.strut.b, betaS };
    const limA3 = standard === 'AS3600' || standard === 'ACI318' ? Math.min(lim.ccc, limit) : lim.ccc;
    p.cccA3 = stress(p.ws * p.bPerp, p.C, limA3);
  }
  if (standard === 'ACI318' && !aciDistributed) {
    warnings.push({ code: 'ACI_BETA_S', level: 'warn', text: txt(
      'Thép phân bố chưa thỏa ACI 318-19 23.5: thanh chống lấy β_s = 0.4.',
      'Distributed reinforcement does not satisfy ACI 318-19 23.5: struts use β_s = 0.4.',
    ) });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // Checks (spec §10)
  // ═══════════════════════════════════════════════════════════════════════
  const add = (
    id: string, group: CheckGroup, title: Txt, demand: number, capacity: number, unit: string,
    opts: { status?: CheckStatus; clause?: string; pileId?: string; note?: Txt } = {},
  ) => {
    const ratio = capacity > 0 ? demand / capacity : Infinity;
    const status: CheckStatus = opts.status ?? (ratio <= 1 + 1e-9 ? 'ok' : 'fail');
    const c: Check = { id, group, title, demand: fin(demand), capacity: fin(capacity), unit, ratio, status };
    if (opts.clause) c.clause = opts.clause;
    if (opts.pileId) c.pileId = opts.pileId;
    if (opts.note) c.note = opts.note;
    checks.push(c);
  };
  const addStress = (id: string, group: CheckGroup, title: Txt, s: StressCheck, clauseText: string, pileId?: string) =>
    add(id, group, title, s.sigma, s.limit, 'MPa', { clause: clauseText, pileId, status: s.ok ? 'ok' : 'fail' });

  // Geometry
  for (const p of active) {
    const th = deg(p.theta);
    add(`geo.theta.${p.id}`, 'GEOMETRY', txt(`Góc thanh chống θ ≥ 25° · ${p.id}`, `Strut angle θ ≥ 25° · ${p.id}`), 25, th, '°', {
      status: th < 25 ? 'fail' : th < 30 ? 'warn' : 'ok',
      clause: clause.theta,
      pileId: p.id,
      note: th < 30 && th >= 25 ? txt('θ < 30°: thanh chống thoải, nên tăng H.', 'θ < 30°: flat strut, consider a deeper cap.') : undefined,
    });
  }
  for (const p of active) {
    add(`geo.flex.${p.id}`, 'GEOMETRY', txt(`Đài cứng l ≤ 2d · ${p.id}`, `Rigid cap l ≤ 2d · ${p.id}`), p.l, 2 * d, 'mm', {
      status: p.l > 2 * d ? 'warn' : 'ok',
      pileId: p.id,
      note: txt('Chỉ cảnh báo.', 'Warning only.'),
    });
  }

  // Piles
  const sMin = minPileSpacing(input.piles);
  if (Number.isFinite(sMin)) {
    if (standard === 'TCVN') {
      const bored = input.pileType === 'BORED';
      const need = bored ? D + 1000 : 3 * D;
      add('pile.spacing', 'PILE', txt('Khoảng cách tim cọc kề nhau', 'Spacing of adjacent piles'), need, sMin, 'mm', {
        clause: 'TCVN 10304:2025 8.13',
        note: bored
          ? txt('Cọc khoan nhồi: khoảng hở thông thủy ≥ 1000 mm (s ≥ D + 1000).', 'Bored piles: clear gap ≥ 1000 mm (s ≥ D + 1000).')
          : txt('Cọc ma sát đúc sẵn / PHC: s ≥ 3d.', 'Precast / PHC friction piles: s ≥ 3d.'),
      });
      if (sMin < need - 1e-9) {
        warnings.push({ code: 'SPACING_TCVN10304', level: 'warn', text: txt(
          `Khoảng cách cọc ${f1(sMin, 0)} mm < ${f1(need, 0)} mm (TCVN 10304:2025 8.13).`,
          `Pile spacing ${f1(sMin, 0)} mm < ${f1(need, 0)} mm (TCVN 10304:2025 8.13).`,
        ) });
      }
    } else {
      const need = 2.5 * D;
      add('pile.spacing', 'PILE', txt('Khoảng cách tim cọc kề nhau', 'Spacing of adjacent piles'), need, sMin, 'mm', {
        status: sMin < need - 1e-9 ? 'warn' : 'ok',
        note: txt('Khuyến nghị s ≥ 2.5D (chỉ cảnh báo).', 'Recommended s ≥ 2.5D (warning only).'),
      });
    }
  }
  if (input.pileCapacity !== null) {
    let maxR = -Infinity;
    let maxId = '';
    for (const p of piles) {
      if (p.Rcheck > maxR) {
        maxR = p.Rcheck;
        maxId = p.id;
      }
    }
    add('pile.capacity', 'PILE', txt(`Sức chịu tải cọc · ${maxId}`, `Pile capacity · ${maxId}`), maxR, input.pileCapacity, 'kN', {
      clause: 'TCVN 10304:2025',
      pileId: maxId,
      note: input.includeSelfWeight ? txt('Đã cộng trọng lượng bản thân đài (γ_f = 1.1).', 'Cap self-weight included (γ_f = 1.1).') : undefined,
    });
  }

  // C-C-C node
  addStress('ccc.A1', 'CCC', txt('Nút C-C-C · mặt đỉnh A1', 'C-C-C node · top face A1'), ccc.A1, clause.ccc);
  addStress('ccc.A2x', 'CCC', txt('Nút C-C-C · mặt bên A2 (phương X)', 'C-C-C node · side face A2 (X)'), ccc.A2x, clause.ccc);
  if (TY > 0) addStress('ccc.A2y', 'CCC', txt('Nút C-C-C · mặt bên A2 (phương Y)', 'C-C-C node · side face A2 (Y)'), ccc.A2y, clause.ccc);
  for (const p of active) {
    addStress(`ccc.A3.${p.id}`, 'CCC', txt(`Nút C-C-C · mặt thanh chống A3 · ${p.id}`, `C-C-C node · strut face A3 · ${p.id}`), p.cccA3, clause.ccc, p.id);
  }
  const psi = Mx === 0 && My === 0 ? 1 : 0.75;
  if (standard === 'TCVN') {
    const Aloc = ac * bc;
    const Amax = localArea(0, 0, ac, bc, capX, capY);
    const phiB_ = Math.min(2.5, Math.max(1, 0.8 * Math.sqrt(Amax / Aloc)));
    add('ccc.loc', 'CCC', txt('Nén cục bộ dưới chân cột', 'Local compression under the column'), Nuls, (psi * phiB_ * materials.fcdCap * Aloc) / 1e3, 'kN', {
      clause: 'TCVN 5574:2018 8.1.5.2',
      note: txt(`ψ = ${psi}, φ_b = ${f1(phiB_, 2)}`, `ψ = ${psi}, φ_b = ${f1(phiB_, 2)}`),
    });
  }

  // C-C-T node
  add('cct.chosen', 'CCT', txt(
    chosenOpt ? `Nút C-C-T · chọn phương án PA${chosenOpt.id}` : 'Nút C-C-T · không có phương án đạt (dùng PA4)',
    chosenOpt ? `C-C-T node · option PA${chosenOpt.id} chosen` : 'C-C-T node · no option passes (PA4 used)',
  ), Math.max(node.worst1, node.worst2), 1, '', {
    status: chosenOpt ? 'ok' : 'fail',
    clause: clause.cct,
    note: rowsMinX === 0 ? txt('Thép đáy phương X không bố trí được trong 3 hàng.', 'X bottom bars do not fit in 3 rows.') : undefined,
  });
  for (const p of active) {
    addStress(`cct.${p.id}.A1`, 'CCT', txt(`Nút C-C-T · mặt đầu cọc A1 · ${p.id}`, `C-C-T node · pile-head face A1 · ${p.id}`), p.cct.A1, clause.cct, p.id);
    addStress(`cct.${p.id}.A2`, 'CCT', txt(`Nút C-C-T · mặt thanh chống A2 · ${p.id}`, `C-C-T node · strut face A2 · ${p.id}`), p.cct.A2, clause.cct, p.id);
    if (standard === 'TCVN') {
      const Aloc = Deff * Deff;
      const Amax = localArea(p.x, p.y, Deff, Deff, capX, capY);
      const phiL = Math.min(2.5, Math.max(1, 0.8 * Math.sqrt(Amax / Aloc)));
      add(`cct.${p.id}.loc`, 'CCT', txt(`Nén cục bộ đầu cọc · ${p.id}`, `Local compression at the pile head · ${p.id}`), p.R, (psi * phiL * materials.fcdCap * Aloc) / 1e3, 'kN', {
        clause: 'TCVN 5574:2018 8.1.5.2',
        pileId: p.id,
        note: txt(`ψ = ${psi}, φ_b = ${f1(phiL, 2)}`, `ψ = ${psi}, φ_b = ${f1(phiL, 2)}`),
      });
    }
  }

  // Struts
  for (const p of active) {
    addStress(`strut.${p.id}`, 'STRUT', txt(`Thanh chống · ${p.id}`, `Strut · ${p.id}`), p.strut, clause.strut, p.id);
  }

  // Bottom steel
  const bottomChecks = (b: BottomDirection, span: number, nMaxRow: number) => {
    const D_ = b.dir;
    const rowsUsed = b.rows.length || 1;
    const fullest = ceilE(b.n / rowsUsed);
    add(`bottom.${D_}.fit`, 'BOTTOM', txt(`Thép đáy ${D_} · bố trí được trong ≤ 3 hàng`, `Bottom bars ${D_} · fit in ≤ 3 rows`), fullest, nMaxRow, '', {
      status: b.fit ? 'ok' : 'fail',
      clause: std.clearClause,
    });
    if (b.T > 0) {
      add(`bottom.${D_}.area`, 'BOTTOM', txt(`Thép đáy ${D_} · chịu lực giằng`, `Bottom bars ${D_} · tie force`), b.Areq, b.prov, 'mm²');
    }
    if (b.Amin > 0) {
      add(`bottom.${D_}.rho`, 'BOTTOM', txt(`Thép đáy ${D_} · diện tích tối thiểu`, `Bottom bars ${D_} · minimum area`), b.Amin, b.prov, 'mm²', {
        clause: std.bottomAminClause,
      });
    }
    const first = b.rows[0]?.n ?? b.n;
    const pitch = first > 1 ? span / (first - 1) : Math.max(span, 0);
    add(`bottom.${D_}.spacing`, 'BOTTOM', txt(`Thép đáy ${D_} · khoảng cách tối đa`, `Bottom bars ${D_} · maximum spacing`), pitch, std.bottomSMax, 'mm', {
      clause: std.bottomSMaxClause,
    });
  };
  bottomChecks(bottomX, spanBX, nMaxRowX);
  bottomChecks(bottomY, spanBY, nMaxRowY);

  // Bursting
  add('burst.zone', 'BURST', txt('Vùng rải bursting h > φ', 'Bursting zone h > φ'), input.phiBurst, zone.h, 'mm', {
    status: zone.h > input.phiBurst ? 'ok' : 'fail',
  });
  const burstChecks = (bl: BurstLayout) => {
    const D_ = bl.dir;
    if (bl.perLayer <= 0 && !bl.required) return;
    if (bl.zones.length > 0) {
      // Y bars spread by zones: the smallest clear gap between neighbouring bars against the standard's minimum
      const minGap = std.clearMinH(bl.phi);
      add(`burst.${D_}.fit`, 'BURST', txt(`Thép bursting ${D_} · bố trí được (khoảng hở ≥ tối thiểu)`, `Bursting bars ${D_} · fit (clear gap ≥ minimum)`), minGap, bl.clearH ?? Math.max(bl.span, 0), 'mm', {
        status: bl.fit ? 'ok' : 'fail',
        clause: std.clearClause,
      });
    } else {
      const nMaxStd = bl.span >= 0 ? floorE(bl.span / (bl.phi + std.clearMinH(bl.phi))) + 1 : 0;
      add(`burst.${D_}.fit`, 'BURST', txt(`Thép bursting ${D_} · bố trí được (khoảng hở ≥ tối thiểu)`, `Bursting bars ${D_} · fit (clear gap ≥ minimum)`), bl.perLayer, nMaxStd, '', {
        status: bl.fit ? 'ok' : 'fail',
        clause: std.clearClause,
      });
    }
    if (bl.required) {
      add(`burst.${D_}.area`, 'BURST', txt(`Thép bursting ${D_} · diện tích (đã quy đổi ngang)`, `Bursting bars ${D_} · area (horizontal equivalent)`), bl.Aforce, bl.prov, 'mm²', {
        clause: clause.burst,
      });
    }
    if (bl.rhoMin > 0 && bl.perLayer > 0) {
      add(`burst.${D_}.rho`, 'BURST', txt(`Thép bursting ${D_} · hàm lượng tối thiểu mỗi lớp`, `Bursting bars ${D_} · minimum ratio per layer`), bl.rhoMin * 100, bl.rho * 100, '%', {
        clause: std.burstRhoClause ?? undefined,
      });
    }
    if (bl.perLayer > 0) {
      const pitch = bl.pitch ?? Math.max(bl.span, 0);
      const over = pitch > std.burstSMaxH + 1e-9;
      const allowed = D_ === 'Y' && input.sMaxOverride !== null && pitch <= input.sMaxOverride + 1e-9;
      // Y bars: only the required steel is placed (user decision 26/12/2026), so a pitch above s_max,h is reported as
      // a warning, not a failure
      const byForce = D_ === 'Y' && bl.zones.length > 0 && !allowed;
      add(`burst.${D_}.sMaxH`, 'BURST', txt(`Thép bursting ${D_} · bước ngang tối đa`, `Bursting bars ${D_} · maximum pitch`), pitch, std.burstSMaxH, 'mm', {
        status: over ? (allowed || byForce ? 'warn' : 'fail') : 'ok',
        clause: std.burstSMaxHClause,
        note: over && allowed
          ? txt('Theo bước tối đa do người dùng đặt.', "Follows the user's maximum pitch.")
          : over && byForce
            ? txt('Chỉ đặt lượng thép yêu cầu, rải đều trên hình chiếu thanh chống: bước ngang lớn hơn s_max,h của tiêu chuẩn, kỹ sư cần xem xét.', 'Only the required steel is placed, evenly over the strut projections: the pitch exceeds the s_max,h of the standard; for the engineer to review.')
            : undefined,
      });
      if (bl.layers > 1 && bl.clearV !== null) {
        add(`burst.${D_}.clearV`, 'BURST', txt(`Thép bursting ${D_} · khoảng hở giữa các lớp`, `Bursting bars ${D_} · clear gap between layers`), std.clearMinV(bl.phi), bl.clearV, 'mm', {
          clause: std.clearClause,
        });
      }
    }
  };
  burstChecks(burstX);
  burstChecks(burstY);

  // Detailing
  const phiMax = Math.max(input.phiBottom, input.phiBurst);
  const coverNeed = std.coverMin(phiMax);
  const coverWarn = std.coverWarn !== null && cover >= coverNeed && cover < std.coverWarn;
  add('det.cover', 'DETAILING', txt('Lớp bảo vệ tối thiểu', 'Minimum cover'), coverNeed, cover, 'mm', {
    status: cover < coverNeed - 1e-9 ? 'fail' : coverWarn ? 'warn' : 'ok',
    clause: std.coverClause,
    note: coverWarn ? txt(`Bê tông đổ tiếp xúc đất nên có lớp bảo vệ ≥ ${std.coverWarn} mm.`, `Concrete cast against soil should have ≥ ${std.coverWarn} mm cover.`) : undefined,
  });
  const toB = (v: number) => (standard === 'TCVN' ? v : v / 0.8);
  const capB = toB(input.concreteCap);
  const pileB = toB(input.concretePile);
  const pileNeed = input.pileType === 'PHC' ? 22.5 : 15;
  const approx = standard === 'TCVN' ? '' : ' (quy đổi B ≈ f_ck/0.8)';
  const approxEn = standard === 'TCVN' ? '' : ' (converted B ≈ f_ck/0.8)';
  add('det.concrete', 'DETAILING', txt(`Cấp bê tông đài ≥ B15${approx}`, `Cap concrete ≥ B15${approxEn}`), 15, capB, '', {
    status: capB < 15 - 1e-9 ? 'warn' : 'ok',
    clause: 'TCVN 10304:2025 6.9',
  });
  add('det.concrete.pile', 'DETAILING', txt(`Cấp bê tông cọc ≥ B${pileNeed}${approx}`, `Pile concrete ≥ B${pileNeed}${approxEn}`), pileNeed, pileB, '', {
    status: pileB < pileNeed - 1e-9 ? 'warn' : 'ok',
    clause: 'TCVN 10304:2025 8.3',
  });
  if (coverWarn) {
    warnings.push({ code: 'ACI_COVER', level: 'warn', text: txt(
      `Lớp bảo vệ ${f1(cover, 0)} mm < 75 mm (ACI 318-19 20.5.1.3.1, bê tông đổ tiếp xúc đất).`,
      `Cover ${f1(cover, 0)} mm < 75 mm (ACI 318-19 20.5.1.3.1, concrete cast against soil).`,
    ) });
  }
  if (lx.increased) {
    warnings.push({ code: 'BURST_LAYERS_INCREASED', level: 'info', text: txt(
      `Thép bursting phương X tăng lên ${burstX.layers} lớp do vượt số thanh tối đa mỗi lớp.`,
      `X bursting bars increased to ${burstX.layers} layers (too many bars per layer).`,
    ) });
  }

  const failCount = checks.filter((c) => c.status === 'fail').length;
  const AbBurst = aPhi(input.phiBurst);
  const kg = (len: number, count: number, area: number) => Math.max(0, len) * count * area * STEEL_DENSITY * 1e-9;
  return {
    ok: true,
    errors: [],
    input,
    materials,
    geometry: { z, centroid: { x: xg, y: yg }, sumX2, sumY2, sumXY, capX, capY, zone },
    piles,
    ccc,
    cctOptions,
    cctChosen: chosenOpt ? chosenOpt.id : null,
    bottom: { X: bottomX, Y: bottomY },
    burst: { X: burstX, Y: burstY },
    checks,
    warnings,
    allOk: failCount === 0,
    failCount,
    quantities: {
      concreteM3: L * B * H * 1e-9,
      bottomSteelKg: kg(bottomX.barLength, bottomX.n, AbB) + kg(bottomY.barLength, bottomY.n, AbB),
      burstSteelKg: kg(burstX.barLength, burstX.layers * burstX.perLayer, AbBurst) + kg(burstY.barLength, burstY.layers * burstY.perLayer, AbBurst),
      formworkM2: 2 * (L + B) * H * 1e-6,
    },
  };
}

/** End points of a strut for drawings and 3D: top = sub-node centre at z = H − a/2, bottom = pile centre at z = a_bottom. */
export function strutPoints(p: PileResult, result: DesignResult): { top: [number, number, number]; bottom: [number, number, number] } {
  const { H, a, aBottom } = result.input;
  return { top: [p.xc, p.yc, H - a / 2], bottom: [p.x, p.y, aBottom] };
}
