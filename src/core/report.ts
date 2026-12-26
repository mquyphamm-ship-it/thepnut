/**
 * Calculation note §1–§7 (spec §11) of a DesignResult.
 *
 * This module only PRINTS the formulas of engine.ts with the numbers of the result: nothing here feeds back into
 * the calculation. A few intermediate values that the result does not store (n₀ and the candidate bar counts of a
 * bursting layer) are re-evaluated with the same expression, for display only.
 *
 * Markup of `symbol`, `formula` and `substitution`: 'f_{ck}' → subscript, 'x^{2}' → superscript (src/ui/symbol.tsx).
 */
import { fmt, fmtInt } from './format';
import { ARRANGEMENTS, USES_SY } from './piles';
import { detailingRules, STANDARDS } from './standards';
import type {
  BottomDirection,
  BurstComponent,
  BurstLayout,
  Check,
  CheckStatus,
  DesignResult,
  Lang,
  PileResult,
  ReportRow,
  ReportSection,
  StandardId,
  Txt,
} from './types';

// ═════════════════════════════════════════════════════════════════════════════
// Assumptions the engineer must review (spec §16) — shown by the notes card and appended to the copied text
// ═════════════════════════════════════════════════════════════════════════════

export const ASSUMPTIONS: Record<Lang, string[]> = {
  vi: [
    'θ dùng z = H − a/2 − a_{bottom} (khớp ví dụ 54°) thay vì H − a − a_{bottom} của lưu đồ gốc.',
    'Nút C-C-T dùng f_{2cd} (EC2 khuyến nghị k2 = 0.85).',
    'Ứng suất thanh chống C/(W_{s}·b), W_{s} = l_{b}·sinθ + w_{t}·cosθ; l_{b} = nửa chiều dài thanh chống; lực bursting tính từ C.',
    'φ_{st} = 0.8 (AS 3600 Bảng 2.2.4) cho thép bursting trong chế độ EC2; TCVN dùng R_{sw}.',
    'Quy đổi ngang thép bursting trong mặt phẳng: A_{h} = A/sinθ.',
    'TCVN 5574 và TCVN 10304 không có mô hình giàn ảo: chế độ TCVN dùng hình học và hệ số của phương pháp với cường độ TCVN.',
    'Tổng quát N cọc (nút con chia theo lực, b_{spread} = min(dây cung, b_{⊥} + l_{b}), tổng hợp X/Y theo phía) là mở rộng của tool 2 cọc, chưa có trong tiêu chuẩn.',
    'Hàm lượng tối thiểu thép bursting theo TCVN lấy từ 10.4.14 (bản móng dày ≥ 700 mm, 0.05 %), bước ngang ≤ 400 mm theo 10.3.3.3; ACI theo 23.5.',
    'Thép đáy phương Y của đài 2 cọc là thép cấu tạo theo bước tối đa.',
    'Giảm cường độ bê tông cọc khoan nhồi (γcb·γ′cb) tại mặt đầu cọc là cách hiểu mở rộng 7.1.5.3 của TCVN 10304.',
  ],
  en: [
    'θ uses z = H − a/2 − a_{bottom} (matches the 54° example) instead of H − a − a_{bottom} of the original flow chart.',
    'The C-C-T node uses f_{2cd} (EC2 recommends k2 = 0.85).',
    'Strut stress C/(W_{s}·b), W_{s} = l_{b}·sinθ + w_{t}·cosθ; l_{b} = half the strut length; bursting forces are taken from C.',
    'φ_{st} = 0.8 (AS 3600 Table 2.2.4) for bursting bars in EC2 mode; TCVN uses R_{sw}.',
    'In-plane bursting steel is converted to a horizontal equivalent: A_{h} = A/sinθ.',
    'TCVN 5574 and TCVN 10304 have no strut-and-tie model: TCVN mode uses the method’s geometry and factors with TCVN strengths.',
    'The N-pile generalisation (force-shared sub-nodes, b_{spread} = min(chord, b_{⊥} + l_{b}), X/Y sums per side) extends the 2-pile tool and is not in the codes.',
    'The TCVN minimum bursting ratio is taken from 10.4.14 (footing ≥ 700 mm thick, 0.05 %), pitch ≤ 400 mm from 10.3.3.3; ACI from 23.5.',
    'The Y bottom bars of a 2-pile cap are nominal bars at the maximum spacing.',
    'The bored-pile concrete reduction (γcb·γ′cb) at the pile head is an extended reading of TCVN 10304 7.1.5.3.',
  ],
};

// ═════════════════════════════════════════════════════════════════════════════
// Helpers
// ═════════════════════════════════════════════════════════════════════════════

const t = (vi: string, en: string): Txt => ({ vi, en });
const ceilE = (x: number) => Math.ceil(x - 1e-9);
const deg = (rad: number) => (rad * 180) / Math.PI;
const aPhi = (d: number) => (Math.PI * d * d) / 4;

/** A number as the user typed it: integers stay integers, the rest keeps up to 3 decimals. */
function g(v: number): string {
  if (!Number.isFinite(v)) return '–';
  if (Number.isInteger(v)) return v < 0 ? `−${-v}` : String(v);
  const txt = fmt(Math.abs(v), 3).replace(/\.?0+$/, '');
  return v < 0 ? `−${txt}` : txt;
}
/** A number inside a substitution: fixed decimals, negative values in parentheses with a real minus sign. */
function s(v: number, digits = 1): string {
  if (!Number.isFinite(v)) return '–';
  const txt = digits === 0 && Math.abs(v) >= 10000 ? fmtInt(Math.abs(v)) : fmt(Math.abs(v), digits);
  return v < 0 && Number(fmt(v, digits)) !== 0 ? `(−${txt})` : txt;
}
/** Same for input-style numbers. */
const sg = (v: number): string => (v < 0 ? `(${g(v)})` : g(v));

interface Extra {
  status?: CheckStatus;
  clause?: string;
}

function row(symbol: string, label: Txt, formula: string, substitution: string, value: number | undefined, digits = 1, unit = '', extra: Extra = {}): ReportRow {
  const r: ReportRow = { label };
  if (symbol) r.symbol = symbol;
  if (formula) r.formula = formula;
  if (substitution) r.substitution = substitution;
  if (value !== undefined) {
    r.value = value;
    r.digits = digits;
    if (unit) r.unit = unit;
  }
  if (extra.status) r.status = extra.status;
  if (extra.clause) r.clause = extra.clause;
  return r;
}

/** A sentence spanning the table (ReportView: a row with a label only). */
function note(label: Txt, extra: Extra = {}): ReportRow {
  const r: ReportRow = { label };
  if (extra.status) r.status = extra.status;
  if (extra.clause) r.clause = extra.clause;
  return r;
}

/** Symbols of the stress limits and steel strengths, in the notation of the standard (keys of MaterialSet.rows). */
const MATERIAL_KEYS: Record<StandardId, { ccc: string; cct: string; head: string; strut: string; fct: string; tie: string; burst: string }> = {
  EC2: { ccc: 'f2cd', cct: 'f2cd', head: 'f2cdHead', strut: 'strut', fct: 'fct', tie: 'fyd', burst: 'fydb' },
  TCVN: { ccc: 'node', cct: 'node', head: 'head', strut: 'strut', fct: 'fct', tie: 'Rs', burst: 'Rsw' },
  AS3600: { ccc: 'ccc', cct: 'cct', head: 'head', strut: 'strut', fct: 'fct', tie: 'fyd', burst: 'fyd' },
  ACI318: { ccc: 'ccc', cct: 'cct', head: 'head', strut: 'strut', fct: 'fct', tie: 'fyd', burst: 'fyd' },
};

/** Piles whose struts are identical in every printed quantity share one block of the note. */
interface StrutGroup {
  ids: string[];
  p: PileResult;
}

function strutGroups(piles: PileResult[]): StrutGroup[] {
  const groups = new Map<string, StrutGroup>();
  for (const p of piles) {
    if (!p.active) continue;
    const key = [
      p.R, p.ex, p.ey, Math.abs(p.ux), Math.abs(p.uy), p.wPlan, p.bPerp, p.ws,
      p.cccA3.sigma, p.cccA3.limit, p.cct.A1.sigma, p.cct.A2.sigma, p.strut.sigma, p.strut.limit,
      p.burst.inPlane.T, p.burst.inPlane.Ah, p.burst.outPlane.T, p.burst.outPlane.bSpread, p.burst.outPlane.Ah,
    ]
      .map((v) => (Number.isFinite(v) ? v.toPrecision(8) : 'x'))
      .join('|');
    const hit = groups.get(key);
    if (hit) hit.ids.push(p.id);
    else groups.set(key, { ids: [p.id], p });
  }
  return [...groups.values()];
}

const idsText = (ids: string[]) => ids.join(', ');
const comparator = (demand: number, capacity: number) => (demand <= capacity * (1 + 1e-9) ? '≤' : '>');

