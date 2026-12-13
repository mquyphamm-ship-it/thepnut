import { describe, expect, it } from 'vitest';
import { quickX, quickY } from '../../components/drawings/geom';
import { defaultSectionBox } from '../time';
import { BEAT_FRACTION, BEAT_MAX_DAYS, chapterBeats, chapterSpans } from './chapters';
import { fixtureModel } from './fixture';
import { introTime, loadEndTime, sectionLimits } from './logic';
import {
  cutBox,
  daysPerSecond,
  DEFAULT_PREFS,
  defaultCutPos,
  effectivePanels,
  initialState,
  LAYER_CATEGORIES,
  layerOn,
  loadPrefs,
  MAX_DT,
  nextSpeed,
  NO_CUT,
  placeOf,
  PLAY_SECONDS,
  PREFS_KEY,
  prefsOf,
  RAIL_INLINE_PX,
  reduce,
  sanitizePrefs,
  savePrefs,
  selectionNeedsXray,
  STEP_BACK_GRACE_S,
  VIEW_ORDER,
  type BimAction,
  type BimPlace,
  type BimUiState,
} from './state';

const model = fixtureModel();
const act = (id: string) => model.activities.find((a) => a.id === id)!;
const start = (id: string) => act(id).start;
const spans = chapterSpans(model);
const chapterStart = (id: string) => spans.find((s) => s.id === id)!.start;
const beats = chapterBeats(model);
/** Where a step lands in a chapter: its first beat (a little into the activity that builds it). */
const beat = (id: string) => beats[spans.findIndex((s) => s.id === id)];
const run = (s: BimUiState, ...actions: BimAction[]) => actions.reduce(reduce, s);
const WIDE = 1600;
const init = (prefs = DEFAULT_PREFS, width = WIDE) => initialState(prefs, model, width);

describe('initial state', () => {
  it('opens on the finished cap and column (the start of the load chapter), paused, ready', () => {
    const s = init();
    expect(s.model).toBe(model);
    expect(s.t).toBeCloseTo(introTime(model), 9);
    expect(s.t).toBeCloseTo(start('load'), 9);
    expect(s.playing).toBe(false);
    expect(s.intro).toBe(true);
    expect(s.sectionBox).toEqual({ ...defaultSectionBox(model), enabled: false });
    expect(s.cut).toEqual(NO_CUT);
    expect(s.cutOpen).toBe(false);
    expect(s.scheduleOpen).toBe(false);
    expect(s.selectedId).toBeNull();
    expect(s.view.name).toBe('iso');
  });

  it('takes the preferences', () => {
    const s = init({ style: 'xray', panels: { rail: false }, speed: 4 });
    expect(s.style).toBe('xray');
    expect(s.speed).toBe(4);
    expect(s.panels).toEqual({ rail: false });
    expect(prefsOf(s)).toEqual({ style: 'xray', panels: { rail: false }, speed: 4 });
  });

  it('views in the toolbar order: 3D, front, side, top, site (keys 1–5)', () => {
    expect(VIEW_ORDER).toEqual(['iso', 'front', 'side', 'top', 'site']);
  });
});

