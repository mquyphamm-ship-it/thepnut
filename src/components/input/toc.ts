/** Pure helpers of the input page's table of contents (scroll spy, overflow mask). */

/**
 * Index of the group being read: the last one whose top is at or above the reading line (viewport y, below the sticky
 * bars). At the end of the page the last group is current even when its top never reaches the line (a short last
 * card). Before the first top crosses the line, the first group is current. -1 when there is nothing to watch.
 */
export function spySection(tops: readonly number[], line: number, atEnd: boolean): number {
  if (tops.length === 0) return -1;
  if (atEnd) return tops.length - 1;
  let current = 0;
  for (let i = 0; i < tops.length; i++) {
    if (tops[i] <= line) current = i;
  }
  return current;
}

/** Which edges of a horizontally scrolling strip have hidden content (they get a fade mask). */
export type EdgeFade = 'start' | 'end' | 'both' | undefined;

export function edgeFade(scrollLeft: number, scrollWidth: number, clientWidth: number): EdgeFade {
  const more = scrollWidth - clientWidth;
  if (more <= 1) return undefined;
  const before = scrollLeft > 1;
  const after = scrollLeft < more - 1;
  return before && after ? 'both' : before ? 'start' : after ? 'end' : undefined;
}

/**
 * The scrollLeft that brings [left, right] (content coordinates) into a strip of width `width` scrolled to `scroll`,
 * keeping `pad` px of context around it; null when it is already in view.
 */
export function revealScroll(left: number, right: number, scroll: number, width: number, pad = 24): number | null {
  if (left - pad < scroll) return Math.max(0, left - pad);
  if (right + pad > scroll + width) return right + pad - width;
  return null;
}