/** One row for a Check as the engine wrote it: "demand ≤ capacity", utilisation as the result. */
function checkRow(c: Check): ReportRow {
  const whole = Number.isInteger(c.demand) && Number.isInteger(c.capacity);
  const d = whole ? 0 : c.unit === 'MPa' || c.unit === '°' || c.unit === '' ? 2 : c.unit === '%' ? 3 : 1;
  const unit = c.unit ? ` ${c.unit}` : '';
  const trim = (x: string) => x.replace(/\.$/, '');
  const label = c.note ? t(`${c.title.vi} — ${trim(c.note.vi)}`, `${c.title.en} — ${trim(c.note.en)}`) : c.title;
  return row('', label, '', `${s(c.demand, d)} ${comparator(c.demand, c.capacity)} ${s(c.capacity, d)}${unit}`, c.ratio, 3, '', {
    status: c.status,
    clause: c.clause,
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// buildReport
// ═════════════════════════════════════════════════════════════════════════════

export function buildReport(result: DesignResult): ReportSection[] {
  if (!result.ok) return [];
  const inp = result.input;
  const { H, a, aBottom, ac, bc, D, Nuls, Nsls, Mx, My, cover } = inp;
  const std = detailingRules(inp.standard, H);
  const info = STANDARDS[inp.standard];
  const m = result.materials;
  const lim = m.limits;
  const geo = result.geometry;
  const L = geo.capX[1] - geo.capX[0];
  const B = geo.capY[1] - geo.capY[0];
  const z = geo.z;
  const d = H - aBottom;
  const n = result.piles.length;
  const kS = Nuls !== 0 ? Nsls / Nuls : 0;
  const keys = MATERIAL_KEYS[inp.standard];
  const matRow = (key: string) => m.rows.find((r) => r.key === key);
  const symOf = (key: string, fallback: string) => matRow(key)?.symbol ?? fallback;
  /** AS 3600 / ACI 318: the node limits are products (φ·β_n·…), so formulas use a short neutral symbol. */
  const product = inp.standard === 'AS3600' || inp.standard === 'ACI318';
  /** Symbols used inside formulas: the same ones §2 prints for the standard. */
  const short = {
    ccc: product ? 'σ_{lim,CCC}' : symOf(keys.ccc, 'f_{2cd}'),
    cct: product ? 'σ_{lim,CCT}' : symOf(keys.cct, 'f_{2cd}'),
    head: symOf(keys.head, 'σ_{lim}'),
    strut: symOf(keys.strut, 'σ_{lim}'),
    tie: symOf(keys.tie, 'f_{yd}'),
    burst: symOf(keys.burst, 'f_{yd}'),
  };
  const fctSym = symOf(keys.fct, 'f_{ct}');
  const byId = new Map(result.checks.map((c) => [c.id, c]));
  const ex = (id: string): Extra => {
    const c = byId.get(id);
    return c ? { status: c.status, clause: c.clause } : {};
  };
  const active = result.piles.filter((p) => p.active);
  const groups = strutGroups(result.piles);
  const many = groups.length > 1;
  /** Label prefix naming the piles of a group (only when the cap has more than one kind of strut). */
  const tag = (gr: StrutGroup, vi: string, en: string): Txt => (many || gr.ids.length < active.length ? t(`${idsText(gr.ids)} · ${vi}`, `${idsText(gr.ids)} · ${en}`) : t(vi, en));
  const sumRActive = active.reduce((acc, p) => acc + p.R, 0);
  const Deff = result.cctOptions[0]?.b ?? D;
  const node = result.cctOptions.find((o) => o.id === (result.cctChosen ?? 4)) ?? result.cctOptions[result.cctOptions.length - 1];
  const bX = result.bottom.X;
  const bY = result.bottom.Y;
  const lX = result.burst.X;
  const lY = result.burst.Y;
  const zone = geo.zone;

  // ── §1 Input ───────────────────────────────────────────────────────────────
  const arrangement = ARRANGEMENTS.find((x) => x.id === inp.arrangement);
  const shape = inp.pileShape === 'CIRCULAR' ? t('cọc tròn', 'circular piles') : t('cọc vuông', 'square piles');
  const pileType: Record<string, Txt> = {
    PRECAST: t('cọc BTCT đúc sẵn', 'precast RC piles'),
    PHC: t('cọc ống ly tâm PHC', 'PHC spun piles'),
    BORED: t('cọc khoan nhồi', 'bored piles'),
  };
  const kind = pileType[inp.pileType] ?? t(inp.pileType, inp.pileType);
  const arrName = arrangement ? arrangement.label : t(inp.arrangement, inp.arrangement);
  const xs = inp.piles.map((p) => p.x);
  const ys = inp.piles.map((p) => p.y);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);

  const s1Materials: ReportRow[] = [
    row(info.concreteSymbol, t(`Bê tông đài, cột · ${m.capLabel}`, `Cap and column concrete · ${m.capLabel}`), '', '', inp.concreteCap, Number.isInteger(inp.concreteCap) ? 0 : 1, info.concreteUnit),
    row(info.concreteSymbol, t(`Bê tông cọc · ${m.pileLabel}`, `Pile concrete · ${m.pileLabel}`), '', '', inp.concretePile, Number.isInteger(inp.concretePile) ? 0 : 1, info.concreteUnit),
    row(info.steelSymbol, t(`Cốt thép · ${m.steelLabel}`, `Reinforcement · ${m.steelLabel}`), '', '', inp.steel, Number.isInteger(inp.steel) ? 0 : 1, 'MPa'),
  ];
  if (inp.standard === 'TCVN') {
    s1Materials.push(row('γ_{b1}', t('Hệ số điều kiện làm việc của bê tông', 'Concrete working-condition factor'), '', '', inp.gammaB1, 1));
    if (inp.boredPileReduction && inp.pileType === 'BORED') {
      s1Materials.push(row("γ'_{cb}", t('Hệ số cọc khoan nhồi (TCVN 10304:2025 7.1.5.3)', 'Bored-pile factor (TCVN 10304:2025 7.1.5.3)'), '', '', inp.gammaCbPrime, 1));
    }
  }

  const s1Piles: ReportRow[] = [
    note(t(`Bố trí cọc: ${arrName.vi} — ${n} cọc, ${shape.vi}, ${kind.vi}.`, `Pile layout: ${arrName.en} — ${n} piles, ${shape.en}, ${kind.en}.`)),
    row('D', inp.pileShape === 'CIRCULAR' ? t('Đường kính cọc', 'Pile diameter') : t('Cạnh cọc', 'Pile side'), '', '', D, 0, 'mm'),
  ];
  if (inp.arrangement !== 'CUSTOM') {
    s1Piles.push(row('s_{x}', t('Khoảng cách tim cọc theo x', 'Pile spacing along x'), '', '', inp.sx, 0, 'mm'));
    if (USES_SY[inp.arrangement]) s1Piles.push(row('s_{y}', t('Khoảng cách tim cọc theo y', 'Pile spacing along y'), '', '', inp.sy, 0, 'mm'));
  }

  const s1Cap: ReportRow[] = [
    row('a_{c}', t('Cạnh cột theo x', 'Column size along x'), '', '', ac, 0, 'mm'),
    row('b_{c}', t('Cạnh cột theo y', 'Column size along y'), '', '', bc, 0, 'mm'),
  ];
  if (inp.autoSize) {
    s1Cap.push(
      row('e', t('Mép cọc đến mép đài', 'Pile face to cap edge'), '', '', inp.edge, 0, 'mm'),
      row('L', t('Chiều dài đài (tự tính)', 'Cap length (auto)'), '(x_{max} − x_{min}) + D + 2·e', `(${sg(xMax)} − ${sg(xMin)}) + ${g(D)} + 2·${g(inp.edge)}`, L, 0, 'mm'),
      row('B', t('Bề rộng đài (tự tính)', 'Cap width (auto)'), '(y_{max} − y_{min}) + D + 2·e', `(${sg(yMax)} − ${sg(yMin)}) + ${g(D)} + 2·${g(inp.edge)}`, B, 0, 'mm'),
    );
  } else {
    s1Cap.push(row('L', t('Chiều dài đài (nhập tay)', 'Cap length (manual)'), '', '', L, 0, 'mm'), row('B', t('Bề rộng đài (nhập tay)', 'Cap width (manual)'), '', '', B, 0, 'mm'));
  }
  s1Cap.push(row('H', t('Chiều cao đài', 'Cap depth'), '', '', H, 0, 'mm'));

  const s1Loads: ReportRow[] = [
    row('N_{ULS}', t('Lực dọc tính toán tại chân cột', 'Design axial force at the column base'), '', '', Nuls, 1, 'kN'),
    row('N_{SLS}', t('Lực dọc tiêu chuẩn (sử dụng)', 'Service axial force'), '', '', Nsls, 1, 'kN'),
    row('M_{x}', t('Mô men quanh trục x (phản lực thay đổi theo y)', 'Moment about x (reactions vary with y)'), '', '', Mx, 1, 'kN·m'),
    row('M_{y}', t('Mô men quanh trục y (phản lực thay đổi theo x)', 'Moment about y (reactions vary with x)'), '', '', My, 1, 'kN·m'),
  ];
  if (inp.pileCapacity !== null) s1Loads.push(row('R_{d}', t('Sức chịu tải tính toán của một cọc', 'Design capacity of one pile'), '', '', inp.pileCapacity, 1, 'kN'));
  s1Loads.push(
    note(
      inp.includeSelfWeight
        ? t('Có cộng trọng lượng bản thân đài (25 kN/m³, γ_f = 1.1) khi kiểm tra sức chịu tải cọc.', 'Cap self-weight (25 kN/m³, γ_f = 1.1) is added for the pile-capacity check.')
        : t('Không cộng trọng lượng bản thân đài vào phản lực cọc.', 'Cap self-weight is not added to the pile reactions.'),
    ),
  );

  const s1Nodes: ReportRow[] = [
    row('a_{bottom}', t('Đáy đài đến tim hàng thép đáy gần nhất', 'Cap soffit to the centre of the nearest bottom row'), '', '', aBottom, 0, 'mm'),
    row('a', t('Chiều cao mặt lưng nút C-C-C', 'Depth of the back face of the C-C-C node'), '', '', a, 0, 'mm'),
    row('c', t('Lớp bảo vệ (cover)', 'Cover'), '', '', cover, 0, 'mm'),
    row('Φ_{bot}', t('Đường kính thép đáy', 'Bottom bar diameter'), '', '', inp.phiBottom, 0, 'mm'),
    row('c_{l,bot}', t('Khoảng hở tối thiểu giữa các thanh thép đáy', 'Minimum clear gap between bottom bars'), '', '', inp.clearBottom, 0, 'mm'),
    row('t', t('Khoảng cách tim các hàng thép đáy', 'Centre distance between bottom rows'), '', '', inp.rowPitch, 0, 'mm'),
  ];
  const s1Burst: ReportRow[] = [
    row('Φ_{b}', t('Đường kính thép bursting', 'Bursting bar diameter'), '', '', inp.phiBurst, 0, 'mm'),
    row('c_{l,b}', t('Khoảng hở tối thiểu giữa các thanh trong một lớp', 'Minimum clear gap between bars of a layer'), '', '', inp.clearBurst, 0, 'mm'),
    row('σ_{s}', t('Giới hạn ứng suất thép ở trạng thái sử dụng', 'Steel stress limit at service'), '', '', inp.sigmaS, 0, 'MPa'),
  ];
  if (inp.sMaxOverride !== null) {
    s1Burst.push(row('s_{max,h}', t('Bước ngang tối đa do người dùng đặt (thép phương Y)', "User's maximum pitch (Y bars)"), '', '', inp.sMaxOverride, 0, 'mm'));
  }

  const s1: ReportSection = {
    id: 's1',
    title: t('Số liệu đầu vào', 'Input data'),
    intro: t(
      `Tiêu chuẩn: ${info.name.vi}. Đơn vị mm, MPa, kN, kN·m. Trục x dọc theo chiều dài đài L, trục y dọc theo bề rộng B, z hướng lên từ đáy đài; gốc tọa độ mặt bằng tại tâm cột.`,
      `Standard: ${info.name.en}. Units mm, MPa, kN, kN·m. x runs along the cap length L, y along the width B, z upwards from the cap soffit; the plan origin is the column centre.`,
    ),
    rows: [],
    subsections: [
      { title: t('Vật liệu', 'Materials'), rows: s1Materials },
      { title: t('Cọc', 'Piles'), rows: s1Piles },
      { title: t('Đài và cột', 'Cap and column'), rows: s1Cap },
      { title: t('Tải trọng tại chân cột', 'Loads at the column base'), rows: s1Loads },
      { title: t('Nút và thép đáy', 'Nodes and bottom steel'), rows: s1Nodes },
      { title: t('Thép bursting', 'Bursting steel'), rows: s1Burst },
    ],
  };

  // ── §2 Materials ───────────────────────────────────────────────────────────
  const s2: ReportSection = {
    id: 's2',
    title: t('Vật liệu', 'Materials'),
    intro: t(
      `Bê tông đài ${m.capLabel}, bê tông cọc ${m.pileLabel}, cốt thép ${m.steelLabel}. Ký hiệu theo ${info.short}.`,
      `Cap concrete ${m.capLabel}, pile concrete ${m.pileLabel}, reinforcement ${m.steelLabel}. Notation of ${info.short}.`,
    ),
    rows: m.rows.map((r) => row(r.symbol, r.label, r.formula, r.substitution, r.value, r.unit === 'MPa' ? 2 : Number.isInteger(r.value) ? 0 : 3, r.unit, { clause: r.clause })),
  };

  // ── §3 Reactions, STM, bottom steel ────────────────────────────────────────
  const { centroid, sumX2, sumY2 } = geo;
  const hasX2 = sumX2 > 1e-6;
  const hasY2 = sumY2 > 1e-6;
  const Myg = My - (Nuls * centroid.x) / 1e3;
  const Mxg = Mx - (Nuls * centroid.y) / 1e3;
  const withMoments = Math.abs(Mxg) > 1e-9 || Math.abs(Myg) > 1e-9;
  const reactions: ReportRow[] = [
    row('x_{g}', t('Trọng tâm nhóm cọc theo x', 'Pile-group centroid, x'), 'Σx_{i}/n', '', centroid.x, 1, 'mm'),
    row('y_{g}', t('Trọng tâm nhóm cọc theo y', 'Pile-group centroid, y'), 'Σy_{i}/n', '', centroid.y, 1, 'mm'),
    row("Σx'^{2}", t("x' = x − x_g", "x' = x − x_g"), "Σ(x_{i} − x_{g})^{2}", '', sumX2, 0, 'mm²'),
    row("Σy'^{2}", t("y' = y − y_g", "y' = y − y_g"), "Σ(y_{i} − y_{g})^{2}", '', sumY2, 0, 'mm²'),
  ];
  if (withMoments || Mx !== 0 || My !== 0) {
    reactions.push(
      row('M_{x,g}', t('Mô men quanh x về trọng tâm nhóm cọc', 'Moment about x at the group centroid'), 'M_{x} − N_{ULS}·y_{g}/10³', `${sg(Mx)} − ${g(Nuls)}·${s(centroid.y)}/10³`, Mxg, 1, 'kN·m'),
      row('M_{y,g}', t('Mô men quanh y về trọng tâm nhóm cọc', 'Moment about y at the group centroid'), 'M_{y} − N_{ULS}·x_{g}/10³', `${sg(My)} − ${g(Nuls)}·${s(centroid.x)}/10³`, Myg, 1, 'kN·m'),
    );
  }
  reactions.push(
    row('R_{i}', t('Phản lực cọc (bỏ số hạng có Σ = 0)', 'Pile reaction (terms with Σ = 0 dropped)'), "N_{ULS}/n + M_{x,g}·10³·y'_{i}/Σy'^{2} + M_{y,g}·10³·x'_{i}/Σx'^{2}", '', undefined, 1, '', {
      clause: 'TCVN 10304:2025 (3)',
    }),
  );
  for (const p of result.piles) {
    let sub = `${g(Nuls)}/${n}`;
    if (withMoments) {
      if (hasY2) sub += ` + ${s(Mxg)}·10³·${s(p.y - centroid.y)}/${s(sumY2, 0)}`;
      if (hasX2) sub += ` + ${s(Myg)}·10³·${s(p.x - centroid.x)}/${s(sumX2, 0)}`;
    }
    reactions.push(
      row(`R_{${p.id}}`, t(`Cọc ${p.id} (x = ${g(p.x)}; y = ${g(p.y)} mm)${p.active ? '' : ' — không tạo thanh chống'}`, `Pile ${p.id} (x = ${g(p.x)}; y = ${g(p.y)} mm)${p.active ? '' : ' — no strut'}`), '', sub, p.R, 1, 'kN', {
        status: p.active ? undefined : 'warn',
      }),
    );
  }
  const sumR = result.piles.reduce((acc, p) => acc + p.R, 0);
  reactions.push(row('ΣR_{i}', t('Tổng phản lực (= N_ULS)', 'Sum of the reactions (= N_ULS)'), '', '', sumR, 1, 'kN'));
  reactions.push(row('k_{S}', t('Tỷ số sử dụng / tính toán', 'Service / ultimate ratio'), 'N_{SLS}/N_{ULS}', `${g(Nsls)}/${g(Nuls)}`, kS, 3));
  if (inp.includeSelfWeight && result.piles[0]) {
    const share = result.piles[0].Rcheck - result.piles[0].R;
    reactions.push(row('ΔR', t('Phần trọng lượng đài cho mỗi cọc (kiểm tra sức chịu tải)', 'Cap self-weight share per pile (capacity check)'), '1.1·25·L·B·H·10⁻⁹/n', `1.1·25·${g(L)}·${g(B)}·${g(H)}·10⁻⁹/${n}`, share, 1, 'kN'));
  }

  const struts: ReportRow[] = [
    row('z', t('Cánh tay đòn của giàn ảo', 'Lever arm of the truss'), 'H − a/2 − a_{bottom}', `${g(H)} − ${g(a)}/2 − ${g(aBottom)}`, z, 1, 'mm'),
    row('d', t('Chiều cao làm việc', 'Effective depth'), 'H − a_{bottom}', `${g(H)} − ${g(aBottom)}`, d, 1, 'mm'),
    note(
      t(
        'Nút con dưới cột của mỗi cọc: x_c = sign(x)·a_c/4, y_c = sign(y)·b_c/4; e_x = |x − x_c|, e_y = |y − y_c|; vectơ mặt bằng u = (x − x_c, y − y_c)/l.',
        'Column sub-node of each pile: x_c = sign(x)·a_c/4, y_c = sign(y)·b_c/4; e_x = |x − x_c|, e_y = |y − y_c|; plan vector u = (x − x_c, y − y_c)/l.',
      ),
    ),
  ];
  for (const gr of groups) {
    const p = gr.p;
    const tan = p.cos > 1e-12 ? p.sin / p.cos : Infinity;
    const first = gr.ids[0];
    struts.push(row('l', tag(gr, 'chiều dài hình chiếu bằng của thanh chống', 'plan length of the strut'), '√(e_{x}^{2} + e_{y}^{2})', `√(${s(p.ex)}² + ${s(p.ey)}²)`, p.l, 1, 'mm'));
    if (p.l > 0) {
      struts.push(row('θ', tag(gr, 'góc thanh chống với phương ngang', 'strut angle to the horizontal'), 'arctan(z/l)', `arctan(${s(z)}/${s(p.l)}); sinθ = ${s(p.sin, 4)}; cosθ = ${s(p.cos, 4)}`, deg(p.theta), 2, '°', ex(`geo.theta.${first}`)));
      struts.push(row('C', tag(gr, 'lực nén trong thanh chống', 'strut compression'), 'R/sinθ', `${s(p.R)}/${s(p.sin, 4)}`, p.C, 1, 'kN'));
      struts.push(row('T', tag(gr, 'lực kéo ngang tại đầu cọc', 'horizontal tie force at the pile'), 'R/tanθ', `${s(p.R)}/${s(tan, 4)}`, p.T, 1, 'kN'));
      if (Math.abs(p.ux) > 1e-9 && Math.abs(p.uy) > 1e-9) {
        struts.push(row('T_{x}', tag(gr, 'thành phần theo x', 'component along x'), 'T·|u_{x}|', `${s(p.T)}·${s(Math.abs(p.ux), 4)}`, p.Tx, 1, 'kN'));
        struts.push(row('T_{y}', tag(gr, 'thành phần theo y', 'component along y'), 'T·|u_{y}|', `${s(p.T)}·${s(Math.abs(p.uy), 4)}`, p.Ty, 1, 'kN'));
      }
    } else {
      struts.push(row('θ', tag(gr, 'cọc ngay dưới tâm cột: thanh chống thẳng đứng, C = R, T = 0', 'pile under the column centre: vertical strut, C = R, T = 0'), '', '', 90, 0, '°', ex(`geo.theta.${first}`)));
      struts.push(row('C', tag(gr, 'lực nén trong thanh chống', 'strut compression'), 'R/sinθ', `${s(p.R)}/1`, p.C, 1, 'kN'));
    }
  }

  const sideList = (key: 'Tx' | 'Ty', positive: boolean) =>
    active
      .filter((p) => (positive ? (key === 'Tx' ? p.x : p.y) >= -1 : (key === 'Tx' ? p.x : p.y) <= 1))
      .map((p) => s(p[key]))
      .join(' + ') || '0';
  const ties: ReportRow[] = [
    row('T_{X}', t('Lực giằng đáy theo x (cọc trên trục được tính cho cả hai phía)', 'Bottom tie force along x (a pile on the axis counts for both sides)'), 'max(Σ_{x ≥ 0} T_{x,i}; Σ_{x ≤ 0} T_{x,i})', `max(${sideList('Tx', true)}; ${sideList('Tx', false)})`, bX.T, 1, 'kN'),
    row('T_{Y}', t('Lực giằng đáy theo y', 'Bottom tie force along y'), 'max(Σ_{y ≥ 0} T_{y,i}; Σ_{y ≤ 0} T_{y,i})', `max(${sideList('Ty', true)}; ${sideList('Ty', false)})`, bY.T, 1, 'kN'),
  ];

  const AbB = aPhi(inp.phiBottom);
  const bottomRowsText = (b: BottomDirection, lang: Lang) => {
    const counts = b.rows.map((r) => r.n);
    const equal = counts.every((c) => c === counts[0]);
    const bars = equal ? `${counts.length} × ${counts[0] ?? 0}Φ${g(b.phi)}` : `(${counts.join(' + ')})Φ${g(b.phi)}`;
    const zs = b.rows.map((r) => s(r.z, 0)).join('; ');
    const clears = b.rows.map((r) => r.clear).filter((c): c is number => c !== null);
    const minClear = clears.length ? Math.min(...clears) : null;
    return lang === 'vi'
      ? `${bars} (${counts.length} hàng), tim hàng tại z = ${zs} mm${minClear !== null ? `; khoảng hở thông thủy nhỏ nhất ${s(minClear)} mm` : ''}`
      : `${bars} (${counts.length} row${counts.length > 1 ? 's' : ''}), row centres at z = ${zs} mm${minClear !== null ? `; smallest clear gap ${s(minClear)} mm` : ''}`;
  };
  const bottomBlock = (b: BottomDirection): ReportRow[] => {
    const X = b.dir === 'X';
    const width = X ? B : L;
    const widthSym = X ? 'B' : 'L';
    const fit = byId.get(`bottom.${b.dir}.fit`);
    const spacing = byId.get(`bottom.${b.dir}.spacing`);
    const nMaxRow = fit ? fit.capacity : 0;
    const clr = Math.max(inp.clearBottom, std.clearMinH(b.phi));
    const span = width - 2 * cover - b.phi;
    const rows: ReportRow[] = [];
    if (!X) {
      const rowsX = bX.rows.length || 1;
      rows.push(row('z_{Y}', t('Cao độ tim thép Y: ngay trên hàng X trên cùng', 'Level of the Y bars: just above the top X row'), 'a_{bottom} + (n_{r,X} − 1)·t + Φ', `${g(aBottom)} + (${rowsX} − 1)·${g(inp.rowPitch)} + ${g(b.phi)}`, b.rows[0]?.z ?? 0, 1, 'mm'));
    }
    rows.push(row('A_{req}', t('Diện tích theo lực giằng', 'Area for the tie force'), `T_{${b.dir}}·10³/${short.tie}`, `${s(b.T)}·10³/${s(m.fydTie, 2)}`, b.Areq, 1, 'mm²'));
    if (b.Amin > 0) rows.push(row('A_{min}', t('Diện tích tối thiểu', 'Minimum area'), std.bottomAminFormula, '', b.Amin, 1, 'mm²', { clause: std.bottomAminClause }));
    rows.push(row('A_{s}', t('Diện tích thiết kế', 'Design area'), 'max(A_{req}; A_{min})', `max(${s(b.Areq)}; ${s(b.Amin)})`, b.Adesign, 1, 'mm²'));
    rows.push(row('A_{Φ}', t(`Diện tích một thanh Φ${g(b.phi)}`, `Area of one Φ${g(b.phi)} bar`), 'π·Φ²/4', `π·${g(b.phi)}²/4`, AbB, 1, 'mm²'));
    if (X) {
      rows.push(row('n', t('Số thanh', 'Number of bars'), '⌈A_{s}/A_{Φ}⌉', `⌈${s(b.Adesign)}/${s(AbB)}⌉`, b.n, 0));
    } else {
      const nSpacing = span > 0 ? ceilE(span / std.bottomSMax) + 1 : 1;
      rows.push(row('n_{s}', t('Số thanh theo bước tối đa (thép cấu tạo)', 'Bars for the maximum spacing (nominal steel)'), '⌈(L − 2·c − Φ)/s_{max}⌉ + 1', `⌈(${g(L)} − 2·${g(cover)} − ${g(b.phi)})/${g(std.bottomSMax)}⌉ + 1`, nSpacing, 0, '', { clause: std.bottomSMaxClause }));
      rows.push(row('n', t('Số thanh', 'Number of bars'), 'max(1; ⌈A_{s}/A_{Φ}⌉; n_{s})', `max(1; ${b.T > 0 ? ceilE(b.Adesign / AbB) : 0}; ${nSpacing})`, b.n, 0));
    }
    rows.push(
      row('n_{max}', t(`Số thanh tối đa một hàng (khoảng hở ${s(clr, 0)} mm)`, `Most bars in one row (clear gap ${s(clr, 0)} mm)`), `⌊(${widthSym} − 2·c − Φ)/(Φ + c_{l})⌋ + 1`, `⌊(${g(width)} − 2·${g(cover)} − ${g(b.phi)})/(${g(b.phi)} + ${s(clr, 0)})⌋ + 1`, nMaxRow, 0, '', {
        clause: std.clearClause,
      }),
    );
    rows.push(
      b.rowsMin > 0
        ? row('n_{r,min}', t('Số hàng nhỏ nhất (≤ 3) để ⌈n/hàng⌉ ≤ n_max', 'Fewest rows (≤ 3) with ⌈n/rows⌉ ≤ n_max'), '', `⌈${b.n}/${b.rowsMin}⌉ = ${ceilE(b.n / b.rowsMin)} ≤ ${nMaxRow}`, b.rowsMin, 0, '', { status: fit?.status })
        : note(t(`Thép đáy ${b.dir} không xếp đủ trong 3 hàng với khoảng hở yêu cầu: ⌈${b.n}/3⌉ = ${ceilE(b.n / 3)} > ${nMaxRow}. Tăng bề rộng đài, tăng Φ hoặc giảm khoảng hở.`, `${b.dir} bottom bars do not fit in 3 rows with the required gap: ⌈${b.n}/3⌉ = ${ceilE(b.n / 3)} > ${nMaxRow}. Widen the cap, use a larger Φ or reduce the gap.`), { status: 'fail' }),
    );
    rows.push(
      note(
        X
          ? t(`Bố trí theo phương án nút C-C-T PA${node?.id ?? 4}: ${bottomRowsText(b, 'vi')}.`, `Arranged per C-C-T option PA${node?.id ?? 4}: ${bottomRowsText(b, 'en')}.`)
          : t(`Bố trí: ${bottomRowsText(b, 'vi')}.`, `Arrangement: ${bottomRowsText(b, 'en')}.`),
      ),
    );
    const area = byId.get(`bottom.${b.dir}.area`);
    const rho = byId.get(`bottom.${b.dir}.rho`);
    const worst: CheckStatus | undefined = [area, rho].some((c) => c?.status === 'fail') ? 'fail' : area || rho ? 'ok' : undefined;
    rows.push(row('A_{s,prov}', t('Diện tích bố trí', 'Area provided'), 'n·A_{Φ} ≥ A_{s}', `${b.n}·${s(AbB)} ${b.prov >= b.Adesign * (1 - 1e-9) ? '≥' : '<'} ${s(b.Adesign)}`, b.prov, 1, 'mm²', { status: worst, clause: rho?.clause }));
    if (spacing) {
      rows.push(row('s', t('Bước thanh lớn nhất', 'Largest bar spacing'), `(${widthSym} − 2·c − Φ)/(n_{1} − 1) ≤ s_{max}`, `${s(spacing.demand)} ${comparator(spacing.demand, spacing.capacity)} ${s(spacing.capacity, 0)}`, spacing.demand, 1, 'mm', { status: spacing.status, clause: spacing.clause }));
    }
    rows.push(row('l_{bar}', t('Chiều dài một thanh (kể cả móc 2 × 10Φ)', 'Length of one bar (with 2 × 10Φ hooks)'), `${X ? 'L' : 'B'} − 2·c + 20·Φ`, `${g(X ? L : B)} − 2·${g(cover)} + 20·${g(b.phi)}`, b.barLength, 0, 'mm'));
    return rows;
  };

  const s3: ReportSection = {
    id: 's3',
    title: t('Phản lực cọc, mô hình giàn ảo (STM) và thép đáy', 'Pile reactions, strut-and-tie model and bottom steel'),
    rows: [],
    subsections: [
      { title: t('Phản lực cọc', 'Pile reactions'), rows: reactions },
      { title: t('Hình học và nội lực thanh chống', 'Strut geometry and forces'), rows: struts },
      { title: t('Lực giằng đáy', 'Bottom tie forces'), rows: ties },
      { title: t('Thép đáy phương X (thanh chạy dọc L, rải theo B)', 'Bottom steel X (bars along L, spread across B)'), rows: bottomBlock(bX) },
      { title: t('Thép đáy phương Y (thanh chạy dọc B, rải theo L)', 'Bottom steel Y (bars along B, spread along L)'), rows: bottomBlock(bY) },
    ],
  };

  // ── §4 Nodes and struts ────────────────────────────────────────────────────
  /** "k·(d_x·|u_x| + d_y·|u_y|)" with numbers; d_x, d_y and k as in engine.ts (spec §5.5), for display only. */
  const subNodeText = (p: PileResult): string => {
    const dx = Math.abs(p.x) > 0.5 ? ac / 2 : ac;
    const dy = Math.abs(p.y) > 0.5 ? bc / 2 : bc;
    const k = Math.sqrt((p.wPlan * p.bPerp) / (dx * dy));
    return `${s(k, 4)}·(${g(dx)}·${s(Math.abs(p.ux), 4)} + ${g(dy)}·${s(Math.abs(p.uy), 4)})`;
  };
  const stressRow = (sym: string, label: Txt, forceSym: string, areaSym: string, limSym: string, F: number, A: number, sigma: number, limit: number, id: string): ReportRow =>
    row(sym, label, `${forceSym}·10³/${areaSym} ≤ ${limSym}`, `${s(F)}·10³/${s(A, 0)} ${comparator(sigma, limit)} ${s(limit, 2)}`, sigma, 2, 'MPa', ex(id));

  const cccRows: ReportRow[] = [
    row('A_{1}', t('Mặt đỉnh nút (chân cột)', 'Top face (column base)'), 'a_{c}·b_{c}', `${g(ac)}·${g(bc)}`, result.ccc.A1.A, 0, 'mm²'),
    stressRow('σ_{1}', t('Ứng suất mặt đỉnh', 'Top-face stress'), 'N_{ULS}', 'A_{1}', short.ccc, Nuls, result.ccc.A1.A, result.ccc.A1.sigma, result.ccc.A1.limit, 'ccc.A1'),
    row('A_{2x}', t('Mặt lưng nút theo phương x', 'Back face, x direction'), 'a·b_{c}', `${g(a)}·${g(bc)}`, result.ccc.A2x.A, 0, 'mm²'),
    stressRow('σ_{2x}', t('Ứng suất mặt lưng theo x', 'Back-face stress, x'), 'T_{X}', 'A_{2x}', short.ccc, bX.T, result.ccc.A2x.A, result.ccc.A2x.sigma, result.ccc.A2x.limit, 'ccc.A2x'),
  ];
  if (bY.T > 0) {
    cccRows.push(
      row('A_{2y}', t('Mặt lưng nút theo phương y', 'Back face, y direction'), 'a·a_{c}', `${g(a)}·${g(ac)}`, result.ccc.A2y.A, 0, 'mm²'),
      stressRow('σ_{2y}', t('Ứng suất mặt lưng theo y', 'Back-face stress, y'), 'T_{Y}', 'A_{2y}', short.ccc, bY.T, result.ccc.A2y.A, result.ccc.A2y.sigma, result.ccc.A2y.limit, 'ccc.A2y'),
    );
  }
  cccRows.push(
    note(
      t(
        'Nút con của từng thanh chống: d_x = a_c/2 nếu x ≠ 0 (ngược lại a_c), d_y = b_c/2 nếu y ≠ 0 (ngược lại b_c); diện tích chia theo phản lực A_sub = a_c·b_c·R/ΣR; k = √(A_sub/(d_x·d_y)).',
        'Sub-node of each strut: d_x = a_c/2 if x ≠ 0 (else a_c), d_y = b_c/2 if y ≠ 0 (else b_c); area shared by the reactions A_sub = a_c·b_c·R/ΣR; k = √(A_sub/(d_x·d_y)).',
      ),
    ),
  );
  for (const gr of groups) {
    const p = gr.p;
    const first = gr.ids[0];
    cccRows.push(
      row('A_{sub}', tag(gr, 'diện tích nút con', 'sub-node area'), 'a_{c}·b_{c}·R/ΣR', `${g(ac)}·${g(bc)}·${s(p.R)}/${s(sumRActive)}`, p.wPlan * p.bPerp, 0, 'mm²'),
      row('w_{plan}', tag(gr, 'bề rộng nút con dọc thanh chống (mặt bằng)', 'sub-node width along the strut (plan)'), 'k·(d_{x}·|u_{x}| + d_{y}·|u_{y}|)', subNodeText(p), p.wPlan, 1, 'mm'),
      row('b_{⊥}', tag(gr, 'bề rộng nút con vuông góc thanh chống', 'sub-node breadth across the strut'), 'A_{sub}/w_{plan}', `${s(p.wPlan * p.bPerp, 0)}/${s(p.wPlan)}`, p.bPerp, 1, 'mm'),
      row('w_{s}', tag(gr, 'bề rộng thanh chống tại nút C-C-C', 'strut width at the C-C-C node'), 'w_{plan}·sinθ + a·cosθ', `${s(p.wPlan)}·${s(p.sin, 4)} + ${g(a)}·${s(p.cos, 4)}`, p.ws, 1, 'mm'),
      row('A_{3}', tag(gr, 'mặt thanh chống', 'strut face'), 'w_{s}·b_{⊥}', `${s(p.ws)}·${s(p.bPerp)}`, p.cccA3.A, 0, 'mm²'),
      stressRow('σ_{3}', tag(gr, 'ứng suất mặt thanh chống', 'strut-face stress'), 'C', 'A_{3}', inp.standard === 'AS3600' || inp.standard === 'ACI318' ? `min(${short.ccc}; ${short.strut})` : short.ccc, p.C, p.cccA3.A, p.cccA3.sigma, p.cccA3.limit, `ccc.A3.${first}`),
    );
  }
  const cccLoc = byId.get('ccc.loc');
  if (cccLoc) cccRows.push(row('N_{ULS}', t(`Nén cục bộ dưới chân cột (${cccLoc.note?.vi ?? ''})`, `Local compression under the column (${cccLoc.note?.en ?? ''})`), 'N_{ULS} ≤ ψ·φ_{b}·γ_{b1}·R_{b}·A_{loc}', `${s(cccLoc.demand)} ${comparator(cccLoc.demand, cccLoc.capacity)} ${s(cccLoc.capacity)}`, cccLoc.ratio, 3, '', { status: cccLoc.status, clause: cccLoc.clause }));

  const optionFormula: Record<number, string> = {
    1: 'b = D_{eff}; w_{t} = 2·a_{bottom}',
    2: 'b = D_{eff} + 2·a_{bottom}; w_{t} = 2·a_{bottom}',
    3: 'u = 2·a_{bottom} + t; b = D_{eff} + u; w_{t} = u',
    4: 'u = 2·a_{bottom} + 2·t; b = D_{eff} + u; w_{t} = u',
  };
  const chosen = result.cctChosen;
  const rowsMinX = bX.rowsMin;
  const cctRows: ReportRow[] = [
    inp.pileShape === 'CIRCULAR'
      ? row('D_{eff}', t('Cạnh quy đổi của cọc tròn', 'Equivalent side of a circular pile'), '(√π/2)·D', `0.8862·${g(D)}`, Deff, 1, 'mm')
      : row('D_{eff}', t('Cạnh cọc vuông', 'Side of the square pile'), 'D', '', Deff, 1, 'mm'),
    note(
      t(
        `Mặt đầu cọc A1 = D_eff·b, σ1 = R/A1 ≤ ${s(lim.pileHead, 2)} MPa (giới hạn mặt đầu cọc). Mặt thanh chống a12 = D_eff·sinθ + w_t·cosθ, A2 = a12·b, σ2 = C/A2 ≤ ${s(lim.cct, 2)} MPa. Thử lần lượt PA1 → PA4 và chọn phương án đầu tiên mà mọi cọc chịu nén đều đạt; giữ nguyên C, T, θ khi thêm hàng thép. Chỉ xét phương án có số hàng ≥ ${rowsMinX > 0 ? rowsMinX : '—'} (do khoảng hở thép đáy).`,
        `Pile-head face A1 = D_eff·b, σ1 = R/A1 ≤ ${s(lim.pileHead, 2)} MPa (pile-head limit). Strut face a12 = D_eff·sinθ + w_t·cosθ, A2 = a12·b, σ2 = C/A2 ≤ ${s(lim.cct, 2)} MPa. Options PA1 → PA4 are tried in turn and the first one passing for every pile in compression is chosen; C, T, θ are kept when rows are added. Only options with at least ${rowsMinX > 0 ? rowsMinX : '—'} row(s) are considered (bottom bar gap).`,
      ),
    ),
  ];
  for (const o of result.cctOptions) {
    const isChosen = chosen === o.id;
    const after = chosen !== null && o.id > chosen;
    const state: Txt = !o.considered
      ? t('không xét (ít hàng hơn số hàng tối thiểu)', 'not considered (fewer rows than needed)')
      : isChosen
        ? t('đạt · chọn', 'passes · chosen')
        : after
          ? t('không cần xét', 'not needed')
          : o.ok
            ? t('đạt', 'passes')
            : t('không đạt', 'fails');
    const status: CheckStatus | undefined = isChosen ? 'ok' : o.considered && !o.ok && !after ? 'fail' : undefined;
    cctRows.push(
      row(`PA${o.id}`, t(`${o.rows} hàng thép đáy · ${state.vi}`, `${o.rows} bottom row${o.rows > 1 ? 's' : ''} · ${state.en}`), optionFormula[o.id] ?? '', `b = ${s(o.b)}; w_{t} = ${s(o.wt)}; σ_{1}/lim = ${s(o.worst1, 3)}; σ_{2}/lim = ${s(o.worst2, 3)}`, Math.max(o.worst1, o.worst2), 3, '', { status }),
    );
  }
  const cctChosenCheck = byId.get('cct.chosen');
  if (chosen === null) {
    cctRows.push(note(t('Không phương án nào thỏa cả A1 và A2 cho mọi cọc: các bước sau tính với PA4. Cần tăng D, nâng cấp bê tông hoặc giảm tải.', 'No option passes A1 and A2 for every pile: the following steps use PA4. Increase D, upgrade the concrete or reduce the load.'), { status: 'fail', clause: cctChosenCheck?.clause }));
  }
  for (const gr of groups) {
    const p = gr.p;
    const first = gr.ids[0];
    cctRows.push(
      row('A_{1}', tag(gr, `mặt đầu cọc (PA${node?.id ?? 4})`, `pile-head face (PA${node?.id ?? 4})`), 'D_{eff}·b', `${s(Deff)}·${s(p.cct.b)}`, p.cct.A1.A, 0, 'mm²'),
      stressRow('σ_{1}', tag(gr, 'ứng suất mặt đầu cọc', 'pile-head stress'), 'R', 'A_{1}', short.head, p.R, p.cct.A1.A, p.cct.A1.sigma, p.cct.A1.limit, `cct.${first}.A1`),
      row('a_{12}', tag(gr, 'bề rộng mặt thanh chống', 'width of the strut face'), 'D_{eff}·sinθ + w_{t}·cosθ', `${s(Deff)}·${s(p.sin, 4)} + ${s(p.cct.wt)}·${s(p.cos, 4)}`, p.cct.a12, 1, 'mm'),
      row('A_{2}', tag(gr, 'mặt thanh chống', 'strut face'), 'a_{12}·b', `${s(p.cct.a12)}·${s(p.cct.b)}`, p.cct.A2.A, 0, 'mm²'),
      stressRow('σ_{2}', tag(gr, 'ứng suất mặt thanh chống', 'strut-face stress'), 'C', 'A_{2}', short.cct, p.C, p.cct.A2.A, p.cct.A2.sigma, p.cct.A2.limit, `cct.${first}.A2`),
    );
    const loc = byId.get(`cct.${first}.loc`);
    if (loc) cctRows.push(row('R', tag(gr, `nén cục bộ đầu cọc (${loc.note?.vi ?? ''})`, `local compression at the pile head (${loc.note?.en ?? ''})`), 'R ≤ ψ·φ_{b}·γ_{b1}·R_{b}·D_{eff}^{2}', `${s(loc.demand)} ${comparator(loc.demand, loc.capacity)} ${s(loc.capacity)}`, loc.ratio, 3, '', { status: loc.status, clause: loc.clause }));
  }

  const strutRows: ReportRow[] = [];
  for (const gr of groups) {
    const p = gr.p;
    const first = gr.ids[0];
    strutRows.push(
      row('L_{strut}', tag(gr, 'chiều dài thanh chống (tâm nút đến tâm nút)', 'strut length (node centre to node centre)'), '√(l^{2} + z^{2})', `√(${s(p.l)}² + ${s(z)}²)`, p.Lstrut, 1, 'mm'),
      row('l_{b}', tag(gr, 'nửa chiều dài thanh chống', 'half the strut length'), 'L_{strut}/2', `${s(p.Lstrut)}/2`, p.lb, 1, 'mm'),
      row('W_{s}', tag(gr, 'bề rộng thanh chống', 'strut width'), 'l_{b}·sinθ + w_{t}·cosθ', `${s(p.lb)}·${s(p.sin, 4)} + ${s(p.cct.wt)}·${s(p.cos, 4)}`, p.strut.Ws, 1, 'mm'),
    );
    if (p.strut.betaS !== undefined) {
      strutRows.push(
        inp.standard === 'AS3600'
          ? row('β_{s}', tag(gr, 'hệ số hiệu quả thanh chống', 'strut efficiency factor'), '1/(1 + 0.66·cot²θ) ∈ [0.3; 1]', `1/(1 + 0.66·${s(p.sin > 0 ? (p.cos / p.sin) ** 2 : 0, 4)})`, p.strut.betaS, 3, '', { clause: 'AS 3600-2009 7.2.3' })
          : row('β_{s}', tag(gr, 'hệ số thanh chống (0.75 khi thép phân bố thỏa 23.5, ngược lại 0.4)', 'strut coefficient (0.75 with distributed steel per 23.5, else 0.4)'), '', '', p.strut.betaS, 2, '', { clause: 'ACI 318-19 23.4.3' }),
      );
    }
    strutRows.push(
      row('σ', tag(gr, 'ứng suất thanh chống', 'strut stress'), `C·10³/(W_{s}·b) ≤ ${p.strut.betaS !== undefined ? `β_{s}·${short.strut}` : short.strut}`, `${s(p.C)}·10³/(${s(p.strut.Ws)}·${s(p.strut.b)}) ${comparator(p.strut.sigma, p.strut.limit)} ${s(p.strut.limit, 2)}`, p.strut.sigma, 2, 'MPa', ex(`strut.${first}`)),
    );
  }

  const s4: ReportSection = {
    id: 's4',
    title: t('Kiểm tra nút và thanh chống', 'Node and strut checks'),
    rows: [],
    subsections: [
      { title: t(`Nút C-C-C dưới chân cột (giới hạn ${s(lim.ccc, 2)} MPa)`, `C-C-C node under the column (limit ${s(lim.ccc, 2)} MPa)`), rows: cccRows },
      { title: t('Nút C-C-T tại đầu cọc: bảng phương án PA1–PA4', 'C-C-T node at the pile heads: options PA1–PA4'), rows: cctRows },
      { title: t('Thanh chống', 'Struts'), rows: strutRows },
    ],
  };

  // ── §5 Bursting forces ─────────────────────────────────────────────────────
  const always = std.burstAlwaysRequired;
  const isAS = inp.standard === 'AS3600';
  const needRow = (c: BurstComponent, sym: string): ReportRow =>
    row(
      '0.5·T_{b,cr}',
      always
        ? t('luôn bố trí thép (ACI 318-19 23.5.1)', 'steel always provided (ACI 318-19 23.5.1)')
        : c.required
          ? t('T > 0.5·T_b,cr: cần thép bursting', 'T > 0.5·T_b,cr: bursting steel needed')
          : t('T ≤ 0.5·T_b,cr: riêng thành phần này chưa cần thép (xem tổng hợp theo phía)', 'T ≤ 0.5·T_b,cr: this component alone needs no steel (see the totals per side)'),
      `${sym} > 0.5·T_{b,cr}`,
      `${s(c.T)} ${c.T > c.half ? '>' : '≤'} ${s(c.half)}`,
      c.half,
      1,
      'kN',
    );
  const burstSubsections: { title: Txt; rows: ReportRow[] }[] = [];
  for (const gr of groups) {
    const p = gr.p;
    const i = p.burst.inPlane;
    const o = p.burst.outPlane;
    const slsIn = isAS && i.required ? Math.max(i.Tsls, i.Tcr) : i.Tsls;
    const slsOut = isAS && o.required ? Math.max(o.Tsls, o.Tcr) : o.Tsls;
    burstSubsections.push({
      title: t(`Thanh chống ${idsText(gr.ids)} · trong mặt phẳng thanh chống (θ = ${s(deg(p.theta), 2)}°)`, `Strut ${idsText(gr.ids)} · in the plane of the strut (θ = ${s(deg(p.theta), 2)}°)`),
      rows: [
        row('a_{L}', t('Bề rộng đặt tải', 'Loaded width'), 'min(w_{s}; H)', `min(${s(p.ws)}; ${g(H)})`, i.aLoad, 1, 'mm'),
        row('T_{in}', t('Lực bursting', 'Bursting force'), '¼·(1 − 0.7·a_{L}/H)·C', `¼·(1 − 0.7·${s(i.aLoad)}/${g(H)})·${s(p.C)}`, i.T, 1, 'kN'),
        row('b_{ef}', t('Bề rộng hữu hiệu', 'Effective width'), '0.5·H + 0.65·a_{L}', `0.5·${g(H)} + 0.65·${s(i.aLoad)}`, i.bef, 1, 'mm'),
        row('T_{b,cr}', t('Lực gây nứt', 'Cracking force'), `0.7·b_{ef}·l_{b}·${fctSym}/10³`, `0.7·${s(i.bef)}·${s(p.lb)}·${s(m.fct, 3)}/10³`, i.Tcr, 1, 'kN'),
        needRow(i, 'T_{in}'),
        row('T_{SLS}', t('Lực ở trạng thái sử dụng', 'Service force'), 'T_{in}·N_{SLS}/N_{ULS}', `${s(i.T)}·${s(kS, 3)}`, i.Tsls, 1, 'kN'),
        row('A_{ULS}', t('Diện tích theo độ bền', 'Area for strength'), `T_{in}·10³/(sinθ·${short.burst})`, `${s(i.T)}·10³/(${s(p.sin, 4)}·${s(m.fydBurst, 2)})`, i.Auls, 1, 'mm²'),
        row('A_{SLS}', t('Diện tích theo ứng suất sử dụng', 'Area for the service stress'), isAS && i.required ? 'max(T_{SLS}; T_{b,cr})·10³/(sinθ·σ_{s})' : 'T_{SLS}·10³/(sinθ·σ_{s})', `${s(slsIn)}·10³/(${s(p.sin, 4)}·${g(inp.sigmaS)})`, i.Asls, 1, 'mm²'),
        row('A', t('Diện tích vuông góc thanh chống', 'Area perpendicular to the strut'), 'max(A_{ULS}; A_{SLS})', `max(${s(i.Auls)}; ${s(i.Asls)})`, i.A, 1, 'mm²'),
        row('A_{in,h}', t('Quy đổi ngang', 'Horizontal equivalent'), 'A/sinθ', `${s(i.A)}/${s(p.sin, 4)}`, i.Ah, 1, 'mm²'),
      ],
    });
    burstSubsections.push({
      title: t(`Thanh chống ${idsText(gr.ids)} · ngoài mặt phẳng thanh chống`, `Strut ${idsText(gr.ids)} · out of the plane of the strut`),
      rows: [
        row('b_{spread}', t('Bề rộng lan tỏa; c_⊥ = dây cung mặt bằng đài vuông góc với thanh chống tại trung điểm hình chiếu', 'Spread width; c_⊥ = chord of the cap plan across the strut at the middle of its projection'), 'min(c_{⊥}; b_{⊥} + l_{b})', `min(c_{⊥}; ${s(p.bPerp)} + ${s(p.lb)})`, o.bSpread, 1, 'mm'),
        row('T_{out}', t('Lực bursting (0 khi b_spread ≤ b_⊥)', 'Bursting force (0 when b_spread ≤ b_⊥)'), '¼·(b_{spread} − b_{⊥})/b_{spread}·C', `¼·(${s(o.bSpread)} − ${s(p.bPerp)})/${s(o.bSpread)}·${s(p.C)}`, o.T, 1, 'kN'),
        row('T_{b,cr}', t('Lực gây nứt (b_ef = b_spread)', 'Cracking force (b_ef = b_spread)'), `0.7·b_{spread}·l_{b}·${fctSym}/10³`, `0.7·${s(o.bSpread)}·${s(p.lb)}·${s(m.fct, 3)}/10³`, o.Tcr, 1, 'kN'),
        needRow(o, 'T_{out}'),
        row('T_{SLS}', t('Lực ở trạng thái sử dụng', 'Service force'), 'T_{out}·N_{SLS}/N_{ULS}', `${s(o.T)}·${s(kS, 3)}`, o.Tsls, 1, 'kN'),
        row('A_{ULS}', t('Diện tích theo độ bền', 'Area for strength'), `T_{out}·10³/${short.burst}`, `${s(o.T)}·10³/${s(m.fydBurst, 2)}`, o.Auls, 1, 'mm²'),
        row('A_{SLS}', t('Diện tích theo ứng suất sử dụng', 'Area for the service stress'), isAS && o.required ? 'max(T_{SLS}; T_{b,cr})·10³/σ_{s}' : 'T_{SLS}·10³/σ_{s}', `${s(slsOut)}·10³/${g(inp.sigmaS)}`, o.Asls, 1, 'mm²'),
        row('A_{out,h}', t('Diện tích ngang (không chia sinθ)', 'Horizontal area (not divided by sinθ)'), 'max(A_{ULS}; A_{SLS})', `max(${s(o.Auls)}; ${s(o.Asls)})`, o.Ah, 1, 'mm²'),
      ],
    });
  }
  const sumRow = (l: BurstLayout): ReportRow[] => {
    const X = l.dir === 'X';
    const axis = X ? 'x' : 'y';
    const side = l.side === '+' ? '≥ 0' : '≤ 0';
    const parts = l.contributions.map((c) => `${c.pileId}: ${s(c.A)}`).join(' + ') || '0';
    // Force of the struts on the governing side against half the largest cracking force (engine: aggregate()).
    let Tside = 0;
    let crSide = 0;
    const terms: string[] = [];
    for (const p of active) {
      const c = X ? p.x : p.y;
      if (!(l.side === '+' ? c >= -1 : c <= 1)) continue;
      const wIn = Math.abs(X ? p.ux : p.uy);
      const wOut = Math.abs(X ? p.uy : p.ux);
      const T = p.burst.inPlane.T * wIn + p.burst.outPlane.T * wOut;
      Tside += T;
      terms.push(s(T));
      if (wIn > 1e-9) crSide = Math.max(crSide, p.burst.inPlane.Tcr);
      if (wOut > 1e-9) crSide = Math.max(crSide, p.burst.outPlane.Tcr);
    }
    return [
      row(
        `ΣT_{${l.dir}}`,
        t(`Tổng lực bursting của các thanh chống phía ${axis} ${side}, so với 0.5·T_b,cr lớn nhất`, `Bursting force of the struts on side ${axis} ${side}, against the largest 0.5·T_b,cr`),
        X ? 'Σ(T_{in}·|u_{x}| + T_{out}·|u_{y}|)' : 'Σ(T_{in}·|u_{y}| + T_{out}·|u_{x}|)',
        `${terms.join(' + ') || '0'} ${Tside > 0.5 * crSide ? '>' : '≤'} ${s(0.5 * crSide)}`,
        Tside,
        1,
        'kN',
      ),
      row(
        `A_{force,${l.dir}}`,
        X ? t(`Thép chạy dọc L (phương X) · phía ${axis} ${side} quyết định`, `Bars along L (X) · side ${axis} ${side} governs`) : t(`Thép chạy dọc B (phương Y) · phía ${axis} ${side} quyết định`, `Bars along B (Y) · side ${axis} ${side} governs`),
        X ? 'max(Σ_{x ≥ 0}; Σ_{x ≤ 0})(A_{in,h}·|u_{x}| + A_{out,h}·|u_{y}|)' : 'max(Σ_{y ≥ 0}; Σ_{y ≤ 0})(A_{in,h}·|u_{y}| + A_{out,h}·|u_{x}|)',
        parts,
        l.AforceSides,
        1,
        'mm²',
      ),
      note(
        l.required
          ? t(`Phương ${l.dir}: cần thép bursting theo lực.`, `Direction ${l.dir}: bursting steel is needed for force.`)
          : l.perLayer > 0
            ? t(`Phương ${l.dir}: không cần theo lực (T ≤ 0.5·T_b,cr), bố trí thép cấu tạo theo tiêu chuẩn.`, `Direction ${l.dir}: not needed for force (T ≤ 0.5·T_b,cr); nominal bars of the standard are provided.`)
            : t(`Phương ${l.dir}: không cần thép bursting (T ≤ 0.5·T_b,cr).`, `Direction ${l.dir}: no bursting steel needed (T ≤ 0.5·T_b,cr).`),
      ),
    ];
  };
  const fctRow = matRow(keys.fct);
  const s5: ReportSection = {
    id: 's5',
    title: t('Lực bursting và diện tích thép (đã quy đổi ngang)', 'Bursting forces and steel areas (horizontal equivalent)'),
    intro: t(
      'Mỗi thanh chống dạng chai có hai thành phần lực kéo ngang: trong mặt phẳng thanh chống (tương ứng "phương L" của đài 2 cọc) và ngoài mặt phẳng (tương ứng "phương B"). Lực bursting tính từ lực nén C của thanh chống.',
      'Each bottle-shaped strut has two transverse tension components: in the plane of the strut ("direction L" of a 2-pile cap) and out of the plane ("direction B"). Bursting forces are taken from the strut compression C.',
    ),
    rows: [
      fctRow ? row(fctRow.symbol, fctRow.label, fctRow.formula, fctRow.substitution, fctRow.value, 3, 'MPa', { clause: fctRow.clause }) : row('f_{ct}', t('Cường độ chịu kéo', 'Tensile strength'), '', '', m.fct, 3, 'MPa'),
      row('k_{S}', t('Tỷ số sử dụng / tính toán', 'Service / ultimate ratio'), 'N_{SLS}/N_{ULS}', `${g(Nsls)}/${g(Nuls)}`, kS, 3),
      row(short.burst, t('Cường độ tính toán của thép bursting', 'Design strength of the bursting bars'), '', '', m.fydBurst, 2, 'MPa'),
    ],
    subsections: [...burstSubsections, { title: t('Tổng hợp theo phương thanh thép', 'Totals per bar direction'), rows: [...sumRow(lX), ...sumRow(lY)] }],
  };

  // ── §6 Bursting layout ─────────────────────────────────────────────────────
  const zLowX = zone.zBot + inp.phiBurst;
  const layoutRows = (l: BurstLayout): ReportRow[] => {
    const X = l.dir === 'X';
    const widthSym = X ? 'B' : 'L';
    const width = X ? B : L;
    const lengthSym = X ? 'L' : 'B';
    const rows: ReportRow[] = [];
    const activeSteel = l.required || std.burstNominal;
    const rho = activeSteel ? l.rhoMin : 0;
    const n0 = l.sMaxV > 0 ? Math.max(1, ceilE(zone.h / l.sMaxV) + 1) : 1;
    rows.push(row('s_{max,v}', t('Bước đứng tối đa giữa các lớp (b_ef của thành phần đóng góp lớn nhất)', 'Maximum vertical pitch between layers (b_ef of the largest contribution)'), `min(200; b_{ef}/4; ${g(std.burstSMaxV)})`, '', l.sMaxV, 1, 'mm'));
    rows.push(row('n_{0}', t('Số lớp ban đầu', 'Initial number of layers'), '⌈h/s_{max,v}⌉ + 1', `⌈${s(zone.h)}/${s(l.sMaxV)}⌉ + 1`, n0, 0));
    let svR: number;
    let layersForce: number;
    if (X) {
      layersForce = n0;
      svR = n0 > 1 ? (zone.zTop - zLowX) / (n0 - 1) : Math.max(zone.h, 0);
    } else {
      layersForce = l.layers;
      svR = l.layers > 1 ? lX.sv : Math.max(zone.h, 0);
      rows.push(row('z_{1}', t('Lớp Y đầu tiên: ngay dưới lớp X thấp nhất', 'First Y layer: just below the lowest X layer'), 'z_{low,X} − Φ, z_{low,X} = z_{bot} + Φ', `${s(zLowX)} − ${g(l.phi)}`, l.z[0] ?? zLowX - l.phi, 1, 'mm'));
      rows.push(row('n_{l}', t('Số lớp sau khi bỏ lớp vượt mép trên vùng rải (bước đứng = s_v của phương X)', 'Layers after dropping those above the zone (vertical pitch = s_v of X)'), 'z_{1} + (n − 1)·s_{v} ≤ z_{top}', l.layers > 0 ? `${s(l.z[l.z.length - 1] ?? 0)} ≤ ${s(zone.zTop)}` : '', l.layers, 0));
    }
    const perR = rho > 0 ? ceilE((rho * l.W * svR) / l.Ab) : 0;
    const zoned = !X && l.zones.length > 0;
    if (zoned) {
      // Y bars by zones (user decision 26/12/2026, engine layoutY): only the required steel, evenly over each strut projection
      rows.push(note(t(
        'Thép phương Y chỉ đặt theo lượng yêu cầu (lực, hàm lượng tối thiểu) và rải đều trên hình chiếu thanh chống, từ nút dưới cột (x_c = ±a_c/4) đến tim cọc; các thanh chống chung một hình chiếu dùng chung thanh (thanh Y chạy suốt B qua hai phía y).',
        'Y bars carry only the required steel (force, minimum ratio), spread evenly over the strut projections from the sub-node under the column (x_c = ±a_c/4) to the pile centre; struts with the same projection share the bars (a Y bar runs across B through both sides of y).',
      )));
      const lenSum = l.zones.reduce((a, zn) => a + (zn.x1 - zn.x0), 0);
      l.zones.forEach((zn, k) => {
        const tag = `${k + 1}`;
        const ids = zn.piles.join(', ');
        rows.push(row(`A_{${tag}}`, t(`Vùng ${tag} · thanh chống ${ids} · x = ${s(zn.x0, 0)}…${s(zn.x1, 0)} mm`, `Zone ${tag} · strut ${ids} · x = ${s(zn.x0, 0)}…${s(zn.x1, 0)} mm`), 'max(Σ_{y ≥ 0}; Σ_{y ≤ 0})(A_{in,h}·|u_{y}| + A_{out,h}·|u_{x}|)', '', zn.A, 1, 'mm²'));
        const fF = `⌈A_{${tag}}/(n_{l}·A_{Φ})⌉`;
        const sF = `⌈${s(zn.A)}/(${l.layers}·${s(l.Ab)})⌉`;
        const fR = `⌈n_{ρ}·l_{${tag}}/Σl⌉`;
        const sR = `⌈${perR}·${s(zn.x1 - zn.x0, 0)}/${s(lenSum, 0)}⌉`;
        const both = l.required && perR > 0;
        rows.push(row(`n_{${tag}}`, t(`Vùng ${tag} · số thanh mỗi lớp`, `Zone ${tag} · bars per layer`), both ? `max(${fF}; ${fR})` : perR > 0 ? fR : fF, both ? `max(${sF}; ${sR})` : perR > 0 ? sR : sF, zn.n, 0));
        if (zn.n > 0) rows.push(row(`s_{${tag}}`, t(`Vùng ${tag} · bước thanh, tim thanh tại x_0 + (i + ½)·s`, `Zone ${tag} · bar pitch, bars at x_0 + (i + ½)·s`), `l_{${tag}}/n_{${tag}}`, `${s(zn.x1 - zn.x0, 0)}/${zn.n}`, zn.pitch, 1, 'mm'));
      });
      if (perR > 0) rows.push(row('n_{ρ}', t('Số thanh mỗi lớp theo hàm lượng tối thiểu (trên toàn chiều dài L), chia cho các vùng theo chiều dài', 'Bars per layer for the minimum ratio (over the whole length L), shared among the zones by length'), `⌈ρ_{min}·${widthSym}·s_{v}/A_{Φ}⌉`, `⌈${s(rho * 100, 3)} %·${g(width)}·${s(svR)}/${s(l.Ab)}⌉`, perR, 0, '', { clause: std.burstRhoClause ?? undefined }));
      rows.push(row('n', t('Số thanh mỗi lớp', 'Bars per layer'), 'Σ n_{k}', l.zones.map((zn) => zn.n).join(' + '), l.perLayer, 0));
    }
    const perF = !zoned && l.required && layersForce > 0 ? ceilE(l.Aforce / (layersForce * l.Ab)) : 0;
    const perS = activeSteel ? (l.span > 0 ? ceilE(l.span / l.sMaxH) + 1 : 1) : 0;
    if (l.required && !zoned) rows.push(row('n_{F}', t('Số thanh mỗi lớp theo lực', 'Bars per layer for force'), `⌈A_{force,${l.dir}}/(${X ? 'n_{0}' : 'n_{l}'}·A_{Φ})⌉`, `⌈${s(l.Aforce)}/(${layersForce}·${s(l.Ab)})⌉`, perF, 0));
    if (rho > 0 && !zoned) rows.push(row('n_{ρ}', t('Số thanh mỗi lớp theo hàm lượng tối thiểu', 'Bars per layer for the minimum ratio'), `⌈ρ_{min}·${widthSym}·s_{v}/A_{Φ}⌉`, `⌈${s(rho * 100, 3)} %·${g(width)}·${s(svR)}/${s(l.Ab)}⌉`, perR, 0, '', { clause: std.burstRhoClause ?? undefined }));
    if (activeSteel && !zoned) {
      rows.push(
        row('n_{s}', inp.sMaxOverride !== null && !X ? t('Số thanh mỗi lớp theo bước ngang tối đa do người dùng đặt', "Bars per layer for the user's maximum pitch") : t('Số thanh mỗi lớp theo bước ngang tối đa', 'Bars per layer for the maximum pitch'), `⌈(${widthSym} − 2·c − Φ)/s_{max,h}⌉ + 1`, `⌈(${g(width)} − 2·${g(cover)} − ${g(l.phi)})/${g(l.sMaxH)}⌉ + 1`, perS, 0, '', {
          clause: inp.sMaxOverride !== null && !X ? undefined : std.burstSMaxHClause,
        }),
      );
    }
    for (const nt of l.notes) rows.push(note(nt));
    if (l.perLayer > 0) {
      const area = byId.get(`burst.${l.dir}.area`);
      const fit = byId.get(`burst.${l.dir}.fit`);
      const rhoCheck = byId.get(`burst.${l.dir}.rho`);
      const pitchCheck = byId.get(`burst.${l.dir}.sMaxH`);
      const clearV = byId.get(`burst.${l.dir}.clearV`);
      rows.push(
        row('A_{prov}', t(`Bố trí ${l.layers} lớp × ${l.perLayer}Φ${g(l.phi)}`, `Provided ${l.layers} layers × ${l.perLayer}Φ${g(l.phi)}`), 'n_{l}·n·A_{Φ}', `${l.layers}·${l.perLayer}·${s(l.Ab)}${l.required ? ` ${l.prov >= l.Aforce * (1 - 1e-9) ? '≥' : '<'} ${s(l.Aforce)}` : ''}`, l.prov, 1, 'mm²', {
          status: area?.status ?? fit?.status,
          clause: area?.clause,
        }),
      );
      if (fit && zoned) rows.push(row('c_{h,min}', t('Khoảng hở nhỏ nhất giữa hai thanh kề nhau trong lớp, so với hở tối thiểu của tiêu chuẩn', "Smallest clear gap between neighbouring bars of a layer, against the standard's minimum gap"), 'min(x_{i+1} − x_{i}) − Φ ≥ c_{l,min}', `${s(fit.capacity, 0)} ${fit.capacity >= fit.demand * (1 - 1e-9) ? '≥' : '<'} ${s(fit.demand, 0)}`, fit.capacity, 1, 'mm', { status: fit.status, clause: fit.clause }));
      if (fit && !zoned) rows.push(row('n_{max}', t('Số thanh tối đa mỗi lớp theo khoảng hở tối thiểu của tiêu chuẩn', "Most bars per layer for the standard's minimum gap"), `⌊(${widthSym} − 2·c − Φ)/(Φ + c_{l,min})⌋ + 1`, `${s(fit.demand, 0)} ${comparator(fit.demand, fit.capacity)} ${s(fit.capacity, 0)}`, fit.capacity, 0, '', { status: fit.status, clause: fit.clause }));
      if (rhoCheck) rows.push(row('ρ', t('Hàm lượng mỗi lớp', 'Ratio per layer'), `n·A_{Φ}/(${widthSym}·s_{v}) ≥ ρ_{min}`, `${s(rhoCheck.capacity, 3)} ${rhoCheck.capacity >= rhoCheck.demand * (1 - 1e-9) ? '≥' : '<'} ${s(rhoCheck.demand, 3)}`, rhoCheck.capacity, 3, '%', { status: rhoCheck.status, clause: rhoCheck.clause }));
      if (pitchCheck) rows.push(row('s_{h}', t('Bước ngang thực tế', 'Actual horizontal pitch'), zoned ? 'max(l_{k}/n_{k}) ≤ s_{max,h}' : `(${widthSym} − 2·c − Φ)/(n − 1) ≤ s_{max,h}`, `${s(pitchCheck.demand)} ${comparator(pitchCheck.demand, pitchCheck.capacity)} ${s(pitchCheck.capacity, 0)}`, pitchCheck.demand, 1, 'mm', { status: pitchCheck.status, clause: pitchCheck.clause }));
      if (l.clearH !== null && !zoned) rows.push(row('c_{h}', t('Khoảng hở thông thủy giữa các thanh trong lớp', 'Clear gap between bars of a layer'), 's_{h} − Φ', `${s(l.pitch ?? 0)} − ${g(l.phi)}`, l.clearH, 1, 'mm'));
      if (l.layers > 1) {
        rows.push(
          X
            ? row('s_{v}', t('Bước đứng giữa các lớp; lớp thấp nhất tại z_low = z_bot + Φ', 'Vertical pitch between layers; lowest layer at z_low = z_bot + Φ'), '(z_{top} − z_{low})/(n_{l} − 1)', `(${s(zone.zTop)} − ${s(zLowX)})/(${l.layers} − 1)`, l.sv, 1, 'mm')
            : row('s_{v}', t('Bước đứng giữa các lớp: lấy bằng s_v của phương X', 'Vertical pitch between layers: the s_v of the X bars'), 's_{v,X}', '', l.sv, 1, 'mm'),
        );
      }
      if (clearV) rows.push(row('c_{v}', t('Khoảng hở thông thủy giữa các lớp', 'Clear gap between layers'), 's_{v} − Φ ≥ c_{v,min}', `${s(l.sv)} − ${g(l.phi)} ${clearV.capacity >= clearV.demand * (1 - 1e-9) ? '≥' : '<'} ${s(clearV.demand, 0)}`, clearV.capacity, 1, 'mm', { status: clearV.status, clause: clearV.clause }));
      if (zoned) rows.push(row('x', t('Vị trí tim các thanh dọc L, từ tâm cột (mm)', 'Bar positions along L from the column centre (mm)'), 'x_{0} + (i + ½)·s_{k}', l.pos.map((v) => s(v, 0)).join('; '), undefined));
      rows.push(row('z', t('Cao độ tim các lớp từ đáy đài (mm)', 'Layer levels from the cap soffit (mm)'), X ? 'z_{top} − i·s_{v}' : 'z_{1} + i·s_{v}', l.z.map((v) => s(v)).join('; '), undefined));
      rows.push(row('l_{bar}', t('Chiều dài một thanh (kể cả neo 2 × 10Φ)', 'Length of one bar (with 2 × 10Φ anchorage)'), `${lengthSym} − 2·c + 20·Φ`, `${g(X ? L : B)} − 2·${g(cover)} + 20·${g(l.phi)}`, l.barLength, 0, 'mm'));
    }
    return rows;
  };
  const s6: ReportSection = {
    id: 's6',
    title: t('Bố trí thép bursting', 'Bursting steel layout'),
    rows: [],
    subsections: [
      {
        title: t('Vùng rải theo phương đứng', 'Zone along the depth'),
        rows: [
          row('z_{top}', t('Mép trên vùng rải', 'Top of the zone'), 'H − (a/2 + 0.15·z)', `${g(H)} − (${g(a)}/2 + 0.15·${s(z)})`, zone.zTop, 1, 'mm'),
          row('z_{bot}', t('Mép dưới vùng rải', 'Bottom of the zone'), 'a_{bottom} + 0.35·z', `${g(aBottom)} + 0.35·${s(z)}`, zone.zBot, 1, 'mm'),
          row('h', t('Chiều cao vùng rải', 'Depth of the zone'), 'z_{top} − z_{bot}', `${s(zone.zTop)} − ${s(zone.zBot)}`, zone.h, 1, 'mm', ex('burst.zone')),
          row('A_{Φ}', t(`Diện tích một thanh Φ${g(inp.phiBurst)}`, `Area of one Φ${g(inp.phiBurst)} bar`), 'π·Φ²/4', `π·${g(inp.phiBurst)}²/4`, lX.Ab, 1, 'mm²'),
        ],
      },
      { title: t('Thép phương X: thanh chạy dọc L, rải theo bề rộng B (đã quy đổi ngang)', 'X bars: along L, spread across the width B (horizontal equivalent)'), rows: layoutRows(lX) },
      { title: t('Thép phương Y: thanh chạy dọc B, rải suốt chiều dài L', 'Y bars: along B, spread over the whole length L'), rows: layoutRows(lY) },
    ],
  };

  // ── §7 Supplementary checks, quantities, conclusion ────────────────────────
  const shown = new Set(['GEOMETRY', 'PILE', 'DETAILING']);
  const supplementary = result.checks.filter((c) => shown.has(c.group) && !c.id.startsWith('geo.theta.')).map(checkRow);
  const q = result.quantities;
  const s7: ReportSection = {
    id: 's7',
    title: t('Kiểm tra bổ sung, khối lượng và kết luận', 'Supplementary checks, quantities and conclusion'),
    rows: [],
    subsections: [
      { title: t('Kiểm tra bổ sung (kết quả là tỷ số yêu cầu / đáp ứng)', 'Supplementary checks (result = demand / capacity)'), rows: supplementary },
      {
        title: t('Khối lượng', 'Quantities'),
        rows: [
          row('V_{c}', t('Bê tông đài', 'Cap concrete'), 'L·B·H·10⁻⁹', `${g(L)}·${g(B)}·${g(H)}·10⁻⁹`, q.concreteM3, 2, 'm³'),
          row('G_{bot}', t('Thép đáy (X + Y), ρ = 7850 kg/m³', 'Bottom steel (X + Y), ρ = 7850 kg/m³'), '', `${bX.n}Φ${g(bX.phi)} × ${s(bX.barLength, 0)} mm + ${bY.n}Φ${g(bY.phi)} × ${s(bY.barLength, 0)} mm`, q.bottomSteelKg, 1, 'kg'),
          row('G_{burst}', t('Thép bursting (X + Y)', 'Bursting steel (X + Y)'), '', `${lX.layers * lX.perLayer}Φ${g(lX.phi)} × ${s(lX.barLength, 0)} mm + ${lY.layers * lY.perLayer}Φ${g(lY.phi)} × ${s(lY.barLength, 0)} mm`, q.burstSteelKg, 1, 'kg'),
          row('A_{fw}', t('Ván khuôn thành đài', 'Side formwork'), '2·(L + B)·H·10⁻⁶', `2·(${g(L)} + ${g(B)})·${g(H)}·10⁻⁶`, q.formworkM2, 2, 'm²'),
        ],
      },
      {
        title: t('Kết luận', 'Conclusion'),
        rows: [
          note(
            result.allOk
              ? t(`ĐẠT: ${result.checks.length} mục kiểm tra đều thỏa.`, `PASS: all ${result.checks.length} checks are satisfied.`)
              : t(`KHÔNG ĐẠT · ${result.failCount} mục: ${result.checks.filter((c) => c.status === 'fail').map((c) => c.title.vi).join('; ')}.`, `FAIL · ${result.failCount} item(s): ${result.checks.filter((c) => c.status === 'fail').map((c) => c.title.en).join('; ')}.`),
            { status: result.allOk ? 'ok' : 'fail' },
          ),
          note(
            t(
              'Cảnh báo của chương trình, ghi chú bố trí thép và các giả định cần kỹ sư kiểm tra được ghi ở mục "Ghi chú" ngay sau thuyết minh.',
              'Program warnings, layout notes and the assumptions for the engineer to review are listed under "Notes" right after this calculation note.',
            ),
          ),
        ],
      },
    ],
  };

  return [s1, s2, s3, s4, s5, s6, s7];
}

// ═════════════════════════════════════════════════════════════════════════════
// Notes that follow the report (on screen: the notes card; in the copied text: appended)
// ═════════════════════════════════════════════════════════════════════════════

export interface ReportNotes {
  title: Txt;
  items: Txt[];
}

/** Program warnings, bursting layout notes and the assumptions of spec §16. */
export function reportNotes(result: DesignResult): ReportNotes[] {
  const out: ReportNotes[] = [];
  if (result.warnings.length) out.push({ title: t('Cảnh báo của chương trình', 'Program warnings'), items: result.warnings.map((w) => w.text) });
  const layout = [
    ...result.burst.X.notes.map((nt) => t(`X: ${nt.vi}`, `X: ${nt.en}`)),
    ...result.burst.Y.notes.map((nt) => t(`Y: ${nt.vi}`, `Y: ${nt.en}`)),
  ];
  if (layout.length) out.push({ title: t('Ghi chú bố trí thép bursting', 'Bursting layout notes'), items: layout });
  out.push({ title: t('Giả định cần kỹ sư kiểm tra', 'Assumptions for the engineer to review'), items: ASSUMPTIONS.vi.map((vi, i) => t(vi, ASSUMPTIONS.en[i] ?? vi)) });
  return out;
}

// ═════════════════════════════════════════════════════════════════════════════
// Plain text (copy to clipboard)
// ═════════════════════════════════════════════════════════════════════════════

/** 'f_{ck}' → 'f_ck', 'x^{2}' → 'x^2'; no-break spaces → plain spaces. */
const plain = (src: string): string => src.replace(/([_^])\{([^}]*)\}/g, '$1$2').replace(/[  ]/g, ' ');

const STATUS_TEXT: Record<Lang, Record<CheckStatus, string>> = {
  vi: { ok: 'ĐẠT', warn: 'CẢNH BÁO', fail: 'KHÔNG ĐẠT' },
  en: { ok: 'OK', warn: 'WARNING', fail: 'FAIL' },
};

function valueText(r: ReportRow): string {
  if (r.value === undefined || r.value === null) return '';
  if (!Number.isFinite(r.value)) return '–';
  const digits = r.digits ?? (Number.isInteger(r.value) ? 0 : 2);
  const txt = digits === 0 ? fmtInt(r.value) : fmt(r.value, digits);
  return r.unit ? `${txt} ${r.unit}` : txt;
}

function rowText(r: ReportRow, lang: Lang): string {
  const label = r.label[lang] ?? r.label.vi;
  const head = r.symbol ? `${r.symbol} (${label})` : label;
  const chain = [r.formula, r.substitution, valueText(r)].filter((x): x is string => !!x).join(' = ');
  let line = chain ? `${head}: ${chain}` : head;
  const tail = [r.status ? STATUS_TEXT[lang][r.status] : '', r.clause ?? ''].filter(Boolean).join(' · ');
  if (tail) line += `  [${tail}]`;
  return plain(line);
}

/** The whole note as plain text, one quantity per line; `notes` (reportNotes) are appended after §7. */
export function reportToText(sections: ReportSection[], lang: Lang, notes: ReportNotes[] = []): string {
  const out: string[] = [];
  sections.forEach((sec, i) => {
    const no = /^s(\d+)$/.exec(sec.id)?.[1] ?? String(i + 1);
    if (out.length) out.push('');
    out.push(plain(`§${no} ${(sec.title[lang] ?? sec.title.vi).toUpperCase()}`));
    if (sec.intro) out.push(plain(sec.intro[lang] ?? sec.intro.vi));
    for (const r of sec.rows) out.push(`  ${rowText(r, lang)}`);
    for (const sub of sec.subsections ?? []) {
      out.push('');
      out.push(plain(`  ■ ${sub.title[lang] ?? sub.title.vi}`));
      for (const r of sub.rows) out.push(`    ${rowText(r, lang)}`);
    }
  });
  for (const block of notes) {
    if (!block.items.length) continue;
    out.push('');
    out.push(plain((block.title[lang] ?? block.title.vi).toUpperCase()));
    block.items.forEach((item, i) => out.push(plain(`  ${i + 1}. ${item[lang] ?? item.vi}`)));
  }
  return out.join('\n');
}
