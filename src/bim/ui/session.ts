/**
 * The presenter's place on the 4D page, kept for the browser tab while they visit the analysis page (a "Xem trên …"
 * deep link, the top bar, the browser's back button) and brought back when they return: the day, the selection, the
 * layers, the cut, the view, the drawers, and the model source. Stored in sessionStorage under one key, read once.
 *
 * It is only brought back for the same design: the model source and a fingerprint of its input must match, so an
 * Auto-fix or an edit made meanwhile opens the page fresh. Playback never resumes by itself.
 */
import type { BimPlace } from './state';

export const SESSION_KEY = 'pilecap.v2.bimSession';

export interface BimSession {
  v: 1;
  /** Model source ('current' or a preset id, src/bim/ui/source.ts). */
  source: string;
  /** Fingerprint of the source's design input (designPrint). */
  print: string;
  place: BimPlace;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): StorageLike | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** Fingerprint of a design input (FNV-1a over its JSON): equal inputs, equal prints. */
export function designPrint(input: unknown): string {
  let json: string;
  try {
    json = JSON.stringify(input) ?? '';
  } catch {
    return '';
  }
  let h = 0x811c9dc5;
  for (let i = 0; i < json.length; i++) {
    h ^= json.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${json.length.toString(36)}-${h.toString(36)}`;
}

export function saveSession(session: BimSession, storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    /* quota / private mode: the page simply opens fresh */
  }
}

/** The stored session, or null when there is none or it is not readable. */
export function readSession(storage: StorageLike | null = defaultStorage()): BimSession | null {
  try {
    const raw = storage?.getItem(SESSION_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<BimSession> | null;
    if (!v || v.v !== 1 || typeof v.source !== 'string' || typeof v.print !== 'string' || !v.place || typeof v.place !== 'object') return null;
    return v as BimSession;
  } catch {
    return null;
  }
}

export function clearSession(storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.removeItem(SESSION_KEY);
  } catch {
    /* blocked storage */
  }
}

/** The session when it belongs to the design the page would show for its source (printOf), else null. */
export function matchingSession(session: BimSession | null, printOf: (source: string) => string): BimSession | null {
  if (!session || !session.print) return null;
  return printOf(session.source) === session.print ? session : null;
}
