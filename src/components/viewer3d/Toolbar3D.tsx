/**
 * Toolbar of the 3D view (one row, above the canvas, like the toolbars of the 2D drawings):
 *   left  · the layers as swatch toggles that double as the legend (hotkeys X · B · R, aria-pressed, never accent);
 *   right · the preset views 3D · Đứng · Cạnh · Bằng (the active one is the only accent), then fit, wide layout and
 *           full screen as icon buttons.
 * The row never wraps: when the card is too narrow for every layer, the least used ones move into a "Thêm n lớp" menu
 * (Mặt cắt, Nhãn, Vùng rải, Sơ đồ STM, then the rebar trio together). The layers with a shortcut leave last. The
 * widths come from a hidden ruler that carries the toggles' own classes, so the split follows the CSS and the language.
 */
import { ChevronDown, Fullscreen, Layers, Minimize, MoveHorizontal, Scan } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button, IconButton, Swatch, SwatchToggle, Tooltip, keyLabel, type SwatchKind } from '../../ui';
import { LAYERS_3D, VIEWS_3D, type Layer3D, type Layers3D, type View3D } from './options';
import { LAYER_HOTKEY, overflowCount, overflowLayers } from './scene';
import type { Strings3D } from './strings';

/** Legend mark of each layer: the colour token of the drawings and its mark. */
const SWATCH: Record<Layer3D, { c: string; kind: SwatchKind }> = {
  concrete: { c: 'var(--c3-concrete)', kind: 'box' },
  strut: { c: 'var(--strut)', kind: 'box' },
  stm: { c: 'var(--strut)', kind: 'dash' },
  bottom: { c: 'var(--s-bot)', kind: 'line' },
  burstL: { c: 'var(--s-L)', kind: 'line' },
  burstB: { c: 'var(--s-B)', kind: 'line' },
  zone: { c: 'var(--c3-zone)', kind: 'box' },
  labels: { c: 'var(--ink-2)', kind: 'dot' },
  cuts: { c: 'var(--accent)', kind: 'hatch' },
};

export interface Toolbar3DProps {
  s: Strings3D;
  layers: Layers3D;
  onToggleLayer: (key: Layer3D) => void;
  /** The preset the camera is at; null once the user has orbited away from it. */
  activeView: View3D | null;
  onView: (view: View3D) => void;
  onFit: () => void;
  wide: boolean;
  onWide: () => void;
  /** null = the browser has no Fullscreen API (button hidden). */
  fullscreen: boolean | null;
  onFullscreen: () => void;
  /** The menu of the layers that do not fit the row. */
  layersOpen: boolean;
  onLayersOpen: (open: boolean) => void;
  /** Overflow groups in the menu before the row is measured (server render, tests); measured on mount. */
  initialOverflow?: number;
}

