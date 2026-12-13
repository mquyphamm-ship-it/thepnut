/**
 * "Thi công & truyền lực" (route #/bim): the designed pile cap built in six steps, then carrying its load through the
 * strut-and-tie model, with the calculation's figures on screen at every step. The rail (steps, elements,
 * assumptions), the viewport toolbar (layers, views, the cap cut), the 3D view with its chapter and selection cards,
 * the timeline and the schedule & cost drawer.
 *
 * Every engineering value comes from the engine result and the model built from it (src/bim/model.ts); the page never
 * writes the user's design (presets are calculated locally). The schedule, machines and site are illustrative.
 *
 * Hotkeys: Space play/pause · ←/→ previous/next step · Home/End · 1–5 views · X transparent concrete · B strut-and-tie
 * · R reinforcement · S cut the cap · G schedule & cost · F zoom to · H hide · I show only this · Esc.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { buildBimModel } from '../bim/model';
import '../bim/ui/bim.css';
import { chapterIndexAt, chapterSpans, loadFraction, type AnalysisTab } from '../bim/ui/chapters';
import { ChapterCard, StrutLegend } from '../bim/ui/ChapterCard';
import { CutPanel } from '../bim/ui/CutPanel';
import { usePlayback, useStablePhases } from '../bim/ui/hooks';
import { rememberAnalysisTab } from '../bim/ui/links';
import { Rail } from '../bim/ui/Rail';
import { ScheduleDrawer } from '../bim/ui/ScheduleDrawer';
import { SelectionCard } from '../bim/ui/SelectionCard';
import { CURRENT_SOURCE, resultForSource, safeBuild, sourceOptions } from '../bim/ui/source';
import { clearSession, designPrint, matchingSession, readSession, saveSession } from '../bim/ui/session';
import { initialState, layerOn, loadPrefs, placeOf, prefsOf, reduce, savePrefs, VIEW_ORDER, type BimPrefs } from '../bim/ui/state';
import { S } from '../bim/ui/strings';
import { TimelineBar } from '../bim/ui/TimelineBar';
import { ViewportSkeleton } from '../bim/ui/ViewportSkeleton';
import { ViewportToolbar } from '../bim/ui/ViewportToolbar';
import { eventCombo, isTypingTarget, useHotkeys } from '../app/hotkeys';
import { useDesign, useRoute, useUi } from '../app/store';
import { ViewBoundary } from '../components/analysis/ViewBoundary';
import { useStrings } from '../i18n';
import { Button, Select } from '../ui';

const BimViewport = lazy(() => import('../bim/scene/BimViewport').then((m) => ({ default: m.BimViewport })));

/** Elements that take Space themselves (activation, sliders, radios…): the page shortcut stays out of their way. */
const SPACE_OWNERS = 'button, a[href], summary, select, input, textarea, [contenteditable], [role="button"], [role="slider"], [role="tab"], [role="radio"], [role="checkbox"], [role="switch"], [role="menuitem"], [role="option"]';

/**
 * Controls of the page that give the focus back after a pointer click: buttons (toolbar, rail rows, cards, timeline)
 * and the schedule rows. The scrubber (role slider) keeps it: it takes Space itself.
 */
const POINTER_RELEASE = '.bim button, .bim [role="button"]';

/** The first element of an event's path matching `selector` (works across shadow roots and SVG, unlike target.closest). */
const pathMatch = (e: Event, selector: string): Element | null => {
  for (const n of e.composedPath()) if (n instanceof Element && n.matches(selector)) return n;
  return null;
};

