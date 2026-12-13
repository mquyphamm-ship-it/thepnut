/**
 * Auto-fix and cost optimisation (spec §13).
 *
 * Cost = concrete (price by class) + steel (bottom + bursting, from the engine's bar layout) + formwork + excavation,
 * with V_exc = 1.25·V_concrete. Three strategies, each verified by a full calculate() (feasible ⇔ result.allOk):
 *   REBAR_ONLY               keep geometry and concrete; φ bursting ∈ PHI_BURST_OPTIONS × φ bottom ∈ BOTTOM_PHI_OPTIONS;
 *   UPGRADE_CONCRETE_KEEP_H  keep H; walk up the standard's concrete classes and re-pick both bar sizes;
 *   GLOBAL_MIN_COST          H ∈ [H − 400; H + 1000] step 50 × concrete classes × a small bar-size set.
 *
 * Speed: checks that no bar size can change (C-C-C faces, θ, pile spacing, the strongest C-C-T option PA4, the strut
 * with PA4…) are screened with one calculation per (H, class); bursting and bottom bars are then searched separately
 * (their checks and steel masses are independent), and every pick is confirmed by a full calculation. Results are
 * cached per (H, class, φ bursting, φ bottom). Pure functions, no React.
 */
import { PHI_BURST_OPTIONS } from './defaults';
import { calculate } from './engine';
import { concreteLabel, STANDARDS } from './standards';
import type { Check, DesignInput, DesignResult, StandardId, Txt } from './types';

// ═════════════════════════════════════════════════════════════════════════════
// Unit rates and cost
// ═════════════════════════════════════════════════════════════════════════════

export interface CostUnitRates {
  /**
   * VND per m³, keyed by concrete label: 'B30' (TCVN), 'C30/37' (EC2), "f'c 32" (AS 3600 / ACI 318), 'fck 30'.
   * A class without its own key is priced by equivalent strength (B ≈ f_ck/0.8 ≈ f'_c/0.8, spec §4), interpolated
   * linearly between the nearest keys and extrapolated beyond the table.
   */
  concretePerM3: Record<string, number>;
  /** VND per kg of placed reinforcement. */
  rebarPerKg: number;
  /** VND per m² of side formwork. */
  formworkPerM2: number;
  /** VND per m³ of excavation (V_exc = 1.25·V_concrete). */
  excavationPerM3: number;
}

/** Default Vietnamese unit rates (document of 06/11 §1.2, spec §13). */
export const DEFAULT_VN_COST_RATES: CostUnitRates = {
  concretePerM3: { B25: 1450000, B30: 1580000, B35: 1720000, B40: 1890000, B45: 2100000, B50: 2350000 },
  rebarPerKg: 22500,
  formworkPerM2: 280000,
  excavationPerM3: 320000,
};

export interface CostBreakdown {
  concreteM3: number;
  /** Bottom + bursting steel of the engine's layout, kg. */
  steelKg: number;
  concrete: number;
  steel: number;
  /** Formwork + excavation, VND. */
  formworkExcavation: number;
  total: number;
}

/** Excavated volume per m³ of cap concrete. */
export const EXCAVATION_FACTOR = 1.25;

const finite = (v: number) => (Number.isFinite(v) ? v : 0);

/** Equivalent TCVN class B of a concrete value of any standard (B ≈ f_ck,cube; f_ck ≈ f'_c ≈ 0.8·B). */
export const equivalentB = (standard: StandardId, value: number) => (standard === 'TCVN' ? value : value / 0.8);

/** Equivalent B of a price key: 'B30' → 30, 'C30/37' → 37.5, "f'c 32" | "f'c = 32 MPa" → 40, 'fck 30' → 37.5. */
function keyB(key: string): number | null {
  const k = key.trim();
  let m = /^B\s*(\d+(?:\.\d+)?)$/i.exec(k);
  if (m) return Number(m[1]);
  m = /^C\s*(\d+(?:\.\d+)?)\s*\/\s*\d+/i.exec(k);
  if (m) return Number(m[1]) / 0.8;
  m = /^(?:f'?c|fck|f_ck|f'_c)\b\D*(\d+(?:\.\d+)?)/i.exec(k);
  if (m) return Number(m[1]) / 0.8;
  return null;
}

