/**
 * Pure helpers of the analysis page (display only): the checks closest to their limit, group peaks, value texts with
 * glued units, report section summaries and Auto-fix diff rows.
 */
import { describe, expect, it } from 'vitest';
import { REFERENCE_INPUT } from '../../core/defaults';
import { calculate } from '../../core/engine';
import { NBSP } from '../../core/format';
import { buildReport } from '../../core/report';
import type { Check } from '../../core/types';
import { checkValueText, glueTitleTail, groupChecks, groupPeak, nearestLimit, parseChange, ratioPct, reportSummary, unitSuffix } from './model';

const REF = calculate(REFERENCE_INPUT);

const chk = (id: string, ratio: number, extra: Partial<Check> = {}): Check => ({
  id,
  group: 'STRUT',
  title: { vi: id, en: id },
  demand: ratio,
  capacity: 1,
  unit: '',
  ratio,
  status: ratio > 1 ? 'fail' : 'ok',
  ...extra,
});

describe('glueTitleTail', () => {
  it('keeps a short last part with the word before it', () => {
    expect(glueTitleTail('Nút C-C-C · mặt thanh chống A3 · P1')).toBe(`Nút C-C-C · mặt thanh chống A3${NBSP}·${NBSP}P1`);
    expect(glueTitleTail('C-C-C node · strut face A3 · P12')).toBe(`C-C-C node · strut face A3${NBSP}·${NBSP}P12`);
  });
  it('leaves longer last parts and titles without one alone', () => {
    expect(glueTitleTail('Thép đáy X · chịu lực giằng')).toBe('Thép đáy X · chịu lực giằng');
    expect(glueTitleTail('Nút C-C-C · mặt bên A2 (phương X)')).toBe('Nút C-C-C · mặt bên A2 (phương X)');
    expect(glueTitleTail('Chiều cao đài')).toBe('Chiều cao đài');
  });
});

describe('nearestLimit', () => {
  it('lists the highest finite ratios first, the engine order breaking ties', () => {
    const list = [chk('a', 0.5), chk('b', 0.97), chk('c', Infinity), chk('cct.chosen', 2), chk('d', 0.97), chk('e', NaN), chk('f', 0.8)];
    expect(nearestLimit(list).map((c) => c.id)).toEqual(['b', 'd', 'f', 'a']);
    expect(nearestLimit(list, 2).map((c) => c.id)).toEqual(['b', 'd']);
    expect(nearestLimit([], 4)).toEqual([]);
  });

  it('matches the ratios of the reference design (no value is recomputed)', () => {
    const near = nearestLimit(REF.checks);
    expect(near).toHaveLength(4);
    const ranked = REF.checks
      .filter((c) => c.id !== 'cct.chosen' && Number.isFinite(c.ratio))
      .map((c) => c.ratio)
      .sort((a, b) => b - a);
    expect(near.map((c) => c.ratio)).toEqual(ranked.slice(0, 4));
    for (const c of near) expect(REF.checks).toContain(c);
  });
});

describe('groupPeak', () => {
  it('takes the largest ratio of a group, infinity included, and skips the chosen option', () => {
    expect(groupPeak([chk('a', 0.4), chk('b', 0.9)])?.id).toBe('b');
    expect(groupPeak([chk('a', 0.4), chk('b', Infinity)])?.id).toBe('b');
    expect(groupPeak([chk('cct.chosen', 3), chk('a', 0.2)])?.id).toBe('a');
    expect(groupPeak([chk('cct.chosen', 3)])).toBeNull();
    expect(groupPeak([chk('x', NaN)])).toBeNull();
  });

  it('gives every group of the reference design a peak', () => {
    for (const g of groupChecks(REF.checks)) {
      const peak = groupPeak(g.checks);
      if (g.checks.some((c) => c.id !== 'cct.chosen' && !Number.isNaN(c.ratio))) expect(peak).not.toBeNull();
    }
  });
});

describe('value texts', () => {
  it('glues degrees and puts a no-break space before other units', () => {
    expect(unitSuffix('°')).toBe('°');
    expect(unitSuffix('MPa')).toBe(`${NBSP}MPa`);
    expect(unitSuffix('')).toBe('');
    expect(checkValueText({ demand: 53.96, capacity: 70, unit: '°', ratio: 0.77, status: 'ok' })).toBe('53.96 ≤ 70.00°');
    expect(checkValueText({ demand: 18.4, capacity: 19.04, unit: 'MPa', ratio: 0.966, status: 'ok' })).toBe(`18.40 ≤ 19.04${NBSP}MPa`);
    expect(checkValueText({ demand: 5, capacity: 4, unit: 'mm', ratio: 1.25, status: 'fail' })).toBe(`5 > 4${NBSP}mm`);
    expect(ratioPct(0.966)).toBe(`97${NBSP}%`);
    expect(ratioPct(Infinity)).toBe('∞');
  });
});

describe('reportSummary', () => {
  it('counts every row, subsections included, and keeps the worst status', () => {
    const t = { vi: '', en: '' };
    expect(reportSummary({ rows: [{ label: t }, { label: t, status: 'ok' }] })).toEqual({ rows: 2, worst: 'ok' });
    expect(reportSummary({ rows: [{ label: t, status: 'warn' }], subsections: [{ title: t, rows: [{ label: t, status: 'ok' }, { label: t, status: 'fail' }] }] })).toEqual({
      rows: 3,
      worst: 'fail',
    });
    expect(reportSummary({ rows: [{ label: t }] })).toEqual({ rows: 1, worst: null });
  });

  it('summarises every section of the reference note', () => {
    const report = buildReport(REF);
    expect(report.length).toBeGreaterThan(0);
    for (const sec of report) {
      const sum = reportSummary(sec);
      expect(sum.rows).toBe(sec.rows.length + (sec.subsections ?? []).reduce((a, s) => a + s.rows.length, 0));
      if (REF.allOk) expect(sum.worst === null || sum.worst === 'ok' || sum.worst === 'warn').toBe(true);
    }
  });
});

describe('parseChange', () => {
  it('splits an Auto-fix change into label, old and new value, the unit shared', () => {
    expect(parseChange('φ thép đáy: 25 → 20 mm')).toEqual({ label: 'φ thép đáy', from: `25${NBSP}mm`, to: `20${NBSP}mm` });
    expect(parseChange('H: 1300 mm → 1500 mm')).toEqual({ label: 'H', from: `1300${NBSP}mm`, to: `1500${NBSP}mm` });
    expect(parseChange('Bê tông đài: C40/50 → C45/55')).toEqual({ label: 'Bê tông đài', from: 'C40/50', to: 'C45/55' });
    expect(parseChange('Cap concrete: C40/50 → C50/60')?.to).toBe('C50/60');
  });

  it('leaves any other text alone', () => {
    expect(parseChange('Giữ nguyên thiết kế')).toBeNull();
    expect(parseChange('a → b')).toBeNull();
  });
});
