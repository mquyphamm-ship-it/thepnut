/**
 * Data contract shared by the engine (src/core/*) and the UI (src/components, src/pages).
 * Spec: "Tài liệu/00_DAC_TA_HOP_NHAT.md". Units: mm, MPa, kN, kN·m, rad (angles in results).
 *
 * Coordinate system (same as the reference 2-pile tool):
 *   x — along the cap length L ("phương L"), y — along the cap width B ("phương B"),
 *   z — up from the cap soffit (z = 0 at the bottom face, z = H at the top face).
 *   Plan origin (0, 0) = column centre. Pile coordinates are given relative to the column centre.
 */

export type StandardId = 'EC2' | 'TCVN' | 'AS3600' | 'ACI318';
export type Lang = 'vi' | 'en';
/** Text the UI shows; the engine always fills both languages. */
export interface Txt {
  vi: string;
  en: string;
}

export type PileShape = 'SQUARE' | 'CIRCULAR';
/** PRECAST = cọc BTCT đúc sẵn đóng/ép; PHC = cọc ống ly tâm dự ứng lực; BORED = cọc khoan nhồi / barrette. */
export type PileType = 'PRECAST' | 'PHC' | 'BORED';
export type ArrangementId = 'P2' | 'P3' | 'P4' | 'P5' | 'P6' | 'P8' | 'P9' | 'CUSTOM';

export interface PileXY {
  id: string; // 'P1', 'P2', …
  x: number; // mm, from the column centre
  y: number; // mm
}

/** Everything the user types on the input page ("Trang nhập số liệu"). */
export interface DesignInput {
  schema: 2;
  name: string;
  standard: StandardId;

  // ── Materials, in the standard's own notation ──────────────────────────────
  /** EC2: fck (MPa) · TCVN: class B number (40 ⇒ B40) · AS3600: f'c (MPa) · ACI318: f'c (MPa). */
  concreteCap: number;
  /** Same convention, for the piles. */
  concretePile: number;
  /** EC2: fyk · TCVN: Rs,n = 300 | 400 | 500 (CB300-V | CB400-V | CB500-V) · AS3600: fsy · ACI318: fy. MPa. */
  steel: number;
  /** TCVN only: γb1 (1.0 with short-term loads included, 0.9 permanent + long-term only). */
  gammaB1: number;
  /** TCVN only: reduce the pile concrete at the pile-head face for bored piles (TCVN 10304:2025 7.1.5.3). */
  boredPileReduction: boolean;
  /** TCVN only: γ'cb of TCVN 10304:2025 7.1.5.3 (1.0 | 0.9 | 0.8 | 0.7); γcb = 0.85 is fixed. */
  gammaCbPrime: number;

  // ── Piles ("số cọc và mô hình cọc" are inputs) ─────────────────────────────
  pileShape: PileShape;
  pileType: PileType;
  /** Square side or circle diameter, mm. */
  D: number;
  arrangement: ArrangementId;
  /** Centre spacing along x (L), mm. */
  sx: number;
  /** Centre spacing along y (B), mm. Unused by P2. */
  sy: number;
  /** The coordinates used by the engine. Regenerated from (arrangement, sx, sy) unless arrangement = CUSTOM. */
  piles: PileXY[];

  // ── Cap and column ─────────────────────────────────────────────────────────
  /** Column size along x (L) and along y (B), mm. */
  ac: number;
  bc: number;
  L: number;
  B: number;
  H: number;
  /** When true L = spanX + D + 2·edge and B = spanY + D + 2·edge (P2 default: L = s + D + 300, B = D + 300). */
  autoSize: boolean;
  /** Pile face → cap edge, mm (default 150). */
  edge: number;

  // ── Loads at the column base ───────────────────────────────────────────────
  Nuls: number; // kN, compression +
  Nsls: number; // kN
  /** kN·m, ULS. Mx turns about the x axis (pile load varies with y); My about the y axis (varies with x). */
  Mx: number;
  My: number;
  /** Add the cap self-weight (25 kN/m³ × γf) to the pile reactions for the pile-capacity check only. */
  includeSelfWeight: boolean;
  /** Design capacity of one pile Rd (kN); null = no pile-capacity check. */
  pileCapacity: number | null;

