import { describe, expect, it } from 'vitest';
import { REFERENCE_INPUT } from './defaults';
import { calculate, normalizeInput, strutPoints } from './engine';
import { generatePiles } from './piles';
import { referenceCalc, REF_DEFAULTS, type RefInput } from './reference/dai2cocReference';
import type { DesignInput, DesignResult, PileXY } from './types';

// ═════════════════════════════════════════════════════════════════════════════
// Helpers
// ═════════════════════════════════════════════════════════════════════════════

/** Relative tolerance 0.1 % (spec §15.1), with a tiny absolute floor for values near zero. */
function near(actual: number, expected: number, label: string, rel = 1e-3) {
  const tol = rel * Math.abs(expected) + 1e-9;
  if (!(Math.abs(actual - expected) <= tol)) {
    throw new Error(`${label}: engine ${actual} ≠ oracle ${expected}`);
  }
}
function nearList(actual: number[], expected: number[], label: string) {
  expect(actual.length, `${label} length`).toBe(expected.length);
  actual.forEach((v, i) => near(v, expected[i], `${label}[${i}]`));
}

/** Seeded PRNG (mulberry32) so the randomised cases are reproducible. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The reference tool's inputs as an app input (EC2, 2 square piles, manual L × B, no moments). */
function toInput(p: RefInput, sMaxOverride: number | null = null): DesignInput {
  return {
    ...REFERENCE_INPUT,
    standard: 'EC2',
    concreteCap: p.fck,
    concretePile: p.fckp,
    steel: p.fyk,
    pileShape: 'SQUARE',
    pileType: 'PRECAST',
    D: p.D,
    arrangement: 'P2',
    sx: p.s,
    sy: p.s,
    piles: [],
    ac: p.ac,
    bc: p.bc,
    L: p.L,
    B: p.B,
    H: p.H,
    autoSize: false,
    Nuls: p.Nuls,
    Nsls: p.Nsls,
    Mx: 0,
    My: 0,
    aBottom: p.abot,
    a: p.a,
    cover: p.cover,
    phiBottom: p.phiB,
    clearBottom: p.clrB,
    rowPitch: p.t,
    phiBurst: p.phiS,
    clearBurst: p.clrL,
    sigmaS: p.sigS,
    sMaxOverride,
  };
}

/** Every number in the result except Check.ratio (and the echoed user input) must be finite. */
function findNonFinite(value: unknown, path = 'result', out: string[] = []): string[] {
  if (path === 'result.input') return out;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) out.push(`${path} = ${value}`);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => findNonFinite(v, `${path}[${i}]`, out));
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (k === 'ratio' && /checks\[\d+\]$/.test(path)) continue;
      findNonFinite(v, `${path}.${k}`, out);
    }
  }
  return out;
}

/**
 * Compares the engine with the reference tool on every quantity of task §"differential test".
 * Mapping: oracle dirL ↔ pile.burst.inPlane / result.burst.X; oracle dirB (sum of both struts) ↔ Σ outPlane / result.burst.Y.
 * Oracle coordinates run from the cap corner (0…L, 0…B); the engine's from the column centre.
 */
