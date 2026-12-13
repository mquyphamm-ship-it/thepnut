/**
 * Pure copy helpers of the app shell (src/App.tsx): the one global status chip and the blocked-analysis notice.
 * Sentence case, numbers glued to their word with a no-break space (a count never ends a line on its own).
 */
import type { DesignResult, Lang } from '../core/types';
import type { Route } from './store';

const NBSP = '\u00a0';

export interface HeaderStatus {
  st: 'ok' | 'fail';
  text: string;
}

/** Number of blocking input errors, counted like the input page: at least 1 while the result is not ok. */
export function blockingErrors(result: Pick<DesignResult, 'ok' | 'errors'>): number {
  return result.ok ? 0 : Math.max(1, result.errors.length);
}

const STATUS = {
  vi: {
    ok: 'Đạt',
    fail: (n: number) => `Không đạt · ${n}${NBSP}mục`,
    invalid: (n: number) => `${n}${NBSP}lỗi số liệu`,
  },
  en: {
    ok: 'Pass',
    fail: (n: number) => `Fail · ${n}${NBSP}item${n === 1 ? '' : 's'}`,
    invalid: (n: number) => `${n}${NBSP}input error${n === 1 ? '' : 's'}`,
  },
} as const;

/**
 * The header's status chip: 'Đạt' / 'Không đạt · n mục' / 'n lỗi số liệu' (en 'Pass' / 'Fail · n items' /
 * 'n input errors'). Null on the analysis page, whose title row carries the verdict (one verdict per screen).
 */
export function headerStatus(result: Pick<DesignResult, 'ok' | 'errors' | 'allOk' | 'failCount'>, route: Route, lang: Lang): HeaderStatus | null {
  if (route === 'analysis') return null;
  const s = STATUS[lang];
  if (!result.ok) return { st: 'fail', text: s.invalid(blockingErrors(result)) };
  return result.allOk ? { st: 'ok', text: s.ok } : { st: 'fail', text: s.fail(result.failCount) };
}

/** The floating notice when the analysis is asked for with input errors (one sentence; the action finds the field). */
export function blockedNotice(n: number, lang: Lang): string {
  return lang === 'vi'
    ? `Chưa phân tích được: còn ${n}${NBSP}lỗi số liệu.`
    : `Cannot analyse yet: ${n}${NBSP}input error${n === 1 ? '' : 's'} left.`;
}
