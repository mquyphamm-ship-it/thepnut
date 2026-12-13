/**
 * Engine text helpers: symbol markup, number tokens and their rendering (server markup, no DOM).
 * Display only: the digits of every token are exactly the digits of the source text.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { engineMarkup, engineRuns, glueRelations, splitNumbers, type NumToken } from './engineMarkup';
import { EngineText, NumText } from './engineText';

const NBSP = '\u00a0';
const nums = (text: string) => splitNumbers(text).filter((t): t is Extract<NumToken, { kind: 'num' }> => t.kind === 'num');
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

describe('engineMarkup', () => {
  it.each([
    ['a_bottom', 'a_{bottom}'],
    ['f_ck', 'f_{ck}'],
    ['N_ULS', 'N_{ULS}'],
    ['T_b,cr/2', 'T_{b,cr}/2'],
    ['ρ_min', 'ρ_{min}'],
    ['A_req = T/f_yd', 'A_{req} = T/f_{yd}'],
    ['f_ck, f_yd', 'f_{ck}, f_{yd}'],
  ])('braces the loose symbol %s', (src, out) => {
    expect(engineMarkup(src)).toBe(out);
  });

  it.each(['σ_{c}', 'T_{b,cr}', "f'_{c}", 'PILE_TENSION', 'rho_min', 'Lớp bảo vệ 40 mm'])('leaves %s unchanged', (src) => {
    expect(engineMarkup(src)).toBe(src);
  });
});

describe('splitNumbers', () => {
  it('keeps a bar mark as one token', () => {
    expect(splitNumbers('8Φ25')).toEqual([{ kind: 'num', text: '8Φ25', value: '8Φ25', sep: '', unit: '' }]);
    expect(nums('Thép đáy 8Φ25 a150').map((t) => t.value)).toEqual(['8Φ25 a150']);
  });

  it("splits '4 lớp × 6Φ16' into a count, words and a bar mark", () => {
    expect(splitNumbers('4 lớp × 6Φ16')).toEqual([
      { kind: 'num', text: '4', value: '4', sep: '', unit: '' },
      { kind: 'text', text: ' lớp × ' },
      { kind: 'num', text: '6Φ16', value: '6Φ16', sep: '', unit: '' },
    ]);
  });

  it("glues '2600 mm' into one token with its unit", () => {
    expect(splitNumbers('2600 mm')).toEqual([{ kind: 'num', text: '2600 mm', value: '2600', sep: ' ', unit: 'mm' }]);
    expect(splitNumbers(`2600${NBSP}mm`)[0]).toMatchObject({ value: '2600', sep: NBSP, unit: 'mm' });
  });

  it('reads degrees glued to the number', () => {
    expect(splitNumbers('θ = 53.96°')).toEqual([
      { kind: 'text', text: 'θ = ' },
      { kind: 'num', text: '53.96°', value: '53.96', sep: '', unit: '°' },
    ]);
  });

  it('keeps a signed value with a compound unit', () => {
    expect(nums('M = \u221212.5 kN·m')).toEqual([{ kind: 'num', text: '\u221212.5 kN·m', value: '\u221212.5', sep: ' ', unit: 'kN·m' }]);
  });

  it('keeps a concrete class as one token', () => {
    expect(splitNumbers('Bê tông C40/50')).toEqual([
      { kind: 'text', text: 'Bê tông ' },
      { kind: 'num', text: 'C40/50', value: 'C40/50', sep: '', unit: '' },
    ]);
  });

  it('does not read ids, marks or symbol subscripts as numbers', () => {
    expect(nums('P1 · S-P1 · TĐX-1 · f_{2cd} · A1')).toEqual([]);
  });

  it('keeps grouped thousands, clause numbers, standards with their year and money in one token', () => {
    expect(nums('20\u202f346 kg').map((t) => [t.value, t.unit])).toEqual([['20\u202f346', 'kg']]);
    expect(nums('TCVN 5574:2018 10.3.6').map((t) => t.value)).toEqual(['5574:2018', '10.3.6']);
    expect(nums('EN 1992-1-1:2004 (Eurocode 2)').map((t) => t.value)).toEqual(['1992-1-1:2004', '2']);
    expect(nums(`2.8${NBSP}tr đ`).map((t) => [t.value, t.unit])).toEqual([['2.8', 'tr đ']]);
  });

  it('never reads the start of a word as a unit', () => {
    expect(nums('4 mặt').map((t) => [t.value, t.unit])).toEqual([['4', '']]);
  });

  it('keeps names such as 3D and 4D as text, but not decimals or glued units', () => {
    expect(nums('Mô hình 3D · Mô phỏng 4D · 30D')).toEqual([]);
    expect(splitNumbers('Bê tông trong suốt (3D)')).toEqual([{ kind: 'text', text: 'Bê tông trong suốt (3D)' }]);
    expect(nums('khuyến nghị s ≥ 2.5D').map((t) => t.value)).toEqual(['2.5']);
    expect(nums('H 1300mm').map((t) => [t.value, t.unit])).toEqual([['1300', 'mm']]);
    expect(nums('1…5 · 3 lớp').map((t) => t.value)).toEqual(['1', '5', '3']);
  });

  it('keeps every character of the source (display only)', () => {
    for (const s of ['4 lớp × 6Φ16', 'θ = 53.96° · z = 1134 mm', 'N = 4600 kN, 85–100 %', '\u221212.5 kN·m']) {
      expect(splitNumbers(s).map((t) => t.text).join('')).toBe(s);
    }
  });
});

describe('glueRelations', () => {
  type R = { kind: string; text?: string; runs?: R[] };
  /** Runs as text: '|' between runs, an equation group in [ ]. */
  const show = (runs: R[]): string => runs.map((r) => (r.kind === 'eq' ? `[${show(r.runs ?? [])}]` : r.text)).join('|');
  const flat = (runs: R[]): R[] => runs.flatMap((r) => (r.kind === 'eq' ? flat(r.runs ?? []) : [r]));

  it('groups a plain symbol, its relation and the value that follows', () => {
    expect(show(glueRelations(splitNumbers('Bottle struts carry C = 2844 kN to the piles at θ = 53.96°.')))).toBe(
      'Bottle struts carry |[C = |2844 kN]| to the piles at |[θ = |53.96°]|.',
    );
    expect(show(glueRelations(splitNumbers('Each pile carries R = 2300 kN each.')))).toBe('Each pile carries |[R = |2300 kN]| each.');
  });

  it('groups a subscripted symbol with its relation and value', () => {
    expect(show(glueRelations(engineRuns('splitting force T_L = 593 kN.')))).toBe('splitting force |[T_{L}| = |593 kN]|.');
    expect(show(glueRelations(engineRuns('σ_{c} ≤ f_cd')))).toBe('[σ_{c}| ≤ |f_{cd}]');
  });

  it.each(['≤', '≥', '≈', '<', '>'])('treats %s like =', (rel) => {
    expect(show(glueRelations(splitNumbers(`x ${rel} 85 %`)))).toBe(`[x ${rel} |85 %]`);
  });

  it('keeps an opening relation with the symbol before it, even when words follow', () => {
    expect(show(glueRelations(engineRuns('T_L = lực tách')))).toBe('[T_{L}| =]| lực tách');
  });

  it('does not chain equations across a number', () => {
    expect(show(glueRelations(engineRuns('σ_{c} = 14.2 MPa ≤ f_cd = 26.7 MPa')))).toBe('[σ_{c}| = |14.2 MPa]|[ ≤ |f_{cd}| = |26.7 MPa]');
  });

  it('leaves other text alone', () => {
    expect(show(glueRelations(splitNumbers('4 lớp × 6Φ16')))).toBe('4| lớp × |6Φ16');
    expect(show(glueRelations(splitNumbers('< 85 %')))).toBe('< |85 %');
    expect(show(glueRelations(splitNumbers('a = b')))).toBe('a = b');
  });

  it('keeps every character of the source, plain spaces included (display only)', () => {
    for (const s of [
      '4 lớp × 6Φ16',
      'Bước 50 mm, Shift × 10',
      'Bottle struts carry C = 2844 kN to the piles at θ = 53.96°.',
      'Lớp bảo vệ a_bottom phải ≥ 40 mm',
      'σ_{c} = 14.2 MPa ≤ f_cd = 26.7 MPa; N_ULS = 4600 kN.',
      'Riêng thành phần này chưa cần thép (T ≤ T_b,cr/2).',
      'T_L = lực tách, θ = 53.96°',
    ]) {
      expect(flat(glueRelations(engineRuns(s))).map((r) => r.text).join('')).toBe(engineMarkup(s));
      expect(flat(glueRelations(engineRuns(s))).filter((r) => r.kind !== 'text')).toEqual(engineRuns(s).filter((r) => r.kind !== 'text'));
    }
  });
});