export default function BimPage() {
  const s = useStrings(S);
  const { result } = useDesign();
  const { go } = useRoute();
  const { lang } = useUi();

  // ── the presenter's place, kept while they visited the analysis page (same design only; src/bim/ui/session.ts) ──
  const [session] = useState(() => matchingSession(readSession(), (src) => designPrint(resultForSource(src, result).input)));

  // ── model source (the open design or a preset; never written back) ──
  const [source, setSource] = useState<string>(() => session?.source ?? CURRENT_SOURCE);
  const srcResult = useMemo(() => resultForSource(source, result), [source, result]);
  const built = useMemo(() => safeBuild(srcResult, buildBimModel), [srcResult]);
  const options = useMemo(() => sourceOptions(lang, { current: s.sourceCurrent, currentInvalid: s.sourceCurrentInvalid }, result.ok), [lang, s, result.ok]);
  const presetOptions = useMemo(() => options.filter((o) => o.value !== CURRENT_SOURCE), [options]);

  // ── page state ──
  const [state, dispatch] = useReducer(reduce, undefined, () => {
    const s0 = initialState(loadPrefs(), built.model);
    return session && s0.model ? reduce(s0, { type: 'restore', place: session.place }) : s0;
  });
  // A new model (source switch, edited design): adjust the state during render (clamped t, live selection…).
  if (state.model !== built.model) dispatch({ type: 'model', model: built.model });
  const model = state.model;

  usePlayback(state.playing, dispatch);

  // Saved once the user changes one. The stored panels are the user's choice: a rail closed because the window is
  // narrow is not saved as closed, and a style switched on by a selection is not saved either.
  const prefsJson = JSON.stringify(prefsOf(state));
  const savedPrefs = useRef(prefsJson);
  useEffect(() => {
    if (savedPrefs.current === prefsJson) return;
    savedPrefs.current = prefsJson;
    savePrefs(JSON.parse(prefsJson) as BimPrefs);
  }, [prefsJson]);

  // The place is read once (above) and cleared; it is written again when the page goes away (a deep link, the top bar,
  // the browser's back button), so coming back finds the same day, selection, layers, cut and drawers.
  const print = useMemo(() => designPrint(srcResult.input), [srcResult]);
  const latest = useRef({ state, source, print });
  useEffect(() => {
    latest.current = { state, source, print };
  });
  useEffect(() => {
    clearSession();
    return () => {
      const { state: st, source: src, print } = latest.current;
      if (st.model) saveSession({ v: 1, source: src, print, place: placeOf(st) });
    };
  }, []);

  const phases = useStablePhases(model, state.t);
  const spans = useMemo(() => (model ? chapterSpans(model) : []), [model]);
  const current = chapterIndexAt(spans, state.t);
  const selected = state.selectedId && model ? model.byId[state.selectedId] : undefined;
  const modified = state.hiddenIds.size > 0 || state.isolateIds != null;
  const ready = state.intro && !state.playing;
  const inLoad = current >= 0 && spans[current].id === 'load';
  // the strut legend explains the struts on screen: only in the load path, with the strut-and-tie layer on
  const legend = !!model && inLoad && layerOn(state.visibility, 'stm') && loadFraction(model, state.t) > 1e-9;

  const onSelect = useCallback((id: string | null) => dispatch({ type: 'select', id }), []);
  const onHover = useCallback((id: string | null) => dispatch({ type: 'hover', id }), []);
  const onBack = useCallback(() => go('analysis'), [go]);
  const onOpenTab = useCallback(
    (tab: AnalysisTab) => {
      rememberAnalysisTab(tab);
      go('analysis');
    },
    [go],
  );

  // ── hotkeys (ignored while typing or while a modal dialog is open; see src/app/hotkeys.ts) ──
  const views: Record<string, () => void> = {};
  VIEW_ORDER.forEach((v, i) => {
    views[String(i + 1)] = () => model && dispatch({ type: 'view', name: v });
  });
  useHotkeys({
    arrowleft: () => dispatch({ type: 'step', dir: -1 }),
    arrowright: () => dispatch({ type: 'step', dir: 1 }),
    home: () => dispatch({ type: 'home' }),
    end: () => dispatch({ type: 'end' }),
    ...views,
    x: () => dispatch({ type: 'toggleStyle', style: 'xray' }),
    b: () => dispatch({ type: 'layer', layer: 'stm' }),
    r: () => dispatch({ type: 'layer', layer: 'rebar' }),
    s: () => dispatch({ type: 'cutPanel' }),
    g: () => dispatch({ type: 'schedule' }),
    f: () => dispatch({ type: 'focusSelection' }),
    h: () => dispatch({ type: 'hideSelection' }),
    i: () => dispatch({ type: 'isolateSelection' }),
    escape: () => dispatch({ type: 'escape' }),
  });

  // Space plays / pauses, except on controls that use Space themselves (useHotkeys would swallow their activation).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.repeat || eventCombo(e) !== 'space') return;
      if (isTypingTarget(e.target)) return;
      if ((e.target as Element | null)?.closest?.(SPACE_OWNERS)) return;
      if (document.querySelector('dialog[open]')) return;
      e.preventDefault();
      dispatch({ type: 'togglePlay' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // A mouse click leaves the focus on the clicked control, which then takes Space (activates it again) and ←/→ instead
  // of the page shortcuts. A pointer click (detail > 0) gives the focus back once React has handled it; keyboard
  // activation (detail 0) keeps it, so keyboard users stay where they are. A select changed with the pointer lets go
  // of it too (it would keep ←/→ and Space for itself). Controls inside a dialog keep their focus.
  useEffect(() => {
    let pointerSelect: EventTarget | null = null;
    const release = (el: Element) => {
      if (el === document.activeElement && !el.closest('dialog')) (el as HTMLElement).blur();
    };
    const onClick = (e: MouseEvent) => {
      if (e.detail === 0) return;
      const el = pathMatch(e, POINTER_RELEASE);
      if (el) release(el);
    };
    const onPointerDown = (e: PointerEvent) => {
      pointerSelect = pathMatch(e, '.bim select');
    };
    const onKeyDown = () => {
      pointerSelect = null;
    };
    const onChange = (e: Event) => {
      if (e.target instanceof HTMLSelectElement && e.target === pointerSelect) release(e.target);
      pointerSelect = null;
    };
    // bubble phase on the document: React (root container) has handled the event by then
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('change', onChange);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  // No model: no rail (its toggle does nothing either).
  const rail = !!model && state.panels.rail;
  const mark = model?.byId.cap?.mark ?? built.model?.byId.cap?.mark ?? 'Đ1';

  return (
    <div className="bim" aria-label={s.workspace} role="region">
      <div className="bim-main" data-rail={rail ? '' : undefined}>
        {model && rail && (
          <Rail
            model={model}
            current={current}
            phases={phases}
            selectedId={state.selectedId}
            hoveredId={state.hoveredId}
            source={source}
            sourceOptions={options}
            onSource={setSource}
            onBack={onBack}
            dispatch={dispatch}
          />
        )}

        <div className="bim-stage">
          {model && <ViewportToolbar style={state.style} visibility={state.visibility} view={state.view.name} modified={modified} railOpen={rail} cutOpen={state.cutOpen} dispatch={dispatch} />}

          <section className="bim-view" aria-label={s.pageTitle}>
            {model ? (
              <>
                <div className="bim-canvas">
                  <ViewBoundary
                    resetKey={model}
                    fallback={(retry) => (
                      <div className="bim-fallback" role="alert">
                        <p className="bim-fallback-title">{s.view3dError}</p>
                        <Button size="sm" onClick={retry}>
                          {s.retry}
                        </Button>
                      </div>
                    )}
                  >
                    <Suspense fallback={<ViewportSkeleton mark={mark} />}>
                      <BimViewport
                        model={model}
                        t={state.t}
                        playing={state.playing}
                        visibility={state.visibility}
                        hiddenIds={state.hiddenIds}
                        isolateIds={state.isolateIds}
                        style={state.style}
                        selectedId={state.selectedId}
                        hoveredId={state.hoveredId}
                        onSelect={onSelect}
                        onHover={onHover}
                        sectionBox={state.sectionBox}
                        view={state.view}
                        focus={state.focus}
                        showTags
                        lang={lang}
                      />
                    </Suspense>
                  </ViewBoundary>
                </div>

                {/* left column: the chapter card, the legend under it at the bottom (stacked, never over each other) */}
                <div className="bim-ov-left">
                  <ChapterCard model={model} t={state.t} playing={state.playing} ready={ready} dispatch={dispatch} onOpenTab={onOpenTab} />
                  {legend && <StrutLegend />}
                </div>
                {(state.cutOpen || selected) && (
                  <div className="bim-ov-right">
                    {/* with a selection the cut panel folds to its controls, so the selection card keeps its body */}
                    {state.cutOpen && <CutPanel model={model} cut={state.cut} pileId={selected?.pileId ?? null} compact={!!selected} dispatch={dispatch} onOpenTab={onOpenTab} />}
                    {selected && <SelectionCard key={selected.id} model={model} el={selected} t={state.t} dispatch={dispatch} onOpenTab={onOpenTab} />}
                  </div>
                )}
              </>
            ) : (
              <div className="bim-fallback" role="alert">
                <p className="bim-fallback-title">{built.error === 'invalid' ? s.invalidTitle : s.buildFailTitle}</p>
                <p className="bim-fallback-body">{built.error === 'invalid' ? s.invalidBody : s.buildFailBody}</p>
                {built.message && <code className="bim-fallback-msg">{built.message}</code>}
                <div className="bim-fallback-actions">
                  <Select<string>
                    value={source === CURRENT_SOURCE ? '' : source}
                    options={[{ value: '', label: s.pickPreset, disabled: true }, ...presetOptions]}
                    onChange={(v) => v && setSource(v)}
                    ariaLabel={s.pickPreset}
                    size="sm"
                    className="bim-fallback-select"
                  />
                  {built.error === 'invalid' ? (
                    <Button size="sm" variant="primary" onClick={() => go('input')}>
                      {s.fixInput}
                    </Button>
                  ) : (
                    <Button size="sm" onClick={onBack}>
                      {s.back}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </section>

          {model && state.scheduleOpen && <ScheduleDrawer model={model} t={state.t} dispatch={dispatch} />}
        </div>
      </div>

      {model && <TimelineBar model={model} t={state.t} playing={state.playing} speed={state.speed} scheduleOpen={state.scheduleOpen} dispatch={dispatch} />}
    </div>
  );
}
