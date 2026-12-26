/**
 * Pure helpers of the 3D view (no React, no WebGL), unit-tested in scene.test.ts:
 *   strut appearance by utilisation and highlight · instance matrices of bars and nodes · clipping planes of the
 *   bottles · camera poses and their tween · Auto-fix ghost diff and change list · labels · hotkeys of the view.
 *
 * Every engineering value shown here comes from the engine result (calculate() → DesignResult) or from the scene
 * model built from it (model.ts); nothing is recomputed.
 */
import { fmt, fmtInt, NBSP, type RatioStatus } from '../../core/format';
import type { DesignResult } from '../../core/types';
import { ratioPct } from '../analysis/model';
import { easeOutCubic, fitDistance, FOV_DEG, lerpAngle, lerpDistance, offsetFromSpherical, sphericalFromOffset, VIEW_ANGLES } from './camera';
import type { BarGroup, BarSpec, BoxSpec, SceneModel, StrutSpec, V3 } from './model';
import { LAYERS_3D, toggleLayer, toggleRebar, type Layer3D, type Layers3D, type View3D } from './options';
import type { Palette3D } from './palette';
import type { Strings3D } from './strings';

// ─────────────────────────────────────────────────────────────────────────────
// Struts: colour by utilisation, highlight, hover
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Colour of a strut by the status of its utilisation ratio (engine p.strut.ratio → ratioStatus):
 * ok = the strut blue of the drawings, warn = amber, fail = red (legend: "xanh < 0.85 · cam 0.85–1.00 · đỏ > 1.00").
 * Blue rather than green for "ok" so a strut never reads as a green bursting bar along B.
 */
export function strutColor(status: RatioStatus, p: Pick<Palette3D, 'strut' | 'warn' | 'bad'>): string {
  return status === 'fail' ? p.bad : status === 'warn' ? p.warn : p.strut;
}

/** normal · focus = the highlighted pile · hover = under the pointer · dim = another pile is highlighted. */
export type StrutEmphasis = 'normal' | 'focus' | 'hover' | 'dim';

export interface StrutLook {
  color: string;
  opacity: number;
  /** emissiveIntensity of the bottle material (emissive colour = color). */
  emissive: number;
  emphasis: StrutEmphasis;
}

/** Emphasis of one strut given the highlighted pile (page state) and the pile under the pointer. */
export function strutEmphasis(id: string, highlightId: string | null, hoverId: string | null): StrutEmphasis {
  if (highlightId !== null) {
    if (id === highlightId) return 'focus';
    return id === hoverId ? 'hover' : 'dim';
  }
  return id === hoverId ? 'hover' : 'normal';
}

const LOOK: Record<StrutEmphasis, { opacity: number; emissive: number }> = {
  normal: { opacity: 0.3, emissive: 0.05 },
  hover: { opacity: 0.46, emissive: 0.28 },
  focus: { opacity: 0.6, emissive: 0.45 },
  dim: { opacity: 0.08, emissive: 0 },
};

/** Material settings of one bottle strut. Failing / near-limit struts are a little more opaque at rest. */
export function strutLook(
  strut: Pick<StrutSpec, 'id' | 'status'>,
  highlightId: string | null,
  hoverId: string | null,
  p: Pick<Palette3D, 'strut' | 'warn' | 'bad'>,
): StrutLook {
  const emphasis = strutEmphasis(strut.id, highlightId, hoverId);
  const base = LOOK[emphasis];
  const opacity = emphasis === 'normal' && strut.status !== 'ok' ? 0.4 : base.opacity;
  return { color: strutColor(strut.status, p), opacity, emissive: base.emissive, emphasis };
}

// ─────────────────────────────────────────────────────────────────────────────
// Instances
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Column-major 4×4 instance matrices of straight bars for a unit-length cylinder already turned onto the bar
 * axis (see barRotation): translation to the bar centre and a scale of the bar length along that axis.
 * Structural x runs along three X; structural y along three Z (to3D maps y → −Z).
 */
export function barMatrices(bars: readonly BarSpec[]): Float32Array {
  const out = new Float32Array(bars.length * 16);
  bars.forEach((b, i) => {
    const o = i * 16;
    const len = b.length > 0 && Number.isFinite(b.length) ? b.length : 1e-3;
    out[o] = b.axis === 'x' ? len : 1;
    out[o + 5] = 1;
    out[o + 10] = b.axis === 'y' ? len : 1;
    out[o + 15] = 1;
    out[o + 12] = b.center[0];
    out[o + 13] = b.center[1];
    out[o + 14] = b.center[2];
  });
  return out;
}

