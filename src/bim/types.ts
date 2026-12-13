/**
 * "Thi công & truyền lực" (the 4D page) — data contract shared by the model builder (src/bim/model.ts), the 3D view
 * (src/bim/scene/*) and the page UI (src/bim/ui/*, src/pages/BimPage.tsx).
 *
 * Engineering values come ONLY from the engine and the cost model of the spec ("Tài liệu/00_DAC_TA_HOP_NHAT.md"):
 *   - forces, stresses, θ, nodes, bars, layers, quantities → calculate() (src/core/engine.ts), never recomputed here;
 *   - costs → costOf(result, DEFAULT_VN_COST_RATES) of src/core/optimizer.ts (spec §13).
 * The construction schedule (durations, crews, machines, ground level, pile length below the cap, working space,
 * lean concrete, cut-off length) is an ILLUSTRATIVE demo assumption: it is listed in BimModel.assumptions, shown in
 * the UI as such, and never feeds back into the design input.
 *
 * Coordinates: structural mm (x along L, y along B, z up from the cap soffit, origin = column centre) map to three.js
 * metres with the app's single mapping to3D(x, y, z) = [x, z, −y]·0.001 (src/components/viewer3d/model.ts).
 * Every V3 below is already in three.js metres unless its name ends in "Mm".
 */
import type { BottleProfile, Quat, V3 } from '../components/viewer3d/model';
import type { CheckStatus, DesignResult, Lang, Txt } from '../core/types';

export type { BottleProfile, Lang, Quat, Txt, V3 };

// ─────────────────────────────────────────────────────────────────────────────
// Categories (the element list groups them by role; the layer toggles switch them together)
// ─────────────────────────────────────────────────────────────────────────────

export type BimCategory =
  | 'site' // ground, road, fence, trees, site office (decor, not selectable)
  | 'excavation' // the foundation pit
  | 'pile' // pile bodies
  | 'pileHead' // pile length above the cap soffit removed by "đập đầu cọc"
  | 'lean' // lean concrete under the cap
  | 'bottomX' // bottom tie bars along L, one element per row
  | 'bottomY' // bottom bars along B, one element per row
  | 'burstX' // bursting bars along L (yellow), one element per layer
  | 'burstY' // bursting bars along B (green), one element per layer
  | 'formwork' // side formwork of the cap
  | 'cap' // pile cap concrete
  | 'column' // column stub
  | 'strut' // bottle-shaped struts (one per active pile)
  | 'tie' // bottom ties of the STM
  | 'node' // STM nodes and the links between the column sub-nodes
  | 'force' // bursting force arrows (one element per active pile)
  | 'machine'; // construction machines

/** Display order of the categories. */
export const BIM_CATEGORIES: readonly BimCategory[] = [
  'site',
  'excavation',
  'pile',
  'pileHead',
  'lean',
  'bottomX',
  'bottomY',
  'burstX',
  'burstY',
  'formwork',
  'cap',
  'column',
  'strut',
  'tie',
  'node',
  'force',
  'machine',
];

/** Categories that are drawn but cannot be picked in the viewport. */
export const UNSELECTABLE: ReadonlySet<BimCategory> = new Set<BimCategory>(['site']);

export type Visibility = Record<BimCategory, boolean>;

export const DEFAULT_VISIBILITY: Readonly<Visibility> = {
  site: true,
  excavation: true,
  pile: true,
  pileHead: true,
  lean: true,
  bottomX: true,
  bottomY: true,
  burstX: true,
  burstY: true,
  formwork: true,
  cap: true,
  column: true,
  strut: true,
  tie: true,
  node: true,
  force: true,
  machine: true,
};

// ─────────────────────────────────────────────────────────────────────────────
// 4D schedule
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Construction sequence of one pile cap (finish-to-start, in this order):
 *   setup      Chuẩn bị mặt bằng, định vị tim cọc
 *   piling     Ép cọc (PRECAST, PHC) / Khoan cọc nhồi (BORED), one pile after the other
 *   excavation Đào đất hố móng
 *   pileHead   Đập đầu cọc, vệ sinh đầu cọc
 *   lean       Bê tông lót
 *   bottom     Lắp thép giằng đáy: X rows bottom-up, then the Y rows on top (spec §8.4)
 *   burst      Lắp thép bursting X + Y, layer by layer in increasing elevation
 *   formwork   Lắp ván khuôn thành đài
 *   pour       Đổ bê tông đài
 *   strip      Bảo dưỡng, tháo ván khuôn
 *   column     Thi công cột đoạn chờ
 *   load       Truyền lực qua giàn ảo (struts, ties, nodes, bursting forces appear with the load)
 */
