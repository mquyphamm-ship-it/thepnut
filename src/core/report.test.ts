import { describe, expect, it } from 'vitest';
import { REFERENCE_INPUT } from './defaults';
import { calculate } from './engine';
import { PRESETS } from './presets';
import { ASSUMPTIONS, buildReport, reportNotes, reportToText } from './report';
import type { DesignInput, DesignResult, ReportRow, ReportSection, StandardId } from './types';

const allRows = (sections: ReportSection[]): ReportRow[] => sections.flatMap((s) => [...s.rows, ...(s.subsections ?? []).flatMap((x) => x.rows)]);

const findRow = (sections: ReportSection[], sectionId: string, symbol: string, labelPart = ''): ReportRow => {
  const sec = sections.find((s) => s.id === sectionId);
  const hit = sec && allRows([sec]).find((r) => r.symbol === symbol && (labelPart === '' || r.label.vi.includes(labelPart)));
  if (!hit) throw new Error(`row ${symbol} (${labelPart}) not found in ${sectionId}`);
  return hit;
};

/** Inputs that exercise every branch of the note: all standards, a 3 × 3 grid, moments, tension, circular bored piles. */
function variants(): { name: string; input: DesignInput }[] {
  const list: { name: string; input: DesignInput }[] = PRESETS.map((p) => ({ name: p.id, input: p.input }));
  for (const standard of ['EC2', 'TCVN', 'AS3600', 'ACI318'] as StandardId[]) {
    list.push({
      name: `P9 ${standard}`,
      input: { ...REFERENCE_INPUT, standard, steel: standard === 'ACI318' ? 420 : 500, arrangement: 'P9', sx: 1500, sy: 1500, ac: 800, bc: 800, H: 1800, Nuls: 12000, Nsls: 9000, Mx: 600, My: -900 },
    });
  }
  list.push({ name: 'P4 heavy moment (tension pile)', input: { ...REFERENCE_INPUT, arrangement: 'P4', sx: 1600, sy: 1600, Nuls: 2000, Nsls: 1500, Mx: 2600, My: 0, H: 1200 } });
  list.push({
    name: 'TCVN bored circular with self-weight and pile capacity',
    input: { ...REFERENCE_INPUT, standard: 'TCVN', concreteCap: 40, concretePile: 30, steel: 400, pileShape: 'CIRCULAR', pileType: 'BORED', boredPileReduction: true, D: 800, arrangement: 'P5', sx: 2600, sy: 2600, ac: 900, bc: 700, H: 1600, Nuls: 15000, Nsls: 11000, includeSelfWeight: true, pileCapacity: 4000, sMaxOverride: 150 },
  });
  list.push({
    name: 'custom layout, manual size',
    input: { ...REFERENCE_INPUT, arrangement: 'CUSTOM', piles: [{ id: 'P1', x: -1200, y: -700 }, { id: 'P2', x: 1300, y: -700 }, { id: 'P3', x: 200, y: 900 }], autoSize: false, L: 3400, B: 2600, H: 1400 },
  });
  return list;
}

