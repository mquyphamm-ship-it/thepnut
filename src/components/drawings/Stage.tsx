/**
 * Frame shared by the four 2D drawings: one toolbar (the view's caption on the left, zoom 50–300 % on the right; a view
 * with its own tools puts the caption on a full line above them) and the scrolling sheet. The drawing is laid out for
 * the measured sheet width, as the reference tool does, so text keeps its size on any screen; zoom only scales the
 * finished sheet.
 *
 *   − / + buttons, Ctrl + wheel, keys + − 0     zoom (kept per view while the page is open)
 *   drag with the mouse, arrow keys            pan
 *
 * Printing: the toolbar carries `no-print`; drawings.css prints the sheet at the full page width.
 */
import { Maximize, Minus, Plus } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { fmt, NBSP } from '../../core/format';
import { useStrings } from '../../i18n';
import { Button, IconButton, Segmented } from '../../ui';
import './drawings.css';
import { STR } from './strings';
import { DrawingStyle } from './svg';
import { clamp } from './svgMath';
import { clampZoom, getZoom, setZoom, stepZoom, useZoom, ZOOM_MAX, ZOOM_MIN, type ViewKind } from './viewState';

/** One finished drawing: viewBox size at 100 % and the SVG content. */
export interface Sheet {
  W: number;
  H: number;
  body: ReactNode;
}

/** Sheet width used before the stage is measured (server render, print). */
const DEFAULT_W = 1000;
/** Narrower stages scroll instead of squeezing the drawing (as the tool). */
const MIN_W = 760;
const PAN_STEP = 48;

export interface DrawingStageProps {
  kind: ViewKind;
  /** Accessible name of the drawing ("Bản vẽ mặt bằng"). */
  label: string;
  /** What the drawing shows, one sentence on the left of the toolbar (strings.ts `captions`). */
  caption: string;
  /** View tools (layer toggles, cut slider and quick positions): a second toolbar line, left of the zoom. */
  tools?: ReactNode;
  /** Builds the drawing for a sheet width; `uid` prefixes ids of <clipPath>/<pattern>. null = nothing to draw. */
  draw: (W: number, uid: string) => Sheet | null;
  /** Message shown when there is nothing to draw. */
  empty: string;
}

