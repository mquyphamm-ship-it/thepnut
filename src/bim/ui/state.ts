/**
 * State of the 4D page "Thi công & truyền lực": one pure reducer (time, playback, layers, selection, the cap cut,
 * camera commands, the rail and the schedule drawer) and the UI preferences persisted in localStorage
 * ('pilecap.v2.bim'). No React here, so every transition is unit-tested.
 */
import { quickX, quickY } from '../../components/drawings/geom';
import { activityById, defaultSectionBox, elementState } from '../time';
import { BIM_CATEGORIES, DEFAULT_VISIBILITY } from '../types';
import type { BimCategory, BimModel, BimStyle, BimView, SectionBox, Visibility } from '../types';
import { chapterBeats, chapterPreviewId, stepBeat, type ChapterId } from './chapters';
import { clampT, elementPhase, introTime, isSelectable, quickGroupRevealTime, REBAR_CATEGORIES, sectionLimits, STM_CATEGORIES } from './logic';

// ─────────────────────────────────────────────────────────────────────────────
// Preferences
// ─────────────────────────────────────────────────────────────────────────────

export type Speed = 0.5 | 1 | 2 | 4;
export const SPEEDS: readonly Speed[] = [0.5, 1, 2, 4];

/** The speed after `s` (the timeline's "1×" button cycles through SPEEDS). */
export const nextSpeed = (s: Speed): Speed => SPEEDS[(SPEEDS.indexOf(s) + 1) % SPEEDS.length];

export interface Panels {
  /** The left rail: steps, elements, assumptions. */
  rail: boolean;
}

export interface BimPrefs {
  /** shaded or xray (the wireframe style left the page; a stored 'wire' reads as shaded). */
  style: BimStyle;
  panels: Panels;
  speed: Speed;
}

export const PREFS_KEY = 'pilecap.v2.bim';

export const DEFAULT_PREFS: BimPrefs = { style: 'shaded', panels: { rail: true }, speed: 1 };

/** Window width from which the rail sits beside the viewport; below it bim.css lays it over the viewport. */
export const RAIL_INLINE_PX = 821;

/** Views of the toolbar and of the keys 1–5, in this order. */
export const VIEW_ORDER: readonly BimView[] = ['iso', 'front', 'side', 'top', 'site'];

const PAGE_STYLES: readonly BimStyle[] = ['shaded', 'xray'];

/** A complete BimPrefs from anything read from storage; wrong or missing fields take the defaults. */
export function sanitizePrefs(value: unknown, fallback: BimPrefs = DEFAULT_PREFS): BimPrefs {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fallback;
  const v = value as Record<string, unknown>;
  const panels = v.panels && typeof v.panels === 'object' ? (v.panels as Record<string, unknown>) : {};
  // the rail took over the former left panel ('browser')
  const rail = typeof panels.rail === 'boolean' ? panels.rail : typeof panels.browser === 'boolean' ? panels.browser : fallback.panels.rail;
  return {
    style: (PAGE_STYLES as readonly unknown[]).includes(v.style) ? (v.style as BimStyle) : fallback.style,
    panels: { rail },
    speed: (SPEEDS as readonly unknown[]).includes(v.speed) ? (v.speed as Speed) : fallback.speed,
  };
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The stored preferences (what the user chose; the window width does not change them). */
export function loadPrefs(storage: StorageLike | null = defaultStorage()): BimPrefs {
  try {
    const raw = storage?.getItem(PREFS_KEY);
    if (raw) return sanitizePrefs(JSON.parse(raw), DEFAULT_PREFS);
  } catch {
    /* blocked or corrupt storage: defaults */
  }
  return DEFAULT_PREFS;
}

export function savePrefs(prefs: BimPrefs, storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* quota / private mode: keep working in memory */
  }
}

/**
 * Panels shown at a window width: the rail starts closed where it would lay over the viewport (below RAIL_INLINE_PX),
 * even when stored open. Only the shown state changes: the stored preference stays as the user left it.
 */
export function effectivePanels(stored: Panels, windowWidth: number): Panels {
  return { rail: stored.rail && windowWidth >= RAIL_INLINE_PX };
}

const windowWidth = (): number => (typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1440);

// ─────────────────────────────────────────────────────────────────────────────
// Layers
// ─────────────────────────────────────────────────────────────────────────────