describe('buildReport — reference 2-pile example (spec §15)', () => {
  const result = calculate(REFERENCE_INPUT);
  const report = buildReport(result);
  const text = reportToText(report, 'vi');

  it('has the seven sections of spec §11', () => {
    expect(report.map((s) => s.id)).toEqual(['s1', 's2', 's3', 's4', 's5', 's6', 's7']);
    for (const sec of report) {
      expect(sec.title.vi).not.toBe('');
      expect(sec.title.en).not.toBe('');
    }
  });

  it('prints the numbers of the reference tool', () => {
    expect(findRow(report, 's3', 'θ').value).toBeCloseTo(53.96, 2);
    expect(findRow(report, 's3', 'z').value).toBeCloseTo(1134.0, 1);
    expect(findRow(report, 's3', 'C').value).toBeCloseTo(2844.3, 1);
    expect(findRow(report, 's3', 'T').value).toBeCloseTo(1673.3, 1);
    expect(findRow(report, 's3', 'R_{P1}').value).toBeCloseTo(2300, 6);
    expect(findRow(report, 's4', 'σ_{1}', 'mặt đỉnh').value).toBeCloseTo(18.4, 2);
    expect(findRow(report, 's4', 'σ_{2x}').value).toBeCloseTo(18.59, 2);
    expect(findRow(report, 's4', 'σ_{3}').value).toBeCloseTo(18.47, 2);
    expect(findRow(report, 's4', 'σ_{1}', 'đầu cọc').value).toBeCloseTo(8.82, 2);
    expect(findRow(report, 's4', 'σ_{2}').value).toBeCloseTo(9.25, 2);
    expect(findRow(report, 's4', 'σ').value).toBeCloseTo(6.1, 2);
    expect(findRow(report, 's5', 'T_{in}').value).toBeCloseTo(593.1, 1);
    expect(findRow(report, 's5', 'A_{in,h}').value).toBeCloseTo(4535.2, 1);
    expect(findRow(report, 's5', 'ΣT_{Y}').value).toBeCloseTo(406.3, 1);
    expect(findRow(report, 's5', 'A_{force,Y}').value).toBeCloseTo(2031.6, 1);
    expect(findRow(report, 's6', 'z_{top}').value).toBeCloseTo(1039.9, 1);
    expect(findRow(report, 's6', 'z_{bot}').value).toBeCloseTo(472.9, 1);
    for (const needle of ['8Φ25', 'PA3', '4 lớp × 6Φ16', '19.04', '11.42', '475.1']) expect(text).toContain(needle);
  });

  it('marks PA3 as the chosen C-C-T option and PA1/PA2 as not considered', () => {
    const pa = (id: number) => findRow(report, 's4', `PA${id}`);
    expect(pa(3).status).toBe('ok');
    expect(pa(3).label.vi).toContain('chọn');
    expect(pa(1).status).toBeUndefined();
    expect(pa(1).label.vi).toContain('không xét');
    expect(pa(4).label.vi).toContain('không cần xét');
  });

  it('uses the material rows of the standard for §2', () => {
    const s2 = report.find((s) => s.id === 's2');
    expect(s2?.rows.map((r) => r.symbol)).toEqual(result.materials.rows.map((r) => r.symbol));
    expect(s2?.rows.map((r) => r.value)).toEqual(result.materials.rows.map((r) => r.value));
  });

  it('every pass/fail status comes from an engine check', () => {
    const fails = allRows(report).filter((r) => r.status === 'fail');
    expect(fails).toHaveLength(0);
    expect(text).toContain('ĐẠT');
  });
});

