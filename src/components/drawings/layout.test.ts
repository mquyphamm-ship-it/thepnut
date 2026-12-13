import { describe, expect, it } from 'vitest';
import { REFERENCE_INPUT } from '../../core/defaults';
import { calculate } from '../../core/engine';
import { NBSP } from '../../core/format';
import { generatePiles } from '../../core/piles';
import { axialLabel, leaderWidth, momentLabel, reactionValue, strutForceLabel, thetaLabel } from './labels';
import {
  arcPile,
  bandWidth,
  barRowSegs,
  boxClearOf,
  boxHitsSegment,
  boxInside,
  chainStops,
  edgeSegments,
  insideCover,
  leaderPad,
  longBars,
  longExtent,
  longLeaderItems,
  noBurstBars,
  noBurstLines,
  nudges,
  pileTagSpot,
  planExtent,
  shiftBox,
  thetaArc,
  titleEnd,
  uprightAngle,
} from './layout';
import { STR } from './strings';
import { mkView, textWidth } from './svgMath';

const ref = calculate(REFERENCE_INPUT);
const p4 = calculate({ ...REFERENCE_INPUT, arrangement: 'P4', piles: generatePiles('P4', 1900, 1900), Nuls: 9000, Nsls: 7000 });

describe('chainStops', () => {
  it('gives (L − s)/2, s, (L − s)/2 for the reference 2-pile cap', () => {
    const { stops, labels } = chainStops(-1300, 1300, [-950, 950]);
    expect(stops).toEqual([-1300, -950, 950, 1300]);
    expect(labels).toEqual(['350', '1900', '350']);
  });

  it('merges coinciding piles and ignores piles on the cap faces', () => {
    const { stops } = chainStops(-1300, 1300, [-950, -950.4, 0, 950, 1300]);
    expect(stops).toEqual([-1300, -950.4, 0, 950, 1300]);
  });
});

describe('edgeSegments', () => {
  it('returns the cap edge → pile face distances at both ends', () => {
    expect(edgeSegments(-1300, 1300, [-950, 950], 400)).toEqual([
      [-1300, -1150],
      [1150, 1300],
    ]);
  });

  it('skips flush or protruding piles and empty lists', () => {
    expect(edgeSegments(-1150, 1300, [-950, 950], 400)).toEqual([[1150, 1300]]);
    expect(edgeSegments(-1300, 1300, [], 400)).toEqual([]);
  });
});

describe('uprightAngle', () => {
  it('keeps the text upright', () => {
    expect(uprightAngle(0, 0, 10, 0)).toBe(0);
    expect(uprightAngle(10, 0, 0, 0)).toBe(0);
    expect(uprightAngle(0, 10, 10, 0)).toBeCloseTo(-45);
    expect(uprightAngle(10, 10, 0, 0)).toBeCloseTo(45);
    expect(uprightAngle(0, 10, 0, 0)).toBeCloseTo(90);
    expect(Number.isFinite(uprightAngle(0, 0, 0, 0))).toBe(true);
  });
});

describe('thetaArc', () => {
  it('draws the arc towards the strut, counter-clockwise to the right', () => {
    const a = thetaArc(100, 200, 200, 100, 30);
    expect(a).not.toBeNull();
    expect(a!.d).toBe('M130 200A30 30 0 0 0 121.2 178.8');
    expect(a!.anchor).toBe('start');
  });

  it('mirrors for a strut going left and has no arc for a vertical or falling strut', () => {
    expect(thetaArc(100, 200, 0, 100, 30)!.anchor).toBe('end');
    expect(thetaArc(100, 200, 0, 100, 30)!.d).toContain('0 0 1');
    expect(thetaArc(100, 200, 100, 100)).toBeNull();
    expect(thetaArc(100, 200, 200, 300)).toBeNull();
    expect(thetaArc(Number.NaN, 200, 200, 100)).toBeNull();
  });
});

describe('arcPile', () => {
  it('uses the left-most inclined strut, or the marked pile', () => {
    expect(arcPile(ref, null)?.id).toBe('P1');
    expect(arcPile(ref, 'P2')?.id).toBe('P2');
  });

  it('skips the vertical strut of a pile under the column', () => {
    const p5 = calculate({ ...REFERENCE_INPUT, arrangement: 'P5', piles: generatePiles('P5', 1900, 1900), Nuls: 9000, Nsls: 7000 });
    const centre = p5.piles.find((p) => Math.abs(p.x) < 1 && Math.abs(p.y) < 1)!;
    expect(arcPile(p5, centre.id)?.id).not.toBe(centre.id);
  });
});

describe('bandWidth', () => {
  it('grows with C between 5 and 20 px', () => {
    expect(bandWidth(0, 100)).toBe(5);
    expect(bandWidth(100, 100)).toBe(20);
    expect(bandWidth(50, 100)).toBe(12.5);
    expect(bandWidth(50, 0)).toBe(5);
  });
});