export type LayerGroup = 'stm' | 'rebar' | 'site';

/** Categories each toolbar layer toggle switches together. */
export const LAYER_CATEGORIES: Record<LayerGroup, readonly BimCategory[]> = {
  stm: ['strut', 'tie', 'node', 'force'],
  rebar: ['bottomX', 'bottomY', 'burstX', 'burstY'],
  site: ['site', 'excavation', 'machine'],
};

/** A layer is on while every one of its categories is shown. */
export const layerOn = (v: Visibility, g: LayerGroup): boolean => LAYER_CATEGORIES[g].every((c) => v[c]);

// ─────────────────────────────────────────────────────────────────────────────
// The cap cut (A–A along L at a y, B–B along B at an x), drawn with the section box
// ─────────────────────────────────────────────────────────────────────────────

export type CutKind = 'none' | 'A' | 'B';

export interface Cut {
  kind: CutKind;
  /** mm from the column centre: y of the A–A plane, x of the B–B plane. */
  pos: number;
}

export const NO_CUT: Cut = { kind: 'none', pos: 0 };

/** Where a cut opens: the cap middle for A–A, the first pile axis for B–B (the analysis page's defaults). */
export function defaultCutPos(model: Pick<BimModel, 'result'>, kind: CutKind): number {
  if (kind === 'A') return quickY(model.result).mid;
  if (kind === 'B') return quickX(model.result).piles[0] ?? 0;
  return 0;
}

/**
 * The section box of a cut: A–A keeps y ≥ pos (the cut face looks at the default camera), B–B keeps x ≥ pos; the
 * other axes span the whole structure. No cut: the default box, switched off.
 */
export function cutBox(model: BimModel, cut: Cut): SectionBox {
  const base = defaultSectionBox(model);
  if (cut.kind === 'none') return { ...base, enabled: false };
  const lim = sectionLimits(model, base);
  const axis = cut.kind === 'A' ? lim.y : lim.x;
  const pos = Math.min(Math.max(cut.pos, axis[0]), axis[1] - 50);
  return cut.kind === 'A' ? { enabled: true, x: lim.x, y: [pos, lim.y[1]], z: lim.z } : { enabled: true, x: [pos, lim.x[1]], y: lim.y, z: lim.z };
}

// ─────────────────────────────────────────────────────────────────────────────
// State
// ─────────────────────────────────────────────────────────────────────────────

export interface BimUiState {
  /** The model the state belongs to (null: none could be built). */
  model: BimModel | null;
  /** Days, 0 … model.duration. */
  t: number;
  playing: boolean;
  /** The opening view (the finished cap before the load): Play starts again from day 0. */
  intro: boolean;
  speed: Speed;
  visibility: Visibility;
  hiddenIds: ReadonlySet<string>;
  isolateIds: ReadonlySet<string> | null;
  style: BimStyle;
  /**
   * Style to go back to once the selection no longer needs the transparent concrete (a truss element selected before
   * the load, a bar inside the poured cap): set when the selection switched the style, null otherwise.
   */
  restoreStyle: BimStyle | null;
  selectedId: string | null;
  hoveredId: string | null;
  sectionBox: SectionBox;
  view: { name: BimView; nonce: number };
  focus: { id: string; nonce: number } | null;
  /** Panels shown now. */
  panels: Panels;
  /** Panels as the user chose them (persisted): a rail closed only because the window is narrow stays open here. */
  panelsPref: Panels;
  scheduleOpen: boolean;
  cut: Cut;
  cutOpen: boolean;
}

const EMPTY_SECTION: SectionBox = { enabled: false, x: [-1000, 1000], y: [-1000, 1000], z: [-1000, 1000] };
const EMPTY_SET: ReadonlySet<string> = new Set<string>();

export function initialState(prefs: BimPrefs = DEFAULT_PREFS, model: BimModel | null = null, width: number = windowWidth()): BimUiState {
  const base: BimUiState = {
    model: null,
    t: 0,
    playing: false,
    intro: true,
    speed: prefs.speed,
    visibility: { ...DEFAULT_VISIBILITY },
    hiddenIds: EMPTY_SET,
    isolateIds: null,
    style: (PAGE_STYLES as readonly BimStyle[]).includes(prefs.style) ? prefs.style : 'shaded',
    restoreStyle: null,
    selectedId: null,
    hoveredId: null,
    sectionBox: EMPTY_SECTION,
    view: { name: 'iso', nonce: 0 },
    focus: null,
    panels: effectivePanels(prefs.panels, width),
    panelsPref: { ...prefs.panels },
    scheduleOpen: false,
    cut: NO_CUT,
    cutOpen: false,
  };
  return model ? reduce(base, { type: 'model', model }) : base;
}

