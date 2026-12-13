/**
 * The timeline (56 px, one row): Play, the previous / next step, the track of the six chapter segments (names under,
 * a tooltip with days and cost) with a draggable, keyboard-accessible scrubber (role slider), the day, the playback
 * speed, the running quantities and the "Tiến độ & chi phí" toggle (G).
 */
import { ChartGantt, ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, type Dispatch, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { useUi } from '../../app/store';
import { fmt, fmtInt, money, NBSP } from '../../core/format';
import { useStrings } from '../../i18n';
import { Button, IconButton, NumText, Tooltip } from '../../ui';
import { progressAt } from '../time';
import type { BimModel } from '../types';
import { chapterBeats, chapterById, chapterCost, chapterIndexAt, chapterPhase, chapterSpans } from './chapters';
import { clampT, physicalProgress, scrubKeyAction } from './logic';
import { nextSpeed, type BimAction, type Speed } from './state';
import { S } from './strings';

export interface TimelineBarProps {
  model: BimModel;
  t: number;
  playing: boolean;
  speed: Speed;
  scheduleOpen: boolean;
  dispatch: Dispatch<BimAction>;
}

/** Pointer travel (px) that turns a click on the track into a drag. */
const DRAG_PX = 3;

/**
 * Which chapter names fit under their segment: a name is shown whole or not at all (no "Truyề…"). The last name
 * (the load path) may also reach left over the free end of the segment before it, right-aligned to the track end.
 */
interface NameFit {
  hidden: readonly number[];
  /** Index of the last name drawn right-aligned over the previous segment's free space, or -1. */
  over: number;
}
const ALL_FIT: NameFit = { hidden: [], over: -1 };
const sameFit = (a: NameFit, b: NameFit) => a.over === b.over && a.hidden.join() === b.hidden.join();

function measureNames(track: HTMLElement): NameFit {
  const segs = Array.from(track.querySelectorAll<HTMLElement>('.bim-seg'));
  const names = segs.map((seg) => seg.querySelector<HTMLElement>('.bim-seg-name'));
  // Room of a name: its segment's box less the 2 px gap. Need of a name: the width of its text (a range over it, so
  // neither the clipped box nor the over-reaching max-content box counts) plus the box's 4 px end padding. Both are
  // the same in every state, so the result never flips the state it measures.
  const room = (seg: HTMLElement) => seg.clientWidth - 2;
  const range = document.createRange();
  const need = (n: HTMLElement | null): number => {
    if (!n) return Infinity;
    range.selectNodeContents(n);
    return range.getBoundingClientRect().width + 4;
  };
  const needs = names.map(need);
  const fits = needs.map((w, i) => w <= room(segs[i]) + 0.5);
  const hidden: number[] = [];
  let over = -1;
  fits.forEach((ok, i) => {
    if (ok) return;
    const last = i === segs.length - 1 && i > 0;
    if (last) {
      // the last name may reach left over the free end of the segment before it, 12 px clear of that one's name
      const prevFree = room(segs[i - 1]) - (fits[i - 1] ? needs[i - 1] : 0) - 12;
      if (needs[i] <= room(segs[i]) + Math.max(0, prevFree)) {
        over = i;
        return;
      }
    }
    hidden.push(i);
  });
  return { hidden, over };
}

export function TimelineBar({ model, t, playing, speed, scheduleOpen, dispatch }: TimelineBarProps) {
  const s = useStrings(S);
  const { lang, tx } = useUi();
  const trackRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; dragging: boolean } | null>(null);

  const N = model.duration;
  const spans = useMemo(() => chapterSpans(model), [model]);
  // a click on a segment lands on the chapter's first beat, where it shows itself (chapters.ts chapterBeat)
  const beats = useMemo(() => chapterBeats(model), [model]);
  const [fit, setFit] = useState<NameFit>(ALL_FIT);
  const current = chapterIndexAt(spans, t);
  const prog = progressAt(model, t);
  const els = physicalProgress(model, t);
  const atStart = t <= 1e-9;
  const atEnd = t >= N - 1e-9;
  const pctT = N > 0 ? (clampT(t, N) / N) * 100 : 0;
  const playLabel = playing ? s.pause : atEnd ? s.replay : s.play;
  // The day readout is as wide as its longest value (monospace): the track does not move with t.
  const dayCh = s.dayOf(N, N).length;
  const chapterName = current >= 0 ? tx(chapterById(spans[current].id).label) : '';

  // Names that do not fit their segment are hidden rather than cut; measured again when the track or the language changes.
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;
    const measure = () => {
      const next = measureNames(track);
      setFit((cur) => (sameFit(cur, next) ? cur : next));
    };
    measure();
    // the UI face may arrive after the first measure (its widths differ from the fallback's)
    const off = new AbortController();
    document.fonts?.ready.then(() => !off.signal.aborted && measure()).catch(() => {});
    if (typeof ResizeObserver === 'undefined') return () => off.abort();
    const ro = new ResizeObserver(measure);
    ro.observe(track);
    return () => {
      off.abort();
      ro.disconnect();
    };
  }, [spans, lang]);

  const tAt = (clientX: number) => {
    const box = trackRef.current?.getBoundingClientRect();
    if (!box || box.width <= 0) return t;
    return clampT(((clientX - box.left) / box.width) * N, N);
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // no text selection or native drag from the press: the focus is set below
    e.preventDefault();
    const onThumb = (e.target as Element).closest?.('.bim-thumb') != null;
    drag.current = { id: e.pointerId, x: e.clientX, dragging: onThumb };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    // focused by the pointer: no focus ring (the press was prevented, so :focus-visible would follow the last key)
    e.currentTarget.dataset.pointer = '';
    e.currentTarget.focus({ preventScroll: true });
    if (onThumb) dispatch({ type: 'pause' });
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.dragging && Math.abs(e.clientX - d.x) > DRAG_PX) {
      d.dragging = true;
      dispatch({ type: 'pause' });
    }
    if (d.dragging) dispatch({ type: 'seek', t: tAt(e.clientX) });
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    if (d.dragging) return;
    // a click: the first beat of the chapter under the pointer
    const i = chapterIndexAt(spans, tAt(e.clientX));
    if (i >= 0) dispatch({ type: 'seek', t: beats[i] ?? spans[i].start });
  };
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    delete e.currentTarget.dataset.pointer;
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    // the keyboard is in use: the focus ring comes back
    delete e.currentTarget.dataset.pointer;
    // Space plays / pauses here too: a click or drag leaves the focus on the scrubber.
    const action = scrubKeyAction(model, t, e);
    if (!action) return;
    e.preventDefault();
    dispatch(action);
  };

  const concrete = `${fmt(prog.concreteM3, 2)}${NBSP}m³`;
  const steel = `${fmtInt(prog.steelKg)}${NBSP}kg`;
  const cost = money(prog.cost, lang);
  const elements = `${els.built} / ${els.total}`;
  // The counters keep the width of their final values (monospace), so the track does not shrink while they grow.
  const countersCh = useMemo(() => {
    const end = progressAt(model, model.duration);
    return `${fmt(end.concreteM3, 2)} m³ · ${fmtInt(end.steelKg)} kg · ${money(end.cost, lang)}`.length;
  }, [model, lang]);

  return (
    <section className="bim-time" aria-label={s.bar}>
      <Button
        variant="primary"
        size="sm"
        className="bim-play"
        aria-label={playLabel}
        title={s.playTitle}
        aria-keyshortcuts="Space"
        icon={playing ? <Pause size={14} aria-hidden="true" /> : atEnd ? <RotateCcw size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
        onClick={() => dispatch({ type: 'togglePlay' })}
      >
        {/* every label in one grid cell: the button keeps the width of the longest, so nothing after it moves */}
        <span className="bim-play-lbl" aria-hidden="true">
          {[s.play, s.pause, s.replay].map((l, i) => (
            <span key={i} data-on={l === playLabel ? '' : undefined}>
              {l}
            </span>
          ))}
        </span>
      </Button>
      <div className="bim-steps-nav">
        <IconButton
          variant="ghost"
          size="sm"
          label={s.prevStep}
          title={s.prevStepTitle}
          aria-keyshortcuts="ArrowLeft"
          aria-disabled={atStart || undefined}
          icon={<ChevronLeft size={16} aria-hidden="true" />}
          onClick={() => !atStart && dispatch({ type: 'step', dir: -1 })}
        />
        <IconButton
          variant="ghost"
          size="sm"
          label={s.nextStep}
          title={s.nextStepTitle}
          aria-keyshortcuts="ArrowRight"
          aria-disabled={atEnd || undefined}
          icon={<ChevronRight size={16} aria-hidden="true" />}
          onClick={() => !atEnd && dispatch({ type: 'step', dir: 1 })}
        />
      </div>

      <div
        ref={trackRef}
        className="bim-track"
        role="slider"
        tabIndex={0}
        aria-label={s.scrub}
        aria-valuemin={0}
        aria-valuemax={Number(fmt(N, 1))}
        aria-valuenow={Number(fmt(t, 1))}
        aria-valuetext={s.scrubText(t, N, chapterName)}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onKeyDown={onKey}
        onBlur={onBlur}
      >
        {N > 0 &&
          spans.map((sp, i) => {
            const ch = chapterById(sp.id);
            const name = tx(ch.label);
            const phase = chapterPhase(i, current);
            const cost = chapterCost(model, sp.id);
            const style = { left: `${(sp.start / N) * 100}%`, width: `${((sp.end - sp.start) / N) * 100}%` };
            return (
              <Tooltip key={sp.id} content={<NumText text={s.segTip(name, s.dayRange(sp.start, sp.end), cost > 0 ? money(cost, lang) : null)} />} delay={200}>
                <div className="bim-seg" data-phase={phase} data-load={sp.id === 'load' ? '' : undefined} style={style}>
                  <i aria-hidden="true" />
                  <span className="bim-seg-name" aria-hidden="true" data-hidden={fit.hidden.includes(i) ? '' : undefined} data-over={fit.over === i ? '' : undefined}>
                    {name}
                  </span>
                </div>
              </Tooltip>
            );
          })}
        <div className="bim-thumb" style={{ left: `${pctT}%` }} aria-hidden="true" />
      </div>

      <span className="bim-day num" style={{ minWidth: `${dayCh}ch` }}>
        {s.dayOf(t, N)}
      </span>
      <Button variant="ghost" size="sm" className="bim-speed" aria-label={s.speedLabel(`${speed}×`)} title={s.speedTitle} onClick={() => dispatch({ type: 'speed', speed: nextSpeed(speed) })}>
        <span className="num">{`${speed}×`}</span>
      </Button>

      <Tooltip
        content={
          <dl className="bim-counters-tip">
            <div>
              <dt>{s.concreteCum}</dt>
              <dd className="num">{concrete}</dd>
            </div>
            <div>
              <dt>{s.steelCum}</dt>
              <dd className="num">{steel}</dd>
            </div>
            <div>
              <dt>{s.costCum}</dt>
              <dd className="num">{cost}</dd>
            </div>
            <div>
              <dt>{s.elementsCum}</dt>
              <dd className="num">{elements}</dd>
            </div>
          </dl>
        }
      >
        <div className="bim-counters num" role="group" tabIndex={0} aria-label={s.countersAria(concrete, steel, cost, elements)} style={{ minWidth: `calc(${countersCh}ch + 16px)` }}>
          <span aria-hidden="true">{concrete}</span>
          <span className="bim-dot" aria-hidden="true">
            ·
          </span>
          <span aria-hidden="true">{steel}</span>
          <span className="bim-dot" aria-hidden="true">
            ·
          </span>
          <span aria-hidden="true">{cost}</span>
        </div>
      </Tooltip>

      <Button
        variant="ghost"
        size="sm"
        className="bim-sched-btn"
        aria-pressed={scheduleOpen}
        aria-keyshortcuts="G"
        title={s.scheduleTitle}
        icon={<ChartGantt size={14} aria-hidden="true" />}
        onClick={() => dispatch({ type: 'schedule' })}
      >
        {s.schedule}
      </Button>
    </section>
  );
}
