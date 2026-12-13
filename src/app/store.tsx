/* eslint-disable react/only-export-components -- the module contract puts the provider and its hooks together */
/**
 * App state: the design input (persisted), the computed result, the hash route and the UI preferences.
 *
 *   <AppProvider> … </AppProvider>
 *   const { input, update, replace, result } = useDesign();
 *   const { route, go } = useRoute();          // '#/nhap-lieu' ⇄ 'input', '#/phan-tich' ⇄ 'analysis', '#/bim' ⇄ 'bim'
 *   const { lang, setLang, theme, setTheme, tx } = useUi();
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { REFERENCE_INPUT } from '../core/defaults';
import { calculate } from '../core/engine';
import type { DesignInput, DesignResult, Lang, Txt } from '../core/types';

/** 'bim' = the BIM 4D demo workspace (outside the two-step flow of spec §2). */
export type Route = 'input' | 'analysis' | 'bim';
export type Theme = 'light' | 'dark';

/** localStorage keys (index.html reads the theme and language keys before the first paint). */
export const STORAGE_KEYS = {
  input: 'pilecap.v2.input',
  lang: 'pilecap.v2.lang',
  theme: 'pilecap.v2.theme',
} as const;

export const ROUTE_HASH: Record<Route, string> = {
  input: '#/nhap-lieu',
  analysis: '#/phan-tich',
  bim: '#/bim',
};

// ─────────────────────────────────────────────────────────────────────────────
// Input validation for anything loaded from storage, the cloud or a file
// ─────────────────────────────────────────────────────────────────────────────

const ENUMS: Partial<Record<keyof DesignInput, readonly string[]>> = {
  standard: ['EC2', 'TCVN', 'AS3600', 'ACI318'],
  pileShape: ['SQUARE', 'CIRCULAR'],
  pileType: ['PRECAST', 'PHC', 'BORED'],
  arrangement: ['P2', 'P3', 'P4', 'P5', 'P6', 'P8', 'P9', 'CUSTOM'],
};

const NULLABLE_NUMBERS: ReadonlySet<string> = new Set(['pileCapacity', 'sMaxOverride']);

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Returns a complete schema-2 DesignInput built from `value`, or null when `value` is not a schema-2 design.
 * Every field of REFERENCE_INPUT is taken from `value` when it has the right type, otherwise from REFERENCE_INPUT
 * (so a design saved by an older build still opens, and a corrupt field cannot crash the engine).
 */
export function sanitizeDesignInput(value: unknown): DesignInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (v.schema !== 2) return null;
  const ref = REFERENCE_INPUT as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = { ...ref };
  for (const [key, given] of Object.entries(v)) {
    if (!(key in ref)) {
      // optional fields added after REFERENCE_INPUT was written: keep JSON-safe values as they are
      if (given === null || ['string', 'number', 'boolean'].includes(typeof given)) out[key] = given;
      continue;
    }
    const base = ref[key];
    const allowed = ENUMS[key as keyof DesignInput];
    if (allowed) {
      if (typeof given === 'string' && allowed.includes(given)) out[key] = given;
    } else if (NULLABLE_NUMBERS.has(key) || base === null) {
      if (given === null || isFiniteNumber(given)) out[key] = given;
    } else if (typeof base === 'number') {
      if (isFiniteNumber(given)) out[key] = given;
    } else if (typeof base === 'string' || typeof base === 'boolean') {
      if (typeof given === typeof base) out[key] = given;
    } else if (key === 'piles') {
      if (Array.isArray(given)) {
        const piles = given
          .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object')
          .filter((p) => isFiniteNumber(p.x) && isFiniteNumber(p.y))
          .map((p, i) => ({ id: typeof p.id === 'string' && p.id ? p.id : `P${i + 1}`, x: p.x as number, y: p.y as number }));
        if (piles.length > 0 || given.length === 0) out.piles = piles;
      }
    }
  }
  out.schema = 2;
  return out as unknown as DesignInput;
}

/** True when `value` is (or can be repaired into) a schema-2 DesignInput. */
export function isDesignInputV2(value: unknown): boolean {
  return sanitizeDesignInput(value) !== null;
}

function loadInput(): DesignInput {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.input);
    if (raw) {
      const parsed = sanitizeDesignInput(JSON.parse(raw));
      if (parsed) return parsed;
    }
  } catch {
    /* unreadable storage: fall back to the reference example */
  }
  return REFERENCE_INPUT;
}

function readStored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v !== null && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* quota / private mode: keep working in memory */
  }
}

