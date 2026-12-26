import { describe, expect, it } from 'vitest';
import { edgeFade, revealScroll } from './toc';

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
