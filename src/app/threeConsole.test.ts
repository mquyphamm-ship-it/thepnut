import { afterEach, describe, expect, it, vi } from 'vitest';
import { filterThreeConsole, installThreeConsoleFilter, isSilencedThreeMessage, threeDefaultConsole, type ThreeConsoleFn } from './threeConsole';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('three.js console filter', () => {
  it('silences only the THREE.Clock messages', () => {
    expect(isSilencedThreeMessage('THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.')).toBe(true);
    expect(isSilencedThreeMessage('THREE.WebGLRenderer: Context Lost.')).toBe(false);
    expect(isSilencedThreeMessage('THREE.Timer: something')).toBe(false);
    expect(isSilencedThreeMessage('Clock')).toBe(false);
    expect(isSilencedThreeMessage(undefined)).toBe(false);
  });

  it('passes every other message, with its type and parameters, to the next console function', () => {
    const next = vi.fn<ThreeConsoleFn>();
    const fn = filterThreeConsole(next);
    fn('warn', 'THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.');
    expect(next).not.toHaveBeenCalled();
    fn('warn', 'THREE.WebGLProgram: Shader Error', 42);
    fn('error', 'THREE.WebGLRenderer: Context Lost.');
    fn('log', 'THREE.WebGLRenderer: 187');
    expect(next.mock.calls).toEqual([
      ['warn', 'THREE.WebGLProgram: Shader Error', 42],
      ['error', 'THREE.WebGLRenderer: Context Lost.'],
      ['log', 'THREE.WebGLRenderer: 187'],
    ]);
  });

  it('prints like three does when no console function was set', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    threeDefaultConsole('warn', 'THREE.Foo: bar', 1);
    expect(warn).toHaveBeenCalledWith('THREE.Foo: bar', 1);
    const err = new Error('THREE.TSL: x');
    threeDefaultConsole('error', 'THREE.TSL: x', { isStackTrace: true, getError: () => err });
    expect(error).toHaveBeenCalledWith(err);
  });

  it('wraps the current console function once (a second install keeps the same filter)', () => {
    let current: ThreeConsoleFn | null = null;
    const set = vi.fn((fn: ThreeConsoleFn) => {
      current = fn;
    });
    installThreeConsoleFilter(() => current, set);
    installThreeConsoleFilter(() => current, set);
    expect(set).toHaveBeenCalledTimes(1);

    const app = vi.fn<ThreeConsoleFn>();
    current = app;
    installThreeConsoleFilter(() => current, set);
    current!('warn', 'THREE.Clock: deprecated');
    current!('warn', 'THREE.Other: kept');
    expect(app.mock.calls).toEqual([['warn', 'THREE.Other: kept']]);
  });
});