function readRoute(): Route {
  if (typeof window === 'undefined') return 'input';
  const h = window.location.hash;
  if (h.startsWith(ROUTE_HASH.analysis)) return 'analysis';
  if (h.startsWith(ROUTE_HASH.bim)) return 'bim';
  return 'input';
}

// ─────────────────────────────────────────────────────────────────────────────
// Contexts
// ─────────────────────────────────────────────────────────────────────────────

export interface DesignContextValue {
  input: DesignInput;
  /** Shallow-merge a patch, or map the previous input to a new one. */
  update: (patch: Partial<DesignInput> | ((prev: DesignInput) => DesignInput)) => void;
  /** Replace the whole input (preset, cloud load, Auto-fix "Áp dụng"). */
  replace: (input: DesignInput) => void;
  /** calculate(input), memoised. */
  result: DesignResult;
}

export interface RouteContextValue {
  route: Route;
  /** Navigate (adds a history entry; replace = true rewrites the current one). */
  go: (route: Route, opts?: { replace?: boolean }) => void;
}

export interface UiContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  /** Text in the current language. */
  tx: (t: Txt) => string;
}

const DesignContext = createContext<DesignContextValue | null>(null);
const RouteContext = createContext<RouteContextValue | null>(null);
const UiContext = createContext<UiContextValue>({
  lang: 'vi',
  setLang: () => {},
  theme: 'light',
  setTheme: () => {},
  tx: (t) => t?.vi ?? '',
});

export function AppProvider({ children }: { children: ReactNode }) {
  // ── design ──
  const [input, setInput] = useState<DesignInput>(loadInput);
  const update = useCallback<DesignContextValue['update']>((patch) => {
    setInput((prev) => (typeof patch === 'function' ? patch(prev) : { ...prev, ...patch }));
  }, []);
  const replace = useCallback((next: DesignInput) => setInput(next), []);
  const result = useMemo(() => calculate(input), [input]);
  useEffect(() => {
    writeStored(STORAGE_KEYS.input, JSON.stringify(input));
  }, [input]);
  const design = useMemo<DesignContextValue>(() => ({ input, update, replace, result }), [input, update, replace, result]);

  // ── route ──
  const [route, setRoute] = useState<Route>(readRoute);
  useEffect(() => {
    // Default route. Leave any other hash alone (e.g. the #access_token=… of a Supabase sign-in link).
    const h = window.location.hash;
    if (h === '' || h === '#' || h === '#/') window.history.replaceState(window.history.state, '', ROUTE_HASH.input);
    const onHash = () => setRoute(readRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const go = useCallback<RouteContextValue['go']>((next, opts) => {
    const hash = ROUTE_HASH[next];
    if (window.location.hash !== hash) {
      if (opts?.replace) window.history.replaceState(window.history.state, '', hash);
      else window.location.hash = hash;
    }
    setRoute(next);
  }, []);
  const routeValue = useMemo<RouteContextValue>(() => ({ route, go }), [route, go]);

  // ── ui ──
  const [lang, setLangState] = useState<Lang>(() => readStored<Lang>(STORAGE_KEYS.lang, ['vi', 'en'], 'vi'));
  const [theme, setThemeState] = useState<Theme>(() => readStored<Theme>(STORAGE_KEYS.theme, ['light', 'dark'], 'light'));
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    writeStored(STORAGE_KEYS.lang, l);
  }, []);
  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    writeStored(STORAGE_KEYS.theme, t);
  }, []);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useLayoutEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const tx = useCallback((t: Txt) => (t ? (t[lang] ?? t.vi ?? '') : ''), [lang]);
  const ui = useMemo<UiContextValue>(() => ({ lang, setLang, theme, setTheme, tx }), [lang, setLang, theme, setTheme, tx]);

  return (
    <UiContext.Provider value={ui}>
      <RouteContext.Provider value={routeValue}>
        <DesignContext.Provider value={design}>{children}</DesignContext.Provider>
      </RouteContext.Provider>
    </UiContext.Provider>
  );
}

export function useDesign(): DesignContextValue {
  const v = useContext(DesignContext);
  if (!v) throw new Error('useDesign() must be used inside <AppProvider>');
  return v;
}

export function useRoute(): RouteContextValue {
  const v = useContext(RouteContext);
  if (!v) throw new Error('useRoute() must be used inside <AppProvider>');
  return v;
}

/** Language, theme and tx(). Works outside <AppProvider> too (Vietnamese, light). */
export function useUi(): UiContextValue {
  return useContext(UiContext);
}