/**
 * Price of 1 m³ of cap concrete. An exact key (the class label, "f'c 32", 'fck 30') wins; otherwise the price is
 * interpolated by equivalent strength between the keys, and extrapolated with the slope of the end segments.
 */
export function concreteRate(rates: CostUnitRates, standard: StandardId, value: number): number {
  const table = rates.concretePerM3 ?? {};
  const v = Number.isFinite(value) ? value : 0;
  const plain = String(Math.round(v * 100) / 100);
  for (const key of [concreteLabel(standard, v), `f'c ${plain}`, `fck ${plain}`]) {
    const price = table[key];
    if (typeof price === 'number' && Number.isFinite(price)) return price;
  }
  const pts: [number, number][] = [];
  for (const [key, price] of Object.entries(table)) {
    const b = keyB(key);
    if (b !== null && Number.isFinite(b) && typeof price === 'number' && Number.isFinite(price)) pts.push([b, price]);
  }
  if (pts.length === 0) return 0;
  pts.sort((a, b) => a[0] - b[0]);
  if (pts.length === 1) return pts[0][1];
  const b = equivalentB(standard, v);
  // segment [i − 1, i] around b; the end segments extrapolate
  let i = 1;
  while (i < pts.length - 1 && pts[i][0] < b) i++;
  const [b0, p0] = pts[i - 1];
  const [b1, p1] = pts[i];
  const price = b1 === b0 ? p1 : p0 + ((p1 - p0) * (b - b0)) / (b1 - b0);
  return Math.max(0, price);
}

/** Cost of a calculated design. Invalid results (ok = false) have no steel. */
export function costOf(result: DesignResult, rates: CostUnitRates): CostBreakdown {
  const q = result.quantities;
  const concreteM3 = Math.max(0, finite(q.concreteM3));
  const steelKg = Math.max(0, finite(q.bottomSteelKg) + finite(q.burstSteelKg));
  const concrete = concreteM3 * concreteRate(rates, result.input.standard, result.input.concreteCap);
  const steel = steelKg * finite(rates.rebarPerKg);
  const formworkExcavation =
    Math.max(0, finite(q.formworkM2)) * finite(rates.formworkPerM2) + EXCAVATION_FACTOR * concreteM3 * finite(rates.excavationPerM3);
  return { concreteM3, steelKg, concrete, steel, formworkExcavation, total: concrete + steel + formworkExcavation };
}

// ═════════════════════════════════════════════════════════════════════════════
// Strategies
// ═════════════════════════════════════════════════════════════════════════════

export type StrategyType = 'REBAR_ONLY' | 'UPGRADE_CONCRETE_KEEP_H' | 'GLOBAL_MIN_COST';

export interface OptimizationCandidate {
  strategy: StrategyType;
  title: Txt;
  description: Txt;
  feasible: boolean;
  /** Why no design passes (feasible = false). */
  reason?: Txt;
  /** The proposed input (the current input when not feasible). */
  input: DesignInput;
  result: DesignResult;
  cost: CostBreakdown;
  /** cost.total − current total, VND (negative = saving). */
  delta: number;
  /** delta / current total × 100. */
  deltaPct: number;
  /** Human-readable list of the changed inputs ("H: 1300 → 1450 mm"). Empty when not feasible. */
  changes: Txt[];
}

