/**
 * Small shared state of the 2D drawings that must survive a tab switch (the views are re-mounted per tab):
 * zoom level of each view and the layers shown on the plan. Cut positions live in cuts.ts.
 */
import { useSyncExternalStore } from 'react';
import { clamp } from './svgMath';

export type ViewKind = 'plan' | 'elev' | 'secA' | 'secB';

/** Layers of the plan that can be switched off. */
export interface PlanLayers {
  strut: boolean;
  bottom: boolean;
  burst: boolean;
}

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 3;
export const ZOOM_STEP = 0.25;

/** Zoom rounded to 1 % and kept inside 50–300 % (spec §12). */
export const clampZoom = (z: number): number => clamp(Math.round((Number.isFinite(z) ? z : 1) * 100) / 100, ZOOM_MIN, ZOOM_MAX);

/** Next zoom level of the − / + buttons: the neighbouring multiple of 25 %. */
export function stepZoom(z: number, dir: 1 | -1): number {
  const q = z / ZOOM_STEP;
  const next = dir > 0 ? Math.floor(q + 1e-6) + 1 : Math.ceil(q - 1e-6) - 1;
  return clampZoom(next * ZOOM_STEP);
}

interface State {
  zoom: Record<ViewKind, number>;
  plan: PlanLayers;
}

let state: State = {
  zoom: { plan: 1, elev: 1, secA: 1, secB: 1 },
  plan: { strut: true, bottom: true, burst: false },
};
const listeners = new Set<() => void>();

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const emit = () => {
  for (const fn of listeners) fn();
};

export function setZoom(kind: ViewKind, z: number): void {
  const next = clampZoom(z);
  if (next === state.zoom[kind]) return;
  state = { ...state, zoom: { ...state.zoom, [kind]: next } };
  emit();
}

export function getZoom(kind: ViewKind): number {
  return state.zoom[kind];
}

/** Zoom of one view (re-renders on change). */
export function useZoom(kind: ViewKind): number {
  return useSyncExternalStore(
    subscribe,
    () => state.zoom[kind],
    () => 1,
  );
}

export function setPlanLayer(key: keyof PlanLayers, on: boolean): void {
  if (state.plan[key] === on) return;
  state = { ...state, plan: { ...state.plan, [key]: on } };
  emit();
}

const planSnapshot = () => state.plan;

/** Layers shown on the plan (re-renders on change). */
export function usePlanLayers(): PlanLayers {
  return useSyncExternalStore(subscribe, planSnapshot, planSnapshot);
}
