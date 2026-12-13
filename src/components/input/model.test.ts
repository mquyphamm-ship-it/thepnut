import { describe, expect, it } from 'vitest';
import { REFERENCE_INPUT } from '../../core/defaults';
import { calculate } from '../../core/engine';
import { PRESETS } from '../../core/presets';
import { detailingRules } from '../../core/standards';
import type { DesignInput } from '../../core/types';
import {
  arrangementPatch,
  arrangementSwitch,
  autoDimExpr,
  burstPitchRule,
  capacityCheck,
  clauseRef,
  clearGapRule,
  coverStatus,
  displayName,
  findCheck,
  quickResult,
  spacingAdvice,
  spacingStatus,
  thetaStatus,
  worstCheck,
} from './model';

const calc = (patch: Partial<DesignInput> = {}) => calculate({ ...REFERENCE_INPUT, ...patch });

describe('engine readouts of the input page', () => {
  it('takes the pile spacing from the engine check when the input is valid', () => {
    const r = calc();
    const sp = spacingStatus(r)!;
    const c = findCheck(r, 'pile.spacing')!;
    expect(sp.need).toBe(c.demand);
    expect(sp.actual).toBe(c.capacity);
    expect(sp.status).toBe('ok');
    expect(sp.actual).toBeCloseTo(1900, 6);
    expect(sp.need).toBeCloseTo(2.5 * 400, 6);
    expect(sp.rule.vi).toContain('2.5D');
  });

  it('fails the TCVN 10304 spacing rule for bored piles (s ≥ D + 1000)', () => {
    const r = calc({ standard: 'TCVN', concreteCap: 30, concretePile: 30, steel: 400, pileType: 'BORED' });
    expect(r.ok).toBe(true);
    const sp = spacingStatus(r)!;
    expect(sp.need).toBeCloseTo(1400, 6);
    expect(sp.status).toBe('ok');
    const tight = spacingStatus(calc({ standard: 'TCVN', concreteCap: 30, concretePile: 30, steel: 400, pileType: 'BORED', D: 1000, sx: 1900 }));
    expect(tight?.status).toBe('fail');
    expect(tight?.clause).toBe('TCVN 10304:2025 8.13');
  });

  it('falls back to the rule of the standard while the input is invalid', () => {
    const r = calc({ Nuls: NaN });
    expect(r.ok).toBe(false);
    const sp = spacingStatus(r)!;
    expect(sp.actual).toBeCloseTo(1900, 6);
    expect(sp.status).toBe('ok');
    expect(spacingStatus(calc({ D: NaN }))).toBeNull();
  });

  it('lists the 2.5D spacing advice only where the engine gives no warning for it', () => {
    // EC2: s < 2.5D is a 'warn' check without a Warning → the input check must show it
    const ec2 = calc({ sx: 900 });
    expect(ec2.ok).toBe(true);
    expect(ec2.warnings.some((w) => w.code.startsWith('SPACING'))).toBe(false);
    const adv = spacingAdvice(ec2)!;
    expect(adv.status).toBe('warn');
    expect(adv.need).toBe(findCheck(ec2, 'pile.spacing')!.demand);
    expect(adv.actual).toBeCloseTo(900, 6);
    // TCVN 10304 8.13: the engine already warns (SPACING_TCVN10304) → no duplicate
    const tcvn = calc({ standard: 'TCVN', concreteCap: 30, concretePile: 30, steel: 400, sx: 1000 });
    expect(tcvn.warnings.some((w) => w.code === 'SPACING_TCVN10304')).toBe(true);
    expect(spacingAdvice(tcvn)).toBeNull();
    // passes, or invalid input
    expect(spacingAdvice(calc())).toBeNull();
    expect(spacingAdvice(calc({ sx: 900, Nuls: NaN }))).toBeNull();
  });

  it('reads the minimum cover from the engine check, else from standards.ts', () => {
    const r = calc({ cover: 20 });
    const cv = coverStatus(r)!;
    expect(cv.min).toBe(findCheck(r, 'det.cover')!.demand);
    expect(cv.status).toBe('fail');
    const invalid = coverStatus(calc({ cover: 20, Nuls: NaN }))!;
    expect(invalid.min).toBe(detailingRules('EC2', 1300).coverMin(25));
    expect(invalid.status).toBe('fail');
    expect(coverStatus(calc({ phiBottom: NaN }))).toBeNull();
    const aci = coverStatus(calc({ standard: 'ACI318', concreteCap: 35, concretePile: 35, steel: 420, cover: 50 }))!;
    expect(aci.status).toBe('warn');
    expect(aci.note?.en).toContain('75');
  });

  it('gives the clear gap and the bursting pitch of the standard', () => {
    expect(clearGapRule({ standard: 'TCVN', H: 1300 }, 16)).toEqual({ value: 40, clause: 'TCVN 5574:2018 10.3.2' });
    expect(clearGapRule({ standard: 'EC2', H: 1300 }, 16)?.value).toBe(25);
    expect(clearGapRule({ standard: 'EC2', H: 1300 }, NaN)).toBeNull();
    expect(burstPitchRule({ standard: 'TCVN', H: 1300 })).toEqual({ value: 400, clause: 'TCVN 5574:2018 10.3.3.3' });
    expect(burstPitchRule({ standard: 'ACI318', H: 1300 }).value).toBe(300);
  });

  it('reports the smallest strut angle with the status of the θ checks', () => {
    const t = thetaStatus(calc())!;
    expect(t.deg).toBeCloseTo(53.96, 1);
    expect(t.status).toBe('ok');
    const flat = thetaStatus(calc({ H: 600 }))!;
    expect(flat.deg).toBeLessThan(30);
    expect(['warn', 'fail']).toContain(flat.status);
    expect(worstCheck(calc({ H: 600 }), 'geo.theta.')?.status).toBe(flat.status);
    expect(thetaStatus(calc({ H: NaN }))).toBeNull();
  });

  it('finds the pile capacity check only when R_d is given', () => {
    expect(capacityCheck(calc())).toBeNull();
    const c = capacityCheck(calc({ pileCapacity: 2000 }))!;
    expect(c.status).toBe('fail');
    expect(c.capacity).toBe(2000);
    expect(capacityCheck(calc({ pileCapacity: 2500 }))!.status).toBe('ok');
  });

  it('writes the automatic cap size terms', () => {
    expect(autoDimExpr(1900, 400, 150)).toBe('1900 + 400 + 2·150');
    expect(autoDimExpr(0, 400, 150)).toBe('400 + 2·150');
    expect(autoDimExpr(NaN, 400, 150)).toBe('');
  });

  it('picks the quick result from the engine', () => {
    const r = calc();
    const q = quickResult(r)!;
    expect(q.thetaMin).toBeCloseTo(53.96, 1);
    expect(q.bottom).toEqual({ n: r.bottom.X.n, phi: 25, rows: r.bottom.X.rows.length, fit: r.bottom.X.fit });
    expect(q.burstX).toEqual({ layers: r.burst.X.layers, perLayer: r.burst.X.perLayer, phi: 16, required: r.burst.X.required });
    expect(q.total).toBe(r.checks.length);
    expect(q.passed + r.checks.filter((c) => c.status === 'fail').length).toBe(q.total);
    expect(q.allOk).toBe(r.allOk);
    expect(quickResult(calc({ Nuls: NaN }))).toBeNull();
  });

  it('switches layouts: CUSTOM copies the generated coordinates, leaving CUSTOM drops them', () => {
    const r = calc({ arrangement: 'P4' });
    const toCustom = arrangementPatch(r.input, r.input, 'CUSTOM');
    expect(toCustom.arrangement).toBe('CUSTOM');
    expect(toCustom.piles).toEqual(r.input.piles);
    expect(toCustom.piles).not.toBe(r.input.piles);
    const vn06 = PRESETS.find((p) => p.id === 'VN_PRESET_06')!.input;
    const back = arrangementPatch(vn06, calculate(vn06).input, 'P4');
    expect(back).toEqual({ arrangement: 'P4', piles: [] });
    const after = calculate({ ...vn06, ...back });
    expect(after.input.piles).toHaveLength(4);
    const keep = arrangementPatch(REFERENCE_INPUT, REFERENCE_INPUT, 'P3');
    expect(keep.piles).toBe(REFERENCE_INPUT.piles);
  });

  it('keeps the undo of typed coordinates while browsing layouts and restores them on the way back', () => {
    const typed: DesignInput = { ...REFERENCE_INPUT, arrangement: 'CUSTOM', piles: [{ id: 'P1', x: -1000, y: 120 }, { id: 'P2', x: 1000, y: -120 }] };
    // CUSTOM → P4: save the typed input for "Hoàn tác"
    const leave = arrangementSwitch(typed, calculate(typed).input, 'P4', null);
    expect(leave.undo).toBe('save');
    expect(leave.patch).toEqual({ arrangement: 'P4', piles: [] });
    // P4 → P5 (arrow key): the undo stays
    const p4 = { ...typed, ...leave.patch };
    const browse = arrangementSwitch(p4, calculate(p4).input, 'P5', typed);
    expect(browse.undo).toBe('keep');
    expect(browse.patch.arrangement).toBe('P5');
    // P5 → CUSTOM with the undo pending: the typed coordinates come back (a copy)
    const p5 = { ...p4, ...browse.patch };
    const back = arrangementSwitch(p5, calculate(p5).input, 'CUSTOM', typed);
    expect(back.undo).toBe('clear');
    expect(back.patch).toEqual({ arrangement: 'CUSTOM', piles: typed.piles });
    expect(back.patch.piles).not.toBe(typed.piles);
    // P5 → CUSTOM without an undo: copy of the generated layout
    const fresh = arrangementSwitch(p5, calculate(p5).input, 'CUSTOM', null);
    expect(fresh.undo).toBe('keep');
    expect(fresh.patch.piles).toEqual(calculate(p5).input.piles);
  });
});