/** Bottom bar diameters tried by the optimizer, mm. */
export const BOTTOM_PHI_OPTIONS = [16, 18, 20, 22, 25, 28, 32];
/** Small bar sets of the global search (the current sizes are always added). */
const GLOBAL_BURST_PHI = [12, 16, 20, 25];
const GLOBAL_BOTTOM_PHI = [20, 25, 28, 32];
/** Global search range around the current depth, mm. */
export const GLOBAL_H_RANGE = { below: 400, above: 1000, step: 50 } as const;
export const SWEEP_H_RANGE = { below: 400, above: 600, step: 50 } as const;

type Blocker = 'INPUT' | 'PILE' | 'THETA' | 'CCC' | 'CRUSH' | 'BOTTOM' | 'BURST' | 'COVER' | 'OTHER';

const t = (vi: string, en: string): Txt => ({ vi, en });

const BLOCKER_TEXT: Record<Blocker, Txt> = {
  INPUT: t('Số liệu đầu vào có lỗi — sửa lỗi trước khi tối ưu.', 'The input has errors — fix them before optimising.'),
  PILE: t(
    'Khoảng cách hoặc sức chịu tải cọc không đạt — cần đổi bố trí cọc (ngoài phạm vi tối ưu).',
    'Pile spacing or pile capacity fails — change the pile layout (outside the optimiser’s scope).',
  ),
  THETA: t(
    'Thanh chống quá thoải (θ < 25°) ở mọi phương án — cần tăng H hoặc giảm khoảng cách cọc.',
    'Struts are too flat (θ < 25°) in every option — increase H or reduce the pile spacing.',
  ),
  CCC: t(
    'Nút C-C-C dưới chân cột quá tải ở mọi phương án — cần tăng kích thước cột hoặc chiều sâu nút a.',
    'The C-C-C node under the column is overloaded in every option — enlarge the column or the node depth a.',
  ),
  CRUSH: t(
    'Thanh chống bị ép vỡ ở mọi phương án — cần tăng H hoặc kích thước cọc.',
    'Struts crush in every option — increase H or the pile size.',
  ),
  BOTTOM: t(
    'Thép đáy không xếp được trong 3 hàng với mọi đường kính — cần tăng bề rộng đài hoặc giảm khoảng hở thép đáy.',
    'Bottom bars do not fit in 3 rows with any diameter — widen the cap or reduce the bottom clear gap.',
  ),
  BURST: t(
    'Thép bursting không bố trí được với mọi đường kính — cần tăng kích thước đài hoặc giảm khoảng hở thép bursting.',
    'Bursting bars cannot be placed with any diameter — enlarge the cap or reduce the bursting clear gap.',
  ),
  COVER: t('Lớp bảo vệ không đạt với mọi đường kính — tăng lớp bảo vệ.', 'Cover fails with every diameter — increase the cover.'),
  OTHER: t('Không tìm được phương án đạt.', 'No passing design found.'),
};

/** Group of a failing check, in the order of how hard it is to fix. */
const BLOCKER_ORDER: Blocker[] = ['INPUT', 'PILE', 'THETA', 'CCC', 'CRUSH', 'BOTTOM', 'BURST', 'COVER', 'OTHER'];

function blockerOf(c: Check): Blocker {
  const id = c.id;
  if (id.startsWith('pile.')) return 'PILE';
  if (id.startsWith('geo.')) return 'THETA';
  if (id === 'ccc.A1' || id.startsWith('ccc.A2') || id === 'ccc.loc') return 'CCC';
  if (id.startsWith('ccc.A3') || id.startsWith('cct.') || id.startsWith('strut.')) return 'CRUSH';
  if (id.startsWith('bottom.')) return 'BOTTOM';
  if (id.startsWith('burst.')) return 'BURST';
  if (id.startsWith('det.')) return 'COVER';
  return 'OTHER';
}

/** Most fundamental blocker among the failing checks of a result (null when allOk). */
function worstBlocker(r: DesignResult): Blocker | null {
  if (!r.ok) return 'INPUT';
  let best: Blocker | null = null;
  for (const c of r.checks) {
    if (c.status !== 'fail') continue;
    const b = blockerOf(c);
    if (best === null || BLOCKER_ORDER.indexOf(b) < BLOCKER_ORDER.indexOf(best)) best = b;
  }
  return best;
}