describe('buildReport — every preset, standard and layout', () => {
  for (const { name, input } of variants()) {
    it(name, () => {
      const result = calculate(input);
      expect(result.ok, result.errors.map((e) => e.vi).join(' ')).toBe(true);
      const report = buildReport(result);
      expect(report).toHaveLength(7);
      for (const lang of ['vi', 'en'] as const) {
        const text = reportToText(report, lang, reportNotes(result));
        expect(text).not.toMatch(/NaN|undefined|Infinity|\[object/);
        expect(text.length).toBeGreaterThan(2000);
      }
      for (const r of allRows(report)) {
        if (r.value !== undefined) expect(Number.isFinite(r.value), `${r.symbol} ${r.label.vi}`).toBe(true);
        expect(r.label.vi).not.toBe('');
        expect(r.label.en).not.toBe('');
      }
      // The note says FAIL exactly when the engine does.
      const failRows = allRows(report).filter((r) => r.status === 'fail').length;
      if (result.allOk) expect(failRows).toBe(0);
      else expect(failRows).toBeGreaterThan(0);
    });
  }
});

/** The few values the note re-evaluates for display must agree with what the engine stored. */
describe('display-only re-evaluations agree with the engine', () => {
  const check = (result: DesignResult) => {
    const report = buildReport(result);
    const { ac, bc } = result.input;
    for (const p of result.piles.filter((q) => q.active)) {
      const dx = Math.abs(p.x) > 0.5 ? ac / 2 : ac;
      const dy = Math.abs(p.y) > 0.5 ? bc / 2 : bc;
      const k = Math.sqrt((p.wPlan * p.bPerp) / (dx * dy));
      expect(k * (dx * Math.abs(p.ux) + dy * Math.abs(p.uy))).toBeCloseTo(p.wPlan, 6);
    }
    const s6 = report.find((s) => s.id === 's6');
    const [, xRows, yRows] = (s6?.subsections ?? []).map((s) => s.rows);
    const candidates = (rows: ReportRow[]) => Math.max(0, ...rows.filter((r) => ['n_{F}', 'n_{ρ}', 'n_{s}'].includes(r.symbol ?? '')).map((r) => r.value ?? 0));
    // Y bars: spread by zones (default, 26/12/2026) the rows n_k add up to the bars per layer; with the user's pitch
    // (no zones) the largest candidate is the number of bars per layer.
    const Y = result.burst.Y;
    if (Y.zones.length > 0) {
      const nk = yRows.filter((r) => /^n_\{[1-9]\d*\}$/.test(r.symbol ?? '')).map((r) => r.value ?? 0);
      expect(nk).toEqual(Y.zones.map((zn) => zn.n));
      expect(yRows.find((r) => r.symbol === 'n')?.value).toBe(Y.perLayer);
      expect(nk.reduce((a, b) => a + b, 0)).toBe(Y.perLayer);
    } else expect(candidates(yRows)).toBe(Y.perLayer);
    // X bars: same, unless the engine capped the layer at n_max and added layers.
    const capped = result.burst.X.notes.some((n) => n.vi.startsWith('Vượt số thanh tối đa'));
    if (!capped) expect(candidates(xRows)).toBe(result.burst.X.perLayer);
    else expect(candidates(xRows)).toBeGreaterThan(result.burst.X.perLayer);
    // n_max per bottom row is read from the engine's check
    const nMax = report.find((s) => s.id === 's3')?.subsections?.[3]?.rows.find((r) => r.symbol === 'n_{max}');
    expect(nMax?.value).toBe(result.checks.find((c) => c.id === 'bottom.X.fit')?.capacity);
  };
  for (const { name, input } of variants()) {
    it(name, () => check(calculate(input)));
  }
});

describe('reportToText and reportNotes', () => {
  it('returns nothing for an invalid design', () => {
    const bad = calculate({ ...REFERENCE_INPUT, H: -5 });
    expect(bad.ok).toBe(false);
    expect(buildReport(bad)).toEqual([]);
    expect(reportToText([], 'vi')).toBe('');
  });

  it('appends warnings, layout notes and the ten assumptions of spec §16', () => {
    const result = calculate({ ...REFERENCE_INPUT, arrangement: 'P4', sx: 1600, sy: 1600, Nuls: 2000, Nsls: 1500, Mx: 2600, H: 1200 });
    const notes = reportNotes(result);
    expect(ASSUMPTIONS.vi).toHaveLength(10);
    expect(ASSUMPTIONS.en).toHaveLength(10);
    expect(notes[notes.length - 1].items).toHaveLength(10);
    expect(notes[0].items.length).toBe(result.warnings.length);
    const text = reportToText(buildReport(result), 'en', notes);
    expect(text).toContain('§1 INPUT DATA');
    expect(text).toContain('§7 ');
    expect(text).toContain('ASSUMPTIONS FOR THE ENGINEER TO REVIEW');
    expect(text).toContain('10. ');
    // plain text: no markup braces, no no-break spaces
    expect(text).not.toMatch(/[_^]\{/);
    expect(text).not.toMatch(/[  ]/);
  });

  it('is written in both languages', () => {
    const report = buildReport(calculate(REFERENCE_INPUT));
    const vi = reportToText(report, 'vi');
    const en = reportToText(report, 'en');
    expect(vi).toContain('Thanh chống');
    expect(en).toContain('Strut');
    expect(en).not.toContain('Thanh chống');
  });
});