describe('playback', () => {
  it('Play from the ready card restarts at day 0', () => {
    const s = run(init(), { type: 'togglePlay' });
    expect(s.playing).toBe(true);
    expect(s.t).toBe(0);
    expect(s.intro).toBe(false);
  });

  it('closing the ready card keeps the day; Play then continues from it', () => {
    const s = run(init(), { type: 'dismissIntro' }, { type: 'togglePlay' });
    expect(s.t).toBeCloseTo(introTime(model), 9);
    expect(s.playing).toBe(true);
  });

  it('"Xem truyền lực" goes to the start of the load chapter and plays', () => {
    const s = run(init(), { type: 'seek', t: 1 }, { type: 'watchLoad' });
    expect(s.t).toBe(start('load'));
    expect(s.playing).toBe(true);
    expect(s.intro).toBe(false);
    expect(reduce(initialState(DEFAULT_PREFS, null, WIDE), { type: 'watchLoad' }).playing).toBe(false);
  });

  it('ticks advance t by speed × (duration / PLAY_SECONDS) × dt, with a clamped frame step', () => {
    const rate = daysPerSecond(model);
    expect(rate).toBeCloseTo(model.duration / PLAY_SECONDS, 12);
    let s = run(init(), { type: 'togglePlay' }, { type: 'speed', speed: 2 });
    s = reduce(s, { type: 'tick', dt: 0.1 });
    expect(s.t).toBeCloseTo(2 * rate * 0.1, 9);
    s = reduce(s, { type: 'tick', dt: 10 }); // background tab
    expect(s.t).toBeCloseTo(2 * rate * (0.1 + MAX_DT), 9);
    s = reduce(s, { type: 'tick', dt: Number.NaN });
    expect(s.t).toBeCloseTo(2 * rate * (0.1 + MAX_DT), 9);
  });

  it('the speed button cycles 0.5× → 1× → 2× → 4×', () => {
    expect([0.5, 1, 2, 4].map((v) => nextSpeed(v as 0.5 | 1 | 2 | 4))).toEqual([1, 2, 4, 0.5]);
  });

  it('plays the whole schedule in PLAY_SECONDS at 1×', () => {
    let s = run(init(), { type: 'togglePlay' });
    expect(s.speed).toBe(1);
    const frames = Math.round(PLAY_SECONDS / 0.2);
    for (let i = 0; i < frames - 1; i++) s = reduce(s, { type: 'tick', dt: 0.2 });
    expect(s.playing).toBe(true);
    s = reduce(s, { type: 'tick', dt: 0.2 });
    expect(s.t).toBeCloseTo(model.duration, 9);
    expect(daysPerSecond(null)).toBe(1);
  });

  it('stops at the end, and Play at the end restarts from 0', () => {
    let s = run(init(), { type: 'togglePlay' }, { type: 'seek', t: model.duration - 0.01 });
    s = reduce(s, { type: 'tick', dt: 0.2 });
    expect(s.t).toBe(model.duration);
    expect(s.playing).toBe(false);
    s = reduce(s, { type: 'togglePlay' });
    expect(s.playing).toBe(true);
    expect(s.t).toBe(0);
  });

  it('pause keeps t, Play resumes from it; ticks do nothing while paused', () => {
    let s = run(init(), { type: 'togglePlay' }, { type: 'tick', dt: 0.2 }, { type: 'togglePlay' });
    expect(s.playing).toBe(false);
    const t = s.t;
    expect(reduce(s, { type: 'tick', dt: 0.1 })).toBe(s);
    s = reduce(s, { type: 'togglePlay' });
    expect(s.t).toBe(t);
  });

  it('⟨ ⟩ and ←/→ step between chapter beats (where each chapter shows itself); Home / End; clamped seeks', () => {
    // a beat: 15 % into the activity that builds the chapter's subject, at most 0.3 day, inside the chapter
    const pit = act('excavation');
    expect(beat('pit')).toBeCloseTo(pit.start + Math.min(BEAT_FRACTION * pit.duration, BEAT_MAX_DAYS), 12);
    expect(beat('piles')).toBeGreaterThan(start('piling')); // day 0 has no pile yet: Home lands on the first one
    const load = act('load');
    expect(beat('load')).toBeCloseTo(load.start + Math.min(BEAT_FRACTION * load.duration, BEAT_MAX_DAYS), 12);
    spans.forEach((sp, i) => {
      expect(beats[i]).toBeGreaterThan(sp.start);
      expect(beats[i]).toBeLessThan(sp.end);
    });
    let s = run(init(), { type: 'seek', t: 0 });
    expect(s.intro).toBe(false);
    s = reduce(s, { type: 'step', dir: 1 });
    expect(s.t).toBe(beat('piles'));
    s = reduce(s, { type: 'step', dir: 1 });
    expect(s.t).toBe(beat('pit'));
    s = reduce(s, { type: 'step', dir: 1 });
    expect(s.t).toBe(beat('bottom'));
    s = reduce(s, { type: 'step', dir: -1 });
    expect(s.t).toBe(beat('pit'));
    // from a chapter's bare start (before its beat), → goes to that chapter's beat
    s = run(s, { type: 'seek', t: chapterStart('burst') }, { type: 'step', dir: 1 });
    expect(s.t).toBe(beat('burst'));
    s = run(s, { type: 'seek', t: beat('load') }, { type: 'step', dir: 1 });
    expect(s.t).toBe(model.duration);
    s = reduce(s, { type: 'end' });
    expect(s.t).toBe(model.duration);
    s = reduce(s, { type: 'home' });
    expect(s.t).toBe(beat('piles'));
    expect(reduce(run(s, { type: 'step', dir: -1 }), { type: 'step', dir: -1 }).t).toBe(0);
    expect(reduce(s, { type: 'seek', t: -5 }).t).toBe(0);
    expect(reduce(s, { type: 'seek', t: 1e9 }).t).toBe(model.duration);
    expect(reduce(s, { type: 'seek', t: Number.NaN }).t).toBe(0);
  });

  it('← while playing goes on to the previous chapter once the current beat is just behind (no loop on one beat)', () => {
    let s = run(init(), { type: 'seek', t: beat('bottom') }, { type: 'togglePlay' }, { type: 'tick', dt: 0.1 });
    expect(s.playing).toBe(true);
    expect(s.t).toBeGreaterThan(beat('bottom'));
    s = reduce(s, { type: 'step', dir: -1 });
    expect(s.t).toBe(beat('pit'));
    expect(s.playing).toBe(true);
    s = run(s, { type: 'tick', dt: 0.1 }, { type: 'step', dir: -1 });
    expect(s.t).toBe(beat('piles'));
    s = run(s, { type: 'tick', dt: 0.1 }, { type: 'step', dir: -1 });
    expect(s.t).toBe(0);
    // well past a beat (more than STEP_BACK_GRACE_S of playback): ← goes back to the current chapter's beat
    const far = beat('concrete') + (STEP_BACK_GRACE_S + 0.5) * daysPerSecond(model);
    expect(far).toBeLessThan(chapterStart('load'));
    s = run(init(), { type: 'seek', t: far }, { type: 'togglePlay' });
    expect(reduce(s, { type: 'step', dir: -1 }).t).toBe(beat('concrete'));
    // paused: ← always goes to the current chapter's beat first
    s = run(init(), { type: 'seek', t: beat('pit') + 0.01 });
    expect(reduce(s, { type: 'step', dir: -1 }).t).toBe(beat('pit'));
  });

  it('Play from day 0 hands the view back to 3D (the camera follows the schedule); Play mid-way keeps the view', () => {
    let s = run(init(), { type: 'view', name: 'front' });
    const nonce = s.view.nonce;
    s = reduce(s, { type: 'togglePlay' }); // from the ready card: restarts at day 0
    expect(s.t).toBe(0);
    expect(s.view).toEqual({ name: 'iso', nonce: nonce + 1 });
    s = run(s, { type: 'pause' }, { type: 'seek', t: start('pour') }, { type: 'view', name: 'side' }, { type: 'togglePlay' });
    expect(s.view.name).toBe('side');
    const iso = run(init(), { type: 'home' });
    expect(reduce(iso, { type: 'togglePlay' }).view).toBe(iso.view);
  });
});