/**
 * Failures that no bar size can remove (screened before searching bars). Exact for every standard:
 * C-C-C faces (A3 too, except ACI whose strut limit depends on the bursting steel), θ, pile checks, local compression,
 * the strongest C-C-T option PA4 and the strut stress with PA4's node (the smallest possible).
 */
function hardBlocker(r: DesignResult): Blocker | null {
  if (!r.ok) return 'INPUT';
  const aci = r.input.standard === 'ACI318';
  let found: Blocker | null = null;
  const note = (b: Blocker) => {
    if (found === null || BLOCKER_ORDER.indexOf(b) < BLOCKER_ORDER.indexOf(found)) found = b;
  };
  for (const c of r.checks) {
    if (c.status !== 'fail') continue;
    const id = c.id;
    if (id.startsWith('pile.')) note('PILE');
    else if (id.startsWith('geo.theta')) note('THETA');
    else if (id === 'ccc.A1' || id.startsWith('ccc.A2') || id === 'ccc.loc') note('CCC');
    else if (id.startsWith('ccc.A3') && !aci) note('CRUSH');
    else if (/^cct\..+\.loc$/.test(id)) note('CRUSH');
  }
  const pa4 = r.cctOptions[3];
  if (pa4 && !pa4.ok) note('CRUSH');
  if (pa4) {
    for (const p of r.piles) {
      if (!p.active) continue;
      const Ws = p.lb * p.sin + pa4.wt * p.cos;
      const sigma = (p.C * 1e3) / (Ws * pa4.b);
      const best = aci && p.strut.betaS ? (p.strut.limit * 0.75) / p.strut.betaS : p.strut.limit;
      if (Ws > 0 && sigma > best * (1 + 1e-9)) note('CRUSH');
    }
  }
  return found;
}

interface Evaluated {
  input: DesignInput;
  result: DesignResult;
  cost: CostBreakdown;
}

interface SearchContext {
  base: DesignInput;
  rates: CostUnitRates;
  cache: Map<string, Evaluated>;
}

function evalAt(ctx: SearchContext, H: number, concrete: number, phiBurst: number, phiBottom: number): Evaluated {
  const key = `${H}|${concrete}|${phiBurst}|${phiBottom}`;
  const hit = ctx.cache.get(key);
  if (hit) return hit;
  const input: DesignInput = { ...ctx.base, H, concreteCap: concrete, phiBurst, phiBottom };
  const result = calculate(input);
  const ev = { input, result, cost: costOf(result, ctx.rates) };
  ctx.cache.set(key, ev);
  return ev;
}

/** How far a candidate is from the current input (tie-break: fewer, smaller changes first). */
function distance(base: DesignInput, i: DesignInput): number {
  return (
    Math.abs(i.H - base.H) / 50 +
    Math.abs(i.concreteCap - base.concreteCap) / 5 +
    (i.phiBurst !== base.phiBurst ? 0.5 : 0) +
    (i.phiBottom !== base.phiBottom ? 0.5 : 0)
  );
}

function better(ctx: SearchContext, a: Evaluated, b: Evaluated | null): boolean {
  if (!b) return true;
  const d = a.cost.total - b.cost.total;
  if (d < -0.5) return true;
  if (d > 0.5) return false;
  return distance(ctx.base, a.input) < distance(ctx.base, b.input);
}

const uniqSorted = (list: number[]) => [...new Set(list.filter((v) => Number.isFinite(v) && v > 0))].sort((a, b) => a - b);

interface SearchOutcome {
  best: Evaluated | null;
  blocker: Blocker | null;
}

