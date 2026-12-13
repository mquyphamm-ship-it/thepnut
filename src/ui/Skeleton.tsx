import type { HTMLAttributes } from 'react';
import { cx } from './cx';

export interface SkeletonProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** Width: px (number) or any CSS length ('100%', '12rem'). Default: fills its grid area or block. */
  w?: number | string;
  /** Height: px (number) or any CSS length. Reserve the real content's height so nothing jumps. */
  h?: number | string;
  radius?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * A loading block shaped like the content it stands for (--sheet-2 on the sheet). It fades in at 140 ms and breathes
 * in opacity while it stays (the only loop allowed in the chrome; reduced motion makes it static). Decorative: put the
 * loading text, visually hidden, in a role="status" next to the blocks.
 */
export function Skeleton({ w, h, radius = 'sm', className, style, ...rest }: SkeletonProps) {
  return (
    <span
      className={cx('ui-skel', className)}
      style={{ width: w, height: h, borderRadius: `var(--radius-${radius})`, ...style }}
      aria-hidden="true"
      {...rest}
    />
  );
}
