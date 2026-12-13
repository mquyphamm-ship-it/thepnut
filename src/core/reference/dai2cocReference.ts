// @ts-nocheck
/**
 * ORACLE — verbatim port of `Core.calc` from "Tài liệu/Tool_dai_2_coc_STM_Bursting.html" (2026-11-20),
 * the user's 2-pile STM & bursting tool. Used ONLY by tests to check that the new engine reproduces
 * the reference numbers for 2-pile caps (STM, nodes, strut, bursting forces, L-direction layout).
 * Do not "fix" anything here: any deviation of the app from this file must be a documented decision
 * (see "Tài liệu/00_DAC_TA_HOP_NHAT.md").
 */

const ceilE = (x) => Math.ceil(x - 1e-9);
const floorE = (x) => Math.floor(x + 1e-9);
const aPhi = (d) => (Math.PI * d * d) / 4;
const spread = (a, b, n) => {
  if (n <= 0) return [];
  if (n === 1) return [(a + b) / 2];
  const o = [];
  for (let i = 0; i < n; i++) o.push(a + (i * (b - a)) / (n - 1));
  return o;
};

/** Input keys of the reference tool (mm, MPa, kN). */
export interface RefInput {
  ac: number; bc: number; D: number; s: number; B: number; H: number; L: number;
  fck: number; fckp: number; fyk: number;
  Nuls: number; Nsls: number;
  abot: number; a: number; cover: number; phiB: number; clrB: number; t: number;
  phiS: number; t1: number; clrL: number; sigS: number;
}

/** Defaults of the reference tool ("file lý thuyết", θ ≈ 54°). */
export const REF_DEFAULTS: RefInput = {
  ac: 500, bc: 500, D: 400, s: 1900, B: 700, H: 1300, L: 2600,
  fck: 40, fckp: 40, fyk: 500,
  Nuls: 4600, Nsls: 3450,
  abot: 76, a: 180, cover: 50, phiB: 25, clrB: 100, t: 100,
  phiS: 16, t1: 100, clrL: 100, sigS: 150,
};

const KEYS = Object.keys(REF_DEFAULTS);

function mat(fck) {
  const f1cd = (0.85 * fck) / 1.5;
  const v = 1 - fck / 250;
  return { fck, f1cd, v, f2cd: v * f1cd };
}