/**
 * Cheapest passing pair (φ bursting, φ bottom) at a fixed (H, class).
 * Bursting checks and bursting steel depend on φ bursting only, bottom checks and bottom steel on φ bottom only,
 * so the cheapest bursting size passing every bursting check is picked first, then the bottom size is searched
 * with full checks (cover, ACI β_s) — retrying the next bursting sizes only when such a coupled check fails.
 */
function searchBars(ctx: SearchContext, H: number, concrete: number, burstSet: number[], bottomSet: number[]): SearchOutcome {
  const { base } = ctx;
  const pre = evalAt(ctx, H, concrete, base.phiBurst, base.phiBottom);
  const hard = hardBlocker(pre.result);
  if (hard) return { best: null, blocker: hard };

  const burstOk: { phi: number; kg: number }[] = [];
  for (const phi of burstSet) {
    const ev = evalAt(ctx, H, concrete, phi, base.phiBottom);
    if (!ev.result.ok) continue;
    if (ev.result.checks.some((c) => c.status === 'fail' && c.group === 'BURST')) continue;
    burstOk.push({ phi, kg: ev.result.quantities.burstSteelKg });
  }
  if (burstOk.length === 0) return { best: null, blocker: 'BURST' };
  burstOk.sort((a, b) => a.kg - b.kg || Math.abs(a.phi - base.phiBurst) - Math.abs(b.phi - base.phiBurst));

  let blocker: Blocker | null = null;
  const tries = Math.min(3, burstOk.length);
  for (let k = 0; k < tries; k++) {
    const phiB = burstOk[k].phi;
    let best: Evaluated | null = null;
    let coupled = false;
    let fewest = Infinity;
    for (const phiO of bottomSet) {
      const ev = evalAt(ctx, H, concrete, phiB, phiO);
      if (ev.result.allOk) {
        if (better(ctx, ev, best)) best = ev;
        continue;
      }
      const fails = ev.result.checks.filter((c) => c.status === 'fail');
      if (fails.some((c) => c.id === 'det.cover' || (base.standard === 'ACI318' && (c.group === 'STRUT' || c.id.startsWith('ccc.A3'))))) {
        coupled = true;
      }
      if (fails.length < fewest) {
        fewest = fails.length;
        blocker = worstBlocker(ev.result);
      }
    }
    if (best) return { best, blocker: null };
    if (!coupled) break;
  }
  return { best: null, blocker: blocker ?? 'OTHER' };
}

/** Non-steel cost of a cap of depth H and concrete class c (concrete + formwork + excavation), VND. */
function nonSteelCost(ctx: SearchContext, L: number, B: number, H: number, concrete: number): number {
  const V = (L * B * H) / 1e9;
  const rate = concreteRate(ctx.rates, ctx.base.standard, concrete);
  return V * rate + ((2 * (L + B) * H) / 1e6) * ctx.rates.formworkPerM2 + EXCAVATION_FACTOR * V * ctx.rates.excavationPerM3;
}

interface HeightOutcome {
  best: Evaluated | null;
  blocker: Blocker | null;
}

/**
 * Best design at depth H over the given concrete classes (ascending). The full bar search runs on the lowest class
 * that clears the bar-independent checks; higher classes first try the bar sizes found there (one calculation) and
 * fall back to a full search only when those fail. Classes whose non-steel cost already exceeds `incumbent` are skipped.
 */
function bestAtHeight(
  ctx: SearchContext, H: number, classes: number[], burstSet: number[], bottomSet: number[], incumbent: Evaluated | null,
  L: number, B: number,
): HeightOutcome {
  let best: Evaluated | null = null;
  let blocker: Blocker | null = null;
  let bars: { phiBurst: number; phiBottom: number } | null = null;
  const limit = () => {
    const a = best;
    const b = incumbent;
    if (a && b) return Math.min(a.cost.total, b.cost.total);
    return a ? a.cost.total : b ? b.cost.total : Infinity;
  };
  for (const c of classes) {
    if (nonSteelCost(ctx, L, B, H, c) >= limit()) continue;
    if (bars) {
      const ev = evalAt(ctx, H, c, bars.phiBurst, bars.phiBottom);
      if (ev.result.allOk) {
        if (better(ctx, ev, best)) best = ev;
        continue;
      }
    }
    const s = searchBars(ctx, H, c, burstSet, bottomSet);
    if (s.best) {
      if (better(ctx, s.best, best)) best = s.best;
      if (!bars) bars = { phiBurst: s.best.input.phiBurst, phiBottom: s.best.input.phiBottom };
    } else {
      blocker = s.blocker;
    }
  }
  return { best, blocker };
}

