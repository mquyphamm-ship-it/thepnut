/**
 * Language helpers. The engine fills every user-facing text as Txt = { vi, en }.
 * Feature modules keep their OWN string tables inside their own files:
 *
 *   const S = { vi: { title: 'Bản vẽ' }, en: { title: 'Drawings' } };
 *   const s = useStrings(S);   // → S.vi or S.en
 *   const { tx } = useUi();    // tx(check.title)
 */
import { useUi } from './app/store';
import type { Lang, Txt } from './core/types';

export type { Lang, Txt };

/** Current UI language. */
export function useLang(): Lang {
  return useUi().lang;
}

/** Text of a Txt in a language (falls back to Vietnamese, then ''). */
export const tx = (t: Txt, lang: Lang): string => (t ? (t[lang] ?? t.vi ?? '') : '');

/** Builds a Txt: txt('Chiều cao đài', 'Cap depth'). */
export const txt = (vi: string, en: string): Txt => ({ vi, en });

/** Picks the table of the current language from a local { vi, en } string table. */
export function useStrings<T>(table: Record<Lang, T>): T {
  return table[useUi().lang];
}