describe('extents', () => {
  it('spans the pile stubs to the column stub, merged with the ghost', () => {
    const e = longExtent(ref, null, 'x');
    expect(e.lo).toBe(-1300);
    expect(e.hi).toBe(1300);
    expect(e.zMin).toBeCloseTo(-Math.max(300, 0.42 * 1300));
    expect(e.zMax).toBeCloseTo(1300 + Math.max(250, 0.32 * 1300));
    const g = calculate({ ...REFERENCE_INPUT, H: 1600 });
    expect(longExtent(ref, g, 'x').zMax).toBeCloseTo(1600 + 0.32 * 1600);
    expect(planExtent(ref, p4).y1).toBe(p4.geometry.capY[1]);
  });
});

describe('sheet margins', () => {
  it('widens the right padding for long leader texts only', () => {
    const short = [{ l1: '4 lớp × 6Φ16', l2: 'Thép' }];
    expect(leaderPad(short, 30, 236)).toBe(236);
    expect(leaderPad([], 30, 236)).toBe(236);
    const long = [{ l1: '4 lớp × 6Φ16', l2: 'Bursting along B · spread over the length L' }];
    const p = leaderPad(long, 30, 150);
    expect(p).toBe(Math.ceil(30 + leaderWidth(long[0]) + 12));
    expect(p).toBeGreaterThan(150);
  });

  it('tells whether a label box stays on the sheet', () => {
    expect(boxInside({ x0: 10, y0: 10, x1: 100, y1: 30 }, 760, 500)).toBe(true);
    expect(boxInside({ x0: -20, y0: 10, x1: 100, y1: 30 }, 760, 500)).toBe(false);
    expect(boxInside({ x0: 700, y0: 10, x1: 758, y1: 30 }, 760, 500)).toBe(false);
    expect(boxInside({ x0: 10, y0: 490, x1: 100, y1: 499 }, 760, 500)).toBe(false);
  });

  it('breaks the "no bursting bars" text after the colon when the cap is narrow', () => {
    const t = STR.vi.noBurst;
    expect(noBurstLines(t, 1000)).toEqual([t]);
    expect(noBurstLines(t, 100)).toEqual(['Không cần thép bursting:', 'T ≤ 0.5·T_{b,cr}']);
    expect(noBurstLines(STR.en.noBurst, 100)).toEqual(['No bursting bars needed:', 'T ≤ 0.5·T_{b,cr}']);
    expect(noBurstLines('no colon here', 10)).toEqual(['no colon here']);
  });
});

describe('insideCover', () => {
  it('is true between the covers only', () => {
    expect(insideCover(0, -350, 350, 50)).toBe(true);
    expect(insideCover(-300, -350, 350, 50)).toBe(true);
    expect(insideCover(-320, -350, 350, 50)).toBe(false);
  });
});

describe('bars and leaders', () => {
  it('swaps lines and dots between the two horizontal axes', () => {
    expect(longBars(ref, 'x').burLine.dir).toBe('X');
    expect(longBars(ref, 'y').burLine.dir).toBe('Y');
    expect(longBars(ref, 'y').botDot.dir).toBe('X');
  });

  it('labels the reference bars as the tool does', () => {
    const V = mkView(-1300, 1300, -546, 1716, 1000, 690, { l: 112, r: 236, t: 86, b: 106 });
    const items = longLeaderItems(V, ref, 'x', true, STR.vi);
    const l1 = items.map((i) => i.l1);
    expect(l1).toContain('4 lớp × 6Φ16');
    expect(l1).toContain('2 hàng × 4Φ25');
    expect(items.map((i) => i.l2)).toContain('Bursting phương L · đã quy đổi ngang');
    for (const it of items) for (const v of [it.px, it.py, it.want]) expect(Number.isFinite(v)).toBe(true);
    // a section outside the covers shows no dots, hence no labels of the bars across it
    expect(longLeaderItems(V, ref, 'x', false, STR.vi).length).toBe(2);
  });

  it('detects designs without bursting bars', () => {
    expect(noBurstBars(ref)).toBe(false);
    expect(noBurstBars(calculate({ ...REFERENCE_INPUT, Nuls: 600, Nsls: 450 }))).toBe(true);
  });
});

describe('labels', () => {
  it('formats strut forces, loads and θ', () => {
    expect(strutForceLabel(ref.piles.slice(0, 1))).toBe(`C = 2844${NBSP}kN`);
    const g = p4.piles.filter((p) => p.x < 0);
    expect(strutForceLabel(g)).toBe(`C = ${Math.round(g[0].C)}${NBSP}kN (×2)`);
    expect(axialLabel(4600)).toBe(`N_{ULS} = 4600${NBSP}kN`);
    expect(momentLabel('y', -300)).toBe(`M_{y} = −300${NBSP}kN·m`);
    expect(thetaLabel(ref.piles[0], STR.vi, false)).toBe('θ = 53.96°');
    expect(thetaLabel(p4.piles[0], STR.vi, true)).toMatch(/\(thực\)$/u);
    expect(reactionValue(ref.piles)).toBe('2300');
    expect(strutForceLabel([])).toBe('');
  });
});

