import { describe, expect, it } from 'vitest';
import { edgeFade, revealScroll, spySection } from './toc';

describe('spySection', () => {
  const tops = [120, 700, 1400, 2100, 2800, 3300];

  it('marks the first group before any top reaches the reading line', () => {
    expect(spySection(tops, 100, false)).toBe(0);
  });

  it('marks the last group whose top is at or above the line', () => {
    expect(spySection([-900, -200, 150, 800, 1400, 2000], 180, false)).toBe(2);
    expect(spySection([-900, -200, 180, 800, 1400, 2000], 180, false)).toBe(2);
    expect(spySection([-900, -200, 181, 800, 1400, 2000], 180, false)).toBe(1);
  });

  it('marks the last group at the end of the page, even when its top is below the line', () => {
    expect(spySection([-2400, -1800, -1100, -500, 90, 420], 180, true)).toBe(5);
  });

  it('returns -1 without groups', () => {
    expect(spySection([], 180, false)).toBe(-1);
    expect(spySection([], 180, true)).toBe(-1);
  });
});

describe('edgeFade', () => {
  it('has no mask when everything fits', () => {
    expect(edgeFade(0, 600, 600)).toBeUndefined();
    expect(edgeFade(0, 600, 800)).toBeUndefined();
  });

  it('masks the edges that hide content', () => {
    expect(edgeFade(0, 900, 600)).toBe('end');
    expect(edgeFade(120, 900, 600)).toBe('both');
    expect(edgeFade(300, 900, 600)).toBe('start');
  });
});

describe('revealScroll', () => {
  it('leaves a tab in view alone', () => {
    expect(revealScroll(100, 200, 0, 600)).toBeNull();
  });

  it('scrolls right to show a tab past the right edge, with context', () => {
    expect(revealScroll(560, 700, 0, 600)).toBe(124);
  });

  it('scrolls left to show a tab before the left edge, never below 0', () => {
    expect(revealScroll(200, 300, 260, 600)).toBe(176);
    expect(revealScroll(10, 120, 80, 600)).toBe(0);
  });
});