  // ── STM nodes and bottom tie steel ─────────────────────────────────────────
  /** Cap soffit → centre of the nearest bottom bar row, mm. */
  aBottom: number;
  /** Depth of the back face of the C-C-C node, mm. */
  a: number;
  /** Side / bottom cover, mm. */
  cover: number;
  phiBottom: number;
  /** Minimum clear gap between bottom bars, mm. */
  clearBottom: number;
  /** Centre distance between bottom bar rows (t), mm. */
  rowPitch: number;

  // ── Bursting steel ─────────────────────────────────────────────────────────
  phiBurst: number;
  /** Minimum clear gap between bursting bars in one layer, mm. */
  clearBurst: number;
  /** Steel stress limit at SLS (σs), MPa. */
  sigmaS: number;
  /** User cap on the horizontal pitch of bursting bars (the old "t1"), mm; null = use the standard's maximum. */
  sMaxOverride: number | null;
}

// ═════════════════════════════════════════════════════════════════════════════
// Results
// ═════════════════════════════════════════════════════════════════════════════

export type CheckStatus = 'ok' | 'warn' | 'fail';
export type CheckGroup = 'GEOMETRY' | 'PILE' | 'CCC' | 'CCT' | 'STRUT' | 'BOTTOM' | 'BURST' | 'DETAILING';

/** Every check is written as demand ≤ capacity (for "≥" rules: demand = required, capacity = provided). */
export interface Check {
  id: string; // stable key, e.g. 'ccc.A1', 'cct.P1.A2', 'strut.P1', 'bottom.X.fit', 'burst.Y.rho'
  group: CheckGroup;
  title: Txt; // e.g. { vi: 'Nút C-C-C · Mặt đỉnh A1', en: 'C-C-C node · top face A1' }
  demand: number;
  capacity: number;
  unit: string; // 'MPa', 'mm', 'mm²', '%', 'kN', '°', ''
  ratio: number; // demand / capacity (Infinity when capacity ≤ 0)
  status: CheckStatus; // ok ≤ 1; warn = passes but flagged (e.g. θ < 30°); fail > 1
  clause?: string; // e.g. 'EN 1992-1-1 6.5.4(4)a', 'TCVN 5574:2018 10.3.6'
  pileId?: string;
  note?: Txt;
}

export interface Warning {
  code: string; // e.g. 'THETA_LOW', 'FLEXIBLE_CAP', 'PILE_TENSION', 'SPACING_TCVN10304', 'NOT_PRINCIPAL'
  level: 'info' | 'warn' | 'error';
  text: Txt;
}

/** One material property as the report shows it, in the standard's notation. */
export interface MaterialRow {
  key: string; // 'fck', 'f1cd', 'nu', 'f2cd', 'Rb', 'Rbt', 'Rbn', 'Rs', 'Rsw', 'fc', 'fct', 'fyd', …
  symbol: string; // display symbol with simple markup: 'f_{ck}', "f'_{c}", 'R_{b}', 'ν\''
  label: Txt; // 'Bê tông đài · cường độ chịu nén tính toán'
  formula: string; // '0.85·f_{ck}/1.5', 'Bảng 7', '1 − f_{ck}/250'
  substitution: string; // '0.85·40/1.5'
  value: number;
  unit: string;
  clause?: string;
}

/** Resolved material values for one standard. All in MPa. */
export interface MaterialSet {
  standard: StandardId;
  capLabel: string; // 'C40/50' | 'B40' | "f'c = 40 MPa"
  pileLabel: string;
  steelLabel: string; // 'B500 · fyk = 500 MPa' | 'CB500-V' | 'D500N' | 'Grade 60 (420)'
  /** Design compressive strength of cap concrete used by the STM (EC2 f1cd, TCVN γb1·Rb, AS 0.9f'c, ACI 0.85f'c). */
  fcdCap: number;
  fcdPile: number;
  /** Strength used inside ν' (EC2 fck, TCVN Rb,n, AS/ACI f'c). */
  fckCap: number;
  fckPile: number;
  nuCap: number;
  nuPile: number;
  /** Tensile strength for the cracking force T_b,cr (EC2/AS/ACI 0.36√f, TCVN γb1·Rbt,n). */
  fct: number;
  /** Design strength of the bottom tie steel (EC2 fyk/1.15, TCVN Rs, AS φst·fsy, ACI φ·fy). */
  fydTie: number;
  /** ULS strength used for bursting bars (EC2 0.8·fyd, TCVN Rsw, AS 0.8·fsy, ACI 0.75·fy). */
  fydBurst: number;
  /** Stress limits (MPa) on node faces and struts. The strut limit of AS3600 depends on θ, see StrutCheck.limit. */
  limits: {
    ccc: number; // C-C-C node faces
    cct: number; // C-C-T node, cap side (strut face A2)
    pileHead: number; // C-C-T node, pile-head bearing face A1 = min(cap, pile)
    strut: number; // nominal strut limit (θ-independent part; AS3600 uses per-strut βs)
  };
  rows: MaterialRow[]; // §2 of the report
}