/** Column-major translation matrices (STM nodes). */
export function pointMatrices(points: readonly V3[]): Float32Array {
  const out = new Float32Array(points.length * 16);
  points.forEach((c, i) => {
    const o = i * 16;
    out[o] = 1;
    out[o + 5] = 1;
    out[o + 10] = 1;
    out[o + 15] = 1;
    out[o + 12] = c[0];
    out[o + 13] = c[1];
    out[o + 14] = c[2];
  });
  return out;
}

/** Euler angles (XYZ) turning a cylinder's local +Y axis onto the bar axis: x → three X, y → three Z. */
export function barRotation(axis: 'x' | 'y'): V3 {
  return axis === 'x' ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0];
}

// ─────────────────────────────────────────────────────────────────────────────
// Clipping of the bottles to the cap (cap soffit … cap top)
// ─────────────────────────────────────────────────────────────────────────────

/** three.js Plane(normal, constant) pairs keeping min ≤ Y ≤ max (a point is kept where normal·p + constant ≥ 0). */
export function clipPlaneSpecs(clip: { min: number; max: number }): { normal: V3; constant: number }[] {
  return [
    { normal: [0, 1, 0], constant: -clip.min },
    { normal: [0, -1, 0], constant: clip.max },
  ];
}

// ─────────────────────────────────────────────────────────────────────────────
// Camera poses (orbit target + spherical offset, as OrbitControls)
// ─────────────────────────────────────────────────────────────────────────────

export interface CamPose {
  target: V3;
  /** distance to the target, m */
  r: number;
  /** azimuth (three Spherical θ) */
  theta: number;
  /** polar angle from +Y (three Spherical φ) */
  phi: number;
}

type Bounds = SceneModel['bounds'];

const PHI_MIN = 1e-3;
const PHI_MAX = Math.PI - 1e-3;
const clampPhi = (phi: number) => Math.min(PHI_MAX, Math.max(PHI_MIN, Number.isFinite(phi) ? phi : Math.PI / 2));

/** Pose that frames the whole model (cap, column and pile stubs) from the angles (θ, φ). */
export function fitPose(bounds: Bounds, theta: number, phi: number, aspect: number): CamPose {
  const ph = clampPhi(phi);
  const th = Number.isFinite(theta) ? theta : 0;
  return { target: [...bounds.center], r: fitDistance(bounds.min, bounds.max, bounds.center, th, ph, FOV_DEG, aspect), theta: th, phi: ph };
}

/** Pose of a preset view (3D · Đứng · Cạnh · Bằng). */
export function viewPose(bounds: Bounds, view: View3D, aspect: number): CamPose {
  const a = VIEW_ANGLES[view] ?? VIEW_ANGLES['3d'];
  return fitPose(bounds, a.theta, a.phi, aspect);
}

/** Pose of a camera at `position` looking at `target`. */
export function poseFrom(position: V3, target: V3): CamPose {
  const s = sphericalFromOffset([position[0] - target[0], position[1] - target[1], position[2] - target[2]]);
  return { target: [...target], r: s.r, theta: s.theta, phi: clampPhi(s.phi) };
}

/** Camera position of a pose. */
export function posePosition(p: CamPose): V3 {
  const o = offsetFromSpherical(p.r, p.theta, p.phi);
  return [p.target[0] + o[0], p.target[1] + o[1], p.target[2] + o[2]];
}

/** Pose between a and b at t ∈ [0, 1]: target linear, azimuth along the shorter arc, distance geometric. */
export function blendPose(a: CamPose, b: CamPose, t: number): CamPose {
  const k = Math.min(1, Math.max(0, t));
  if (k >= 1) return { target: [...b.target], r: b.r, theta: b.theta, phi: b.phi };
  return {
    target: [0, 1, 2].map((i) => a.target[i] + (b.target[i] - a.target[i]) * k) as V3,
    r: lerpDistance(a.r, b.r, k),
    theta: lerpAngle(a.theta, b.theta, k),
    phi: clampPhi(a.phi + (b.phi - a.phi) * k),
  };
}

/** Eased progress of a camera tween (ease-out cubic, no overshoot); 1 when the duration is 0 (reduced motion). */
export function tweenProgress(elapsedMs: number, durationMs: number): number {
  if (!(durationMs > 0)) return 1;
  return easeOutCubic(elapsedMs / durationMs);
}