// ── Texts ────────────────────────────────────────────────────────────────────

const mmTxt = (v: number) => `${Math.round(v)} mm`;

function changesOf(base: DesignInput, next: DesignInput): Txt[] {
  const out: Txt[] = [];
  if (next.H !== base.H) out.push(t(`H: ${mmTxt(base.H)} → ${mmTxt(next.H)}`, `H: ${mmTxt(base.H)} → ${mmTxt(next.H)}`));
  if (next.concreteCap !== base.concreteCap) {
    const a = concreteLabel(base.standard, base.concreteCap);
    const b = concreteLabel(base.standard, next.concreteCap);
    out.push(t(`Bê tông đài: ${a} → ${b}`, `Cap concrete: ${a} → ${b}`));
  }
  if (next.phiBottom !== base.phiBottom) {
    out.push(t(`φ thép đáy: ${base.phiBottom} → ${next.phiBottom} mm`, `Bottom bar φ: ${base.phiBottom} → ${next.phiBottom} mm`));
  }
  if (next.phiBurst !== base.phiBurst) {
    out.push(t(`φ thép bursting: ${base.phiBurst} → ${next.phiBurst} mm`, `Bursting bar φ: ${base.phiBurst} → ${next.phiBurst} mm`));
  }
  if (out.length === 0) out.push(t('Giữ nguyên số liệu hiện tại', 'Keep the current input'));
  return out;
}

function candidateOf(
  strategy: StrategyType, title: Txt, description: Txt, base: Evaluated, found: Evaluated | null, reason: Txt | undefined,
): OptimizationCandidate {
  const pick = found ?? base;
  const baseTotal = base.cost.total;
  const delta = found ? pick.cost.total - baseTotal : 0;
  return {
    strategy,
    title,
    description,
    feasible: !!found,
    ...(found ? {} : { reason: reason ?? BLOCKER_TEXT.OTHER }),
    input: pick.input,
    result: pick.result,
    cost: pick.cost,
    delta,
    deltaPct: baseTotal > 0 ? (delta / baseTotal) * 100 : 0,
    changes: found ? changesOf(base.input, found.input) : [],
  };
}

const prefixed = (pre: Txt, b: Blocker | null): Txt => {
  const m = BLOCKER_TEXT[b ?? 'OTHER'];
  return t(`${pre.vi}${m.vi}`, `${pre.en}${m.en}`);
};

/**
 * The three Auto-fix strategies, always in the order REBAR_ONLY, UPGRADE_CONCRETE_KEEP_H, GLOBAL_MIN_COST.
 * A strategy is feasible only when its design passes every check (result.allOk).
 */
