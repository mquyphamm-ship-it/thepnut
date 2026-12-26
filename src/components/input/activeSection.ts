/**
 * The group of the input form being shown (user request 26/12/2026: the groups 1–6 are tabs, one shown at a time, so
 * each has room). Shared by the tab strip, the page and the "go to field" helpers (dom.ts), kept for the session
 * (sessionStorage) so a return from the analysis page reopens the same tab.
 */
import { useSyncExternalStore } from 'react';
import { SECTION_IDS, type SectionId } from './model';

const KEY = 'pilecap.v2.inputSection';

function read(): SectionId {
  try {
    const v = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(KEY) : null;
    if (v && (SECTION_IDS as readonly string[]).includes(v)) return v as SectionId;
  } catch {
    /* storage blocked */
  }
  return 'materials';
}

let current: SectionId = read();
const listeners = new Set<() => void>();

export function getActiveSection(): SectionId {
  return current;
}

export function setActiveSection(id: SectionId): void {
  if (id === current) return;
  current = id;
  try {
    sessionStorage.setItem(KEY, id);
  } catch {
    /* ignore */
  }
  for (const l of listeners) l();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useActiveSection(): SectionId {
  return useSyncExternalStore(subscribe, getActiveSection, getActiveSection);
}

/** DOM ids of a tab and its panel (aria-controls / aria-labelledby). */
export const tabDomId = (id: SectionId) => `ip-tab-${id}`;
export const PANEL_DOM_ID = 'ip-panel';
