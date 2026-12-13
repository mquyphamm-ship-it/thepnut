/**
 * Shared positions of the cut lines (as the tool's state.y0 / state.x0): the plan and the elevation show where
 * the sections are taken, the section views move them. null = default (cap middle for A–A, left pile for B–B).
 * Values are in mm from the column centre; views clamp them to the current cap.
 */
import { useSyncExternalStore } from 'react';

export interface CutState {
  /** A–A: y of the cut plane (section along L). */
  y: number | null;
  /** B–B: x of the cut plane (section along B). */
  x: number | null;
}

let state: CutState = { y: null, x: null };
const listeners = new Set<() => void>();

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const snapshot = () => state;

export function setCuts(patch: Partial<CutState>): void {
  const next = { ...state, ...patch };
  if (next.x === state.x && next.y === state.y) return;
  state = next;
  for (const fn of listeners) fn();
}

/** Current cut positions (re-renders on change). */
export function useCuts(): CutState {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