export function DrawingStage({ kind, label, caption, tools, draw, empty }: DrawingStageProps) {
  const s = useStrings(STR);
  const zoom = useZoom(kind);
  const uid = `dw${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const hintId = `${uid}-hint`;
  const stageRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  // Sheet width follows the stage (not while it is hidden: print-only copies keep the default width).
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(el.clientWidth);
      if (w > 0) setWidth((cur) => (Math.abs(cur - w) > 2 ? w : cur));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const W = Math.max(MIN_W, width || DEFAULT_W);
  const sheet = draw(W, uid);

  // ── zoom, keeping the point under the cursor (or the centre) in place ──
  const anchor = useRef<{ fx: number; fy: number; px: number; py: number } | null>(null);
  const rawZoom = useRef(zoom);

  const zoomTo = useCallback(
    (next: number, at?: { x: number; y: number }) => {
      const z = clampZoom(next);
      if (z === getZoom(kind)) return;
      const el = stageRef.current;
      if (el) {
        const px = at ? at.x : el.clientWidth / 2;
        const py = at ? at.y : el.clientHeight / 2;
        anchor.current = {
          fx: (el.scrollLeft + px) / Math.max(1, el.scrollWidth),
          fy: (el.scrollTop + py) / Math.max(1, el.scrollHeight),
          px,
          py,
        };
      }
      setZoom(kind, z);
    },
    [kind],
  );

  useLayoutEffect(() => {
    const el = stageRef.current;
    const a = anchor.current;
    anchor.current = null;
    if (!el || !a) return;
    el.scrollLeft = a.fx * el.scrollWidth - a.px;
    el.scrollTop = a.fy * el.scrollHeight - a.py;
  }, [zoom]);

  const step = (dir: 1 | -1) => {
    rawZoom.current = stepZoom(getZoom(kind), dir);
    zoomTo(rawZoom.current);
  };
  const fit = () => {
    rawZoom.current = 1;
    anchor.current = null;
    setZoom(kind, 1);
    const el = stageRef.current;
    if (el) {
      el.scrollLeft = 0;
      el.scrollTop = 0;
    }
  };

  // Ctrl + wheel zooms the sheet (a native listener: React's wheel handler cannot cancel the page zoom).
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const cur = getZoom(kind);
      if (Math.abs(rawZoom.current - cur) > 0.011) rawZoom.current = cur;
      rawZoom.current = clamp(rawZoom.current * Math.exp(-e.deltaY * 0.0015), ZOOM_MIN, ZOOM_MAX);
      const box = el.getBoundingClientRect();
      zoomTo(rawZoom.current, { x: e.clientX - box.left, y: e.clientY - box.top });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [kind, zoomTo]);

  // ── drag to pan ──
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const swallowClick = useRef(false);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.pointerType === 'touch') return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = stageRef.current;
    if (!d || !el || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      d.moved = true;
      el.dataset.drag = '';
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // panning still works without the capture while the pointer stays over the sheet
      }
    }
    el.scrollLeft -= dx;
    el.scrollTop -= dy;
    d.x = e.clientX;
    d.y = e.clientY;
  };
  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.moved) return;
    const el = stageRef.current;
    if (el) {
      delete el.dataset.drag;
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        // already released
      }
    }
    // the click that ends a drag must not select the pile under the pointer
    swallowClick.current = true;
    window.setTimeout(() => {
      swallowClick.current = false;
    }, 0);
  };
  const onClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    e.stopPropagation();
    e.preventDefault();
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.currentTarget;
    switch (e.key) {
      case '+':
      case '=':
        step(1);
        break;
      case '-':
      case '_':
      case '−':
        step(-1);
        break;
      case '0':
        fit();
        break;
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'ArrowUp':
      case 'ArrowDown':
        // arrows pan only when the sheet itself has the focus; Shift + arrows stay global shortcuts
        if (e.shiftKey || e.target !== el) return;
        if (e.key === 'ArrowLeft') el.scrollLeft -= PAN_STEP;
        else if (e.key === 'ArrowRight') el.scrollLeft += PAN_STEP;
        else if (e.key === 'ArrowUp') el.scrollTop -= PAN_STEP;
        else el.scrollTop += PAN_STEP;
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  return (
    <div className="dw-view">
      <div className="dw-tool no-print" data-tools={tools ? '' : undefined}>
        <p className="dw-tool-text">{caption}</p>
        {tools && <div className="dw-tool-main">{tools}</div>}
        <div className="dw-zoom" role="group" aria-label={s.zoomLevel}>
          <IconButton variant="ghost" size="sm" label={s.zoomOut} icon={<Minus size={14} strokeWidth={2} aria-hidden="true" />} disabled={!sheet || zoom <= ZOOM_MIN} onClick={() => step(-1)} />
          <output className="dw-zv" aria-label={s.zoomLevel}>
            {fmt(zoom * 100, 0)}
            {NBSP}%
          </output>
          <IconButton variant="ghost" size="sm" label={s.zoomIn} icon={<Plus size={14} strokeWidth={2} aria-hidden="true" />} disabled={!sheet || zoom >= ZOOM_MAX} onClick={() => step(1)} />
          <Button variant="ghost" size="sm" icon={<Maximize size={14} strokeWidth={2} aria-hidden="true" />} disabled={!sheet} onClick={fit}>
            {s.fit}
          </Button>
        </div>
      </div>
      <p id={hintId} className="sr-only">
        {s.stageHint}
      </p>
      <div
        ref={stageRef}
        className="stage dw-stage"
        role="group"
        tabIndex={0}
        aria-label={label}
        aria-describedby={hintId}
        data-pan={sheet && zoom > 1 ? '' : undefined}
        style={sheet ? { height: sheet.H } : undefined}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={onClickCapture}
      >
        {sheet ? (
          <svg
            className="dw"
            xmlns="http://www.w3.org/2000/svg"
            viewBox={`0 0 ${sheet.W} ${sheet.H}`}
            width={Math.round(sheet.W * zoom)}
            height={Math.round(sheet.H * zoom)}
          >
            <DrawingStyle />
            {sheet.body}
          </svg>
        ) : (
          <p className="dw-empty">{empty}</p>
        )}
      </div>
      {sheet && zoom > 1 && (
        <p className="dw-hint ui-overlay no-print" aria-hidden="true">
          {s.dragHint}
        </p>
      )}
    </div>
  );
}

// ── Toolbar parts ────────────────────────────────────────────────────────────

export interface QuickButton {
  key: string;
  label: string;
  /** The cut is at this position now. */
  active: boolean;
  onClick: () => void;
  /** Pressed again while active, it moves on (next pile axis, next pile row) instead of doing nothing. */
  cycle?: boolean;
  /** Native tooltip of the option (the "press again" hint of a cycling position). */
  title?: string;
}

export interface CutToolsProps {
  /** Axis letter shown in the read-out: "y" for A–A, "x" for B–B. */
  axis: 'x' | 'y';
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  /** Accessible name of the slider. */
  label: string;
  quick: QuickButton[];
  quickLabel: string;
}

/**
 * Cut position: read-out "y = 0 mm", slider across the cap and the quick positions as a small segmented control.
 * The control checks the position the cut sits at, and nothing while the slider is between two of them.
 */
export function CutTools({ axis, value, min, max, onChange, label, quick, quickLabel }: CutToolsProps) {
  const lo = Math.round(min);
  const hi = Math.max(lo, Math.round(max));
  const v = clamp(Math.round(value), lo, hi);
  const text = `${fmt(v, 0).replace('-', '−')}${NBSP}mm`;
  const onInput = (e: ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    if (Number.isFinite(next)) onChange(next);
  };
  // Shift + arrows: 10 mm steps (and the page shortcuts for H ± 50 stay out of the slider)
  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    onChange(clamp(v + dir * 10, lo, hi));
  };
  // '' matches no option: the segmented control then checks nothing (slider between the quick positions)
  const current = quick.find((q) => q.active)?.key ?? '';
  // The segmented control ignores a press on its checked option; a cycling position (pile axes, pile rows) moves on.
  const onCyclePress = (e: ReactMouseEvent<HTMLSpanElement>) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-value]');
    if (!btn || btn.getAttribute('aria-checked') !== 'true') return;
    const q = quick.find((x) => x.key === btn.dataset.value);
    if (q?.cycle) q.onClick();
  };
  return (
    <>
      <span className="dw-sl">
        {axis} = <b>{text}</b>
      </span>
      <input
        className="dw-range"
        type="range"
        min={lo}
        max={hi}
        step={1}
        value={v}
        aria-label={label}
        aria-valuetext={text}
        onChange={onInput}
        onKeyDown={onKeyDown}
      />
      <span className="dw-qk" onClick={onCyclePress}>
        <Segmented
          size="sm"
          value={current}
          ariaLabel={quickLabel}
          options={quick.map((q) => ({ value: q.key, label: q.label, title: q.title }))}
          onChange={(k) => quick.find((q) => q.key === k)?.onClick()}
        />
      </span>
    </>
  );
}
