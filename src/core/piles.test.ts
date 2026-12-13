import { describe, expect, it } from 'vitest';
import { REFERENCE_INPUT } from './defaults';
import { ARRANGEMENTS, capExtents, generatePiles, minPileSpacing, numberPiles } from './piles';

const xy = (ps: { x: number; y: number }[]) => ps.map((p) => [p.x, p.y]);

describe('generatePiles (spec §3.1)', () => {
  it('P2: left P1, right P2', () => {
    expect(generatePiles('P2', 1900, 1900)).toEqual([
      { id: 'P1', x: -950, y: 0 },
      { id: 'P2', x: 950, y: 0 },
    ]);
  });

  it('P3: equilateral triangle of side sx, centroid on the column', () => {
    const ps = generatePiles('P3', 1800, 0);
    expect(ps.map((p) => p.id)).toEqual(['P1', 'P2', 'P3']);
    const h = (1800 * Math.sqrt(3)) / 2;
    expect(xy(ps)).toEqual([[-900, Math.round(-h / 3)], [900, Math.round(-h / 3)], [0, Math.round((2 * h) / 3)]]);
    const d = (i: number, j: number) => Math.hypot(ps[i].x - ps[j].x, ps[i].y - ps[j].y);
    for (const [i, j] of [[0, 1], [1, 2], [0, 2]]) expect(Math.abs(d(i, j) - 1800)).toBeLessThan(1.5);
  });

  it('P4: rows by y, then x', () => {
    expect(xy(generatePiles('P4', 1800, 1600))).toEqual([[-900, -800], [900, -800], [-900, 800], [900, 800]]);
  });

  it('P5: P4 + centre pile numbered P3', () => {
    const ps = generatePiles('P5', 1800, 1800);
    expect(ps).toHaveLength(5);
    expect(ps[2]).toEqual({ id: 'P3', x: 0, y: 0 });
  });

  it('P6: x ∈ {−sx, 0, sx}, y ∈ {±sy/2}', () => {
    expect(xy(generatePiles('P6', 1500, 1600))).toEqual([
      [-1500, -800], [0, -800], [1500, -800],
      [-1500, 800], [0, 800], [1500, 800],
    ]);
  });

  it('P8: x ∈ {±0.5sx, ±1.5sx}, y ∈ {±sy/2}', () => {
    expect(xy(generatePiles('P8', 1200, 1600))).toEqual([
      [-1800, -800], [-600, -800], [600, -800], [1800, -800],
      [-1800, 800], [-600, 800], [600, 800], [1800, 800],
    ]);
  });

  it('P9: 3 × 3 grid, centre pile P5', () => {
    const ps = generatePiles('P9', 1500, 1400);
    expect(ps).toHaveLength(9);
    expect(ps[4]).toEqual({ id: 'P5', x: 0, y: 0 });
    expect(ps[0]).toEqual({ id: 'P1', x: -1500, y: -1400 });
    expect(ps[8]).toEqual({ id: 'P9', x: 1500, y: 1400 });
  });

  it('rounds to 1 mm without negative zero', () => {
    for (const p of generatePiles('P3', 1901, 0)) {
      expect(Number.isInteger(p.x)).toBe(true);
      expect(Number.isInteger(p.y)).toBe(true);
      expect(Object.is(p.x, -0)).toBe(false);
    }
    expect(Object.is(generatePiles('P5', 1, 1)[2].x, -0)).toBe(false);
  });

  it('CUSTOM seeds the coordinate table with the P4 pattern', () => {
    expect(generatePiles('CUSTOM', 1800, 1800)).toEqual(generatePiles('P4', 1800, 1800));
  });

  it('ARRANGEMENTS lists every arrangement with its pile count', () => {
    expect(ARRANGEMENTS.map((a) => [a.id, a.n])).toEqual([
      ['P2', 2], ['P3', 3], ['P4', 4], ['P5', 5], ['P6', 6], ['P8', 8], ['P9', 9], ['CUSTOM', null],
    ]);
    for (const a of ARRANGEMENTS) {
      if (a.n !== null) expect(generatePiles(a.id, 1500, 1500)).toHaveLength(a.n);
      expect(a.label.vi.length).toBeGreaterThan(0);
      expect(a.label.en.length).toBeGreaterThan(0);
    }
  });

  it('numberPiles sorts rows by y then x', () => {
    expect(numberPiles([{ x: 5, y: 10 }, { x: -5, y: 10 }, { x: 0, y: -10 }])).toEqual([
      { id: 'P1', x: 0, y: -10 },
      { id: 'P2', x: -5, y: 10 },
      { id: 'P3', x: 5, y: 10 },
    ]);
  });
});

describe('capExtents', () => {
  it('auto-size of the reference example: L = s + D + 300, B = D + 300', () => {
    expect(capExtents(REFERENCE_INPUT)).toEqual({ capX: [-1300, 1300], capY: [-350, 350], L: 2600, B: 700 });
  });

  it('manual size: the cap is centred on the pile bounding box', () => {
    const piles = [
      { id: 'P1', x: -600, y: 1200 },
      { id: 'P2', x: -600, y: -1200 },
      { id: 'P3', x: 1800, y: 1200 },
      { id: 'P4', x: 1800, y: -1200 },
    ];
    expect(capExtents({ piles, D: 800, edge: 150, autoSize: false, L: 4200, B: 3800 })).toEqual({
      capX: [-1500, 2700], capY: [-1900, 1900], L: 4200, B: 3800,
    });
    const auto = capExtents({ piles, D: 800, edge: 150, autoSize: true, L: 0, B: 0 });
    expect(auto.capX).toEqual([-1150, 2350]);
    expect(auto.L).toBe(2400 + 800 + 300);
  });

  it('minPileSpacing', () => {
    expect(minPileSpacing(generatePiles('P6', 1500, 1600))).toBe(1500);
    expect(minPileSpacing([{ x: 0, y: 0 }])).toBe(Infinity);
  });
});
