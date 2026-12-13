import { useLayoutEffect, useRef } from 'react';
import { fmt, fmtInt } from '../../core/format';
import { cx, prefersReducedMotion } from '../../ui';

const DURATION = 240; // --m-slide
const easeOut = (k: number) => 1 - (1 - k) ** 3;

/**
 * A number that glides softly to its new value (240 ms ease-out, no overshoot). The text is written straight to
 * the DOM inside requestAnimationFrame, so React does not re-render per frame. Reduced motion: instant.
 * digits = 0 uses fmtInt (integers, thousands grouped from 10 000).
 */
export function TweenNum({ value, digits = 1, className }: { value: number; digits?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const format = (v: number) => (digits === 0 ? fmtInt(v) : fmt(v, digits));
    const from = shown.current;
    const to = value;
    if (from === null || !Number.isFinite(from) || !Number.isFinite(to) || from === to || prefersReducedMotion()) {
      shown.current = to;
      el.textContent = format(to);
      return undefined;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / DURATION);
      const v = k >= 1 ? to : from + (to - from) * easeOut(k);
      shown.current = v;
      el.textContent = format(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    // interrupted: the next value glides on from wherever this one stopped (shown.current)
    return () => cancelAnimationFrame(raf);
  }, [value, digits]);

  return <span ref={ref} className={cx('an-tween', className)} />;
}
