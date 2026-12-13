import { describe, expect, it } from 'vitest';
import { localizeRef } from './localizeRef';

describe('localizeRef', () => {
  it('leaves Vietnamese text unchanged', () => {
    expect(localizeRef('TCVN 5574:2018 Bảng 7', 'vi')).toBe('TCVN 5574:2018 Bảng 7');
    expect(localizeRef('f_{2cd,đầu cọc}', 'vi')).toBe('f_{2cd,đầu cọc}');
  });

  it('turns TCVN table citations into "Table N" in English', () => {
    expect(localizeRef('TCVN 5574:2018 Bảng 7', 'en')).toBe('TCVN 5574:2018 Table 7');
    expect(localizeRef('Bảng 6', 'en')).toBe('Table 6');
    expect(localizeRef('TCVN 5574:2018 10.3.1 (Bảng 19)', 'en')).toBe('TCVN 5574:2018 10.3.1 (Table 19)');
    expect(localizeRef('AS 3600 Bảng 2.2.4', 'en')).toBe('AS 3600 Table 2.2.4');
    expect(localizeRef('Bảng 13', 'en')).toBe('Table 13');
  });

  it('turns the Vietnamese subscript words into English in symbols and formulas', () => {
    expect(localizeRef('f_{2cd,đầu cọc}', 'en')).toBe('f_{2cd,head}');
    expect(localizeRef('R_{b,đầu cọc}', 'en')).toBe('R_{b,head}');
    expect(localizeRef('σ_{lim,đầu cọc}', 'en')).toBe('σ_{lim,head}');
    expect(localizeRef('R_{b,nút}', 'en')).toBe('R_{b,node}');
    expect(localizeRef('R_{b,chống}', 'en')).toBe('R_{b,strut}');
    expect(localizeRef('R·10³/A_{1} ≤ f_{2cd,đầu cọc}', 'en')).toBe('R·10³/A_{1} ≤ f_{2cd,head}');
  });

  it('works on the plain copy text of the note (braces removed)', () => {
    expect(localizeRef('f_2cd,đầu cọc (Pile-head face limit): min(f_2cd; f_2cd,p) = 21.3 MPa  [TCVN 5574:2018 Bảng 7]', 'en')).toBe(
      'f_2cd,head (Pile-head face limit): min(f_2cd; f_2cd,p) = 21.3 MPa  [TCVN 5574:2018 Table 7]',
    );
    expect(localizeRef('R_b,nút (Node stress limit)', 'en')).toBe('R_b,node (Node stress limit)');
    // only whole words
    expect(localizeRef('x,nútx', 'en')).toBe('x,nútx');
  });

  it('translates the tool note on the EC2 C-C-T clause, as the 4D page does', () => {
    expect(localizeRef('EN 1992-1-1 6.5.4(4)b (k = 1.0, theo tool 20/11)', 'en')).toBe('EN 1992-1-1 6.5.4(4)b (k = 1.0, per the tool 20/11)');
    expect(localizeRef('EN 1992-1-1 6.5.4(4)b (k = 1.0, theo tool 20/11)', 'vi')).toBe('EN 1992-1-1 6.5.4(4)b (k = 1.0, theo tool 20/11)');
    // the plain copy text of the note carries it too
    expect(localizeRef('σ_1 ≤ f_cd  [EN 1992-1-1 6.5.4(4)b (k = 1.0, theo tool 20/11)]', 'en')).toBe('σ_1 ≤ f_cd  [EN 1992-1-1 6.5.4(4)b (k = 1.0, per the tool 20/11)]');
    // only the whole phrase
    expect(localizeRef('theo toolbox', 'en')).toBe('theo toolbox');
  });

  it('matches decomposed (NFD) input as well', () => {
    expect(localizeRef('R_{b,nút}'.normalize('NFD'), 'en')).toBe('R_{b,node}');
    expect(localizeRef('Bảng 7'.normalize('NFD'), 'en')).toBe('Table 7');
  });

  it('touches nothing else (numbers, other subscripts, plain words)', () => {
    expect(localizeRef('min(f_{2cd}; f_{2cd,p})', 'en')).toBe('min(f_{2cd}; f_{2cd,p})');
    expect(localizeRef('0.6·0.8·0.9·32.5', 'en')).toBe('0.6·0.8·0.9·32.5');
    expect(localizeRef('EN 1992-1-1 6.5.4', 'en')).toBe('EN 1992-1-1 6.5.4');
    expect(localizeRef('', 'en')).toBe('');
    expect(localizeRef(undefined, 'en')).toBeUndefined();
  });
});