/** Zoom range of the orbit controls for a model of bounding radius r (m). */
export function distanceLimits(radius: number): { min: number; max: number } {
  const r = radius > 0 && Number.isFinite(radius) ? radius : 1;
  return { min: r * 0.3, max: r * 16 };
}

/** Near / far planes of the camera for a model of bounding radius r (m). */
export function clipRange(radius: number): { near: number; far: number } {
  const r = radius > 0 && Number.isFinite(radius) ? radius : 1;
  return { near: Math.max(1e-3, r / 200), far: r * 200 };
}

/**
 * True when a new result moved the model enough to re-frame it (keeping the user's angles): the bounding radius
 * changed by more than 15 % or the centre moved by more than 15 % of the radius. Small edits (H ± 50, a new Φ)
 * keep the camera where the user put it.
 */
export function shouldRefit(prev: Bounds | null, next: Bounds): boolean {
  if (!prev) return false;
  const r = Math.max(prev.radius, 1e-6);
  if (Math.abs(next.radius - prev.radius) / r > 0.15) return true;
  const d = Math.hypot(next.center[0] - prev.center[0], next.center[1] - prev.center[1], next.center[2] - prev.center[2]);
  return d / r > 0.15;
}

// ─────────────────────────────────────────────────────────────────────────────
// Auto-fix ghost: what differs between the current design and the previewed option
// ─────────────────────────────────────────────────────────────────────────────

export interface GhostDiff {
  cap: boolean;
  struts: boolean;
  bottomX: boolean;
  bottomY: boolean;
  burstX: boolean;
  burstY: boolean;
  zone: boolean;
  any: boolean;
}

const TOL = 5e-4; // 0.5 mm in metres

const sameV3 = (a: V3, b: V3, tol = TOL) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol && Math.abs(a[2] - b[2]) <= tol;
const sameBox = (a: BoxSpec | null, b: BoxSpec | null) => (a === null || b === null ? a === b : sameV3(a.center, b.center) && sameV3(a.size, b.size));

function sameBars(a: BarGroup, b: BarGroup): boolean {
  if (a.phi !== b.phi || a.bars.length !== b.bars.length) return false;
  return a.bars.every((bar, i) => bar.axis === b.bars[i].axis && Math.abs(bar.length - b.bars[i].length) <= TOL && sameV3(bar.center, b.bars[i].center));
}