describe('layers (X, B, R and the site toggle)', () => {
  it('B switches the strut-and-tie model, R the bars, the site toggle the site, pit and machines', () => {
    expect(LAYER_CATEGORIES).toEqual({ stm: ['strut', 'tie', 'node', 'force'], rebar: ['bottomX', 'bottomY', 'burstX', 'burstY'], site: ['site', 'excavation', 'machine'] });
    let s = init();
    expect(layerOn(s.visibility, 'stm')).toBe(true);
    s = reduce(s, { type: 'layer', layer: 'stm' });
    for (const c of LAYER_CATEGORIES.stm) expect(s.visibility[c]).toBe(false);
    expect(s.visibility.cap).toBe(true);
    s = reduce(s, { type: 'layer', layer: 'stm' });
    expect(layerOn(s.visibility, 'stm')).toBe(true);
    // one category off: the toggle turns the whole layer on again
    s = run(s, { type: 'visibility', category: 'bottomY', visible: false });
    expect(layerOn(s.visibility, 'rebar')).toBe(false);
    s = reduce(s, { type: 'layer', layer: 'rebar' });
    for (const c of LAYER_CATEGORIES.rebar) expect(s.visibility[c]).toBe(true);
    s = reduce(s, { type: 'layer', layer: 'site' });
    expect([s.visibility.site, s.visibility.excavation, s.visibility.machine]).toEqual([false, false, false]);
  });

  it('X toggles the transparent concrete and back to shaded', () => {
    let s = reduce(init(), { type: 'toggleStyle', style: 'xray' });
    expect(s.style).toBe('xray');
    s = reduce(s, { type: 'toggleStyle', style: 'xray' });
    expect(s.style).toBe('shaded');
  });

  it('view commands bump the nonce even for the same view', () => {
    const s1 = reduce(init(), { type: 'view', name: 'top' });
    const s2 = reduce(s1, { type: 'view', name: 'top' });
    expect(s1.view.name).toBe('top');
    expect(s2.view.nonce).toBe(s1.view.nonce + 1);
  });
});

