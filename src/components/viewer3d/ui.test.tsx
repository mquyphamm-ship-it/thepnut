/**
 * Smoke tests of the DOM parts of the 3D view (server render, no WebGL): toolbar, overlay and the shell of
 * PileCapScene3D. The WebGL scene itself cannot run under vitest.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { AppProvider } from '../../app/store';
import { NBSP } from '../../core/format';
import { REFERENCE_INPUT } from '../../core/defaults';
import { calculate } from '../../core/engine';
import { PRESETS } from '../../core/presets';
import { buildSceneModel, type SceneModel } from './model';
import { DEFAULT_LAYERS_3D, LAYERS_3D } from './options';
import { PileCapScene3D } from './PileCapScene3D';
import { ghostChanges, pileChips } from './scene';
import { getScene3DState, resetScene3DState, setLayers3D, setView3D, setWide3D } from './state';
import { S3D } from './strings';
import { Toolbar3D } from './Toolbar3D';
import { Hud3D } from './Hud3D';

const REF = calculate(REFERENCE_INPUT);
const noop = () => {};

afterEach(() => resetScene3DState());

describe('Toolbar3D', () => {
  it.each(['vi', 'en'] as const)('lists every layer as a toggle and the four views (%s)', (lang) => {
    const s = S3D[lang];
    const html = renderToStaticMarkup(
      <Toolbar3D
        s={s}
        layers={{ ...DEFAULT_LAYERS_3D, cuts: false }}
        onToggleLayer={noop}
        activeView="front"
        onView={noop}
        onFit={noop}
        wide={false}
        onWide={noop}
        fullscreen={false}
        onFullscreen={noop}
        layersOpen={false}
        onLayersOpen={noop}
      />,
    );
    for (const k of LAYERS_3D) expect(html).toContain(s.layers[k]);
    for (const v of ['3d', 'front', 'side', 'top'] as const) expect(html).toContain(`>${s.views[v]}<`);
    expect(html.match(/aria-pressed="true"/g)?.length).toBe(LAYERS_3D.length - 1 + 1); // 8 layers on + the active view
    expect(html).toContain('aria-keyshortcuts="x"');
    expect(html).toContain('aria-keyshortcuts="b"');
    expect(html.match(/aria-keyshortcuts="r"/g)?.length).toBe(3);
    expect(html).toContain(`aria-label="${s.fullscreen}"`);
    expect(html).toContain(s.fit);
  });

  it('hides the full-screen button without the Fullscreen API; the active view is the only accent', () => {
    const s = S3D.vi;
    const html = renderToStaticMarkup(
      <Toolbar3D s={s} layers={DEFAULT_LAYERS_3D} onToggleLayer={noop} activeView={null} onView={noop} onFit={noop} wide onWide={noop} fullscreen={null} onFullscreen={noop} layersOpen onLayersOpen={noop} />,
    );
    expect(html).not.toContain(s.fullscreen);
    // the layers are neutral swatch toggles (never the accent of a pressed button)
    expect(html.match(/class="ui-btn ui-btn--ghost ui-btn--sm ui-swt"/g)?.length).toBeGreaterThanOrEqual(LAYERS_3D.length);
    // every layer fits the row until it is measured: no menu
    expect(html).not.toContain('aria-expanded');
  });

  it('moves the layers that do not fit into the "more" menu, the X / B / R layers last', () => {
    const s = S3D.vi;
    const props = { s, layers: DEFAULT_LAYERS_3D, onToggleLayer: noop, activeView: '3d' as const, onView: noop, onFit: noop, wide: false, onWide: noop, fullscreen: false, onFullscreen: noop, onLayersOpen: noop };
    const closed = renderToStaticMarkup(<Toolbar3D {...props} layersOpen={false} initialOverflow={3} />);
    expect(closed).toContain(s.moreLayers(3));
    expect(closed).toContain('aria-expanded="false"');
    expect(closed).not.toContain('data-open=""');
    const open = renderToStaticMarkup(<Toolbar3D {...props} layersOpen initialOverflow={3} />);
    expect(open).toContain('aria-expanded="true"');
    expect(open).toContain('data-open=""');
    const menu = open.slice(open.indexOf('class="v3-menu"'), open.indexOf('class="v3-ruler"'));
    for (const k of ['zone', 'labels', 'cuts'] as const) expect(menu).toContain(s.layers[k]);
    expect(menu).not.toContain(s.layers.concrete);
    // shortcuts still on the toggles wherever they sit
    expect(open).toContain('aria-keyshortcuts="x"');
    expect(open).toContain('aria-keyshortcuts="b"');
    // nothing fits: one "Lớp" menu holds every layer
    const all = renderToStaticMarkup(<Toolbar3D {...props} layersOpen initialOverflow={99} />);
    expect(all).toContain(`>${s.layersButton}<`);
    for (const k of LAYERS_3D) expect(all.slice(all.indexOf('class="v3-menu"'))).toContain(s.layers[k]);
  });
});

describe('Hud3D', () => {
  const m = buildSceneModel(REF) as SceneModel;

  it('shows one pile button per pile with its strut ratio, the legend and the hint', () => {
    const s = S3D.vi;
    const html = renderToStaticMarkup(<Hud3D s={s} chips={pileChips(m)} highlightId="P2" onChip={noop} ghost={false} changes={[]} hint />);
    expect(html.match(/class="v3-chip"/g)?.length).toBe(m.piles.length);
    expect(html).toContain('aria-pressed="true"');
    // "P1 · 53 %": status dot, id, utilisation in percent (no coloured stripe)
    expect(html).toContain('class="v3-dot"');
    expect(html).toContain(`53${NBSP}%`);
    expect(html).toContain(s.legendStrut);
    expect(html).toContain(`85–100${NBSP}%`);
    expect(html).toContain(s.hint);
    expect(html).not.toMatch(/class="v3-hint[^"]*"[^>]*data-gone/);
    expect(html).not.toContain(s.changesTitle);
  });

  it('fades the hint out after the first interaction', () => {
    const html = renderToStaticMarkup(<Hud3D s={S3D.vi} chips={pileChips(m)} highlightId={null} ghost={false} changes={[]} hint={false} />);
    expect(html).toMatch(/class="v3-hint[^"]*"[^>]*data-gone=""/);
  });

  it('lists the changes of a previewed option', () => {
    const s = S3D.en;
    const ghost = calculate({ ...REFERENCE_INPUT, H: 1500 });
    const changes = ghostChanges(REF, ghost, s);
    const html = renderToStaticMarkup(<Hud3D s={s} chips={pileChips(m)} highlightId={null} ghost changes={changes} hint={false} />);
    expect(html).toContain(s.changesTitle);
    expect(html).toContain(s.changeLabels.H);
    expect(html).toContain(s.legendGhost);
    // the card sits under the chips in the top-left column (the Auto-fix drawer covers the right side of the stage)
    const tl = html.indexOf('class="v3-tl"');
    expect(tl).toBeGreaterThanOrEqual(0);
    expect(html.indexOf('class="v3-chips')).toBeGreaterThan(tl);
    expect(html.indexOf('class="v3-changes')).toBeGreaterThan(html.indexOf('class="v3-chips'));
    expect(html.indexOf('class="v3-changes')).toBeLessThan(html.indexOf('class="v3-legend'));
    // without a click handler the chips are plain text, not buttons
    expect(html).not.toContain('<button');
  });
});

describe('PileCapScene3D (server render of the shell)', () => {
  const render = (props: Parameters<typeof PileCapScene3D>[0]) =>
    renderToStaticMarkup(
      <AppProvider>
        <PileCapScene3D {...props} />
      </AppProvider>,
    );

  it.each(PRESETS.map((p) => [p.id, p.input] as const))('renders %s with and without a ghost', (_id, input) => {
    const result = calculate(input);
    const html = render({ result, ghost: REF, highlightPileId: result.piles[0]?.id ?? null, onPileClick: noop });
    expect(html).toContain('class="v3"');
    expect(html).toContain('<canvas');
    expect(html).toContain(S3D.vi.region);
    expect(render({ result })).toContain('class="v3-stage"');
  });

  it('marks the wide layout for the analysis board', () => {
    setWide3D(true);
    expect(render({ result: REF })).toContain('data-an-wide=""');
  });

  it('renders tension piles and ignores an invalid ghost', () => {
    const result = calculate({ ...REFERENCE_INPUT, arrangement: 'P4', sy: 1900, Nuls: 2000, Nsls: 1500, My: 3000 });
    const tension = result.piles.find((p) => !p.active);
    expect(tension).toBeDefined();
    const html = render({ result, ghost: calculate({ ...REFERENCE_INPUT, H: 0 }), highlightPileId: tension?.id ?? null, onPileClick: noop });
    expect(html).toContain(S3D.vi.chipTension(tension?.id ?? ''));
    expect(html).not.toContain(S3D.vi.legendGhost);
  });

  it('shows a message for an invalid result', () => {
    const html = render({ result: calculate({ ...REFERENCE_INPUT, H: 0 }) });
    expect(html).toContain(S3D.vi.invalid);
  });
});

describe('view state store', () => {
  it('keeps layers, view and layout between mounts', () => {
    setLayers3D((l) => ({ ...l, concrete: false }));
    setView3D('top');
    setWide3D(true);
    expect(getScene3DState()).toMatchObject({ view: 'top', wide: true, layers: { ...DEFAULT_LAYERS_3D, concrete: false } });
    resetScene3DState();
    expect(getScene3DState()).toEqual({ view: '3d', wide: false, layers: DEFAULT_LAYERS_3D });
  });
});