describe('display helpers', () => {
  it('names a preset in the page language while it is unchanged, and marks it once edited', () => {
    const ref = PRESETS[0];
    expect(displayName(ref.input, PRESETS, 'vi')).toBe(ref.title.vi);
    expect(displayName(ref.input, PRESETS, 'en')).toBe(ref.title.en);
    const vn = PRESETS[1];
    expect(displayName(vn.input, PRESETS, 'en')).toBe(vn.title.en);
    // edited: the stored name with the suffix, in both languages (the stored name is not translated)
    const edited = { ...ref.input, H: ref.input.H + 100 };
    expect(displayName(edited, PRESETS, 'vi')).toBe(`${ref.input.name} (đã sửa)`);
    expect(displayName(edited, PRESETS, 'en')).toBe(`${ref.input.name} (modified)`);
    // a name of the user's own is shown as typed; no name gives ''
    expect(displayName({ ...ref.input, name: 'Đài Đ7 trục C' }, PRESETS, 'en')).toBe('Đài Đ7 trục C');
    expect(displayName({ ...ref.input, name: '  ' }, PRESETS, 'vi')).toBe('');
    // a preset list without titles falls back to the stored name
    expect(displayName(ref.input, PRESETS.map(({ id, input }) => ({ id, input })), 'en')).toBe(ref.input.name);
  });

  it('keeps a clause reference on one line', () => {
    expect(clauseRef('EN 1992-1-1 8.2(2)')).toBe('EN\u00a01992-1-1\u00a08.2(2)');
    expect(clauseRef('TCVN 5574:2018 Bảng 19')).not.toContain(' ');
    expect(clauseRef('')).toBe('');
  });
});