describe('selection', () => {
  it('selects selectable elements only; focus bumps a nonce', () => {
    let s = init();
    expect(reduce(s, { type: 'select', id: 'site' }).selectedId).toBeNull();
    expect(reduce(s, { type: 'select', id: 'nope' }).selectedId).toBeNull();
    s = reduce(s, { type: 'select', id: 'cap', focus: true });
    expect(s.selectedId).toBe('cap');
    expect(s.focus).toEqual({ id: 'cap', nonce: 1 });
    s = reduce(s, { type: 'focusSelection' });
    expect(s.focus).toEqual({ id: 'cap', nonce: 2 });
    s = reduce(s, { type: 'select', id: 'lean' });
    expect(s.selectedId).toBe('lean');
    expect(s.focus?.id).toBe('cap'); // no fly-to without focus
  });

  it('hover accepts existing ids only', () => {
    const s = init();
    expect(reduce(s, { type: 'hover', id: 'cap' }).hoveredId).toBe('cap');
    expect(reduce(s, { type: 'hover', id: 'zzz' }).hoveredId).toBeNull();
  });

  it('a strut selected before the load turns the concrete transparent; deselecting restores the style', () => {
    let s = init();
    expect(s.style).toBe('shaded');
    s = reduce(s, { type: 'select', id: 'strut:P1' });
    expect(selectionNeedsXray(s)).toBe(true);
    expect(s.style).toBe('xray');
    expect(s.restoreStyle).toBe('shaded');
    // the forced style is not saved as the user's preference
    expect(prefsOf(s).style).toBe('shaded');
    s = reduce(s, { type: 'escape' });
    expect(s.selectedId).toBeNull();
    expect(s.style).toBe('shaded');
    expect(s.restoreStyle).toBeNull();
    // after the load the strut is drawn: no forced style
    const after = run(init(), { type: 'seek', t: model.duration }, { type: 'select', id: 'strut:P1' });
    expect(after.style).toBe('shaded');
  });

  it('a bar selected inside the poured cap turns the concrete transparent too; before the pour it does not', () => {
    const inCap = run(init(), { type: 'select', id: 'bottomX:R1' });
    expect(inCap.style).toBe('xray');
    const beforePour = run(init(), { type: 'seek', t: start('burst') }, { type: 'select', id: 'bottomX:R1' });
    expect(beforePour.style).toBe('shaded');
    // the user's own transparent concrete stays after deselecting
    const own = run(init({ ...DEFAULT_PREFS, style: 'xray' }), { type: 'select', id: 'strut:P1' }, { type: 'select', id: null });
    expect(own.style).toBe('xray');
  });

  it('H hides the selection, I shows only it, "Hiện lại tất cả" resets', () => {
    let s = run(init(), { type: 'seek', t: model.duration }, { type: 'select', id: 'cap' }, { type: 'hideSelection' });
    expect([...s.hiddenIds]).toEqual(['cap']);
    expect(s.selectedId).toBeNull();
    s = run(s, { type: 'select', id: 'lean' }, { type: 'isolateSelection' });
    expect([...(s.isolateIds ?? [])]).toEqual(['lean']);
    s = reduce(s, { type: 'resetVisibility' });
    expect(s.hiddenIds.size).toBe(0);
    expect(s.isolateIds).toBeNull();
    expect(reduce(s, { type: 'resetVisibility' })).toBe(s);
    expect(s.selectedId).toBe('lean'); // I keeps the selection
    s = reduce(s, { type: 'select', id: null });
    expect(reduce(s, { type: 'hideSelection' })).toBe(s); // nothing selected
    expect(reduce(s, { type: 'isolateSelection' })).toBe(s);
  });

  it('"Chỉ xem cấu kiện này" on an element not built yet moves to the day it is complete (never an empty view)', () => {
    const s = run(init(), { type: 'select', id: 'strut:P1' }, { type: 'isolateSelection' });
    expect([...(s.isolateIds ?? [])]).toEqual(['strut:P1']);
    expect(s.t).toBeGreaterThan(start('load'));
    expect(s.t).toBeLessThanOrEqual(loadEndTime(model));
    expect(s.playing).toBe(false);
    // already there: the day stays
    const pile = run(init(), { type: 'select', id: 'pile:P1' }, { type: 'isolateSelection' });
    expect(pile.t).toBe(init().t);
  });

  it('Esc clears the selection, then the isolation, then closes the cut panel, then the schedule', () => {
    let s = run(init(), { type: 'schedule' }, { type: 'cutPanel' }, { type: 'select', id: 'cap' }, { type: 'isolateSelection' });
    s = reduce(s, { type: 'escape' });
    expect(s.selectedId).toBeNull();
    expect(s.isolateIds).not.toBeNull();
    s = reduce(s, { type: 'escape' });
    expect(s.isolateIds).toBeNull();
    expect(s.cutOpen).toBe(true);
    s = reduce(s, { type: 'escape' });
    expect(s.cutOpen).toBe(false);
    expect(s.sectionBox.enabled).toBe(false);
    expect(s.scheduleOpen).toBe(true);
    s = reduce(s, { type: 'escape' });
    expect(s.scheduleOpen).toBe(false);
    expect(reduce(s, { type: 'escape' })).toBe(s);
  });
});

