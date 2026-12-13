import { describe, expect, it } from 'vitest';
import { REFERENCE_INPUT } from '../core/defaults';
import { isDesignInputV2, sanitizeDesignInput } from './store';

describe('sanitizeDesignInput', () => {
  it('accepts the reference input unchanged', () => {
    expect(sanitizeDesignInput(REFERENCE_INPUT)).toEqual(REFERENCE_INPUT);
    expect(sanitizeDesignInput(JSON.parse(JSON.stringify(REFERENCE_INPUT)))).toEqual(REFERENCE_INPUT);
  });

  it('rejects anything that is not schema 2', () => {
    expect(sanitizeDesignInput(null)).toBeNull();
    expect(sanitizeDesignInput('x')).toBeNull();
    expect(sanitizeDesignInput([])).toBeNull();
    expect(sanitizeDesignInput({ material: {}, geometry: { piles: [] } })).toBeNull();
    expect(sanitizeDesignInput({ ...REFERENCE_INPUT, schema: 1 })).toBeNull();
    expect(isDesignInputV2({ schema: 2 })).toBe(true);
  });

  it('repairs wrong-typed fields from the reference and keeps good ones', () => {
    const fixed = sanitizeDesignInput({
      ...REFERENCE_INPUT,
      H: null, // NaN saved as null
      D: '400',
      standard: 'BS8110',
      sx: 2100,
      pileCapacity: 1500,
      sMaxOverride: null,
      autoSize: 'yes',
      piles: [{ id: 'P1', x: -1050, y: 0 }, { x: 1050, y: 0 }, { x: 'a', y: 0 }],
    });
    expect(fixed).not.toBeNull();
    expect(fixed!.H).toBe(REFERENCE_INPUT.H);
    expect(fixed!.D).toBe(REFERENCE_INPUT.D);
    expect(fixed!.standard).toBe(REFERENCE_INPUT.standard);
    expect(fixed!.autoSize).toBe(REFERENCE_INPUT.autoSize);
    expect(fixed!.sx).toBe(2100);
    expect(fixed!.pileCapacity).toBe(1500);
    expect(fixed!.sMaxOverride).toBeNull();
    expect(fixed!.piles).toEqual([
      { id: 'P1', x: -1050, y: 0 },
      { id: 'P2', x: 1050, y: 0 },
    ]);
  });

  it('fills fields missing from an older save', () => {
    const { Mx: _mx, edge: _edge, ...partial } = REFERENCE_INPUT;
    void _mx;
    void _edge;
    const fixed = sanitizeDesignInput(partial);
    expect(fixed!.Mx).toBe(REFERENCE_INPUT.Mx);
    expect(fixed!.edge).toBe(REFERENCE_INPUT.edge);
  });
});