export function referenceCalc(p: RefInput): any {
  const r = { p, err: [] };
  const bad = KEYS.filter((k) => !(Number.isFinite(p[k]) && p[k] > 0));
  if (bad.length) { r.err.push('Các ô sau cần là số dương: ' + bad.join(', ') + '.'); return r; }

  const mc = mat(p.fck), mp = mat(p.fckp), fyd = p.fyk / 1.15, f2cdHead = Math.min(mc.f2cd, mp.f2cd);
  Object.assign(r, { mc, mp, fyd, f2cdHead });

  // §3 Mô hình STM
  const R = p.Nuls / 2, Lng = p.s / 2 - p.ac / 4, z = p.H - p.a / 2 - p.abot;
  if (!(Lng > 0)) r.err.push('L_ngang = s/2 − a_c/4 phải lớn hơn 0: tăng s hoặc giảm a_c.');
  if (!(z > 0)) r.err.push('z = H − a/2 − a_bottom phải lớn hơn 0: tăng H hoặc giảm a, a_bottom.');
  if (r.err.length) return r;
  const tanT = z / Lng, th = Math.atan(tanT), sin = Math.sin(th), cos = Math.cos(th);
  const C = R / sin, T = R / tanT, AsBot = (T * 1e3) / fyd;
  Object.assign(r, { R, Lng, z, tanT, th, sin, cos, C, T, AsBot });

  // Thép đáy
  const AbB = aPhi(p.phiB), nBot = Math.max(1, ceilE(AsBot / AbB));
  const spanBot = p.B - 2 * p.cover - p.phiB;
  const nMaxRow = spanBot >= 0 ? floorE(spanBot / (p.phiB + p.clrB)) + 1 : 0;
  let rowsMin = 0;
  for (let q = 1; q <= 3; q++) { if (nMaxRow > 0 && ceilE(nBot / q) <= nMaxRow) { rowsMin = q; break; } }
  Object.assign(r, { AbB, nBot, spanBot, nMaxRow, rowsMin, botFit: rowsMin > 0 });

  // §4 Nút C-C-C
  const ws = (p.ac / 2) * sin + p.a * cos;
  r.ws = ws;
  r.ccc = [
    { k: 'A1', A: p.ac * p.bc, F: p.Nuls },
    { k: 'A2', A: p.a * p.bc, F: T },
    { k: 'A3', A: ws * p.bc, F: C },
  ];
  r.ccc.forEach((c) => { c.sig = (c.F * 1e3) / c.A; c.lim = mc.f2cd; c.ratio = c.sig / c.lim; c.ok = c.sig <= c.lim * (1 + 1e-12); });

  // Nút C-C-T
  const u3 = 2 * p.abot + p.t, u4 = 2 * p.abot + 2 * p.t;
  r.opts = [
    { id: 1, rows: 1, b: p.D, wt: 2 * p.abot },
    { id: 2, rows: 1, b: p.D + 2 * p.abot, wt: 2 * p.abot },
    { id: 3, rows: 2, u: u3, s0: u3 / 2, b: p.D + 2 * (u3 / 2), wt: 2 * (u3 / 2) },
    { id: 4, rows: 3, u: u4, s0: u4 / 2, b: p.D + 2 * (u4 / 2), wt: 2 * (u4 / 2) },
  ];
  let chosen = null;
  r.opts.forEach((o) => {
    o.A1 = p.D * o.b; o.sig1 = (R * 1e3) / o.A1; o.lim1 = f2cdHead; o.ok1 = o.sig1 <= o.lim1 * (1 + 1e-12);
    o.a12 = p.D * sin + o.wt * cos; o.A2 = o.a12 * o.b; o.sig2 = (C * 1e3) / o.A2; o.lim2 = mc.f2cd; o.ok2 = o.sig2 <= o.lim2 * (1 + 1e-12);
    o.ok = o.ok1 && o.ok2;
    o.considered = rowsMin > 0 && o.rows >= rowsMin;
    if (!chosen && o.considered && o.ok) chosen = o;
  });
  r.chosen = chosen;
  const node = (r.node = chosen || r.opts[3]);

  // Thanh chống
  const Lstrut = Math.hypot(Lng, z), lb = Lstrut / 2, Ws = lb * sin + node.wt * cos;
  const st = (r.st = { Lstrut, lb, Ws, b: node.b, wt: node.wt, sig: (C * 1e3) / (Ws * node.b), lim: 0.6 * mc.v * mc.f1cd });
  st.ratio = st.sig / st.lim; st.ok = st.sig <= st.lim * (1 + 1e-12);

  // §5 Bursting
  const fct = 0.36 * Math.sqrt(p.fck), Zs = Lstrut * sin, kS = p.Nsls / p.Nuls;
  const dB = { T: ((2 * 0.25 * (p.B - p.bc)) / p.B) * C, bef: p.B };
  const aL = Math.min(ws, p.H);
  const dL = { aL, T: 0.25 * (1 - (0.7 * aL) / p.H) * C, bef: 0.5 * p.H + 0.65 * aL };
  [dB, dL].forEach((d) => { d.Tcr = (0.7 * d.bef * lb * fct) / 1e3; d.half = 0.5 * d.Tcr; d.req = d.T > d.half; d.Tsls = d.T * kS; });
  dL.Auls = (dL.T * 1e3) / (0.8 * sin * fyd); dL.Asls = (dL.Tsls * 1e3) / (sin * p.sigS); dL.A = Math.max(dL.Auls, dL.Asls); dL.Ah = dL.A / sin;
  dB.Auls = (dB.T * 1e3) / (0.8 * fyd); dB.Asls = (dB.Tsls * 1e3) / p.sigS; dB.A = Math.max(dB.Auls, dB.Asls); dB.Ah = dB.A;
  Object.assign(r, { fct, Zs, kS, dirB: dB, dirL: dL });

  // §6 Vùng rải
  const zTop = p.H - (p.a / 2 + 0.15 * Zs), zBot = p.abot + 0.35 * Zs, h = zTop - zBot;
  r.zone = { zTop, zBot, h };
  r.zoneOk = h > p.phiS;
  const Ab = (r.Ab = aPhi(p.phiS));

  // Thép phương L
  const Ld = { smax: Math.min(200, dL.bef / 4) };
  Ld.n0 = Math.max(1, ceilE(h / Ld.smax) + 1);
  Ld.span = p.B - 2 * p.cover - p.phiS;
  Ld.nMax = Ld.span >= 0 ? floorE(Ld.span / (p.phiS + p.clrL)) + 1 : 0;
  Ld.layers = Ld.n0; Ld.per = 0; Ld.per0 = 0; Ld.inc = false;
  if (dL.req) {
    Ld.per0 = ceilE(dL.Ah / (Ld.n0 * Ab)); Ld.per = Ld.per0;
    if (Ld.nMax > 0 && Ld.per > Ld.nMax) { Ld.per = Ld.nMax; Ld.layers = ceilE(dL.Ah / (Ld.nMax * Ab)); Ld.inc = true; }
  }
  Ld.zLow = zBot + p.phiS;
  Ld.s = Ld.layers > 1 ? (zTop - Ld.zLow) / (Ld.layers - 1) : 0;
  Ld.z = [];
  for (let i = 0; i < Ld.layers; i++) Ld.z.push(zTop - i * Ld.s);
  Ld.clearV = Ld.s - p.phiS;
  Ld.ys = spread(p.cover + p.phiS / 2, p.B - p.cover - p.phiS / 2, Ld.per);
  Ld.clearH = Ld.per > 1 ? Ld.span / (Ld.per - 1) - p.phiS : null;
  Ld.prov = Ld.layers * Ld.per * Ab;
  Ld.fit = !dL.req || Ld.nMax > 0;
  r.Ld = Ld;

  // Thép phương B
  const Bd = { smax: Math.min(200, dB.bef / 4) };
  Bd.n0 = Math.max(1, ceilE(h / Bd.smax) + 1);
  Bd.z1 = Ld.zLow - p.phiS;
  Bd.layers = Ld.layers > 1 && Ld.s > 0 ? Bd.n0 : 1;
  Bd.drop = [];
  while (Bd.layers > 1 && Bd.z1 + (Bd.layers - 1) * Ld.s > zTop + 1e-6) { Bd.drop.push({ n: Bd.layers, z: Bd.z1 + (Bd.layers - 1) * Ld.s }); Bd.layers--; }
  Bd.z = [];
  for (let i = 0; i < Bd.layers; i++) Bd.z.push(Bd.z1 + i * Ld.s);
  Bd.spanX = p.L - 2 * p.cover - p.phiS;
  Bd.nT1 = Bd.spanX > 0 ? ceilE(Bd.spanX / p.t1) + 1 : 1;
  Bd.nA = dB.req ? ceilE(dB.A / (Bd.layers * Ab)) : 0;
  Bd.per = dB.req ? Math.max(Bd.nA, Bd.nT1) : 0;
  Bd.xs = spread(p.cover + p.phiS / 2, p.L - p.cover - p.phiS / 2, Bd.per);
  Bd.pitch = Bd.per > 1 ? Bd.spanX / (Bd.per - 1) : null;
  Bd.prov = Bd.layers * Bd.per * Ab;
  r.Bd = Bd;

  // Bố trí thép đáy theo số hàng của phương án nút C-C-T
  const rows = node.rows, base = Math.floor(nBot / rows), extra = nBot % rows;
  r.botRows = [];
  for (let i = 0; i < rows; i++) {
    const n = base + (i < extra ? 1 : 0);
    r.botRows.push({ z: p.abot + i * p.t, n, ys: spread(p.cover + p.phiB / 2, p.B - p.cover - p.phiB / 2, n), clear: n > 1 ? spanBot / (n - 1) - p.phiB : null });
  }
  r.botProv = nBot * AbB;
  const cl = r.botRows.filter((w) => w.n > 1).map((w) => w.clear);
  r.botClearMin = cl.length ? Math.min.apply(null, cl) : null;

  // Tổng hợp kiểm tra
  const ck = (r.checks = []);
  r.ccc.forEach((c) => ck.push({ grp: 'CCC', name: c.k, ok: c.ok }));
  ck.push({ grp: 'CCT', name: 'chosen', ok: !!chosen });
  ck.push({ grp: 'CCT', name: 'A1', ok: node.ok1 });
  ck.push({ grp: 'CCT', name: 'A2', ok: node.ok2 });
  ck.push({ grp: 'STRUT', name: 'sigma', ok: st.ok });
  ck.push({ grp: 'BOTTOM', name: 'fit', ok: r.botFit });
  if (!r.zoneOk) ck.push({ grp: 'BURST', name: 'zone', ok: false });
  if (!Ld.fit) ck.push({ grp: 'BURST_L', name: 'fit', ok: false });
  r.allOk = ck.every((c) => c.ok);
  return r;
}