export interface StressCheck {
  A: number; // mm²
  F: number; // kN
  sigma: number; // MPa
  limit: number; // MPa
  ratio: number;
  ok: boolean;
}

export interface BurstComponent {
  /** Design bursting force (ULS), kN, perpendicular to the strut (in-plane) or horizontal (out-of-plane). */
  T: number;
  Tsls: number;
  /** Effective width b_ef used for T_b,cr, mm. */
  bef: number;
  /** a_L (in-plane) or loaded width (out-of-plane), mm. */
  aLoad: number;
  /** Spread width b (out-of-plane) or H (in-plane), mm. */
  bSpread: number;
  Tcr: number; // kN
  half: number; // 0.5·Tcr, kN
  required: boolean;
  Auls: number; // mm²
  Asls: number; // mm²
  A: number; // max(Auls, Asls), mm²
  /** Horizontal-equivalent area ("đã quy đổi ngang"): in-plane A/sinθ, out-of-plane A. mm². */
  Ah: number;
}

export interface PileResult {
  id: string;
  x: number;
  y: number;
  R: number; // ULS reaction from N, Mx, My (kN, compression +), without cap self-weight
  Rsls: number;
  Rcheck: number; // R + self-weight share (pile-capacity check)
  active: boolean; // R > 0 ⇒ forms a strut
  // Strut geometry (meaningful only when active)
  xc: number; // sub-node centre under the column, mm
  yc: number;
  ex: number; // |x − xc|
  ey: number; // |y − yc|
  l: number; // plan length √(ex² + ey²), mm
  ux: number; // unit plan vector column-node → pile (signed)
  uy: number;
  theta: number; // rad
  sin: number;
  cos: number;
  C: number; // strut force, kN
  T: number; // horizontal tie force, kN
  Tx: number;
  Ty: number;
  Lstrut: number; // mm
  lb: number; // half strut length, mm
  /** C-C-C sub-node width along the strut plan direction and breadth across it, mm. */
  wPlan: number;
  bPerp: number;
  ws: number; // strut width at the C-C-C node = wPlan·sinθ + a·cosθ
  cccA3: StressCheck;
  cct: {
    b: number;
    wt: number;
    A1: StressCheck; // pile-head face, R / (D_eff·b)
    a12: number;
    A2: StressCheck; // strut face, C / (a12·b)
  };
  strut: StressCheck & { Ws: number; b: number; betaS?: number };
  burst: { inPlane: BurstComponent; outPlane: BurstComponent };
}

export interface CctOption {
  id: 1 | 2 | 3 | 4; // PA1 … PA4 of the reference tool
  rows: number;
  b: number;
  wt: number;
  considered: boolean; // rows ≥ rows needed by the bottom bars
  ok: boolean; // every active pile passes A1 and A2
  worst1: number; // max ratio A1 over piles
  worst2: number; // max ratio A2 over piles
}

export interface BarRow {
  z: number; // elevation of the bar centres, mm
  n: number;
  pos: number[]; // positions across the spread direction, cap coordinates (mm, origin = column centre)
  clear: number | null; // clear gap between bars in this row
}

export interface BottomDirection {
  dir: 'X' | 'Y'; // X = bars running along L, Y = bars running along B
  T: number; // tie force, kN (max over the two sides)
  Areq: number; // T / fydTie, mm²
  Amin: number; // standard minimum, mm²
  Adesign: number;
  phi: number;
  n: number; // bars
  rowsMin: number; // rows needed for the clear gap (0 = does not fit in 3 rows)
  rows: BarRow[];
  prov: number;
  rho: number; // As / (width · d)
  fit: boolean;
  barLength: number; // mm, straight length + standard hooks
}

