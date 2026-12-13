/**
 * three.js console filter. @react-three/fiber 9.8 still creates a THREE.Clock in the store of every <Canvas>, and three
 * r183+ warns from the Clock constructor ("THREE.Clock: This module has been deprecated. Please use THREE.Timer
 * instead.") on each mount of the analysis 3D tab and of the BIM viewport. Only messages starting with 'THREE.Clock'
 * are dropped; every other three.js log, warning and error reaches the console exactly as three prints it.
 *
 * Installed on import (idempotent, also across HMR re-runs). three.js is code-split: this module is imported by the
 * lazy modules that mount a Canvas (the 3D tab and the BIM page loader), never by the start bundle.
 */
import { getConsoleFunction, setConsoleFunction } from 'three';

export type ThreeConsoleType = 'log' | 'warn' | 'error';
export type ThreeConsoleFn = (type: ThreeConsoleType, message: string, ...params: unknown[]) => void;

/** Marks the filter so a second import does not wrap it again. */
const MARK = Symbol.for('pilecap.threeConsoleFilter');
type MarkedFn = ThreeConsoleFn & { [MARK]?: true };

/** The only three.js messages the app drops. */
export const isSilencedThreeMessage = (message: unknown): boolean => typeof message === 'string' && message.startsWith('THREE.Clock');

/** three's own output when no console function is set (a TSL stack trace is printed as an Error, as three does). */
export const threeDefaultConsole: ThreeConsoleFn = (type, message, ...params) => {
  const trace = params[0] as { isStackTrace?: boolean; getError?: (m: string) => unknown } | undefined;
  if (type !== 'log' && trace && trace.isStackTrace && typeof trace.getError === 'function') {
    console[type](trace.getError(message));
    return;
  }
  console[type](message, ...params);
};

/** A console function that drops the silenced messages and passes everything else to `next`. */
export function filterThreeConsole(next: ThreeConsoleFn): ThreeConsoleFn {
  const fn: MarkedFn = (type, message, ...params) => {
    if (isSilencedThreeMessage(message)) return;
    next(type, message, ...params);
  };
  fn[MARK] = true;
  return fn;
}

/** Installs the filter in front of three's current console function (or its default output). */
export function installThreeConsoleFilter(
  get: () => ThreeConsoleFn | null = getConsoleFunction as () => ThreeConsoleFn | null,
  set: (fn: ThreeConsoleFn) => void = setConsoleFunction,
): void {
  const prev = get() as MarkedFn | null;
  if (prev && prev[MARK]) return;
  set(filterThreeConsole(prev ?? threeDefaultConsole));
}

installThreeConsoleFilter();