export function optimize(input: DesignInput, rates: CostUnitRates): OptimizationCandidate[] {
  const baseResult = calculate(input);
  const base: Evaluated = { input, result: baseResult, cost: costOf(baseResult, rates) };
  // Candidates start from the normalised input (piles regenerated, auto-size), as the engine uses it.
  const ctx: SearchContext = { base: { ...baseResult.input }, rates, cache: new Map() };
  ctx.cache.set(`${ctx.base.H}|${ctx.base.concreteCap}|${ctx.base.phiBurst}|${ctx.base.phiBottom}`, { ...base, input: ctx.base });
  const std = STANDARDS[ctx.base.standard] ?? STANDARDS.EC2;
  const H0 = ctx.base.H;
  const c0 = ctx.base.concreteCap;
  const label = (v: number) => concreteLabel(ctx.base.standard, v);
  const { L, B } = base.result.input;

  const titles = {
    rebar: t('Chỉ đổi đường kính thép', 'Change bar sizes only'),
    upgrade: t('Nâng cấp bê tông, giữ H', 'Upgrade concrete, keep H'),
    global: t('Tổng chi phí nhỏ nhất', 'Minimum total cost'),
  };
  const burstFull = uniqSorted([...PHI_BURST_OPTIONS, ctx.base.phiBurst]);
  const bottomFull = uniqSorted([...BOTTOM_PHI_OPTIONS, ctx.base.phiBottom]);
  const descRebar = t(
    `Giữ H = ${mmTxt(H0)} và bê tông ${label(c0)}; chọn φ thép đáy (${bottomFull[0]}…${bottomFull[bottomFull.length - 1]} mm) và φ bursting (${burstFull[0]}…${burstFull[burstFull.length - 1]} mm) có chi phí nhỏ nhất.`,
    `Keep H = ${mmTxt(H0)} and ${label(c0)} concrete; pick the cheapest bottom bar φ (${bottomFull[0]}…${bottomFull[bottomFull.length - 1]} mm) and bursting bar φ (${burstFull[0]}…${burstFull[burstFull.length - 1]} mm).`,
  );

  if (!base.result.ok) {
    const reason = BLOCKER_TEXT.INPUT;
    return [
      candidateOf('REBAR_ONLY', titles.rebar, descRebar, base, null, reason),
      candidateOf('UPGRADE_CONCRETE_KEEP_H', titles.upgrade, t('Giữ H, nâng cấp bê tông đài.', 'Keep H, upgrade the cap concrete.'), base, null, reason),
      candidateOf('GLOBAL_MIN_COST', titles.global, t('Đổi H, cấp bê tông và φ thép.', 'Vary H, concrete class and bar sizes.'), base, null, reason),
    ];
  }

  // ── 1. REBAR_ONLY ────────────────────────────────────────────────────────
  const rebar = searchBars(ctx, H0, c0, burstFull, bottomFull);
  const rebarCand = candidateOf(
    'REBAR_ONLY', titles.rebar, descRebar, base, rebar.best,
    rebar.best ? undefined : prefixed(t('Chỉ đổi thép không đủ: ', 'Changing bars is not enough: '), rebar.blocker),
  );

  // ── 2. UPGRADE_CONCRETE_KEEP_H ───────────────────────────────────────────
  const upClasses = uniqSorted([...std.concreteOptions.map((o) => o.value).filter((v) => v >= c0), c0]);
  const up = bestAtHeight(ctx, H0, upClasses, burstFull, bottomFull, null, L, B);
  let upBlocker = up.blocker;
  if (!up.best) {
    const top = upClasses[upClasses.length - 1];
    upBlocker = hardBlocker(evalAt(ctx, H0, top, ctx.base.phiBurst, ctx.base.phiBottom).result) ?? up.blocker;
  }
  const upTop = label(upClasses[upClasses.length - 1]);
  const upCand = candidateOf(
    'UPGRADE_CONCRETE_KEEP_H', titles.upgrade,
    t(
      `Giữ H = ${mmTxt(H0)}; nâng cấp bê tông đài từ ${label(c0)} đến ${upTop} theo danh sách của tiêu chuẩn và chọn lại φ thép.`,
      `Keep H = ${mmTxt(H0)}; upgrade the cap concrete from ${label(c0)} up to ${upTop} along the standard's list and re-pick the bar sizes.`,
    ),
    base, up.best,
    up.best ? undefined : prefixed(t(`Kể cả bê tông ${upTop}: `, `Even with ${upTop} concrete: `), upBlocker),
  );

  // ── 3. GLOBAL_MIN_COST ───────────────────────────────────────────────────
  const allClasses = uniqSorted([...std.concreteOptions.map((o) => o.value), c0]);
  const burstSmall = uniqSorted([...GLOBAL_BURST_PHI, ctx.base.phiBurst]);
  const bottomSmall = uniqSorted([...GLOBAL_BOTTOM_PHI, ctx.base.phiBottom]);
  const heights: number[] = [];
  for (let H = H0 - GLOBAL_H_RANGE.below; H <= H0 + GLOBAL_H_RANGE.above + 1e-9; H += GLOBAL_H_RANGE.step) {
    if (H > 0) heights.push(Math.round(H * 1000) / 1000);
  }
  let incumbent: Evaluated | null = null;
  for (const e of [rebar.best, up.best]) if (e && better(ctx, e, incumbent)) incumbent = e;
  for (const H of heights) {
    const r = bestAtHeight(ctx, H, allClasses, burstSmall, bottomSmall, incumbent, L, B);
    if (r.best && better(ctx, r.best, incumbent)) incumbent = r.best;
  }
  const hLo = heights[0] ?? H0;
  const hHi = heights[heights.length - 1] ?? H0;
  const cLo = label(allClasses[0]);
  const cHi = label(allClasses[allClasses.length - 1]);
  let globalBlocker: Blocker | null = null;
  if (!incumbent) {
    const top = evalAt(ctx, hHi, allClasses[allClasses.length - 1], ctx.base.phiBurst, ctx.base.phiBottom);
    globalBlocker = hardBlocker(top.result) ?? searchBars(ctx, hHi, allClasses[allClasses.length - 1], burstSmall, bottomSmall).blocker;
  }
  const globalCand = candidateOf(
    'GLOBAL_MIN_COST', titles.global,
    t(
      `Đổi H trong ${hLo}…${hHi} mm (bước ${GLOBAL_H_RANGE.step} mm), bê tông ${cLo}…${cHi} và φ thép; chọn phương án đạt có tổng chi phí nhỏ nhất.`,
      `Vary H over ${hLo}…${hHi} mm (step ${GLOBAL_H_RANGE.step} mm), concrete ${cLo}…${cHi} and bar sizes; pick the passing design with the lowest total cost.`,
    ),
    base, incumbent,
    incumbent ? undefined : prefixed(t(`Với H đến ${hHi} mm và bê tông đến ${cHi}: `, `With H up to ${hHi} mm and concrete up to ${cHi}: `), globalBlocker),
  );

  return [rebarCand, upCand, globalCand];
}

