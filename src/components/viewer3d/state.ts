/**
 * State of the 3D view that must survive a tab switch (DrawingCard re-mounts the view per tab), kept while the page
 * is open, as the 2D zoom levels (drawings/viewState.ts): visible layers, the last preset view, the wide layout.
 */
import { useSyncExternalStore } from 'react';
import { DEFAULT_LAYERS_3D, type Layers3D, type View3D } from './options';

export interface Scene3DState {
  layers: Layers3D;
  view: View3D;
  /** The 3D view takes the whole row of the analysis board ([data-an-wide], analysis.css). */
  wide: boolean;
}

const INITIAL: Scene3DState = { layers: { ...DEFAULT_LAYERS_3D }, view: '3d', wide: false };

let state: Scene3DState = INITIAL;
const listeners = new Set<() => void>();

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const snapshot = () => state;
const emit = () => {
  for (const fn of listeners) fn();
};

export function getScene3DState(): Scene3DState {
  return state;
}

/** Sets the layers (a value or an updater, as React's setState). */
export function setLayers3D(next: Layers3D | ((l: Layers3D) => Layers3D)): void {
  const value = typeof next === 'function' ? next(state.layers) : next;
  if (value === state.layers) return;
  state = { ...state, layers: value };
  emit();
}

export function setView3D(view: View3D): void {
  if (view === state.view) return;
  state = { ...state, view };
  emit();
}

export function setWide3D(wide: boolean): void {
  if (wide === state.wide) return;
  state = { ...state, wide };
  emit();
}

/** Back to the defaults (tests). */
export function resetScene3DState(): void {
  state = { ...INITIAL, layers: { ...DEFAULT_LAYERS_3D } };
  emit();
}

/** Current 3D view state (re-renders on change). */
export function useScene3DState(): Scene3DState {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