function sameStruts(a: readonly StrutSpec[], b: readonly StrutSpec[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((s, i) => s.id === b[i].id && sameV3(s.top, b[i].top) && sameV3(s.bottom, b[i].bottom));
}

/** Parts of the ghost model that do not coincide with the current one (they are the parts worth drawing). */
export function diffScene(base: SceneModel, ghost: SceneModel): GhostDiff {
  const d = {
    cap: !sameBox(base.cap, ghost.cap) || !sameBox(base.column, ghost.column) || base.piles.length !== ghost.piles.length || base.piles.some((p, i) => !sameBox(p.box, ghost.piles[i].box)),
    struts: !sameStruts(base.struts, ghost.struts),
    bottomX: !sameBars(base.bottomX, ghost.bottomX),
    bottomY: !sameBars(base.bottomY, ghost.bottomY),
    burstX: !sameBars(base.burstX, ghost.burstX),
    burstY: !sameBars(base.burstY, ghost.burstY),
    zone: !sameBox(base.zone, ghost.zone),
  };
  return { ...d, any: Object.values(d).some(Boolean) };
}

export type GhostChangeKey = 'L' | 'B' | 'H' | 'concrete' | 'bottomX' | 'bottomY' | 'burstX' | 'burstY' | 'strutRatio';
export const GHOST_CHANGE_KEYS: readonly GhostChangeKey[] = ['H', 'L', 'B', 'concrete', 'bottomX', 'bottomY', 'burstX', 'burstY', 'strutRatio'];

export interface GhostChange {
  key: GhostChangeKey;
  from: string;
  to: string;
}

/** Largest strut utilisation of a result (engine p.strut.ratio over the struts that exist); null without struts. */
export function maxStrutRatio(r: DesignResult): number | null {
  const ratios = r.piles.filter((p) => p.active).map((p) => p.strut.ratio);
  if (ratios.length === 0) return null;
  return ratios.reduce((m, v) => (Number.isFinite(v) ? Math.max(m, v) : Infinity), 0);
}

type ChangeStrings = Pick<Strings3D, 'burstBars' | 'notNeeded' | 'nominal'>;

const mmText = (v: number) => `${fmtInt(v)}${NBSP}mm`;
const bottomText = (b: DesignResult['bottom']['X']) => `${b.n}Φ${b.phi}`;
/**
 * Bursting layout of one direction as laid out by the engine: the bars whenever there are any (also the nominal bars
 * a standard asks for when the force does not, burst.required = false), "not needed" only when there are none.
 */
function burstText(b: DesignResult['burst']['X'], s: ChangeStrings): string {
  if (!(b.layers > 0 && b.perLayer > 0)) return b.required ? '–' : s.notNeeded;
  const bars = s.burstBars(b.layers, b.perLayer, b.phi);
  return b.required ? bars : `${bars} (${s.nominal})`;
}
const ratioText = (v: number | null) => (v === null ? '–' : fmt(v, 2));

/**
 * What the previewed Auto-fix option changes, as "from → to" texts (engine values only). Empty when either result
 * is invalid or nothing shown here differs.
 */
export function ghostChanges(base: DesignResult, ghost: DesignResult, s: ChangeStrings): GhostChange[] {
  if (!base.ok || !ghost.ok) return [];
  const pairs: Record<GhostChangeKey, [string, string]> = {
    H: [mmText(base.input.H), mmText(ghost.input.H)],
    L: [mmText(base.input.L), mmText(ghost.input.L)],
    B: [mmText(base.input.B), mmText(ghost.input.B)],
    concrete: [base.materials.capLabel, ghost.materials.capLabel],
    bottomX: [bottomText(base.bottom.X), bottomText(ghost.bottom.X)],
    bottomY: [bottomText(base.bottom.Y), bottomText(ghost.bottom.Y)],
    burstX: [burstText(base.burst.X, s), burstText(ghost.burst.X, s)],
    burstY: [burstText(base.burst.Y, s), burstText(ghost.burst.Y, s)],
    strutRatio: [ratioText(maxStrutRatio(base)), ratioText(maxStrutRatio(ghost))],
  };
  return GHOST_CHANGE_KEYS.filter((k) => pairs[k][0] !== pairs[k][1]).map((k) => ({ key: k, from: pairs[k][0], to: pairs[k][1] }));
}

// ─────────────────────────────────────────────────────────────────────────────
// Labels and pile chips
// ─────────────────────────────────────────────────────────────────────────────

export interface StrutLabelText {
  id: string;
  /** "θ = 53.96°" (two decimals, as the tables and the drawings) */
  theta: string;
  /** "C = 2844 kN" */
  force: string;
  /** Lateral bursting forces beside C (26/12/2026): "T_{in} = 593 kN", "T_{out} = 203 kN" (braced subscripts) */
  burstIn: string;
  burstOut: string;
  /** "53 %" (utilisation, as the checks) */
  ratio: string;
}

export function strutLabel(s: Pick<StrutSpec, 'id' | 'thetaDeg' | 'C' | 'ratio' | 'Tin' | 'Tout'>): StrutLabelText {
  return {
    id: s.id,
    theta: `θ = ${fmt(s.thetaDeg, 2)}°`,
    force: `C = ${fmtInt(s.C)}${NBSP}kN`,
    burstIn: `T_{in} = ${fmtInt(s.Tin)}${NBSP}kN`,
    burstOut: `T_{out} = ${fmtInt(s.Tout)}${NBSP}kN`,
    ratio: pctText(s.ratio),
  };
}

/** Utilisation in percent as the analysis checks write it ("53 %"), the number glued to its unit. */
function pctText(ratio: number): string {
  return ratioPct(ratio).replace(' ', NBSP);
}

export interface PileChip {
  id: string;
  /** Strut utilisation (engine), null for a pile in tension (no strut). */
  ratio: number | null;
  status: RatioStatus | 'tension';
  /** "53 %"; "–" for a pile in tension. */
  text: string;
}

/** One chip per pile in the engine's order: the strut utilisation in percent and its status, or "tension". */
export function pileChips(m: Pick<SceneModel, 'piles' | 'struts'>): PileChip[] {
  const byId = new Map(m.struts.map((s) => [s.id, s]));
  return m.piles.map((p) => {
    const s = byId.get(p.id);
    if (!s) return { id: p.id, ratio: null, status: 'tension', text: '–' };
    return { id: p.id, ratio: s.ratio, status: s.status, text: pctText(s.ratio) };
  });
}

/** True when the scene palette is the dark theme's (its paper colour is dark): picks the lighting rig. */
export function isDarkPalette(p: Pick<Palette3D, 'sheet'>): boolean {
  const v = p.sheet.trim().toLowerCase();
  let rgb: number[] | null = null;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1];
    rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  } else {
    const m = /^rgba?\(([^)]*)\)$/.exec(v);
    if (m) rgb = m[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number);
  }
  if (!rgb || rgb.length < 3 || rgb.some((c) => !Number.isFinite(c))) return false;
  const [r, g, b] = rgb.map((c) => c / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5;
}