describe('the cap cut (S)', () => {
  it('opens on A–A at the cap middle, keeps y ≥ the cut, and closes without a cut', () => {
    let s = reduce(init(), { type: 'cutPanel' });
    expect(s.cutOpen).toBe(true);
    expect(s.cut).toEqual({ kind: 'A', pos: quickY(model.result).mid });
    const lim = sectionLimits(model, defaultSectionBox(model));
    expect(s.sectionBox.enabled).toBe(true);
    expect(s.sectionBox.y).toEqual([Math.min(Math.max(s.cut.pos, lim.y[0]), lim.y[1] - 50), lim.y[1]]);
    expect(s.sectionBox.x).toEqual(lim.x);
    expect(s.sectionBox.z).toEqual(lim.z);
    s = reduce(s, { type: 'cutPanel' });
    expect(s.cutOpen).toBe(false);
    expect(s.cut).toEqual(NO_CUT);
    expect(s.sectionBox.enabled).toBe(false);
  });

  it('B–B at the analysis quick positions keeps x ≥ the cut; "Không cắt" switches the box off', () => {
    let s = run(init(), { type: 'cutPanel' }, { type: 'cut', kind: 'B' });
    expect(s.cut).toEqual({ kind: 'B', pos: defaultCutPos(model, 'B') });
    expect(defaultCutPos(model, 'B')).toBe(quickX(model.result).piles[0]);
    const lim = sectionLimits(model, defaultSectionBox(model));
    s = reduce(s, { type: 'cut', kind: 'B', pos: quickX(model.result).col });
    expect(s.sectionBox.x).toEqual([quickX(model.result).col, lim.x[1]]);
    expect(s.sectionBox.y).toEqual(lim.y);
    expect(reduce(s, { type: 'cut', kind: 'B', pos: quickX(model.result).col })).toBe(s);
    s = reduce(s, { type: 'cut', kind: 'none' });
    expect(s.cut).toEqual(NO_CUT);
    expect(s.sectionBox.enabled).toBe(false);
    expect(s.cutOpen).toBe(true);
    expect(cutBox(model, NO_CUT).enabled).toBe(false);
  });

  it('a cut never leaves less than 50 mm of the structure', () => {
    const lim = sectionLimits(model, defaultSectionBox(model));
    const box = cutBox(model, { kind: 'A', pos: 1e6 });
    expect(box.y[1] - box.y[0]).toBeGreaterThanOrEqual(50);
    expect(box.y[1]).toBe(lim.y[1]);
  });
});

