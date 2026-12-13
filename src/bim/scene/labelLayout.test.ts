import { describe, expect, it } from 'vitest';
import { edgeOn, labelLink, placeLabels, screenSpan, segmentHitsRect, slotRect, type LabelBox, type ScreenRect } from './labelLayout';

const canvas: ScreenRect = { l: 0, t: 0, r: 1000, b: 700 };
const overlap = (a: ScreenRect, b: ScreenRect) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
const rects = (boxes: LabelBox[], obstacles: ScreenRect[] = []) => {
  const slots = placeLabels(boxes, { bounds: canvas, obstacles });
  return { slots, rs: boxes.map((b, i) => (slots[i].shown ? slotRect(b, slots[i].dx, slots[i].dy) : null)) };
};

describe('story label layout', () => {
  const a: LabelBox = { x: 300, y: 300, w: 120, h: 40 };

  it('keeps a lone label in its default slot, centred just above its anchor', () => {
    expect(placeLabels([a], { bounds: canvas })).toEqual([{ dx: 0, dy: 0, shown: true }]);
    expect(slotRect(a, 0, 0)).toEqual({ l: 240, t: 252, r: 360, b: 292 });
    expect(labelLink(a, { dx: 0, dy: 0, shown: true })).toEqual({ kind: 'pointer', x: 60 });
  });

  it('moves a label that meets one placed before it to the nearest free place, and never moves the first', () => {
    const { slots } = rects([a, { ...a }]);
    expect(slots[0]).toEqual({ dx: 0, dy: 0, shown: true });
    // same anchor: a lift would run its leader across the first label, so it goes just below the anchor
    expect(slots[1]).toEqual({ dx: 0, dy: 40 + 2 * 8, shown: true });
    // anchors a little apart: shifted sideways just clear of the first, its pointer still over its anchor
    const b: LabelBox = { ...a, x: 400, y: 310 };
    const side = placeLabels([a, b], { bounds: canvas })[1];
    expect(side).toEqual({ dx: 360 + 4 - 340, dy: 0, shown: true });
    expect(labelLink(b, side)).toEqual({ kind: 'pointer', x: 400 - 364 });
    // hemmed in below and on both sides: lifted clear above, with a leader
    const walls: ScreenRect[] = [{ l: 0, t: 320, r: 1000, b: 700 }, { l: 0, t: 0, r: 230, b: 700 }, { l: 370, t: 0, r: 1000, b: 700 }];
    const up = placeLabels([{ ...a, x: 300, y: 310 }], { bounds: canvas, obstacles: [...walls, { l: 240, t: 270, r: 360, b: 300 }] })[0];
    expect(up.shown).toBe(true);
    expect(up.dy).toBe(270 - 4 - 302);
    expect(labelLink({ ...a, x: 300, y: 310 }, up)?.kind).toBe('leader');
    // far apart: both stay
    expect(placeLabels([a, { ...a, x: 700 }], { bounds: canvas }).map((s) => s.dy)).toEqual([0, 0]);
    // three in a cluster: no two overlap
    const { rs } = rects([a, { ...a, x: 350 }, { ...a, x: 320 }]);
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) expect(overlap(rs[i]!, rs[j]!), `${i}/${j}`).toBe(false);
  });

  it('leaves the anchors of the other labels in view, also those of labels still to come', () => {
    // a label of a later beat points just above this one's anchor: this one moves off it now, not when it comes
    const later: [number, number] = [300, 270];
    const s = placeLabels([a], { bounds: canvas, anchors: [later] })[0];
    expect(s.shown).toBe(true);
    const R = slotRect(a, s.dx, s.dy);
    expect(later[0] > R.l - 7 && later[0] < R.r + 7 && later[1] > R.t - 7 && later[1] < R.b + 7).toBe(false);
    // the anchor of a label placed after it counts too
    const both = rects([a, { ...a, x: 300, y: 270, w: 60, h: 20 }]);
    const R0 = both.rs[0]!;
    expect(300 > R0.l - 7 && 300 < R0.r + 7 && 270 > R0.t - 7 && 270 < R0.b + 7).toBe(false);
  });

  it('skips anchors off screen or not measured yet, which block nothing', () => {
    expect(placeLabels([null, a], { bounds: canvas })).toEqual([
      { dx: 0, dy: 0, shown: false },
      { dx: 0, dy: 0, shown: true },
    ]);
    // a box measured 0 × 0 (its DOM not shown yet) is not placed, so the next frame measures it again
    expect(placeLabels([{ ...a, w: 0, h: 0 }, a], { bounds: canvas })[0].shown).toBe(false);
    expect(placeLabels([{ ...a, x: -20 }], { bounds: canvas })[0].shown).toBe(false);
  });

  it('keeps labels off the overlay cards: moved beside, under or above them, else hidden', () => {
    // a chapter card over the top-left corner; the default slot of the label runs under its right edge
    const card: ScreenRect = { l: 12, t: 12, r: 392, b: 220 };
    const near: LabelBox = { x: 400, y: 240, w: 220, h: 26 };
    const { slots, rs } = rects([near], [card]);
    expect(slots[0].shown).toBe(true);
    expect(overlap(rs[0]!, card)).toBe(false);
    expect(labelLink(near, slots[0])?.kind).toBe('leader');
    // an anchor under a card: nothing to point at
    expect(placeLabels([{ ...near, x: 200, y: 100 }], { bounds: canvas, obstacles: [card] })[0].shown).toBe(false);
  });

  it('stays inside the canvas: a label near the top goes below its anchor instead of off the top', () => {
    const high: LabelBox = { x: 500, y: 30, w: 160, h: 40 };
    const s = placeLabels([high], { bounds: canvas })[0];
    expect(s.shown).toBe(true);
    const R = slotRect(high, s.dx, s.dy);
    expect(R.t).toBeGreaterThanOrEqual(8);
    expect(R.t).toBeGreaterThan(high.y); // below the anchor, the anchor itself left clear
    // near a side: pushed back in
    const side = placeLabels([{ x: 20, y: 400, w: 160, h: 30 }], { bounds: canvas })[0];
    expect(slotRect({ x: 20, y: 400, w: 160, h: 30 }, side.dx, side.dy).l).toBeGreaterThanOrEqual(4);
  });

  it('draws one label for a beat whose anchors project on top of each other (a 2-pile cap seen from the side)', () => {
    const s1: LabelBox = { x: 500, y: 300, w: 190, h: 44, group: 1 };
    const s2: LabelBox = { x: 506, y: 296, w: 190, h: 44, group: 1 };
    const node: LabelBox = { x: 503, y: 298, w: 160, h: 44, group: 0 };
    const slots = placeLabels([s1, s2, node], { bounds: canvas });
    expect(slots.map((s) => s.shown)).toEqual([true, false, true]);
  });

  it('sees two anchors as one when they line up with the eye (two struts of a 2-pile cap from the side)', () => {
    const p1 = [-0.575, 0.64, 0];
    const p2 = [0.575, 0.64, 0];
    // Cạnh looks along −X: the struts' mid-points line up
    expect(edgeOn(p1, p2, [9, 0.8, 0])).toBe(true);
    // Đứng looks along −Z, the 3D view obliquely: two labels
    expect(edgeOn(p1, p2, [0, 0.8, 9])).toBe(false);
    expect(edgeOn(p1, p2, [-4.3, 5.5, 7.3])).toBe(false);
    expect(edgeOn(p1, p1, [0, 0, 9])).toBe(true);
  });

  it('keeps last frame’s place while it stays free and not much worse than the best one', () => {
    const first = placeLabels([a, { ...a }], { bounds: canvas });
    // a small move of the anchors keeps the second label where it was rather than hopping
    expect(placeLabels([a, { ...a, x: a.x + 2 }], { bounds: canvas, prev: first })[1]).toEqual(first[1]);
    // a slightly worse place is kept, a much worse one is left for the best
    expect(placeLabels([a], { bounds: canvas, prev: [{ dx: 10, dy: 0, shown: true }] })[0]).toEqual({ dx: 10, dy: 0, shown: true });
    expect(placeLabels([a], { bounds: canvas, prev: [{ dx: 60, dy: 0, shown: true }] })[0]).toEqual({ dx: 0, dy: 0, shown: true });
    // a place no longer free is left
    const blocked = placeLabels([a, { ...a }], { bounds: canvas, prev: [null, { dx: 0, dy: 0, shown: true }] });
    expect(blocked[1]).toEqual(first[1]);
  });

  it('ties a moved label to its anchor with a leader to the nearest point of its box', () => {
    const l = labelLink(a, { dx: 0, dy: -44, shown: true });
    if (l?.kind !== 'leader') throw new Error('leader expected');
    // the anchor in the box's coordinates: under its bottom centre
    expect(l.x).toBe(60);
    expect(l.y).toBe(40 + 8 + 44);
    expect(l.length).toBeCloseTo(52, 9);
    expect(l.angle).toBeCloseTo(-90, 9);
    // beside it: the leader runs to the box's near side
    const s = labelLink(a, { dx: 200, dy: 0, shown: true });
    if (s?.kind !== 'leader') throw new Error('leader expected');
    expect(s.length).toBeCloseTo(Math.hypot(140, 8), 9);
    expect(labelLink(a, { dx: 30, dy: -60, shown: false })).toBeNull();
  });

  it('measures segments against rectangles and the span of projected points', () => {
    const r: ScreenRect = { l: 10, t: 10, r: 20, b: 20 };
    expect(segmentHitsRect(0, 15, 30, 15, r)).toBe(true);
    expect(segmentHitsRect(0, 0, 5, 30, r)).toBe(false);
    expect(segmentHitsRect(15, 15, 15, 16, r)).toBe(true);
    expect(screenSpan([[1, 5], [9, -2], [4, 4]])).toEqual({ l: 1, t: -2, r: 9, b: 5 });
    expect(screenSpan([])).toBeNull();
  });
});