// ─────────────────────────────────────────────────────────────────────────────
// Hotkeys of the 3D view (spec §14): X concrete · B bottle shell (struts) · R reinforcement
// ─────────────────────────────────────────────────────────────────────────────

export type LayersUpdate = (fn: (l: Layers3D) => Layers3D) => void;

/**
 * True when a layer change shows or hides the pickable objects (pile stubs in "concrete", bottles in "strut"). An object
 * removed under the pointer sends no pointer-out, so the view drops its hover state on such a change.
 */
export function pickLayersChanged(prev: Layers3D, next: Layers3D): boolean {
  return prev.concrete !== next.concrete || prev.strut !== next.strut;
}

/** Key → layer(s) it switches, for hints in the toolbar. */
export const LAYER_HOTKEY: Partial<Record<Layer3D, string>> = {
  concrete: 'x',
  strut: 'b',
  bottom: 'r',
  burstL: 'r',
  burstB: 'r',
};

export function layerHotkeys(update: LayersUpdate): Record<'x' | 'b' | 'r', () => void> {
  return {
    x: () => update((l) => toggleLayer(l, 'concrete')),
    b: () => update((l) => toggleLayer(l, 'strut')),
    r: () => update(toggleRebar),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Toolbar: layers that leave the one-row toolbar for the "more" menu when the card is narrow
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Groups that leave the toolbar row first when it is too narrow: the least used layers, then the rebar trio of the
 * R key together. The layers with a shortcut (X concrete, B struts, R rebar) leave last.
 */
export const OVERFLOW_ORDER: readonly (readonly Layer3D[])[] = [['cuts'], ['labels'], ['zone'], ['stm'], ['bottom', 'burstL', 'burstB'], ['strut'], ['concrete']];

/** Gap between the layer toggles of the toolbar, px (viewer3d.css .v3-layers). */
export const LAYER_GAP = 4;

/**
 * How many overflow groups leave the toolbar row so that the rest, plus the menu button, fits `avail` px.
 * `widths` are the toggles' widths (px), `moreW` the menu button's.
 */
export function overflowCount(widths: Readonly<Record<Layer3D, number>>, moreW: number, avail: number): number {
  const sum = (keys: readonly Layer3D[]) => keys.reduce((t, k) => t + widths[k], 0) + LAYER_GAP * Math.max(0, keys.length - 1);
  if (sum(LAYERS_3D) <= avail + 0.5) return 0;
  for (let n = 1; n <= OVERFLOW_ORDER.length; n++) {
    const gone = new Set(OVERFLOW_ORDER.slice(0, n).flat());
    const kept = LAYERS_3D.filter((k) => !gone.has(k));
    const need = (kept.length > 0 ? sum(kept) + LAYER_GAP : 0) + moreW;
    if (need <= avail + 0.5) return n;
  }
  return OVERFLOW_ORDER.length;
}

/** The layers in the "more" menu when `count` overflow groups have left the row (toolbar order). */
export function overflowLayers(count: number): Layer3D[] {
  const gone = new Set(OVERFLOW_ORDER.slice(0, Math.max(0, count)).flat());
  return LAYERS_3D.filter((k) => gone.has(k));
}

// ─────────────────────────────────────────────────────────────────────────────
// WebGL availability
// ─────────────────────────────────────────────────────────────────────────────

let webglCache: boolean | null = null;

/**
 * True when the browser can create a WebGL context (checked once per page, the probe context is released).
 * Without a DOM (server render, tests) it answers true and lets <Canvas> decide.
 */
export function canUseWebGL(): boolean {
  if (webglCache !== null) return webglCache;
  if (typeof document === 'undefined') return true;
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    webglCache = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webglCache = false;
  }
  return webglCache;
}