/** What is persisted: the user's style (not one a selection switched on), the chosen panels, the speed. */
export const prefsOf = (s: BimUiState): BimPrefs => ({ style: s.restoreStyle ?? s.style, panels: s.panelsPref, speed: s.speed });

export type BimAction =
  | { type: 'model'; model: BimModel | null }
  | { type: 'tick'; dt: number }
  | { type: 'togglePlay' }
  | { type: 'pause' }
  | { type: 'seek'; t: number }
  /** ⟨ ⟩, ←/→: the previous / next chapter start. */
  | { type: 'step'; dir: 1 | -1 }
  | { type: 'home' }
  | { type: 'end' }
  /** "Xem truyền lực": the start of the load chapter, playing. */
  | { type: 'watchLoad' }
  /** Close the ready card: Play then continues from the current day instead of restarting at 0. */
  | { type: 'dismissIntro' }
  | { type: 'speed'; speed: Speed }
  | { type: 'style'; style: BimStyle }
  /** X: transparent concrete on, or back to shaded when it is already on. */
  | { type: 'toggleStyle'; style: BimStyle }
  | { type: 'view'; name: BimView }
  | { type: 'visibility'; category: BimCategory; visible: boolean }
  | { type: 'allVisible'; visible: boolean }
  /** B, R and the site toggle: every category of the layer off when all are on, else all on. */
  | { type: 'layer'; layer: LayerGroup }
  | { type: 'select'; id: string | null; focus?: boolean }
  | { type: 'hover'; id: string | null }
  /** The pointer on a chapter row of the rail: its lead element, when it can be seen at t (null: nothing). */
  | { type: 'previewChapter'; id: ChapterId | null }
  | { type: 'focusSelection' }
  | { type: 'hideSelection' }
  | { type: 'isolateSelection' }
  | { type: 'resetVisibility' }
  | { type: 'escape' }
  /** S: open (A–A at the cap middle when nothing is cut) or close the cut panel; closing removes the cut. */
  | { type: 'cutPanel'; open?: boolean }
  | { type: 'cut'; kind: CutKind; pos?: number }
  | { type: 'panel'; panel: keyof Panels; open?: boolean }
  | { type: 'schedule'; open?: boolean }
  /** Back on the page after a deep link: the presenter's place (src/bim/ui/session.ts), paused. */
  | { type: 'restore'; place: BimPlace };

/**
 * Where the presenter was on the page, kept across a visit to the analysis page (a deep link, the top bar, the
 * browser's back button): the day, the selection, the layers, the cut, the view and the open panels.
 */
export interface BimPlace {
  t: number;
  intro: boolean;
  view: BimView;
  style: BimStyle;
  restoreStyle: BimStyle | null;
  selectedId: string | null;
  visibility: Partial<Record<BimCategory, boolean>>;
  hiddenIds: string[];
  isolateIds: string[] | null;
  cut: Cut;
  cutOpen: boolean;
  scheduleOpen: boolean;
}

/** The place of a state (what 'restore' brings back). */
export const placeOf = (s: BimUiState): BimPlace => ({
  t: s.t,
  intro: s.intro,
  view: s.view.name,
  style: s.style,
  restoreStyle: s.restoreStyle,
  selectedId: s.selectedId,
  visibility: { ...s.visibility },
  hiddenIds: [...s.hiddenIds],
  isolateIds: s.isolateIds ? [...s.isolateIds] : null,
  cut: { ...s.cut },
  cutOpen: s.cutOpen,
  scheduleOpen: s.scheduleOpen,
});

