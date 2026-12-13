/** Links from the 4D page to the analysis drawings: every element category maps to a drawing tab the analysis page
 * accepts (or to none), and the tab is stored under the key the analysis page reads. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DRAWING_TABS } from '../../components/analysis/model';
import { BIM_CATEGORIES } from '../types';
import { CHAPTERS } from './chapters';
import { ANALYSIS_TAB_KEY, CATEGORY_TAB, rememberAnalysisTab } from './links';

afterEach(() => vi.unstubAllGlobals());

describe('drawing links', () => {
  it('every category has an entry; each tab is one the analysis page opens', () => {
    for (const c of BIM_CATEGORIES) {
      expect(c in CATEGORY_TAB, c).toBe(true);
      const tab = CATEGORY_TAB[c];
      if (tab !== null) expect(DRAWING_TABS).toContain(tab);
    }
    // what no drawing shows has no link
    for (const c of ['site', 'excavation', 'machine'] as const) expect(CATEGORY_TAB[c]).toBeNull();
    // the chapter links too
    for (const ch of CHAPTERS) expect(DRAWING_TABS).toContain(ch.analysisTab);
  });

  it('remembers the tab under the analysis page key, and survives blocked storage', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    rememberAnalysisTab('secB');
    expect(ANALYSIS_TAB_KEY).toBe('pilecap.v2.analysisTab');
    expect(store.get(ANALYSIS_TAB_KEY)).toBe('secB');
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {},
    });
    expect(() => rememberAnalysisTab('plan')).not.toThrow();
  });
});