describe('model changes', () => {
  it('clamps t, keeps a live selection and drops a missing one, re-cuts at the new cap', () => {
    let s = run(init(), { type: 'seek', t: model.duration }, { type: 'select', id: 'cap' }, { type: 'cutPanel' });
    const shorter = fixtureModel();
    shorter.duration = 5;
    s = reduce(s, { type: 'model', model: shorter });
    expect(s.t).toBe(5);
    expect(s.selectedId).toBe('cap');
    expect(s.intro).toBe(false);
    expect(s.sectionBox.enabled).toBe(true);
    expect(s.cut.kind).toBe('A');

    const fewer = fixtureModel();
    fewer.elements = fewer.elements.filter((e) => e.id !== 'cap');
    delete fewer.byId.cap;
    s = reduce(s, { type: 'model', model: fewer });
    expect(s.selectedId).toBeNull();
  });

  it('filters hidden and isolated ids of the new model', () => {
    let s = run(init(), { type: 'select', id: 'lean' }, { type: 'hideSelection' }, { type: 'select', id: 'pile:P2' }, { type: 'isolateSelection' });
    const next = fixtureModel();
    next.elements = next.elements.filter((e) => e.id !== 'pile:P2' && e.id !== 'lean');
    next.byId = Object.fromEntries(next.elements.map((e) => [e.id, e]));
    s = reduce(s, { type: 'model', model: next });
    expect(s.isolateIds).toBeNull();
    expect(s.hiddenIds.size).toBe(0);
  });

  it('a missing model pauses and clears the selection; the same model is a no-op', () => {
    let s = run(init(), { type: 'togglePlay' }, { type: 'select', id: 'cap' });
    expect(reduce(s, { type: 'model', model })).toBe(s);
    s = reduce(s, { type: 'model', model: null });
    expect(s.model).toBeNull();
    expect(s.playing).toBe(false);
    expect(s.selectedId).toBeNull();
    expect(reduce(s, { type: 'togglePlay' })).toBe(s);
  });

  it('a source switch on the opening view opens the new model on its own finished cap', () => {
    const longer = fixtureModel();
    const shift = 5;
    longer.activities = longer.activities.map((a, i) => (i === 0 ? { ...a, duration: a.duration + shift } : { ...a, start: a.start + shift }));
    longer.duration = model.duration + shift;
    const s = reduce(init(), { type: 'model', model: longer });
    expect(s.intro).toBe(true);
    expect(s.t).toBeCloseTo(introTime(longer), 9);
    const moved = reduce(run(init(), { type: 'seek', t: 2 }), { type: 'model', model: longer });
    expect(moved.intro).toBe(false);
    expect(moved.t).toBe(2);
  });

  it('the first model after none opens on the ready card', () => {
    const s = reduce(initialState(DEFAULT_PREFS, null, WIDE), { type: 'model', model });
    expect(s.t).toBeCloseTo(introTime(model), 9);
    expect(s.intro).toBe(true);
  });
});