// ═════════════════════════════════════════════════════════════════════════════
// Cost against depth
// ═════════════════════════════════════════════════════════════════════════════

export interface SweepPoint {
  H: number;
  /** Every check passes at this depth (with the current materials and bars). */
  ok: boolean;
  /** Concrete + formwork + excavation, VND (rises with H). */
  concreteCost: number;
  /** Bottom + bursting steel, VND (falls with H). */
  steelCost: number;
  total: number;
}

/**
 * Cost of the current design for H from H − 400 to H + 600 mm in 50 mm steps, keeping the materials and bar sizes.
 * Depths that make the input invalid (e.g. z ≤ 0) are left out.
 */
export function heightSweep(input: DesignInput, rates: CostUnitRates): SweepPoint[] {
  const points: SweepPoint[] = [];
  const H0 = input.H;
  if (!Number.isFinite(H0)) return points;
  for (let H = H0 - SWEEP_H_RANGE.below; H <= H0 + SWEEP_H_RANGE.above + 1e-9; H += SWEEP_H_RANGE.step) {
    if (H <= 0) continue;
    const r = calculate({ ...input, H });
    if (!r.ok) continue;
    const c = costOf(r, rates);
    points.push({ H: Math.round(H * 1000) / 1000, ok: r.allOk, concreteCost: c.concrete + c.formworkExcavation, steelCost: c.steel, total: c.total });
  }
  return points;
}
