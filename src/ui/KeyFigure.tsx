import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

export interface KeyFigureProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** What the figure is, sentence case: 'Lực nén thanh chống'. */
  label: ReactNode;
  /** Drawing-legend mark before the label: a 16 px line ('line') or a dashed line ('dash') in a token colour. */
  swatch?: { color: string; kind?: 'line' | 'dash' };
  /** s = 18 px (canvas cards), m = 22 px (input summary, default), l = 26 px (analysis summary). */
  size?: 's' | 'm' | 'l';
  /** Colours the figure only. */
  status?: 'ok' | 'warn' | 'fail';
  /** Detail lines under the figure (13 px, --ink-2). */
  sub?: ReactNode;
  /** The figure, in mono 600: wrap words in <span className="w">, units in <span className="u"> (after a no-break space). */
  children: ReactNode;
  className?: string;
}

/**
 * A key figure: label, the figure set large in mono, optional detail lines. A row of them is one sheet with hairline
 * dividers (wrap them in <div className="ui-kf-row" style={{ '--kf-cols': 4 }}>), never a row of bordered tiles.
 */
export function KeyFigure({ label, swatch, size = 'm', status, sub, children, className, ...rest }: KeyFigureProps) {
  return (
    <div className={cx('ui-kf', className)} data-size={size} data-status={status} {...rest}>
      <span
        className="ui-kf-l"
        data-sw={swatch ? (swatch.kind ?? 'line') : undefined}
        style={swatch ? ({ '--sw': swatch.color } as CSSProperties) : undefined}
      >
        {label}
      </span>
      <span className="ui-kf-v">{children}</span>
      {sub != null && <div className="ui-kf-s">{sub}</div>}
    </div>
  );
}