describe('labels clear of the drawing lines', () => {
  const box = { x0: 10, y0: 10, x1: 50, y1: 22 };

  it('finds the lines that pass through a label box', () => {
    expect(boxHitsSegment(box, [30, 0, 30, 100])).toBe(true); // vertical line through it
    expect(boxHitsSegment(box, [0, 16, 100, 16])).toBe(true); // horizontal line through it
    expect(boxHitsSegment(box, [60, 0, 60, 100])).toBe(false);
    expect(boxHitsSegment(box, [52, 0, 52, 100], 3)).toBe(true); // within the gap
    expect(boxHitsSegment(box, [0, 0, 5, 5])).toBe(false); // segment ends before the box
    expect(boxHitsSegment(box, [0, 40, 60, 0])).toBe(true); // diagonal through it
    expect(boxHitsSegment(box, [0, 60, 60, 30])).toBe(false); // diagonal below it
    expect(boxClearOf(box, [[60, 0, 60, 100], [0, 40, 100, 40]], 2)).toBe(true);
    expect(boxClearOf(box, [[60, 0, 60, 100], [30, 0, 30, 100]], 2)).toBe(false);
  });

  it('tries the nearest vertical nudges first, upwards before downwards', () => {
    expect(nudges(6, 4)).toEqual([0, -2, -4, -6, 2, 4]);
    expect(shiftBox(box, -5)).toEqual({ x0: 10, y0: 5, x1: 50, y1: 17 });
  });

  it('gives the rows of bars and dots of the elevation, once each', () => {
    const V = mkView(-1300, 1300, -546, 1716, 1000, 690, { l: 112, r: 236, t: 86, b: 106 });
    const segs = barRowSegs(V, ref, 'x', true);
    const ys = segs.map((s) => s[1]);
    expect(new Set(ys).size).toBe(ys.length);
    for (const z of ref.burst.X.z) expect(ys.some((y) => Math.abs(y - V.Y(z)) <= 1)).toBe(true);
    for (const w of ref.bottom.X.rows.filter((w) => w.n > 0)) expect(ys.some((y) => Math.abs(y - V.Y(w.z)) <= 1)).toBe(true);
    for (const s of segs) {
      expect(s[0]).toBeCloseTo(V.X(-1300 + ref.input.cover));
      expect(s[2]).toBeCloseTo(V.X(1300 - ref.input.cover));
    }
  });

  it('puts a pile id in the quarter away from the column, off the lines through the pile centre', () => {
    const cross: [number, number, number, number][] = [
      [100, 0, 100, 200],
      [0, 100, 200, 100],
    ];
    const o = { cx: 100, cy: 100, rad: 56, circ: false, w: 16, fs: 12.5, sx: -1, sy: -1, segs: cross };
    const t = pileTagSpot(o);
    expect(t.x).toBeLessThan(100);
    expect(t.y).toBeLessThan(100);
    const b = { x0: t.x - 8, y0: t.y + 4.5 - 12.5 * 0.82, x1: t.x + 8, y1: t.y + 4.5 + 12.5 * 0.24 };
    expect(boxClearOf(b, cross, 2)).toBe(true);
    // inside the pile
    expect(b.x0).toBeGreaterThanOrEqual(100 - 56);
    expect(b.y0).toBeGreaterThanOrEqual(100 - 56);
    // mirrored for a pile right of the column
    expect(pileTagSpot({ ...o, sx: 1 }).x).toBeGreaterThan(100);
  });

  it('avoids a bar in the preferred quarter and stays inside a round pile', () => {
    const segs: [number, number, number, number][] = [
      [100, 0, 100, 200],
      [0, 100, 200, 100],
      [0, 78, 200, 78], // a bar across the upper-left quarter
    ];
    const t = pileTagSpot({ cx: 100, cy: 100, rad: 56, circ: true, w: 16, fs: 12.5, sx: -1, sy: -1, segs });
    const b = { x0: t.x - 8, y0: t.y + 4.5 - 12.5 * 0.82, x1: t.x + 8, y1: t.y + 4.5 + 12.5 * 0.24 };
    expect(boxClearOf(b, segs, 2)).toBe(true);
    for (const [u, v] of [
      [b.x0, b.y0],
      [b.x1, b.y0],
      [b.x0, b.y1],
      [b.x1, b.y1],
    ])
      expect(Math.hypot(u - 100, v - 100)).toBeLessThanOrEqual(56);
  });

  it('keeps the id centred on a pile too small for it', () => {
    expect(pileTagSpot({ cx: 50, cy: 60, rad: 10, circ: false, w: 16, fs: 12.5, sx: -1, sy: -1, segs: [] })).toEqual({ x: 50, y: 60 });
  });
});

describe('titleEnd', () => {
  it('is the right end of the wider of the title and its subtitle', () => {
    const t = STR.vi.planTitle;
    const sub = STR.vi.planSub;
    expect(titleEnd(t, sub)).toBeCloseTo(16 + Math.max(textWidth(t, 19), textWidth(sub, 12.5)));
    expect(titleEnd(t, '', 40)).toBeCloseTo(40 + textWidth(t, 19));
  });
});
