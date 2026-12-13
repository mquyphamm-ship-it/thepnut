/**
 * Environment hooks of the BIM viewport: the theme of <html data-theme>, a colour token of that theme and the
 * reduced-motion preference, all re-read when they change.
 */
import { useCallback, useSyncExternalStore } from 'react';

function subscribeTheme(onChange: () => void): () => void {
  if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return () => {};
  const mo = new MutationObserver(onChange);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => mo.disconnect();
}

const themeSnapshot = () => typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark';

/** True when <html data-theme="dark">. */
export function useDarkTheme(): boolean {
  return useSyncExternalStore(subscribeTheme, themeSnapshot, () => false);
}

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribeMotion(onChange: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia(QUERY);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

const motionSnapshot = () => typeof window !== 'undefined' && !!window.matchMedia?.(QUERY).matches;

/** True when the user asked the OS for reduced motion. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeMotion, motionSnapshot, () => false);
}

/** Solid colours three.js reads as they are (#rgb, #rrggbb, rgb()). */
const SOLID = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|rgb\([^)]*\))$/i;

/** A colour token of src/index.css (e.g. '--ink-2') in the current theme, re-read when the theme changes. */
export function useCssColor(name: string, fallback: string): string {
  const snapshot = useCallback(() => {
    if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return fallback;
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return SOLID.test(v) ? v : fallback;
  }, [name, fallback]);
  return useSyncExternalStore(subscribeTheme, snapshot, () => fallback);
}