describe('rail and schedule', () => {
  it('toggles the rail and the schedule drawer', () => {
    let s = init();
    expect(s.panels.rail).toBe(true);
    s = reduce(s, { type: 'panel', panel: 'rail' });
    expect(s.panels.rail).toBe(false);
    expect(s.panelsPref.rail).toBe(false);
    s = reduce(s, { type: 'panel', panel: 'rail', open: true });
    expect(s.panels.rail).toBe(true);
    s = reduce(s, { type: 'schedule' });
    expect(s.scheduleOpen).toBe(true);
    s = reduce(s, { type: 'schedule', open: false });
    expect(s.scheduleOpen).toBe(false);
  });

  it('without a model the toggles do nothing (nothing is shown)', () => {
    const s = initialState(DEFAULT_PREFS, null, WIDE);
    expect(reduce(s, { type: 'panel', panel: 'rail' })).toBe(s);
    expect(reduce(s, { type: 'schedule' })).toBe(s);
    expect(reduce(s, { type: 'cutPanel' })).toBe(s);
  });

  it('a narrow window starts the rail closed without saving it closed', () => {
    expect(RAIL_INLINE_PX).toBe(821);
    expect(effectivePanels({ rail: true }, 821)).toEqual({ rail: true });
    expect(effectivePanels({ rail: true }, 820)).toEqual({ rail: false });
    expect(effectivePanels({ rail: false }, 1600)).toEqual({ rail: false });
    const narrow = init(DEFAULT_PREFS, 800);
    expect(narrow.panels.rail).toBe(false);
    expect(prefsOf(narrow).panels.rail).toBe(true);
    // opening it there (over the view) is the user's choice and is saved
    expect(prefsOf(reduce(narrow, { type: 'panel', panel: 'rail' })).panels.rail).toBe(true);
  });
});

describe('preferences', () => {
  const memory = (init?: string, failWrite = false) => {
    const store = new Map<string, string>();
    if (init !== undefined) store.set(PREFS_KEY, init);
    return {
      store,
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (failWrite) throw new Error('quota');
        store.set(k, v);
      },
    };
  };

  it('sanitises anything read back (the wireframe style left the page; the former left panel became the rail)', () => {
    expect(sanitizePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(sanitizePrefs({ style: 'neon', speed: 3, panels: { rail: false } })).toEqual({ ...DEFAULT_PREFS, panels: { rail: false } });
    expect(sanitizePrefs({ style: 'wire', speed: 0.5, showTags: false, panels: { browser: false, properties: true } })).toEqual({ style: 'shaded', speed: 0.5, panels: { rail: false } });
    expect(sanitizePrefs({ style: 'xray', speed: 2, panels: {} })).toEqual({ style: 'xray', speed: 2, panels: { rail: true } });
  });

  it('loads, round-trips and survives broken storage', () => {
    const st = memory();
    expect(loadPrefs(st)).toEqual(DEFAULT_PREFS);
    const p = { ...DEFAULT_PREFS, style: 'xray' as const, speed: 2 as const };
    savePrefs(p, st);
    expect(loadPrefs(st)).toEqual(p);
    expect(loadPrefs(memory('{not json'))).toEqual(DEFAULT_PREFS);
    expect(() => savePrefs(p, memory(undefined, true))).not.toThrow();
    expect(
      loadPrefs({
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {},
      }),
    ).toEqual(DEFAULT_PREFS);
    expect(loadPrefs(null)).toEqual(DEFAULT_PREFS);
  });
});

