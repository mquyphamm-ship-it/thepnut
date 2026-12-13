import { describe, expect, it } from 'vitest';
import { fixtureModel } from './fixture';
import { braceSubscripts, governingRatio, isProse, machinePresence, symbolRuns } from './propText';

describe('symbol markup in texts', () => {
  it('braces the loose subscripts of the model texts', () => {
    expect(braceSubscripts('Lực giằng A_req = T/f_yd')).toBe('Lực giằng A_{req} = T/f_{yd}');
    expect(braceSubscripts('Cần thép (T > T_b,cr/2)')).toBe('Cần thép (T > T_{b,cr}/2)');
    expect(braceSubscripts('Tỷ số sử dụng σ/σ_lim')).toBe('Tỷ số sử dụng σ/σ_{lim}');
    expect(braceSubscripts('Tiết diện a_c × b_c')).toBe('Tiết diện a_{c} × b_{c}');
    expect(braceSubscripts('V = 1.25·V_bt')).toBe('V = 1.25·V_{bt}');
    expect(braceSubscripts("f'_c")).toBe("f'_{c}");
  });

  it('keeps braced markup and identifiers with underscores', () => {
    expect(braceSubscripts('σ_{c} ≤ f_{cd}')).toBe('σ_{c} ≤ f_{cd}');
    expect(braceSubscripts('Cọc chịu kéo (PILE_TENSION)')).toBe('Cọc chịu kéo (PILE_TENSION)');
    expect(braceSubscripts('A_s, B')).toBe('A_{s}, B');
  });

  it('splits plain runs from symbol tokens', () => {
    expect(symbolRuns('Lực giằng A_req = T/f_yd')).toEqual([
      { text: 'Lực giằng ', symbol: false },
      { text: 'A_{req}', symbol: true },
      { text: ' = T/', symbol: false },
      { text: 'f_{yd}', symbol: true },
    ]);
    expect(symbolRuns('Máy thi công (minh họa)')).toEqual([{ text: 'Máy thi công (minh họa)', symbol: false }]);
    expect(symbolRuns("pile's head")).toEqual([{ text: "pile's head", symbol: false }]);
    expect(symbolRuns('T_{b,cr}/2')).toEqual([
      { text: 'T_{b,cr}', symbol: true },
      { text: '/2', symbol: false },
    ]);
    expect(symbolRuns('')).toEqual([]);
  });
});

describe('prose vs number values', () => {
  it('numbers with units stay numbers', () => {
    for (const v of ['2300.0 kN', '18.47 MPa', '1.2 tr đ', '12.5 M VND', '6Φ16', 'B25 (M350)', '1 / 4', 'PA2', '3849 / 3927 mm²', 'S-P1']) expect(isProse(v), v).toBe(false);
  });

  it('words are prose', () => {
    for (const v of ['Máy thi công (minh họa)', 'Tròn', 'Cần thép (T > T_b,cr/2)', 'ngày 2.0 – 3.5', '4. Đập đầu cọc', 'Not needed']) expect(isProse(v), v).toBe(true);
  });
});

describe('status pill ratio', () => {
  const checks = [
    { id: 'strut.P1', ratio: 0.433, status: 'ok' as const },
    { id: 'geo.theta.P1', ratio: 0.8, status: 'ok' as const },
    { id: 'ccc.A3.P1', ratio: 2.48, status: 'fail' as const },
    { id: 'cct.P1.A1', ratio: 1.6, status: 'fail' as const },
    { id: 'other', ratio: 9, status: 'fail' as const },
  ];

  it('a failing strut shows the failing check ratio, not σ/σ_lim', () => {
    const el = { status: 'fail' as const, ratio: 0.433, checkIds: ['strut.P1', 'geo.theta.P1', 'ccc.A3.P1', 'cct.P1.A1'] };
    expect(governingRatio(el, checks)).toBe(2.48);
  });

  it('a passing element shows its largest ratio', () => {
    const el = { status: 'ok' as const, ratio: 0.433, checkIds: ['strut.P1', 'geo.theta.P1'] };
    expect(governingRatio(el, checks)).toBe(0.8);
  });

  it('falls back to all checks, then to el.ratio; null when nothing finite', () => {
    expect(governingRatio({ status: 'warn', ratio: 0.5, checkIds: ['strut.P1'] }, checks)).toBe(0.433);
    expect(governingRatio({ status: 'ok', ratio: 0.61 }, checks)).toBe(0.61);
    expect(governingRatio({ status: 'ok' }, checks)).toBeNull();
    expect(governingRatio({ status: 'fail', checkIds: ['inf'] }, [{ id: 'inf', ratio: Infinity, status: 'fail' }])).toBeNull();
  });
});

describe('machine presence', () => {
  const model = fixtureModel();

  it('null for elements that are not machines', () => {
    expect(machinePresence(model, model.byId['pile:P1'], 1)).toBeNull();
  });

  it('working only while one of its activities runs', () => {
    const exc = model.elements.find((e) => e.geometry.kind === 'machine' && e.geometry.machine === 'excavator');
    expect(exc).toBeDefined();
    const a = model.activities.find((x) => (x.machines as string[]).includes('excavator'))!;
    expect(machinePresence(model, exc!, a.start + a.duration / 2)?.working?.id).toBe(a.id);
    expect(machinePresence(model, exc!, model.duration)).toEqual({ working: null });
  });
});
