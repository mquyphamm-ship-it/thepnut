/**
 * Small hooks of the 4D page: playback clock, element phases that only change when a phase changes, element size
 * measurement.
 */
import { useEffect, useMemo, useState, type Dispatch, type RefObject } from 'react';
import type { BimModel } from '../types';
import { elementPhases, phaseSignature, type BuildPhase } from './logic';
import type { BimAction } from './state';

/** Advances the timeline with requestAnimationFrame while `playing` (the reducer clamps the step and stops at the end). */
export function usePlayback(playing: boolean, dispatch: Dispatch<BimAction>): void {
  useEffect(() => {
    if (!playing || typeof requestAnimationFrame !== 'function') return undefined;
    let raf = 0;
    let last = -1;
    const loop = (now: number) => {
      if (last >= 0) dispatch({ type: 'tick', dt: (now - last) / 1000 });
      last = now;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, dispatch]);
}

// ─────────────────────────────────────────────────────────────────────────────
// Phases
// ─────────────────────────────────────────────────────────────────────────────

/** Build phase of every element at t; the same object is returned until some phase changes. */
export function useStablePhases(model: BimModel | null, t: number): Record<string, BuildPhase> {
  const value = model ? elementPhases(model, t) : {};
  const sig = phaseSignature(value);
  // keyed by the signature on purpose: the first object computed for a set of phases is kept
  return useMemo(() => value, [model, sig]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ─────────────────────────────────────────────────────────────────────────────
// Width of an element (charts lay out in px)
// ─────────────────────────────────────────────────────────────────────────────

export function useWidth(ref: RefObject<HTMLElement | null>, fallback = 720): number {
  return useSize(ref, fallback, 0).width;
}

/**
 * Inner size of an element, px (clientWidth / clientHeight: without a scrollbar or its reserved gutter, so a chart
 * drawn at that width does not overflow its scrolling container).
 */
export function useSize(ref: RefObject<HTMLElement | null>, fallbackW = 720, fallbackH = 0): { width: number; height: number } {
  const [size, setSize] = useState({ width: fallbackW, height: fallbackH });
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      if (width > 0) setSize((cur) => (cur.width === width && cur.height === height ? cur : { width, height }));
    };
    read();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', read);
      return () => window.removeEventListener('resize', read);
    }
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

// ─────────────────────────────────────────────────────────────────────────────
// Scroll cue
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Marks a scroller with data-more while it can scroll further down, so CSS can fade its last 16 px: a list cut
 * mid-row then reads as "more below", not as a broken row. Follows scrolling and size changes of the box and of its
 * children (a chart redrawn at another row height).
 */
export function useScrollMore(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const update = () => {
      const more = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
      if (more !== ('more' in el.dataset)) {
        if (more) el.dataset.more = '';
        else delete el.dataset.more;
      }
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => {
        el.removeEventListener('scroll', update);
        window.removeEventListener('resize', update);
      };
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    for (const child of Array.from(el.children)) ro.observe(child);
    return () => {
      el.removeEventListener('scroll', update);
      ro.disconnect();
    };
  }, [ref]);
}