/**
 * A stretch along L over which Y bars are spread evenly: the plan projection of the strut(s) it serves, from the
 * sub-node under the column to the pile centre (user decision 26/12/2026: place only the required steel, evenly, in
 * the splitting zone, instead of filling the whole length L).
 */
export interface BurstZone {
  x0: number; // mm, plan coordinates (origin = column centre)
  x1: number;
  piles: string[];
  /** Required horizontal-equivalent area of the struts served: max(Σ_{y ≥ 0}; Σ_{y ≤ 0}) inside the zone, mm². */
  A: number;
  perF: number; // bars per layer for force
  n: number; // bars per layer provided
  pos: number[]; // x of the bars: x0 + (i + ½)·(x1 − x0)/n
  pitch: number; // centre pitch (x1 − x0)/n, mm
}

export interface BurstLayout {
  dir: 'X' | 'Y'; // X = bars along L (yellow, "phương L"), Y = bars along B (green, "phương B")
  /** Y only: the zones along L the bars are spread over (empty for X). */
  zones: BurstZone[];
  /** Y only: the spec §7 side sum max(Σ_{y ≥ 0}; Σ_{y ≤ 0}) before splitting into zones, mm² (= Aforce for X). */
  AforceSides: number;
  /** Horizontal-equivalent area required by the forces: Σ over the governing side, mm². */
  Aforce: number;
  side: '+' | '-';
  contributions: { pileId: string; A: number }[];
  required: boolean;
  /** Minimum ratio of the standard (per layer: A_layer / (W·s_v)); 0 when the standard has none. */
  rhoMin: number;
  /** Width W the ratio refers to (B for X bars, L for Y bars), mm. */
  W: number;
  Adesign: number; // max(Aforce, ratio, spacing rules) actually targeted, mm²
  governs: 'force' | 'ratio' | 'spacing' | 'none';
  phi: number;
  Ab: number;
  layers: number;
  perLayer: number;
  z: number[]; // layer elevations, mm
  pos: number[]; // bar positions across the spread direction (y for X bars, x for Y bars), cap coordinates
  span: number; // spread span between outer bar centres, mm
  pitch: number | null; // horizontal centre pitch
  clearH: number | null;
  sv: number; // vertical pitch between layers
  clearV: number | null;
  sMaxH: number; // max horizontal pitch used
  sMaxV: number; // max vertical pitch used
  prov: number; // mm²
  rho: number; // provided per-layer ratio
  fit: boolean;
  barLength: number;
  notes: Txt[];
}

export interface Quantities {
  concreteM3: number;
  bottomSteelKg: number;
  burstSteelKg: number;
  formworkM2: number;
}

export interface DesignResult {
  ok: boolean; // no fatal input error
  errors: Txt[]; // fatal input errors (engine stops)
  input: DesignInput; // the normalised input actually used (auto-size, regenerated piles)
  materials: MaterialSet;
  geometry: {
    z: number; // lever arm z = H − a/2 − aBottom
    centroid: { x: number; y: number }; // pile-group centroid
    sumX2: number;
    sumY2: number;
    sumXY: number;
    capX: [number, number]; // cap extent in plan, mm (x min/max)
    capY: [number, number];
    zone: { zTop: number; zBot: number; h: number }; // bursting zone
  };
  piles: PileResult[];
  ccc: { A1: StressCheck; A2x: StressCheck; A2y: StressCheck };
  cctOptions: CctOption[];
  cctChosen: 1 | 2 | 3 | 4 | null;
  bottom: { X: BottomDirection; Y: BottomDirection };
  burst: { X: BurstLayout; Y: BurstLayout };
  checks: Check[];
  warnings: Warning[];
  allOk: boolean;
  failCount: number;
  quantities: Quantities;
}

/** Report = §1 … §7 of the printable calculation note. */
export interface ReportRow {
  label: Txt;
  symbol?: string;
  formula?: string;
  substitution?: string;
  value?: number;
  digits?: number;
  unit?: string;
  status?: CheckStatus;
  clause?: string;
}
export interface ReportSection {
  id: string; // 's1' … 's7'
  title: Txt;
  intro?: Txt;
  rows: ReportRow[];
  subsections?: { title: Txt; rows: ReportRow[] }[];
}
