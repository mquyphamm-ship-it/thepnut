/** Pure helpers of the input page's tab strip (overflow mask, keeping the current tab in view). */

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
