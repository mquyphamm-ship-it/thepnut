/**
 * Colours of the 3D scene, read from the design tokens of src/index.css (light or dark theme) so the model matches
 * the 2D drawings. Re-read when <html data-theme> changes.
 */
import { useSyncExternalStore } from 'react';

export interface Palette3D {
  concrete: string;
  edge: string;
  zone: string;
  strut: string;
  tie: string;
  bottom: string;
  burstL: string;
  burstB: string;
  ok: string;
  warn: string;
  bad: string;
  accent: string;
  ink3: string;
  /** Text and paper colours (labels drawn inside the canvas, e.g. the axis gizmo). */
  ink: string;
  sheet: string;
}

const VARS: Record<keyof Palette3D, string> = {
  concrete: '--c3-concrete',
  edge: '--c3-edge',
  zone: '--c3-zone',
  strut: '--strut',
  tie: '--tie',
  bottom: '--s-bot',
  burstL: '--s-L',
  burstB: '--s-B',
  ok: '--ok',
  warn: '--warn',
  bad: '--bad',
  accent: '--accent',
  ink3: '--ink-3',
  ink: '--ink',
  sheet: '--sheet',
};

/** Light palette of the tool, used when the CSS variables cannot be read. */
export const LIGHT_PALETTE: Palette3D = {
  concrete: '#94a6bb',
  edge: '#33445a',
  zone: '#f0b000',
  strut: '#2a68d6',
  tie: '#cf3529',
  bottom: '#cf3529',
  burstL: '#e6a600',
  burstB: '#18943f',
  ok: '#0d7a52',
  warn: '#995800',
  bad: '#c0283a',
  accent: '#1b5bc6',
  ink3: '#626f82',
  ink: '#142030',
  sheet: '#ffffff',
};

/** Solid colours only (#rgb, #rrggbb, rgb()); anything else falls back to the light palette. */
const SOLID = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|rgb\([^)]*\))$/i;

export function readPalette(): Palette3D {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return LIGHT_PALETTE;
  const cs = getComputedStyle(document.documentElement);
  const out = { ...LIGHT_PALETTE };
  for (const key of Object.keys(VARS) as (keyof Palette3D)[]) {
    const v = cs.getPropertyValue(VARS[key]).trim();
    if (SOLID.test(v)) out[key] = v;
  }
  return out;
}

let cache: { key: string; value: Palette3D } | null = null;

function snapshot(): Palette3D {
  const key = document.documentElement.getAttribute('data-theme') ?? '';
  if (!cache || cache.key !== key) cache = { key, value: readPalette() };
  return cache.value;
}

function subscribe(onChange: () => void): () => void {
  if (typeof MutationObserver === 'undefined') return () => {};
  const mo = new MutationObserver(onChange);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => mo.disconnect();
}

/** Current scene palette; components re-render when the theme changes. */
export function usePalette(): Palette3D {
  return useSyncExternalStore(subscribe, snapshot, () => LIGHT_PALETTE);
}