export type ActivityId = 'setup' | 'piling' | 'excavation' | 'pileHead' | 'lean' | 'bottom' | 'burst' | 'formwork' | 'pour' | 'strip' | 'column' | 'load';

export const ACTIVITY_ORDER: readonly ActivityId[] = ['setup', 'piling', 'excavation', 'pileHead', 'lean', 'bottom', 'burst', 'formwork', 'pour', 'strip', 'column', 'load'];

export type MachineKind = 'excavator' | 'dumpTruck' | 'pileRig' | 'drillRig' | 'crane' | 'mixerTruck' | 'pumpTruck';

export interface Activity {
  id: ActivityId;
  /** Task number shown in the schedule ('#' column): '1', '2', … in ACTIVITY_ORDER. */
  wbs: string;
  name: Txt;
  /** Start (days from 0) and duration (days, > 0). Activities follow each other without gaps or overlaps. */
  start: number;
  duration: number;
  /** Machines working (and animated) during this activity. */
  machines: MachineKind[];
  /** Quantity of work (engine value where one exists: m³ of concrete, kg of steel, m² of formwork, piles…). */
  quantity: { value: number; digits: number; unit: string; label: Txt } | null;
  /**
   * VND. The spec's cost model (§13: concrete + steel + formwork + excavation, DEFAULT_VN_COST_RATES) split over the
   * activities: excavation, formwork, bottom, burst and pour carry cost; every other activity 0.
   * Σ activities.cost = costOf(result, DEFAULT_VN_COST_RATES).total exactly.
   */
  cost: number;
  /** How the duration was assumed (demo assumption, shown in the schedule row tooltip). */
  basis: Txt;
  /** Elements built (or removed) by this activity, in build order. */
  elementIds: string[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Geometry (three.js metres, Y up)
// ─────────────────────────────────────────────────────────────────────────────

export interface Box3 {
  center: V3;
  size: V3;
}

export interface Bar3 {
  center: V3;
  /** m */
  length: number;
  /** Structural axis the bar runs along: 'x' → three X, 'y' → three Z. */
  axis: 'x' | 'y';
}

export interface Arrow3 {
  origin: V3;
  /** Unit vector. */
  dir: V3;
  /** m (already scaled for display; proportional to the force). */
  length: number;
  /** Force it represents, kN (engine value). */
  force: number;
  plane: 'in' | 'out';
}

export type BimGeometry =
  /** Drawn from BimModel.site (ground, road, fence, trees, office). */
  | { kind: 'site' }
  /** Drawn from BimModel.site.pit; the excavated depth follows the element's build progress. */
  | { kind: 'pit' }
  | { kind: 'box'; box: Box3 }
  /** Vertical cylinder (axis = three Y). */
  | { kind: 'cylinder'; center: V3; radius: number; height: number }
  /** Several boxes drawn as one element (formwork panels). */
  | { kind: 'panels'; boxes: Box3[] }
  /** One row / layer of straight bars. */
  | { kind: 'bars'; phi: number; radius: number; bars: Bar3[] }
  /** Bottle strut: same frame as viewer3d StrutSpec (createBottleGeometry(profile, length), quaternion, at mid). */
  | { kind: 'strut'; top: V3; bottom: V3; mid: V3; length: number; quaternion: Quat; profile: BottleProfile }
  | { kind: 'segments'; segments: { a: V3; b: V3 }[]; radius: number }
  | { kind: 'spheres'; centers: V3[]; radius: number }
  | { kind: 'arrows'; arrows: Arrow3[] }
  | { kind: 'machine'; machine: MachineKind };

// ─────────────────────────────────────────────────────────────────────────────
// Elements
// ─────────────────────────────────────────────────────────────────────────────

export type PropGroup = 'identity' | 'geometry' | 'forces' | 'checks' | 'quantities' | 'schedule';

export const PROP_GROUP_LABEL: Record<PropGroup, Txt> = {
  identity: { vi: 'Thông tin', en: 'Identity' },
  geometry: { vi: 'Kích thước', en: 'Dimensions' },
  forces: { vi: 'Nội lực (ULS)', en: 'Forces (ULS)' },
  checks: { vi: 'Kiểm tra', en: 'Checks' },
  quantities: { vi: 'Khối lượng', en: 'Quantities' },
  schedule: { vi: 'Tiến độ 4D (minh họa)', en: '4D schedule (illustrative)' },
};

/**
 * One row of the selection card. `value` is display text (numbers formatted, unit glued with NBSP). Symbols inside
 * the label and the value use the same braced markup as `symbol` ('A_{req} = T/f_{yd}'), rendered by renderSymbol.
 * The 4D schedule of an element (activity, build / removal window) is not a prop: the panel derives it from
 * activityId / window / removedBy. Only machines carry 'schedule' props (one row per activity they work in).
 */
export interface BimProp {
  group: PropGroup;
  label: Txt;
  /** Symbol with the simple markup of the report ('θ', 'C', 'σ_{c}', "f'_{c}"), optional. */
  symbol?: string;
  value: string | Txt;
  status?: CheckStatus;
  clause?: string;
}

export interface BimElement {
  /**
   * Stable id. Conventions:
   *   'site', 'excavation', 'lean', 'formwork', 'cap', 'column', 'tie', 'node', 'node:links',
   *   'pile:P1', 'pileHead:P1', 'strut:P1', 'force:P1',
   *   'bottomX:R1' … (rows bottom-up), 'bottomY:R1' …, 'burstX:L1' … (layers bottom-up), 'burstY:L1' …,
   *   'machine:excavator', 'machine:pileRig', …
   */
  id: string;
  category: BimCategory;
  /** Short mark ("Ký hiệu"): 'P1', 'TĐX-1', 'TĐY-1', 'BX-1', 'BY-1', 'S-P1', 'Đ1', 'C1', 'HM', 'BTL', 'VK'… */
  mark: string;
  name: Txt;
  /**
   * Shorter name for the rail's element list, where the group head already says what the element is ('Hàng 1 ·
   * phương X' under "Thép đáy"); the list falls back to `name`.
   */
  listName?: Txt;
  /** One-line hover tag, e.g. 'P1 · R = 2300 kN', 'GĐ · T_{X} = 1673 kN' (braced symbol markup, as BimProp). */
  tag: Txt;
  /** Activity that builds it; null = present from day 0 (site, machines parked). */
  activityId: ActivityId | null;
  /** Fraction window [from, to] ⊂ [0, 1] of the activity during which the element is built (staggered order). */
  window: [number, number];
  /** Activity (and window) that removes it: formwork → 'strip', pileHead → 'pileHead'. */
  removedBy?: { activityId: ActivityId; window: [number, number] };
  geometry: BimGeometry;
  props: BimProp[];
  /** Engine pile id for pile / pileHead / strut / force elements. */
  pileId?: string;
  /** Governing demand / capacity of the element from the engine checks (struts: strut stress ratio). */
  ratio?: number;
  status?: CheckStatus;
  /** Engine check ids (DesignResult.checks[].id) related to the element. */
  checkIds?: string[];
  /** Steel of this element, kg (bars: from the engine layout; Σ over bar elements = engine quantities exactly). */
  steelKg?: number;
  /** Concrete of this element, m³ (cap only, = engine quantities.concreteM3). */
  concreteM3?: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Site layout (illustrative)
// ─────────────────────────────────────────────────────────────────────────────

export interface Bounds3 {
  min: V3;
  max: V3;
  center: V3;
  radius: number;
}

export interface BimSite {
  /** Natural ground level (three Y, m). Illustrative: cap top 0.5 m below ground. */
  groundY: number;
  /**
   * Pit, three metres: floor rectangle [x0, x1] × [z0, z1] at floorY (bottom of the lean concrete), sides sloped with
   * `slope` = horizontal run per metre of depth; the top edge at groundY is the floor rectangle grown by slope·depth.
   */
  pit: { x0: number; x1: number; z0: number; z1: number; floorY: number; slope: number };
  /** Site boundary (fence) and the road outside it, three X/Z rectangles. */
  fence: { x0: number; x1: number; z0: number; z1: number };
  /** Gate in the fence on the road side: centre X and width, m. */
  gate: { x: number; width: number };
  road: { x0: number; x1: number; z0: number; z1: number };
  office: Box3;
  /** Tree positions on the ground (Y = groundY) and a size factor 0.8…1.3. */
  trees: { at: V3; scale: number }[];
  /** Where each machine stands when it works / parks (position on the ground, heading rad about +Y; 0 = facing +X). */
  stations: Record<MachineKind, { position: V3; heading: number }>;
  /** Pile length drawn below the cap soffit (3D only), mm. */
  pileLengthMm: number;
  /** Pile length above the soffit removed by "đập đầu cọc", mm. */
  cutOffMm: number;
  /** Lean concrete thickness, mm. */
  leanMm: number;
  /** Cap, column stub and the top 1.5 m of the piles — the "iso/top/front/side" framing. */
  structureBounds: Bounds3;
  /** The whole site — the "site" framing. */
  siteBounds: Bounds3;
}

// ─────────────────────────────────────────────────────────────────────────────
// Model
// ─────────────────────────────────────────────────────────────────────────────

export interface BimTotals {
  /** = result.quantities.concreteM3 */
  concreteM3: number;
  /** = bottomSteelKg + burstSteelKg of the engine */
  steelKg: number;
  /** = costOf(result, DEFAULT_VN_COST_RATES).total, VND */
  cost: number;
  /** Elements counted by the "Cấu kiện" counter (every category but site and machine). */
  elements: number;
}

export interface BimModel {
  /** The engine result the model was built from (ok = true). */
  result: DesignResult;
  elements: BimElement[];
  byId: Record<string, BimElement>;
  /** In ACTIVITY_ORDER. */
  activities: Activity[];
  /** End of the last activity, days. */
  duration: number;
  site: BimSite;
  totals: BimTotals;
  /** Demo assumptions (not part of the engineering core), shown in the UI. */
  assumptions: Txt[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Viewport contract
// ─────────────────────────────────────────────────────────────────────────────

/** shaded = opaque materials · xray = concrete/soil translucent (depthWrite = false) · wire = edges only. */
export type BimStyle = 'shaded' | 'xray' | 'wire';

/**
 * iso/top/front/side frame site.structureBounds; site frames site.siteBounds. front looks along +y (sees XZ), side along −x.
 * The page lists them as 3D · Đứng · Cạnh · Bằng · Công trường (src/bim/ui/state.ts VIEW_ORDER, keys 1–5).
 */
export type BimView = 'iso' | 'top' | 'front' | 'side' | 'site';
export const BIM_VIEWS: readonly BimView[] = ['iso', 'top', 'front', 'side', 'site'];

/** Clipping box in structural mm (cap coordinates; "Cắt đài" drives it). Everything outside is clipped when enabled. */
export interface SectionBox {
  enabled: boolean;
  x: [number, number];
  y: [number, number];
  z: [number, number];
}

/** Pointer position over the model, structural mm (optional viewport callback; the 4D page does not show it). */
export interface PointerMm {
  x: number;
  y: number;
  z: number;
}

export interface BimViewportProps {
  model: BimModel;
  /** Current time, days (0 … model.duration). Everything in the scene is a pure function of t (scrubbing works). */
  t: number;
  /** True while the 4D timeline plays: machines may add idle motion from the clock. */
  playing: boolean;
  visibility: Visibility;
  /** Hidden elements ("Ẩn", key H) and "Chỉ xem cấu kiện này" (key I): element ids. isolateIds = null → none. */
  hiddenIds: ReadonlySet<string>;
  isolateIds: ReadonlySet<string> | null;
  style: BimStyle;
  selectedId: string | null;
  /** Hover coming from the rail (a step or an element row; highlighted in 3D too). */
  hoveredId: string | null;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
  sectionBox: SectionBox;
  /** Camera command; a new nonce re-runs the same view. */
  view: { name: BimView; nonce: number };
  /** Fly to an element; a new nonce re-runs it. */
  focus: { id: string; nonce: number } | null;
  /** Hover tags (Html labels) on/off. */
  showTags: boolean;
  onPointerMove?: (p: PointerMm | null) => void;
  lang: Lang;
}