const isStyle = (v: unknown): v is BimStyle => (PAGE_STYLES as readonly unknown[]).includes(v);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A place read back from storage, checked against the model: unknown ids and values are dropped. */
function restorePlace(s: BimUiState, p: BimPlace): BimUiState {
  const model = s.model;
  if (!model || !p || typeof p !== 'object') return s;
  const visibility = { ...s.visibility };
  for (const c of BIM_CATEGORIES) if (typeof p.visibility?.[c] === 'boolean') visibility[c] = p.visibility[c] as boolean;
  const ids = (v: unknown): Set<string> => new Set(Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string' && !!model.byId[id]) : []);
  const isolate = p.isolateIds ? ids(p.isolateIds) : null;
  const kind: CutKind = p.cut && (p.cut.kind === 'A' || p.cut.kind === 'B') ? p.cut.kind : 'none';
  const cut: Cut = kind === 'none' ? NO_CUT : { kind, pos: fin(p.cut.pos) ? p.cut.pos : defaultCutPos(model, kind) };
  const t = fin(p.t) ? clampT(p.t, model.duration) : s.t;
  return applyXray({
    ...s,
    t,
    intro: p.intro === true && Math.abs(t - introTime(model)) < 1e-9,
    playing: false,
    view: (VIEW_ORDER as readonly unknown[]).includes(p.view) ? { name: p.view, nonce: s.view.nonce + 1 } : s.view,
    style: isStyle(p.style) ? p.style : s.style,
    restoreStyle: isStyle(p.restoreStyle) ? p.restoreStyle : null,
    selectedId: typeof p.selectedId === 'string' && isSelectable(model.byId[p.selectedId]) ? p.selectedId : null,
    hoveredId: null,
    visibility,
    hiddenIds: ids(p.hiddenIds),
    isolateIds: isolate && isolate.size > 0 ? isolate : null,
    cut,
    cutOpen: p.cutOpen === true,
    sectionBox: cutBox(model, cut),
    scheduleOpen: p.scheduleOpen === true,
    focus: null,
  });
}

/** Longest frame step accepted from requestAnimationFrame (a background tab must not jump the timeline). */
export const MAX_DT = 0.25;

/**
 * Length of the whole 4D schedule played at 1×, seconds — whatever its length in days (a few days for driven piles,
 * longer for bored ones), so a demo neither rushes through half-day activities nor drags; 2× / 4× / 0.5× scale it.
 */
export const PLAY_SECONDS = 30;

/** Days of the schedule played per second at 1×. */
export function daysPerSecond(model: { duration: number } | null): number {
  const d = model?.duration ?? 0;
  return d > 0 && Number.isFinite(d) ? d / PLAY_SECONDS : 1;
}

/**
 * While playing, ← / "Bước trước" within this many seconds of playback after a chapter start goes on to the previous
 * chapter (as a media player's "previous track"): one frame after a ← the time is already past the start it landed
 * on, so without it every later ← would land on that same start again.
 */
export const STEP_BACK_GRACE_S = 2;

const duration = (s: BimUiState) => s.model?.duration ?? 0;

function seek(s: BimUiState, t: number): BimUiState {
  const next = clampT(t, duration(s));
  return next === s.t && !s.intro ? s : { ...s, t: next, intro: false };
}

function filterIds(ids: ReadonlySet<string>, model: BimModel): ReadonlySet<string> {
  let changed = false;
  const out = new Set<string>();
  for (const id of ids) {
    if (model.byId[id]) out.add(id);
    else changed = true;
  }
  return changed ? out : ids;
}

/**
 * The selected element can only be seen through the concrete: a strut, tie, node or force before the load (the scene
 * draws it as a ghost), or a bar once the cap is poured.
 */
export function selectionNeedsXray(s: Pick<BimUiState, 'model' | 'selectedId' | 't'>): boolean {
  const el = s.selectedId && s.model ? s.model.byId[s.selectedId] : undefined;
  if (!el || !s.model) return false;
  if (STM_CATEGORIES.has(el.category)) return elementPhase(s.model, el, s.t) === 'planned';
  if (REBAR_CATEGORIES.has(el.category)) {
    const cap = s.model.byId.cap;
    return !!cap && elementState(s.model, cap, s.t).present;
  }
  return false;
}

/** Switches the transparent concrete on for such a selection (shaded only), and back once it is no longer needed. */
function applyXray(s: BimUiState): BimUiState {
  if (selectionNeedsXray(s)) return s.style === 'shaded' ? { ...s, style: 'xray', restoreStyle: 'shaded' } : s;
  return s.restoreStyle ? { ...s, style: s.restoreStyle, restoreStyle: null } : s;
}

/** A new source model: keep what still applies (clamped t, existing selection), frame it, re-cut it. */
function onModel(s: BimUiState, model: BimModel | null): BimUiState {
  if (model === s.model) return s;
  if (!model) return applyXray({ ...s, model: null, playing: false, selectedId: null, hoveredId: null, focus: null });
  const first = !s.model;
  // Still on the opening view (finished cap): open the new model on its own finished cap too, so the ready card
  // ("the cap is built") stays true after a source switch.
  const opening = first || s.intro;
  const isolateIds = s.isolateIds ? filterIds(s.isolateIds, model) : null;
  const cut = s.cut.kind === 'none' ? NO_CUT : { kind: s.cut.kind, pos: defaultCutPos(model, s.cut.kind) };
  return applyXray({
    ...s,
    model,
    t: opening ? introTime(model) : clampT(s.t, model.duration),
    intro: opening,
    playing: first ? false : s.playing && s.t < model.duration,
    selectedId: s.selectedId && isSelectable(model.byId[s.selectedId]) ? s.selectedId : null,
    hoveredId: null,
    hiddenIds: filterIds(s.hiddenIds, model),
    isolateIds: isolateIds && isolateIds.size > 0 ? isolateIds : null,
    cut,
    sectionBox: cutBox(model, cut),
    view: { name: s.view.name, nonce: s.view.nonce + 1 },
    focus: null,
  });
}

export function reduce(s: BimUiState, a: BimAction): BimUiState {
  switch (a.type) {
    case 'model':
      return onModel(s, a.model);

    // ── time ──
    case 'tick': {
      if (!s.playing || !s.model) return s;
      const dt = Math.min(Math.max(Number.isFinite(a.dt) ? a.dt : 0, 0), MAX_DT);
      const t = Math.min(s.t + s.speed * daysPerSecond(s.model) * dt, s.model.duration);
      return { ...s, t, playing: t < s.model.duration, intro: false };
    }
    case 'togglePlay': {
      if (!s.model) return s;
      if (s.playing) return { ...s, playing: false };
      const restart = s.intro || s.t >= s.model.duration - 1e-9;
      const t = restart ? 0 : s.t;
      // From day 0 the camera follows the schedule again (BimViewport): the views show 3D, not the last view.
      const view = t <= 1e-9 && s.view.name !== 'iso' ? { name: 'iso' as const, nonce: s.view.nonce + 1 } : s.view;
      return { ...s, playing: true, intro: false, t, view };
    }
    case 'pause':
      return s.playing ? { ...s, playing: false } : s;
    case 'seek':
      return seek(s, a.t);
    case 'step': {
      if (!s.model) return s;
      // chapter beats, not bare starts: a step lands where the chapter shows itself (chapters.ts chapterBeat)
      const beats = chapterBeats(s.model);
      const end = s.model.duration;
      let target = stepBeat(beats, end, s.t, a.dir);
      if (a.dir < 0 && s.playing && target > 0 && s.t - target < STEP_BACK_GRACE_S * s.speed * daysPerSecond(s.model)) target = stepBeat(beats, end, target, -1);
      return seek(s, target);
    }
    case 'home':
      return seek(s, s.model ? (chapterBeats(s.model)[0] ?? 0) : 0);
    case 'end':
      return seek({ ...s, playing: false }, duration(s));
    case 'watchLoad': {
      if (!s.model) return s;
      const load = activityById(s.model, 'load');
      return { ...s, t: clampT(load ? load.start : introTime(s.model), s.model.duration), playing: true, intro: false };
    }
    case 'dismissIntro':
      return s.intro ? { ...s, intro: false } : s;
    case 'speed':
      return a.speed === s.speed ? s : { ...s, speed: a.speed };

    // ── display ──
    case 'style':
      return a.style === s.style && !s.restoreStyle ? s : { ...s, style: a.style, restoreStyle: null };
    case 'toggleStyle':
      return { ...s, style: s.style === a.style ? 'shaded' : a.style, restoreStyle: null };
    case 'view':
      return { ...s, view: { name: a.name, nonce: s.view.nonce + 1 } };
    case 'visibility':
      return s.visibility[a.category] === a.visible ? s : { ...s, visibility: { ...s.visibility, [a.category]: a.visible } };
    case 'allVisible': {
      const v = { ...s.visibility };
      for (const k of Object.keys(v) as BimCategory[]) v[k] = a.visible;
      return { ...s, visibility: v };
    }
    case 'layer': {
      const on = !layerOn(s.visibility, a.layer);
      const v = { ...s.visibility };
      for (const c of LAYER_CATEGORIES[a.layer]) v[c] = on;
      return { ...s, visibility: v };
    }

    // ── selection ──
    case 'select': {
      const id = a.id && s.model && isSelectable(s.model.byId[a.id]) ? a.id : null;
      const focus = a.focus && id ? { id, nonce: (s.focus?.nonce ?? 0) + 1 } : s.focus;
      return id === s.selectedId && focus === s.focus ? s : applyXray({ ...s, selectedId: id, focus });
    }
    case 'hover': {
      const id = a.id && s.model?.byId[a.id] ? a.id : null;
      return id === s.hoveredId ? s : { ...s, hoveredId: id };
    }
    case 'previewChapter': {
      const id = a.id && s.model ? chapterPreviewId(s.model, a.id, s.t, s.style === 'xray') : null;
      return id === s.hoveredId ? s : { ...s, hoveredId: id };
    }
    case 'focusSelection':
      return s.selectedId ? { ...s, focus: { id: s.selectedId, nonce: (s.focus?.nonce ?? 0) + 1 } } : s;
    case 'hideSelection': {
      if (!s.selectedId) return s;
      const hidden = new Set(s.hiddenIds);
      hidden.add(s.selectedId);
      return applyXray({ ...s, hiddenIds: hidden, selectedId: null, hoveredId: s.hoveredId === s.selectedId ? null : s.hoveredId });
    }
    case 'isolateSelection': {
      if (!s.selectedId || !s.model) return s;
      const ids = new Set([s.selectedId]);
      const isolated: BimUiState = { ...s, isolateIds: ids };
      // Nothing of it on site yet (a truss element before the load, the cap before the pour): show it complete
      // instead of an empty viewport.
      const reveal = quickGroupRevealTime(s.model, ids, s.t);
      return reveal == null ? isolated : { ...isolated, t: reveal, intro: false, playing: false };
    }
    case 'resetVisibility':
      return s.hiddenIds.size === 0 && !s.isolateIds ? s : { ...s, hiddenIds: EMPTY_SET, isolateIds: null };
    case 'escape':
      if (s.selectedId) return applyXray({ ...s, selectedId: null });
      if (s.isolateIds) return { ...s, isolateIds: null };
      if (s.cutOpen) return reduce(s, { type: 'cutPanel', open: false });
      if (s.scheduleOpen) return { ...s, scheduleOpen: false };
      return s;

    // ── the cap cut ──
    case 'cutPanel': {
      if (!s.model) return s;
      const open = a.open ?? !s.cutOpen;
      if (open === s.cutOpen) return s;
      if (!open) return { ...s, cutOpen: false, cut: NO_CUT, sectionBox: cutBox(s.model, NO_CUT) };
      const cut: Cut = s.cut.kind === 'none' ? { kind: 'A', pos: defaultCutPos(s.model, 'A') } : s.cut;
      return { ...s, cutOpen: true, cut, sectionBox: cutBox(s.model, cut) };
    }
    case 'cut': {
      if (!s.model) return s;
      const cut: Cut =
        a.kind === 'none' ? NO_CUT : { kind: a.kind, pos: Number.isFinite(a.pos) ? (a.pos as number) : a.kind === s.cut.kind ? s.cut.pos : defaultCutPos(s.model, a.kind) };
      if (cut.kind === s.cut.kind && cut.pos === s.cut.pos) return s;
      return { ...s, cut, sectionBox: cutBox(s.model, cut) };
    }

    // ── panels ──
    case 'panel': {
      // No model: the rail is not shown (BimPage), so its toggle does nothing.
      if (!s.model) return s;
      const open = a.open ?? !s.panels[a.panel];
      if (open === s.panels[a.panel] && open === s.panelsPref[a.panel]) return s;
      return { ...s, panels: { ...s.panels, [a.panel]: open }, panelsPref: { ...s.panelsPref, [a.panel]: open } };
    }
    case 'schedule': {
      if (!s.model) return s;
      const open = a.open ?? !s.scheduleOpen;
      return open === s.scheduleOpen ? s : { ...s, scheduleOpen: open };
    }
    case 'restore':
      return restorePlace(s, a.place);
  }
  return s;
}
