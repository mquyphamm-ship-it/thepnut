import { describe, expect, it } from 'vitest';
import { blockedNotice, blockingErrors, headerStatus } from './shell';

const NBSP = '\u00a0';
const txt = (vi: string) => ({ vi, en: vi });
const valid = (allOk: boolean, failCount = 0) => ({ ok: true, errors: [], allOk, failCount });
const invalid = (n: number) => ({ ok: false, errors: Array.from({ length: n }, (_, i) => txt(`e${i}`)), allOk: false, failCount: 0 });

describe('header status chip', () => {
  it('reads in sentence case, in both languages', () => {
    expect(headerStatus(valid(true), 'input', 'vi')).toEqual({ st: 'ok', text: 'Đạt' });
    expect(headerStatus(valid(true), 'bim', 'en')).toEqual({ st: 'ok', text: 'Pass' });
    expect(headerStatus(valid(false, 2), 'input', 'vi')).toEqual({ st: 'fail', text: `Không đạt · 2${NBSP}mục` });
    expect(headerStatus(valid(false, 1), 'input', 'en')).toEqual({ st: 'fail', text: `Fail · 1${NBSP}item` });
    expect(headerStatus(valid(false, 3), 'input', 'en')?.text).toBe(`Fail · 3${NBSP}items`);
    expect(headerStatus(invalid(3), 'input', 'vi')).toEqual({ st: 'fail', text: `3${NBSP}lỗi số liệu` });
    expect(headerStatus(invalid(1), 'bim', 'en')?.text).toBe(`1${NBSP}input error`);
    expect(headerStatus(invalid(2), 'bim', 'en')?.text).toBe(`2${NBSP}input errors`);
  });

  it('never shouts: no capitals beyond the first letter', () => {
    for (const r of [valid(true), valid(false, 4), invalid(2)])
      for (const lang of ['vi', 'en'] as const) {
        const t = headerStatus(r, 'input', lang)!.text;
        expect(t.slice(1)).toBe(t.slice(1).toLowerCase());
      }
  });

  it('is hidden on the analysis page, whose title row carries the verdict', () => {
    expect(headerStatus(valid(true), 'analysis', 'vi')).toBeNull();
    expect(headerStatus(valid(false, 2), 'analysis', 'en')).toBeNull();
  });

  it('counts at least one blocking error while the result is not ok', () => {
    expect(blockingErrors({ ok: true, errors: [] })).toBe(0);
    expect(blockingErrors({ ok: false, errors: [] })).toBe(1);
    expect(blockingErrors({ ok: false, errors: [txt('a'), txt('b')] })).toBe(2);
    expect(headerStatus({ ok: false, errors: [], allOk: false, failCount: 0 }, 'input', 'vi')?.text).toBe(`1${NBSP}lỗi số liệu`);
  });
});

describe('blocked notice', () => {
  it('is one sentence with the count glued to its word', () => {
    expect(blockedNotice(3, 'vi')).toBe(`Chưa phân tích được: còn 3${NBSP}lỗi số liệu.`);
    expect(blockedNotice(1, 'en')).toBe(`Cannot analyse yet: 1${NBSP}input error left.`);
    expect(blockedNotice(2, 'en')).toBe(`Cannot analyse yet: 2${NBSP}input errors left.`);
  });
});