describe('NumText', () => {
  it('sets numbers in mono and glues the unit with a no-break space', () => {
    const out = html(createElement(NumText, { text: 'Bước 2600 mm' }));
    expect(out).toBe(`Bước <span class="num ui-run">2600<span class="u">${NBSP}mm</span></span>`);
  });

  it('never wraps an equation between its sides, and keeps its plain spaces', () => {
    const out = html(createElement(NumText, { text: 'H = 2600 mm' }));
    expect(out).toBe(`<span class="ui-eq">H = <span class="num ui-run">2600<span class="u">${NBSP}mm</span></span></span>`);
  });

  it('keeps glued units glued', () => {
    expect(html(createElement(NumText, { text: '53.96°' }))).toBe('<span class="num ui-run">53.96<span class="u">°</span></span>');
  });

  it('wraps the runs when given a class', () => {
    expect(html(createElement(NumText, { text: '8Φ25', className: 'x' }))).toBe('<span class="x"><span class="num ui-run">8Φ25</span></span>');
  });
});

describe('EngineText', () => {
  it('renders a loose symbol as a subscript and glues the number to its unit', () => {
    const out = html(createElement(EngineText, { text: 'Lớp bảo vệ a_bottom phải ≥ 40 mm' }));
    expect(out).toContain('<span class="sym ui-run">a<sub>bottom</sub></span>');
    expect(out).toContain(`<span class="num ui-run">40<span class="u">${NBSP}mm</span></span>`);
    expect(out).not.toContain('_');
  });

  it('leaves braced symbols and plain apostrophes alone', () => {
    const out = html(createElement(EngineText, { text: "σ_{c} ≤ σ_{lim} (user's value)" }));
    expect(out).toContain('σ<sub>c</sub>');
    expect(out).toContain('σ<sub>lim</sub>');
    expect(out).toContain('user&#x27;s value');
  });

  it('keeps a symbol on the line of its value', () => {
    const out = html(createElement(EngineText, { text: 'Lực tách T_L = 593 kN.' }));
    expect(out).toBe(
      `Lực tách <span class="ui-eq"><span class="sym ui-run">T<sub>L</sub></span> = <span class="num ui-run">593<span class="u">${NBSP}kN</span></span></span>.`,
    );
  });

  it('lists the runs in order', () => {
    expect(engineRuns('N_ULS = 4600 kN')).toEqual([
      { kind: 'sym', text: 'N_{ULS}' },
      { kind: 'text', text: ' = ' },
      { kind: 'num', text: '4600 kN', value: '4600', sep: ' ', unit: 'kN' },
    ]);
  });
});
