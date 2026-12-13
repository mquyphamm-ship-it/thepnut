/**
 * The presenter's place kept across a deep link (src/bim/ui/session.ts): stored for the tab, brought back only for the
 * same design, and never a crash when storage is missing, full or holds something else.
 */
import { describe, expect, it } from 'vitest';
import { REFERENCE_INPUT } from '../../core/defaults';
import { fixtureModel } from './fixture';
import { clearSession, designPrint, matchingSession, readSession, saveSession, SESSION_KEY, type BimSession } from './session';
import { DEFAULT_PREFS, initialState, placeOf, reduce } from './state';

/** In-memory sessionStorage. */
function memory() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

const model = fixtureModel();
const place = placeOf(reduce(initialState(DEFAULT_PREFS, model, 1600), { type: 'select', id: 'pile:P1' }));
const session = (print = designPrint(REFERENCE_INPUT), source = 'current'): BimSession => ({ v: 1, source, print, place });

describe('design print', () => {
  it('equal inputs give equal prints; any change gives another', () => {
    expect(designPrint(REFERENCE_INPUT)).toBe(designPrint(structuredClone(REFERENCE_INPUT)));
    expect(designPrint({ ...REFERENCE_INPUT, H: REFERENCE_INPUT.H + 1 })).not.toBe(designPrint(REFERENCE_INPUT));
    expect(designPrint(REFERENCE_INPUT)).toMatch(/^[0-9a-z]+-[0-9a-z]+$/);
  });

  it('an input JSON cannot write gives no print (never a match)', () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(designPrint(loop)).toBe('');
    expect(matchingSession(session(''), () => '')).toBeNull();
  });
});

describe('session store', () => {
  it('saves, reads back and clears under one key', () => {
    const st = memory();
    expect(readSession(st)).toBeNull();
    saveSession(session(), st);
    expect([...st.m.keys()]).toEqual([SESSION_KEY]);
    expect(readSession(st)).toEqual(session());
    clearSession(st);
    expect(readSession(st)).toBeNull();
  });

  it('ignores what it did not write', () => {
    const st = memory();
    for (const raw of ['{', 'null', '42', '{"v":2,"source":"current","print":"a","place":{}}', '{"v":1,"source":"current","print":"a"}']) {
      st.m.set(SESSION_KEY, raw);
      expect(readSession(st)).toBeNull();
    }
  });

  it('missing or blocked storage: nothing is kept and nothing throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(() => saveSession(session(), broken)).not.toThrow();
    expect(readSession(broken)).toBeNull();
    expect(() => clearSession(broken)).not.toThrow();
    expect(readSession(null)).toBeNull();
  });

  it('comes back only for the same design (an edit or Auto-fix meanwhile opens the page fresh)', () => {
    const print = designPrint(REFERENCE_INPUT);
    const printOf = (src: string) => (src === 'current' ? print : 'other');
    expect(matchingSession(session(), printOf)).toEqual(session());
    expect(matchingSession(session(designPrint({ ...REFERENCE_INPUT, D: REFERENCE_INPUT.D + 50 })), printOf)).toBeNull();
    expect(matchingSession(session(print, 'REF_2PILE'), printOf)).toBeNull();
    expect(matchingSession(null, printOf)).toBeNull();
  });
});