export function Toolbar3D({ s, layers, onToggleLayer, activeView, onView, onFit, wide, onWide, fullscreen, onFullscreen, layersOpen, onLayersOpen, initialOverflow = 0 }: Toolbar3DProps) {
  const listId = `v3l${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const wrapRef = useRef<HTMLDivElement>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState(initialOverflow);

  // ── fit the row: measure the ruler and the free width, move whole groups into the menu ──
  const measure = useCallback(() => {
    const wrap = wrapRef.current;
    const ruler = rulerRef.current;
    if (!wrap || !ruler) return;
    const avail = wrap.clientWidth;
    if (!(avail > 0)) return;
    const widths = {} as Record<Layer3D, number>;
    for (const el of ruler.querySelectorAll<HTMLElement>('[data-layer]')) widths[el.dataset.layer as Layer3D] = el.getBoundingClientRect().width;
    let moreW = 0;
    for (const el of ruler.querySelectorAll<HTMLElement>('[data-more]')) moreW = Math.max(moreW, el.getBoundingClientRect().width);
    if (LAYERS_3D.some((k) => !(widths[k] > 0))) return;
    setHidden(overflowCount(widths, moreW, avail));
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [measure, s]);

  const rafRef = useRef(0);
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const later = () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(measure);
    };
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(later);
    ro?.observe(wrap);
    // the web fonts may arrive after the first measure
    void document.fonts?.ready.then(later);
    return () => {
      cancelAnimationFrame(rafRef.current);
      ro?.disconnect();
    };
  }, [measure]);

  const menu = overflowLayers(hidden);
  const inMenu = new Set(menu);
  const row = LAYERS_3D.filter((k) => !inMenu.has(k));
  const menuOpen = layersOpen && menu.length > 0;

  // a press anywhere else folds the menu
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) onLayersOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [menuOpen, onLayersOpen]);

  const toggle = (key: Layer3D, inMenuList = false) => {
    const hot = LAYER_HOTKEY[key];
    const sw = SWATCH[key];
    const button = (
      <SwatchToggle
        key={key}
        label={s.layers[key]}
        color={sw.c}
        kind={sw.kind}
        pressed={layers[key]}
        kbd={hot}
        title={inMenuList ? undefined : ''}
        onClick={() => onToggleLayer(key)}
      />
    );
    // in the row the hint is a tooltip under the toggle; in the menu list a tooltip would cover the next item
    if (inMenuList) return button;
    const tip = hot ? `${s.layerHints[key]} · ${s.shortcut(keyLabel(hot))}` : s.layerHints[key];
    return (
      <Tooltip key={key} side="bottom" content={tip}>
        {button}
      </Tooltip>
    );
  };

  const moreLabel = row.length === 0 ? s.layersButton : s.moreLayers(menu.length);

  return (
    <div className="v3-tool no-print">
      <div
        ref={wrapRef}
        className="v3-layers-wrap"
        onKeyDown={(e) => {
          // Esc folds the layer menu before any page shortcut sees the key
          if (e.key !== 'Escape' || !menuOpen) return;
          e.preventDefault();
          e.stopPropagation();
          onLayersOpen(false);
          e.currentTarget.querySelector<HTMLButtonElement>('.v3-more')?.focus();
        }}
      >
        <div className="v3-layers" role="group" aria-label={s.layersGroup}>
          {row.map((k) => toggle(k))}
          {menu.length > 0 && (
            <span className="v3-more-wrap">
              <Button
                variant="ghost"
                size="sm"
                className="v3-more"
                icon={row.length === 0 ? <Layers size={14} strokeWidth={2} aria-hidden="true" /> : undefined}
                iconRight={<ChevronDown size={14} strokeWidth={2} aria-hidden="true" className="v3-more-chev" />}
                aria-expanded={menuOpen}
                aria-controls={listId}
                onClick={() => onLayersOpen(!menuOpen)}
              >
                {moreLabel}
              </Button>
              <div id={listId} className="v3-menu" role="group" aria-label={s.layersMore} data-open={menuOpen ? '' : undefined}>
                {menu.map((k) => toggle(k, true))}
              </div>
            </span>
          )}
        </div>
        {/* hidden ruler: the toggles' own classes, so the row split follows the CSS and the language */}
        <div ref={rulerRef} className="v3-ruler" aria-hidden="true">
          {LAYERS_3D.map((k) => (
            <span key={k} data-layer={k} className="ui-btn ui-btn--ghost ui-btn--sm ui-swt">
              <Swatch color={SWATCH[k].c} kind={SWATCH[k].kind} />
              {s.layers[k]}
            </span>
          ))}
          <span data-more="" className="ui-btn ui-btn--ghost ui-btn--sm">
            {s.moreLayers(LAYERS_3D.length)}
            <ChevronDown size={14} strokeWidth={2} />
          </span>
          <span data-more="" className="ui-btn ui-btn--ghost ui-btn--sm">
            <Layers size={14} strokeWidth={2} />
            {s.layersButton}
            <ChevronDown size={14} strokeWidth={2} />
          </span>
        </div>
      </div>

      <div className="v3-views">
        <div className="v3-views-in" role="group" aria-label={s.viewGroup}>
          {VIEWS_3D.map((v) => (
            <Tooltip key={v} side="bottom" content={s.viewHints[v]}>
              <Button variant="ghost" size="sm" aria-pressed={activeView === v} onClick={() => onView(v)}>
                {s.views[v]}
              </Button>
            </Tooltip>
          ))}
        </div>
        <span className="v3-sep" aria-hidden="true" />
        <Tooltip side="bottom" content={s.fitHint}>
          <IconButton variant="ghost" size="sm" label={s.fit} title="" icon={<Scan size={14} strokeWidth={2} aria-hidden="true" />} onClick={onFit} />
        </Tooltip>
        <Tooltip side="bottom" content={s.expandHint}>
          <IconButton variant="ghost" size="sm" label={s.expand} title="" icon={<MoveHorizontal size={14} strokeWidth={2} aria-hidden="true" />} pressed={wide} onClick={onWide} className="v3-wide-btn" />
        </Tooltip>
        {fullscreen !== null && (
          <IconButton
            variant="ghost"
            size="sm"
            label={fullscreen ? s.exitFullscreen : s.fullscreen}
            icon={fullscreen ? <Minimize size={14} strokeWidth={2} aria-hidden="true" /> : <Fullscreen size={14} strokeWidth={2} aria-hidden="true" />}
            onClick={onFullscreen}
          />
        )}
      </div>
    </div>
  );
}
