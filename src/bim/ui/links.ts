/**
 * Links from the 4D page to the analysis drawings: the analysis page opens on the drawing tab stored under
 * 'pilecap.v2.analysisTab' (src/pages/AnalysisPage.tsx reads it), so a link writes the tab, then routes there.
 */
import type { BimCategory } from '../types';
import type { AnalysisTab } from './chapters';

export const ANALYSIS_TAB_KEY = 'pilecap.v2.analysisTab';

/** The drawing that shows an element best; null for what no drawing shows (pit, machines, site). */
export const CATEGORY_TAB: Record<BimCategory, AnalysisTab | null> = {
  site: null,
  excavation: null,
  machine: null,
  pile: 'plan',
  pileHead: 'elev',
  lean: 'elev',
  bottomX: 'plan',
  bottomY: 'plan',
  burstX: 'elev',
  burstY: 'secB',
  formwork: '3d',
  cap: 'elev',
  column: 'elev',
  strut: 'elev',
  tie: 'elev',
  node: 'elev',
  force: 'elev',
};

/** Stores the drawing tab the analysis page opens on (storage blocked: the page opens on its last tab). */
export function rememberAnalysisTab(tab: AnalysisTab): void {
  try {
    localStorage.setItem(ANALYSIS_TAB_KEY, tab);
  } catch {
    /* private mode / blocked storage */
  }
}
