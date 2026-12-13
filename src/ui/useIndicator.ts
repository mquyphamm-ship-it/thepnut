import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';

interface Box {
  x: number;
  w: number;
  /** false while nothing matches the selector: the indicator fades out where it was. */
  on: boolean;
}

/**
 * Position of a sliding indicator (Segmented, Tabs, the input TOC) under the selected child of `listRef`.
 * The first placement is instant; later moves animate (CSS transition on transform/width). When no child matches
 * (a Segmented whose value is between presets), the indicator fades out in place and fades back in from there.
 * Re-measures when the list or any child resizes (font loading, language switch).
 */
export function useIndicator(listRef: RefObject<HTMLElement | null>, selector: string, key: unknown): { style: CSSProperties; instant: boolean; visible: boolean } {
  const [box, setBox] = useState<Box | null>(null);
  const [instant, setInstant] = useState(true);
  const boxRef = useRef<Box | null>(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const commit = (next: Box) => {
      boxRef.current = next;
      setBox(next);
    };
    const measure = () => {
      const el = list.querySelector<HTMLElement>(selector);
      const b = boxRef.current;
      if (!el) {
        if (b && b.on) commit({ ...b, on: false });
        return;
      }
      const x = el.offsetLeft;
      const w = el.offsetWidth;
      if (b && b.on && b.x === x && b.w === w) return;
      // First placement (also after an initial "no selection"): no slide from the left edge.
      if (!b) setInstant(true);
      commit({ x, w, on: true });
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro) {
      ro.observe(list);
      for (const child of Array.from(list.children)) ro.observe(child);
    }
    return () => ro?.disconnect();
  }, [listRef, selector, key]);

  // Once placed, animate from the next frame on.
  const placed = !!box;
  useEffect(() => {
    if (!instant || !placed) return;
    const raf = requestAnimationFrame(() => setInstant(false));
    return () => cancelAnimationFrame(raf);
  }, [instant, placed]);

  return {
    style: box ? { width: box.w, transform: `translateX(${box.x}px)`, opacity: box.on ? undefined : 0 } : { width: 0, opacity: 0 },
    instant,
    visible: !!box?.on,
  };
}