function compareWithOracle(r: DesignResult, o: ReturnType<typeof referenceCalc>, checkY: boolean) {
  const p = o.p as RefInput;
  expect(r.ok, JSON.stringify(r.errors)).toBe(true);
  expect(o.err).toEqual([]);
  expect(r.piles).toHaveLength(2);

  // §3 STM
  near(r.geometry.z, o.z, 'z');
  for (const q of r.piles) {
    near(q.R, o.R, `${q.id}.R`);
    near(q.l, o.Lng, `${q.id}.Lng`);
    near(q.theta, o.th, `${q.id}.θ`);
    near(q.C, o.C, `${q.id}.C`);
    near(q.T, o.T, `${q.id}.T`);
    near(q.ws, o.ws, `${q.id}.ws`);
  }
  near(r.bottom.X.T, o.T, 'T_X');
  near(r.bottom.X.Areq, o.AsBot, 'AsBot');
  expect(r.bottom.X.n, 'nBot').toBe(o.nBot);
  expect(r.bottom.X.rowsMin, 'rowsMin').toBe(o.rowsMin);
  expect(r.bottom.X.fit, 'botFit').toBe(o.botFit);
  near(r.bottom.X.prov, o.botProv, 'botProv');

  // §4 C-C-C
  near(r.materials.limits.ccc, o.mc.f2cd, 'f2cd');
  near(r.materials.limits.pileHead, o.f2cdHead, 'f2cdHead');
  near(r.ccc.A1.A, o.ccc[0].A, 'ccc.A1.A');
  near(r.ccc.A1.sigma, o.ccc[0].sig, 'ccc.A1.σ');
  expect(r.ccc.A1.ok).toBe(o.ccc[0].ok);
  near(r.ccc.A2x.A, o.ccc[1].A, 'ccc.A2.A');
  near(r.ccc.A2x.sigma, o.ccc[1].sig, 'ccc.A2.σ');
  expect(r.ccc.A2x.ok).toBe(o.ccc[1].ok);
  for (const q of r.piles) {
    near(q.cccA3.A, o.ccc[2].A, `${q.id}.ccc.A3.A`);
    near(q.cccA3.sigma, o.ccc[2].sig, `${q.id}.ccc.A3.σ`);
    near(q.cccA3.limit, o.ccc[2].lim, `${q.id}.ccc.A3.lim`);
    expect(q.cccA3.ok).toBe(o.ccc[2].ok);
  }

  // §4 C-C-T: all four options and the chosen one
  expect(r.cctChosen, 'chosen PA').toBe(o.chosen ? o.chosen.id : null);
  expect(r.cctOptions).toHaveLength(4);
  r.cctOptions.forEach((opt, k) => {
    const oo = o.opts[k];
    const q = r.piles[0];
    expect(opt.id).toBe(oo.id);
    expect(opt.rows).toBe(oo.rows);
    near(opt.b, oo.b, `PA${oo.id}.b`);
    near(opt.wt, oo.wt, `PA${oo.id}.wt`);
    near(p.D * opt.b, oo.A1, `PA${oo.id}.A1`);
    near(opt.worst1 * r.materials.limits.pileHead, oo.sig1, `PA${oo.id}.σ1`);
    near(p.D * q.sin + opt.wt * q.cos, oo.a12, `PA${oo.id}.a12`);
    near((p.D * q.sin + opt.wt * q.cos) * opt.b, oo.A2, `PA${oo.id}.A2`);
    near(opt.worst2 * r.materials.limits.cct, oo.sig2, `PA${oo.id}.σ2`);
    expect(opt.ok, `PA${oo.id}.ok`).toBe(oo.ok);
    expect(opt.considered, `PA${oo.id}.considered`).toBe(oo.considered);
  });
  for (const q of r.piles) {
    near(q.cct.b, o.node.b, `${q.id}.cct.b`);
    near(q.cct.wt, o.node.wt, `${q.id}.cct.wt`);
    near(q.cct.A1.A, o.node.A1, `${q.id}.cct.A1`);
    near(q.cct.A1.sigma, o.node.sig1, `${q.id}.cct.σ1`);
    near(q.cct.A1.limit, o.node.lim1, `${q.id}.cct.lim1`);
    near(q.cct.a12, o.node.a12, `${q.id}.cct.a12`);
    near(q.cct.A2.A, o.node.A2, `${q.id}.cct.A2`);
    near(q.cct.A2.sigma, o.node.sig2, `${q.id}.cct.σ2`);
    near(q.cct.A2.limit, o.node.lim2, `${q.id}.cct.lim2`);
  }

  // Strut
  for (const q of r.piles) {
    near(q.Lstrut, o.st.Lstrut, `${q.id}.Lstrut`);
    near(q.lb, o.st.lb, `${q.id}.lb`);
    near(q.strut.Ws, o.st.Ws, `${q.id}.Ws`);
    near(q.strut.b, o.st.b, `${q.id}.strut.b`);
    near(q.strut.sigma, o.st.sig, `${q.id}.strut.σ`);
    near(q.strut.limit, o.st.lim, `${q.id}.strut.lim`);
    expect(q.strut.ok).toBe(o.st.ok);
  }

  // §5 Bursting forces
  near(r.materials.fct, o.fct, 'fct');
  const L = o.dirL;
  for (const q of r.piles) {
    const c = q.burst.inPlane;
    near(c.aLoad, L.aL, `${q.id}.aL`);
    near(c.T, L.T, `${q.id}.T_L`);
    near(c.Tsls, L.Tsls, `${q.id}.T_L,sls`);
    near(c.bef, L.bef, `${q.id}.bef_L`);
    near(c.Tcr, L.Tcr, `${q.id}.Tcr_L`);
    near(c.half, L.half, `${q.id}.half_L`);
    expect(c.required, `${q.id}.req_L`).toBe(L.req);
    near(c.Auls, L.Auls, `${q.id}.Auls_L`);
    near(c.Asls, L.Asls, `${q.id}.Asls_L`);
    near(c.A, L.A, `${q.id}.A_L`);
    near(c.Ah, L.Ah, `${q.id}.Ah_L`);
  }
  near(r.burst.X.Aforce, L.Ah, 'burst.X.Aforce');
  expect(r.burst.X.required, 'burst.X.required').toBe(L.req);

  const B = o.dirB;
  const out = r.piles.map((q) => q.burst.outPlane);
  near(out[0].T + out[1].T, B.T, 'T_B (both struts)');
  near(out[0].Tsls + out[1].Tsls, B.Tsls, 'T_B,sls');
  for (const c of out) {
    near(c.bef, B.bef, 'bef_B');
    near(c.Tcr, B.Tcr, 'Tcr_B');
    near(c.half, B.half, 'half_B');
  }
  near(out[0].Auls + out[1].Auls, B.Auls, 'Auls_B');
  near(out[0].Asls + out[1].Asls, B.Asls, 'Asls_B');
  near(out[0].A + out[1].A, B.A, 'A_B');
  near(r.burst.Y.Aforce, B.A, 'burst.Y.Aforce');
  expect(r.burst.Y.required, 'burst.Y.required').toBe(B.req);

  // §6 Zone
  near(r.geometry.zone.zTop, o.zone.zTop, 'zTop');
  near(r.geometry.zone.zBot, o.zone.zBot, 'zBot');
  near(r.geometry.zone.h, o.zone.h, 'zone h');

  // L-direction (X) layout
  const X = r.burst.X;
  const Ld = o.Ld;
  expect(X.layers, 'X.layers').toBe(Ld.layers);
  expect(X.perLayer, 'X.per').toBe(Ld.per);
  near(X.sv, Ld.s, 'X.s');
  nearList(X.z, Ld.z, 'X.z');
  nearList(X.pos, Ld.ys.map((y: number) => y - p.B / 2), 'X.ys');
  near(X.span, Ld.span, 'X.span');
  near(X.prov, Ld.prov, 'X.prov');
  expect(X.fit, 'X.fit').toBe(Ld.fit);
  if (Ld.clearH === null) expect(X.clearH).toBeNull();
  else near(X.clearH as number, Ld.clearH, 'X.clearH');

  // Bottom rows (laid out with the rows of the chosen node)
  expect(r.bottom.X.rows).toHaveLength(o.botRows.length);
  r.bottom.X.rows.forEach((row, i) => {
    const oo = o.botRows[i];
    near(row.z, oo.z, `bottom row ${i} z`);
    expect(row.n).toBe(oo.n);
    nearList(row.pos, oo.ys.map((y: number) => y - p.B / 2), `bottom row ${i} ys`);
    if (oo.clear === null) expect(row.clear).toBeNull();
    else near(row.clear as number, oo.clear, `bottom row ${i} clear`);
  });

  // B-direction (Y) layout, only when the run uses sMaxOverride = t1
  if (checkY) {
    const Y = r.burst.Y;
    const Bd = o.Bd;
    expect(Y.layers, 'Y.layers').toBe(Bd.layers);
    nearList(Y.z, Bd.z, 'Y.z');
    expect(Y.perLayer, 'Y.per').toBe(Bd.per);
    nearList(Y.pos, Bd.xs.map((x: number) => x - p.L / 2), 'Y.xs');
    if (Bd.pitch === null) expect(Y.pitch).toBeNull();
    else near(Y.pitch as number, Bd.pitch, 'Y.pitch');
    near(Y.prov, Bd.prov, 'Y.prov');
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. Reference example of the 2-pile tool (spec §15.1)
// ═════════════════════════════════════════════════════════════════════════════

describe('2-pile reference example (EC2, tool 20/11)', () => {
  const r = calculate(REFERENCE_INPUT);
  const o = referenceCalc(REF_DEFAULTS);
  const p1 = r.piles[0];

  it('REFERENCE_INPUT equals the tool defaults', () => {
    expect(normalizeInput(REFERENCE_INPUT)).toEqual(normalizeInput({ ...toInput(REF_DEFAULTS), autoSize: true }));
  });

  it('matches every quantity of referenceCalc() (default sMaxOverride = null, X layout)', () => {
    compareWithOracle(r, o, false);
  });

  it('matches the referenceCalc() B layout with sMaxOverride = 100 (= t1): 4 layers × 26Φ16 = 20910 mm²', () => {
    const r100 = calculate({ ...REFERENCE_INPUT, sMaxOverride: 100 });
    compareWithOracle(r100, o, true);
    expect(r100.burst.Y.layers).toBe(4);
    expect(r100.burst.Y.perLayer).toBe(26);
    near(r100.burst.Y.prov, 20910, 'prov Y', 1e-3);
  });

  it('reproduces the printed numbers of spec §15.1', () => {
    near((p1.theta * 180) / Math.PI, 53.96, 'θ', 2e-4);
    near(p1.R, 2300, 'R');
    near(r.geometry.z, 1134.0, 'z');
    near(p1.C, 2844.3, 'C', 1e-4);
    near(p1.T, 1673.3, 'T', 1e-4);
    near(r.bottom.X.Areq, 3849, 'As', 2e-4);
    expect(r.bottom.X.n).toBe(8);
    expect(r.bottom.X.rowsMin).toBe(2);
    expect(r.cctChosen).toBe(3);
    near(r.ccc.A1.sigma, 18.4, 'C-C-C A1', 5e-4);
    near(r.ccc.A2x.sigma, 18.59, 'C-C-C A2', 5e-4);
    near(p1.cccA3.sigma, 18.47, 'C-C-C A3', 5e-4);
    near(r.materials.limits.ccc, 19.04, 'f2cd', 5e-4);
    near(p1.cct.A1.sigma, 8.82, 'C-C-T A1', 1e-3);
    near(p1.cct.A2.sigma, 9.25, 'C-C-T A2', 1e-3);
    near(p1.strut.sigma, 6.1, 'strut σ', 1e-3);
    near(p1.strut.limit, 11.42, 'strut limit', 5e-4);
    near(p1.burst.inPlane.T, 593.1, 'T_L', 1e-4);
    near(p1.burst.inPlane.half, 475.1, 'T_b,cr/2', 1e-4);
    expect(p1.burst.inPlane.required).toBe(true);
    near(r.burst.X.Aforce, 4535, 'A_ngang', 2e-4);
    expect(r.burst.X.layers).toBe(4);
    expect(r.burst.X.perLayer).toBe(6);
    near(r.burst.X.prov, 4825, 'A_prov L', 2e-4);
    near(r.piles[0].burst.outPlane.T + r.piles[1].burst.outPlane.T, 406.3, 'T_B', 2e-4);
    expect(r.burst.Y.required).toBe(true);
    near(r.burst.Y.Aforce, 2032, 'A_B', 5e-4);
    near(r.geometry.zone.zBot, 472.9, 'zBot', 1e-4);
    near(r.geometry.zone.zTop, 1039.9, 'zTop', 1e-4);
    expect(r.allOk).toBe(true);
  });

  // Default B layout (spec §8.3/8.4): per layer = max(force 3, ratio 0, s_max,h 300 mm → ⌈2484/300⌉ + 1 = 10)
  //   ⇒ 4 layers × 10Φ16 = 8042 mm² (old tool with t1 = 100: 4 × 26Φ16 = 20910 mm²; required 2032 mm²).
  it('default Y layout (EC2): only the required steel, evenly over each strut projection — 4 layers × (2 + 2)Φ16 = 3217 mm² ≥ 2032 mm²', () => {
    // user decision 26/12/2026: Y bars = max(force, ρ_min), spread evenly over the strut projection from the sub-node
    // under the column (x_c = ±a_c/4 = ±125) to the pile centre (±950); s_max,h is only checked (warning)
    const Y = r.burst.Y;
    const Ab = (Math.PI * 16 * 16) / 4;
    expect(Y.layers).toBe(4);
    expect(Y.governs).toBe('force');
    expect(Y.zones.map((zn) => [zn.x0, zn.x1, zn.piles])).toEqual([[-950, -125, ['P1']], [125, 950, ['P2']]]);
    for (const zn of Y.zones) {
      near(zn.A, 2032 / 2, `A ${zn.piles[0]}`, 1e-3); // each strut carries its own out-of-plane share
      expect(zn.perF).toBe(Math.ceil(zn.A / (4 * Ab))); // ⌈1016/(4·201.1)⌉ = 2
      expect(zn.n).toBe(2);
      near(zn.pitch, 825 / 2, 'pitch');
    }
    expect(Y.perLayer).toBe(4);
    expect(Y.pos).toEqual([-950 + 825 / 4, -950 + (3 * 825) / 4, 125 + 825 / 4, 125 + (3 * 825) / 4]);
    near(Y.Aforce, 2032, 'A force Y', 1e-3);
    near(Y.AforceSides, 2032, 'side sum Y', 1e-3);
    near(Y.prov, 4 * 4 * Ab, 'prov Y');
    expect(Y.prov).toBeLessThan(8042); // the former 4 × 10Φ16 at the 300 mm pitch
    const pitch = r.checks.find((c) => c.id === 'burst.Y.sMaxH');
    expect(pitch?.status).toBe('warn');
    expect(r.checks.find((c) => c.id === 'burst.Y.fit')?.status).toBe('ok');
    expect(r.allOk).toBe(true);
  });

  it('gives quantities from the bar layout', () => {
    near(r.quantities.concreteM3, 2.6 * 0.7 * 1.3, 'V');
    near(r.quantities.formworkM2, 2 * (2.6 + 0.7) * 1.3, 'formwork');
    const kg = (len: number, n: number, d: number) => (len * n * Math.PI * d * d * 7850e-9) / 4;
    const bottom = kg(2600 - 100 + 500, 8, 25) + kg(700 - 100 + 500, r.bottom.Y.n, 25);
    near(r.quantities.bottomSteelKg, bottom, 'bottom kg');
    const burst = kg(2600 - 100 + 320, 24, 16) + kg(700 - 100 + 320, 16, 16); // X 4 × 6Φ16, Y 4 × 4Φ16
    near(r.quantities.burstSteelKg, burst, 'burst kg');
  });

  it('has stable check ids, no fatal error and finite numbers', () => {
    const ids = r.checks.map((c) => c.id);
    for (const id of ['geo.theta.P1', 'geo.flex.P2', 'pile.spacing', 'ccc.A1', 'ccc.A2x', 'ccc.A3.P1', 'cct.chosen', 'cct.P1.A1', 'cct.P2.A2',
      'strut.P1', 'bottom.X.fit', 'bottom.X.rho', 'bottom.X.spacing', 'bottom.Y.fit', 'bottom.Y.spacing', 'burst.zone', 'burst.X.fit',
      'burst.X.area', 'burst.X.sMaxH', 'burst.X.clearV', 'burst.Y.fit', 'burst.Y.area', 'burst.Y.sMaxH', 'det.cover', 'det.concrete']) {
      expect(ids).toContain(id);
    }
    expect(ids).not.toContain('ccc.A2y'); // T_Y = 0 for 2 piles
    expect(new Set(ids).size).toBe(ids.length);
    expect(findNonFinite(r)).toEqual([]);
    for (const c of r.checks) {
      expect(c.title.vi.length).toBeGreaterThan(0);
      expect(c.title.en.length).toBeGreaterThan(0);
    }
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. Randomised 2-pile inputs vs the oracle
// ═════════════════════════════════════════════════════════════════════════════

/**
 * Random valid 2-pile inputs, kept only where the reference tool's rules and the app's rules coincide
 * (documented app decisions, spec §1/§8): A_min of the bottom bars does not govern, the X-bar count
 * is not raised by s_max,h = 300 mm, and B ≤ b_c + l_b so that b_spread = B as in the tool.
 */
function randomCases(seed: number, count: number): RefInput[] {
  const rnd = mulberry32(seed);
  const step = (lo: number, hi: number, s: number) => lo + s * Math.floor(rnd() * (Math.floor((hi - lo) / s) + 1));
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const cases: RefInput[] = [];
  let guard = 0;
  while (cases.length < count && guard++ < 20000) {
    const D = step(300, 600, 50);
    const s = step(Math.ceil((2.5 * D) / 50) * 50, 4 * D, 50);
    const ac = step(300, 800, 50);
    const bc = step(300, 800, 50);
    const B = Math.max(D + 2 * step(100, 250, 25), bc + 100);
    const L = s + D + 2 * step(100, 250, 25);
    const Nuls = step(500, 9000, 100);
    const p: RefInput = {
      ac, bc, D, s, B, L,
      H: step(700, 1800, 50),
      fck: pick([25, 30, 35, 40, 45, 50]),
      fckp: pick([25, 30, 35, 40, 45, 50]),
      fyk: pick([400, 500]),
      Nuls,
      Nsls: Math.round(Nuls * (0.65 + 0.15 * rnd())),
      abot: step(60, 100, 1),
      a: step(120, 260, 10),
      cover: step(40, 75, 5),
      phiB: pick([16, 20, 22, 25, 28]),
      clrB: step(60, 120, 10),
      t: step(80, 120, 10),
      phiS: pick([12, 14, 16, 18, 20]),
      t1: step(100, 200, 25),
      clrL: step(60, 120, 10),
      sigS: step(150, 250, 25),
    };
    const o = referenceCalc(p);
    if (o.err.length) continue;
    const fctm = 0.3 * Math.pow(p.fck, 2 / 3);
    const Amin = Math.max((0.26 * fctm) / p.fyk, 0.0013) * p.B * (p.H - p.abot);
    if (o.AsBot < Amin) continue;
    if (o.dirL.req && o.Ld.per < Math.ceil(o.Ld.span / 300 - 1e-9) + 1) continue;
    if (p.B > p.bc + o.st.lb) continue;
    cases.push(p);
  }
  return cases;
}

describe('randomised 2-pile inputs vs referenceCalc()', () => {
  const cases = randomCases(20261120, 16);

  it('generates at least 8 cases covering several branches', () => {
    expect(cases.length).toBeGreaterThanOrEqual(8);
    const outs = cases.map((p) => referenceCalc(p));
    // variety: several node options (incl. none), bursting needed / not needed, extra X layers
    expect(new Set(outs.map((o) => (o.chosen ? o.chosen.id : 0))).size).toBeGreaterThanOrEqual(3);
    expect(outs.some((o) => !o.dirL.req)).toBe(true);
    expect(outs.some((o) => !o.dirB.req)).toBe(true);
    expect(outs.some((o) => o.Ld.inc)).toBe(true);
    expect(outs.some((o) => o.rowsMin === 0)).toBe(true);
  });

  cases.forEach((p, i) => {
    it(`case ${i + 1}: D ${p.D}, s ${p.s}, ${p.ac}×${p.bc}, B ${p.B}, H ${p.H}, C${p.fck}, N ${p.Nuls} kN`, () => {
      const o = referenceCalc(p);
      compareWithOracle(calculate(toInput(p)), o, false);
      compareWithOracle(calculate(toInput(p, p.t1)), o, true);
    });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. N-pile behaviour (spec §5, §15.2)
// ═════════════════════════════════════════════════════════════════════════════

const nPile = (patch: Partial<DesignInput>): DesignInput => ({
  ...REFERENCE_INPUT,
  arrangement: 'P4',
  sx: 1800,
  sy: 1800,
  D: 600,
  ac: 600,
  bc: 600,
  H: 1500,
  Nuls: 9000,
  Nsls: 6800,
  phiBottom: 25,
  ...patch,
});

describe('N-pile caps', () => {
  it('P4 symmetric: 4 identical struts and T_X = T_Y', () => {
    const r = calculate(nPile({}));
    expect(r.ok).toBe(true);
    expect(r.piles).toHaveLength(4);
    const [a, ...rest] = r.piles;
    for (const q of rest) {
      near(q.R, a.R, 'R');
      near(q.theta, a.theta, 'θ');
      near(q.C, a.C, 'C');
      near(q.T, a.T, 'T');
      near(q.l, a.l, 'l');
      near(q.burst.inPlane.T, a.burst.inPlane.T, 'T_in');
      near(q.burst.outPlane.T, a.burst.outPlane.T, 'T_out');
      near(q.strut.sigma, a.strut.sigma, 'σ strut');
    }
    near(a.R, 2250, 'R = N/4');
    near(r.bottom.X.T, r.bottom.Y.T, 'T_X = T_Y');
    near(r.bottom.X.T, 2 * a.Tx, 'T_X = 2·T_x');
    near(r.burst.X.Aforce, r.burst.Y.Aforce, 'A_force X = Y');
    near(Math.abs(a.ux), Math.SQRT1_2, '|u_x|');
    expect(r.checks.map((c) => c.id)).toContain('ccc.A2y');
    expect(findNonFinite(r)).toEqual([]);
  });

  it('P5: centre pile has θ = 90° and gives no tie force', () => {
    const r = calculate(nPile({ arrangement: 'P5' }));
    expect(r.ok).toBe(true);
    const c = r.piles.find((q) => q.x === 0 && q.y === 0);
    expect(c).toBeDefined();
    if (!c) return;
    expect(c.id).toBe('P3');
    near(c.theta, Math.PI / 2, 'θ');
    expect(c.l).toBe(0);
    expect(c.T).toBe(0);
    expect(c.Tx).toBe(0);
    expect(c.Ty).toBe(0);
    near(c.C, c.R, 'C = R');
    near(c.R, 9000 / 5, 'R = N/5');
    // tie forces come from the 4 corner piles only
    const corner = r.piles.find((q) => q.id === 'P1');
    near(r.bottom.X.T, 2 * (corner?.Tx ?? 0), 'T_X from corners');
    expect(findNonFinite(r)).toEqual([]);
  });

  it('Mx / My: reactions follow TCVN 10304 eq. (3) and ΣR = N', () => {
    const Mx = 800;
    const My = -1300;
    const r = calculate(nPile({ arrangement: 'P6', sx: 1800, sy: 1800, Mx, My, Nuls: 12000, Nsls: 9000 }));
    expect(r.ok).toBe(true);
    const n = r.piles.length;
    const sumX2 = r.piles.reduce((s, q) => s + q.x * q.x, 0);
    const sumY2 = r.piles.reduce((s, q) => s + q.y * q.y, 0);
    for (const q of r.piles) {
      near(q.R, 12000 / n + (Mx * 1e3 * q.y) / sumY2 + (My * 1e3 * q.x) / sumX2, `${q.id}.R`);
      near(q.Rsls, (q.R * 9000) / 12000, `${q.id}.Rsls`);
    }
    near(r.piles.reduce((s, q) => s + q.R, 0), 12000, 'ΣR');
    near(r.geometry.sumX2, sumX2, 'Σx²');
    near(r.geometry.sumY2, sumY2, 'Σy²');
    // My < 0 loads the −x side, Mx > 0 loads the +y side
    const heavy = r.piles.reduce((m, q) => (q.R > m.R ? q : m));
    expect(heavy.x).toBeLessThan(0);
    expect(heavy.y).toBeGreaterThan(0);
  });

  it('eccentric group: moments are taken about the pile-group centroid', () => {
    const piles: PileXY[] = [
      { id: 'P1', x: -600, y: 1200 },
      { id: 'P2', x: -600, y: -1200 },
      { id: 'P3', x: 1800, y: 1200 },
      { id: 'P4', x: 1800, y: -1200 },
    ];
    const r = calculate(nPile({ arrangement: 'CUSTOM', piles, Mx: 0, My: 0, Nuls: 12800, autoSize: true }));
    expect(r.ok).toBe(true);
    near(r.geometry.centroid.x, 600, 'x_g');
    // N at the column (x = 0) is 600 mm left of the centroid → left piles carry more
    const left = r.piles.filter((q) => q.x < 0);
    const right = r.piles.filter((q) => q.x > 0);
    near(left[0].R, 3200 + (12800 * 0.6 * 1e3 * 1200) / (4 * 1200 * 1200), 'R left');
    near(right[0].R, 3200 - (12800 * 0.6 * 1e3 * 1200) / (4 * 1200 * 1200), 'R right');
    near(r.piles.reduce((s, q) => s + q.R, 0), 12800, 'ΣR');
  });

  it('P3 equilateral: equal sides, equal reactions, centroid on the column', () => {
    const r = calculate(nPile({ arrangement: 'P3', sx: 1800 }));
    expect(r.ok).toBe(true);
    const [a, b, c] = r.piles;
    const d = (u: PileXY, v: PileXY) => Math.hypot(u.x - v.x, u.y - v.y);
    near(d(a, b), 1800, 'P1–P2', 1e-3);
    near(d(b, c), 1800, 'P2–P3', 1e-3);
    near(d(a, c), 1800, 'P1–P3', 1e-3);
    // coordinates are rounded to 1 mm, so the centroid sits 0.33 mm off the column: R differs by < 0.1 %
    for (const q of r.piles) near(q.R, 3000, `${q.id}.R`, 1e-3);
    near(r.piles.reduce((s, q) => s + q.R, 0), 9000, 'ΣR');
    expect(Math.abs(r.geometry.centroid.x)).toBeLessThan(1);
    expect(Math.abs(r.geometry.centroid.y)).toBeLessThan(1);
    expect(findNonFinite(r)).toEqual([]);
  });

  it('CUSTOM eccentric group (VN preset 06 geometry, TCVN) runs without NaN', () => {
    const input: DesignInput = {
      ...REFERENCE_INPUT,
      name: 'VN_PRESET_06',
      standard: 'TCVN',
      concreteCap: 35,
      concretePile: 35,
      steel: 400,
      pileShape: 'CIRCULAR',
      pileType: 'BORED',
      D: 800,
      arrangement: 'CUSTOM',
      piles: [
        { id: 'P1', x: -600, y: 1200 },
        { id: 'P2', x: -600, y: -1200 },
        { id: 'P3', x: 1800, y: 1200 },
        { id: 'P4', x: 1800, y: -1200 },
      ],
      ac: 800,
      bc: 800,
      L: 4200,
      B: 3800,
      H: 1900,
      autoSize: false,
      Nuls: 12800,
      Nsls: 9800,
      Mx: 400,
      My: 2800,
      aBottom: 180,
      a: 300,
      cover: 75,
      phiBottom: 25,
      phiBurst: 16,
    };
    const r = calculate(input);
    expect(r.ok, JSON.stringify(r.errors)).toBe(true);
    expect(findNonFinite(r)).toEqual([]);
    near(r.piles.reduce((s, q) => s + q.R, 0), 12800, 'ΣR');
    expect(r.geometry.capX[0]).toBeCloseTo(-1500, 6);
    expect(r.geometry.capX[1]).toBeCloseTo(2700, 6);
    expect(r.checks.some((c) => c.id === 'ccc.loc')).toBe(true);
    expect(r.checks.some((c) => c.id === 'cct.P1.loc')).toBe(true);
    expect(r.checks.some((c) => c.id === 'burst.X.rho')).toBe(true); // TCVN 10.4.14, H ≥ 700
  });

  it('tension piles form no strut and raise PILE_TENSION', () => {
    const r = calculate(nPile({ arrangement: 'P4', Nuls: 2000, Nsls: 1500, My: 3000 }));
    expect(r.ok).toBe(true);
    const tension = r.piles.filter((q) => !q.active);
    expect(tension.length).toBe(2);
    for (const q of tension) {
      expect(q.C).toBe(0);
      expect(q.T).toBe(0);
    }
    expect(r.warnings.some((w) => w.code === 'PILE_TENSION')).toBe(true);
    expect(findNonFinite(r)).toEqual([]);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. Standards inside the engine
// ═════════════════════════════════════════════════════════════════════════════

describe('standards in the engine', () => {
  it('AS 3600: strut limit uses β_s(θ) per strut', () => {
    const r = calculate({ ...REFERENCE_INPUT, standard: 'AS3600', concreteCap: 40, concretePile: 40, steel: 500 });
    expect(r.ok).toBe(true);
    const p = r.piles[0];
    const cot = Math.cos(p.theta) / Math.sin(p.theta);
    const beta = Math.min(1, Math.max(0.3, 1 / (1 + 0.66 * cot * cot)));
    near(p.strut.betaS ?? -1, beta, 'β_s');
    near(p.strut.limit, 0.6 * beta * 0.9 * 40, 'strut limit');
    near(p.cccA3.limit, Math.min(0.6 * 0.9 * 40, 0.6 * beta * 0.9 * 40), 'A3 limit');
  });

  it('ACI 318: node limits and β_s from the provided bursting steel', () => {
    const r = calculate({ ...REFERENCE_INPUT, standard: 'ACI318', concreteCap: 42, concretePile: 42, steel: 420 });
    expect(r.ok).toBe(true);
    near(r.materials.limits.ccc, 0.75 * 0.85 * 42, 'ccc');
    near(r.materials.limits.cct, 0.75 * 0.85 * 0.8 * 42, 'cct');
    near(r.ccc.A1.limit, 0.75 * 0.85 * 42, 'A1 limit');
    const p = r.piles[0];
    expect(p.strut.betaS).toBe(0.75);
    near(p.strut.limit, 0.75 * 0.85 * 0.75 * 42, 'strut limit');
    expect(r.burst.X.required).toBe(true);
    expect(r.burst.Y.required).toBe(true);
    expect(r.burst.X.rhoMin).toBeGreaterThan(0.0025);
    expect(r.burst.X.rho).toBeGreaterThanOrEqual(r.burst.X.rhoMin - 1e-12);
  });

  it('TCVN: R_b-based limits, local compression and nominal bursting bars', () => {
    const r = calculate({ ...REFERENCE_INPUT, standard: 'TCVN', concreteCap: 40, concretePile: 40, steel: 400 });
    expect(r.ok).toBe(true);
    near(r.materials.fcdCap, 22.0, 'R_b');
    near(r.materials.limits.ccc, (1 - 29 / 250) * 22, 'node');
    near(r.materials.fydTie, 350, 'R_s');
    near(r.materials.fydBurst, 280, 'R_sw');
    near(r.materials.fct, 2.1, 'R_bt,n');
    expect(r.checks.map((c) => c.id)).toEqual(expect.arrayContaining(['ccc.loc', 'cct.P1.loc', 'cct.P2.loc']));
    expect(r.burst.X.sMaxH).toBe(400);
    expect(r.burst.X.rhoMin).toBe(0.0005);
  });

  it('TCVN rejects classes outside the table', () => {
    const r = calculate({ ...REFERENCE_INPUT, standard: 'TCVN', concreteCap: 33, steel: 400 });
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThan(0);
    expect(findNonFinite(r)).toEqual([]);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. Validation, normalisation, robustness, speed
// ═════════════════════════════════════════════════════════════════════════════

describe('validation and normalisation', () => {
  it('normalizeInput regenerates piles and auto-sizes the cap', () => {
    const n = normalizeInput({ ...REFERENCE_INPUT, sx: 2100, piles: [], L: 1, B: 1 });
    expect(n.piles).toEqual([{ id: 'P1', x: -1050, y: 0 }, { id: 'P2', x: 1050, y: 0 }]);
    expect(n.L).toBe(2100 + 400 + 300);
    expect(n.B).toBe(700);
    const manual = normalizeInput({ ...REFERENCE_INPUT, autoSize: false, L: 3000, B: 900 });
    expect(manual.L).toBe(3000);
    expect(manual.B).toBe(900);
  });

  it('normalizeInput keeps CUSTOM coordinates and fills missing fields', () => {
    const piles = [{ id: 'A', x: -700, y: 10 }, { id: 'B', x: 800, y: -5 }];
    const partial = { ...REFERENCE_INPUT, arrangement: 'CUSTOM', piles } as Partial<DesignInput>;
    delete partial.sigmaS;
    const n = normalizeInput(partial as DesignInput);
    expect(n.piles).toEqual(piles);
    expect(n.sigmaS).toBe(150);
    const dup = normalizeInput({ ...REFERENCE_INPUT, arrangement: 'CUSTOM', piles: [{ id: 'X', x: -900, y: 0 }, { id: 'X', x: 900, y: 0 }] });
    expect(dup.piles.map((p) => p.id)).toEqual(['P1', 'P2']);
  });

  it.each([
    ['z ≤ 0', { H: 160 }],
    ['negative D', { D: -400 }],
    ['NaN load', { Nuls: Number.NaN }],
    ['pile inside the column node', { sx: 200 }],
    ['column outside a manual cap', { autoSize: false, B: 300 }],
    ['overlapping custom piles', { arrangement: 'CUSTOM', piles: [{ id: 'P1', x: -150, y: 0 }, { id: 'P2', x: 150, y: 0 }] }],
    ['all piles in tension', { My: 99999 }],
    ['unknown standard', { standard: 'BS8110' as DesignInput['standard'] }],
  ] as [string, Partial<DesignInput>][])('invalid input (%s) → ok = false, finite numbers', (_name, patch) => {
    const r = calculate({ ...REFERENCE_INPUT, ...patch });
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThan(0);
    expect(r.errors[0].vi.length).toBeGreaterThan(0);
    expect(r.errors[0].en.length).toBeGreaterThan(0);
    expect(r.allOk).toBe(false);
    expect(findNonFinite(r)).toEqual([]);
  });

  it('random inputs of every arrangement and standard never leak NaN / Infinity', () => {
    const rnd = mulberry32(42);
    const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
    const arrangements = ['P2', 'P3', 'P4', 'P5', 'P6', 'P8', 'P9'] as const;
    const standards = ['EC2', 'TCVN', 'AS3600', 'ACI318'] as const;
    let okCount = 0;
    for (let i = 0; i < 300; i++) {
      const standard = pick([...standards]);
      const D = pick([300, 400, 500, 600, 800, 1000]);
      const input: DesignInput = {
        ...REFERENCE_INPUT,
        standard,
        concreteCap: standard === 'TCVN' ? pick([25, 30, 35, 40, 45, 50]) : pick([25, 32, 40, 50]),
        concretePile: standard === 'TCVN' ? pick([30, 40, 60]) : pick([30, 40, 50]),
        steel: standard === 'TCVN' ? pick([300, 400, 500]) : standard === 'ACI318' ? pick([280, 420, 520]) : pick([400, 500]),
        pileShape: pick(['SQUARE', 'CIRCULAR'] as const),
        pileType: pick(['PRECAST', 'PHC', 'BORED'] as const),
        boredPileReduction: rnd() < 0.5,
        D,
        arrangement: pick([...arrangements]),
        sx: D * (2 + 2.5 * rnd()),
        sy: D * (2 + 2.5 * rnd()),
        ac: 300 + 100 * Math.floor(rnd() * 10),
        bc: 300 + 100 * Math.floor(rnd() * 10),
        H: 500 + 50 * Math.floor(rnd() * 50),
        Nuls: 1000 + 1000 * Math.floor(rnd() * 40),
        Nsls: 800,
        Mx: rnd() < 0.5 ? 0 : (rnd() - 0.5) * 4000,
        My: rnd() < 0.5 ? 0 : (rnd() - 0.5) * 4000,
        includeSelfWeight: rnd() < 0.5,
        pileCapacity: rnd() < 0.5 ? null : 5000,
        phiBottom: pick([16, 20, 25, 32]),
        phiBurst: pick([12, 16, 20, 25]),
        sMaxOverride: rnd() < 0.3 ? 150 : null,
      };
      const r = calculate(input);
      if (r.ok) okCount++;
      const bad = findNonFinite(r);
      expect(bad, `case ${i} ${JSON.stringify(input)}`).toEqual([]);
      for (const c of r.checks) expect(['ok', 'warn', 'fail']).toContain(c.status);
    }
    expect(okCount).toBeGreaterThan(150);
  });

  it('strutPoints: sub-node centre at H − a/2, pile centre at a_bottom', () => {
    const r = calculate(REFERENCE_INPUT);
    const p = r.piles[1];
    expect(strutPoints(p, r)).toEqual({ top: [125, 0, 1300 - 90], bottom: [950, 0, 76] });
  });

  it('is fast enough for the optimizer (9 piles < 5 ms per call)', () => {
    const input = nPile({ arrangement: 'P9', sx: 1800, sy: 1800, Nuls: 20000, Nsls: 15000, Mx: 500, My: 700, H: 1800 });
    calculate(input);
    const runs = 300;
    const t0 = performance.now();
    for (let i = 0; i < runs; i++) calculate({ ...input, H: 1800 + (i % 10) * 50 });
    const per = (performance.now() - t0) / runs;
    expect(per).toBeLessThan(5);
  });

  it('generatePiles agrees with the piles used by calculate', () => {
    const r = calculate(nPile({ arrangement: 'P8', sx: 1500, sy: 1600 }));
    expect(r.piles.map((p) => ({ id: p.id, x: p.x, y: p.y }))).toEqual(generatePiles('P8', 1500, 1600));
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// Y bursting bars by zones (user decision 26/12/2026): only the required steel, evenly over the strut projections
// ═════════════════════════════════════════════════════════════════════════════

describe('Y bursting bars spread over the strut projections', () => {
  const Ab = (phi: number) => (Math.PI * phi * phi) / 4;
  const zoneA = (r: DesignResult, ids: string[]) => {
    // max(Σ_{y ≥ 0}; Σ_{y ≤ 0}) of A_in,h·|u_y| + A_out,h·|u_x| over the struts of the zone (spec §7 side sum)
    const ps = r.piles.filter((p) => p.active && ids.includes(p.id));
    const a = (p: (typeof ps)[number]) => p.burst.inPlane.Ah * Math.abs(p.uy) + p.burst.outPlane.Ah * Math.abs(p.ux);
    const pos = ps.filter((p) => p.y >= -1).reduce((t, p) => t + a(p), 0);
    const neg = ps.filter((p) => p.y <= 1).reduce((t, p) => t + a(p), 0);
    return Math.max(pos, neg);
  };

  it('P4: one zone per side from x_c = ±a_c/4 to the pile centres; the two struts of a side share the bars', () => {
    const r = calculate(nPile({}));
    const Y = r.burst.Y;
    expect(Y.zones.map((zn) => [zn.x0, zn.x1])).toEqual([[-900, -150], [150, 900]]);
    for (const zn of Y.zones) {
      near(zn.A, zoneA(r, zn.piles), `A ${zn.piles.join('+')}`);
      expect(zn.n).toBe(Math.ceil(zn.A / (Y.layers * Ab(Y.phi)) - 1e-9));
      for (const x of zn.pos) {
        expect(x).toBeGreaterThan(zn.x0);
        expect(x).toBeLessThan(zn.x1);
      }
    }
    expect(Y.perLayer).toBe(Y.zones.reduce((t, zn) => t + zn.n, 0));
    expect(Y.pos.length).toBe(Y.perLayer);
  });

  it('P3: the apex strut overlaps both projections, the merged zone keeps the side sum (no double count)', () => {
    const r = calculate({ ...REFERENCE_INPUT, arrangement: 'P3', autoSize: true });
    const Y = r.burst.Y;
    expect(Y.zones).toHaveLength(1);
    near(Y.zones[0].A, Y.AforceSides, 'merged zone = side sum');
  });

  it('TCVN H ≥ 700: the ρ_min bars are shared by zone length, so a symmetric cap stays symmetric', () => {
    const r = calculate({ ...REFERENCE_INPUT, standard: 'TCVN', concreteCap: 40, concretePile: 40, steel: 400, Nuls: 1500, Nsls: 1100 });
    const Y = r.burst.Y;
    expect(Y.rhoMin).toBeGreaterThan(0);
    expect(Y.zones).toHaveLength(2);
    expect(Y.zones[0].n).toBe(Y.zones[1].n);
    expect(Y.rho * (1 + 1e-9)).toBeGreaterThanOrEqual(Y.rhoMin);
  });

  it("the user's maximum pitch keeps the full-length layout of spec §8.3 (no zones)", () => {
    const r = calculate({ ...REFERENCE_INPUT, sMaxOverride: 250 });
    const Y = r.burst.Y;
    expect(Y.zones).toEqual([]);
    expect(Y.governs).toBe('spacing');
    expect(Y.perLayer).toBe(Math.ceil((2600 - 100 - 16) / 250) + 1);
  });
});