describe('back from a deep link (restore) and chapter previews', () => {
  it('a saved place comes back as it was, paused', () => {
    const before = run(
      init(),
      { type: 'seek', t: beat('bottom') + 0.1 },
      { type: 'select', id: 'pile:P2' },
      { type: 'view', name: 'top' },
      { type: 'hideSelection' },
      { type: 'select', id: 'pile:P1' },
      { type: 'layer', layer: 'stm' },
      { type: 'cutPanel', open: true },
      { type: 'cut', kind: 'B' },
      { type: 'schedule', open: true },
      { type: 'togglePlay' },
    );
    expect(before.playing).toBe(true);
    expect(before.cutOpen).toBe(true);
    const place = placeOf(before);
    const back = reduce(init(), { type: 'restore', place: JSON.parse(JSON.stringify(place)) as BimPlace });
    expect(back.t).toBe(before.t);
    expect(back.intro).toBe(false);
    expect(back.playing).toBe(false);
    expect(back.view.name).toBe('top');
    expect(back.selectedId).toBe('pile:P1');
    expect([...back.hiddenIds]).toEqual(['pile:P2']);
    expect(back.visibility).toEqual(before.visibility);
    expect(back.cut).toEqual(before.cut);
    expect(back.cutOpen).toBe(true);
    expect(back.sectionBox).toEqual(before.sectionBox);
    expect(back.scheduleOpen).toBe(true);
    expect(placeOf(back)).toEqual(place);
  });

  it('a place from another model or a broken store is clamped and filtered, never thrown', () => {
    const s = init();
    const bad = {
      t: model.duration + 50,
      intro: true,
      view: 'nowhere',
      style: 'neon',
      restoreStyle: 7,
      selectedId: 'pile:P9',
      visibility: { cap: false, nonsense: false },
      hiddenIds: ['pile:P9', 'cap', 3],
      isolateIds: ['ghost'],
      cut: { kind: 'Z', pos: 'x' },
      cutOpen: 'yes',
      scheduleOpen: 1,
    } as unknown as BimPlace;
    const r = reduce(s, { type: 'restore', place: bad });
    expect(r.t).toBe(model.duration);
    expect(r.intro).toBe(false); // the ready card only comes back on its own day
    expect(r.view.name).toBe(s.view.name);
    expect(r.style).toBe(s.style);
    expect(r.selectedId).toBeNull();
    expect(r.visibility.cap).toBe(false);
    expect((r.visibility as Record<string, unknown>).nonsense).toBeUndefined();
    expect([...r.hiddenIds]).toEqual(['cap']);
    expect(r.isolateIds).toBeNull();
    expect(r.cut).toEqual(NO_CUT);
    expect(r.cutOpen).toBe(false);
    expect(r.scheduleOpen).toBe(false);
    // the ready card comes back with its day
    expect(reduce(s, { type: 'restore', place: { ...placeOf(s) } }).intro).toBe(true);
    // a restored bar inside the poured cap opens in transparent concrete, as a selection would
    const bar = reduce(s, { type: 'restore', place: { ...placeOf(s), selectedId: 'bottomX:R1' } });
    expect(bar.style).toBe('xray');
    expect(bar.restoreStyle).toBe('shaded');
  });

  it('a chapter row lights its lead element only where it can be seen', () => {
    // at the opening day the cap is poured: the bars and piles inside it are hidden in shaded concrete
    let s = init();
    expect(reduce(s, { type: 'previewChapter', id: 'bottom' }).hoveredId).toBeNull();
    expect(reduce(s, { type: 'previewChapter', id: 'burst' }).hoveredId).toBeNull();
    expect(reduce(s, { type: 'previewChapter', id: 'concrete' }).hoveredId).toBe('cap');
    // in transparent concrete they show
    s = reduce(s, { type: 'style', style: 'xray' });
    expect(reduce(s, { type: 'previewChapter', id: 'bottom' }).hoveredId).toBe('bottomX:R1');
    // before the cap the bars are bare; before they are placed nothing lights
    s = run(init(), { type: 'seek', t: start('bottom') + act('bottom').duration });
    expect(reduce(s, { type: 'previewChapter', id: 'bottom' }).hoveredId).toBe('bottomX:R1');
    expect(reduce(s, { type: 'previewChapter', id: 'concrete' }).hoveredId).toBeNull();
    // leaving the row clears it
    s = reduce(s, { type: 'previewChapter', id: 'bottom' });
    expect(reduce(s, { type: 'previewChapter', id: null }).hoveredId).toBeNull();
  });
});
