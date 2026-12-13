import { describe, expect, it } from 'vitest';
import { REFERENCE_INPUT } from '../../core/defaults';
import { calculate } from '../../core/engine';
import { PRESETS } from '../../core/presets';
import type { DesignInput } from '../../core/types';
import { inputIssues } from './model';
import { planView } from './plan';

const view = (input: DesignInput) => {
  const r = calculate(input);
  return { r, v: planView(r, inputIssues(r)) };
};

const finiteDeep = (o: unknown): boolean => {
  if (typeof o === 'number') return Number.isFinite(o);
  if (Array.isArray(o)) return o.every(finiteDeep);
  if (o && typeof o === 'object') return Object.values(o).every(finiteDeep);
  return true;
};

describe('planView', () => {
  it('draws the reference 2-pile cap symmetric about the column, scaled to the width', () => {
    const { r, v } = view(REFERENCE_INPUT);
    expect(r.ok).toBe(true);
    expect(v).not.toBeNull();
    const p = v!;
    expect(p.width).toBe(520);
    // 2600 mm across 520 − 28 − 64 px
    expect(p.scale).toBeCloseTo((520 - 28 - 64) / 2600, 6);
    expect(p.cap!.w).toBeCloseTo(2600 * p.scale, 0);
    expect(p.cap!.h).toBeCloseTo(700 * p.scale, 0);
    expect(p.height).toBeGreaterThanOrEqual(220);
    expect(p.piles.map((q) => q.id)).toEqual(['P1', 'P2']);
    const [a, b] = p.piles;
    expect(a.cx + b.cx).toBeCloseTo(2 * p.origin.x, 0);
    expect(a.cy).toBe(p.origin.y);
    expect(a.half).toBeCloseTo(200 * p.scale, 0);
    expect(a.R).toBeCloseTo(2300, 1);
    expect(a.tension).toBe(false);
    expect(p.struts).toHaveLength(2);
    expect(p.centroid!.eccentric).toBe(false);
    expect(p.dimL!.value).toBeCloseTo(2600, 6);
    expect(p.dimB!.value).toBeCloseTo(700, 6);
    expect(p.labelSize).toBeGreaterThan(0);
    expect(finiteDeep(p)).toBe(true);
  });

  it('keeps every preset inside the view box with finite numbers', () => {
    for (const preset of PRESETS) {
      const { v } = view(preset.input);
      expect(v, preset.id).not.toBeNull();
      const p = v!;
      expect(finiteDeep(p), preset.id).toBe(true);
      expect(p.height).toBeLessThanOrEqual(420);
      expect(p.piles).toHaveLength(preset.input.piles.length);
      for (const q of p.piles) {
        expect(q.cx - q.half, `${preset.id} ${q.id}`).toBeGreaterThanOrEqual(0);
        expect(q.cx + q.half).toBeLessThanOrEqual(p.width);
        expect(q.cy - q.half).toBeGreaterThanOrEqual(0);
        expect(q.cy + q.half).toBeLessThanOrEqual(p.height);
      }
    }
  });

  it('marks the eccentric centroid of the infill preset (custom coordinates shifted to +x)', () => {
    const vn06 = PRESETS.find((p) => p.id === 'VN_PRESET_06')!;
    const { v } = view(vn06.input);
    expect(v!.centroid!.eccentric).toBe(true);
    expect(v!.centroid!.x).toBeCloseTo(600, 6);
    expect(v!.centroid!.cx).toBeGreaterThan(v!.origin.x);
  });

  it('marks overlapping piles red and draws no strut while the input is invalid', () => {
    const { r, v } = view({ ...REFERENCE_INPUT, sx: 300 });
    expect(r.ok).toBe(false);
    expect(v!.piles.every((p) => p.bad)).toBe(true);
    expect(v!.struts).toHaveLength(0);
    expect(v!.piles.every((p) => p.R === null)).toBe(true);
  });

  it('flags the column outside a manual cap', () => {
    const { v } = view({ ...REFERENCE_INPUT, autoSize: false, L: 2600, B: 400 });
    expect(v!.columnOutside).toBe(true);
  });

  it('survives missing numbers', () => {
    const custom: DesignInput = { ...REFERENCE_INPUT, arrangement: 'CUSTOM', piles: [{ id: 'P1', x: NaN, y: 0 }, { id: 'P2', x: 950, y: 0 }] };
    const { v } = view(custom);
    expect(v).not.toBeNull();
    expect(v!.piles.map((p) => p.id)).toEqual(['P2']);
    expect(finiteDeep(v)).toBe(true);
    // the engine counts the pile without coordinates at 0: no (false) eccentric centroid while one is missing
    expect(v!.centroid).toBeNull();
    expect(view({ ...REFERENCE_INPUT, arrangement: 'CUSTOM', piles: [] }).v).toBeNull();
    const noD = view({ ...REFERENCE_INPUT, D: NaN }).v;
    expect(noD).not.toBeNull();
    expect(finiteDeep(noD)).toBe(true);
  });
});
