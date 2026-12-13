import type { ReactNode } from 'react';
import { cx } from './cx';
import { Swatch, type SwatchKind } from './SwatchToggle';

export interface LegendItem {
  /** Token colour: 'var(--strut)', 'var(--warn)' … */
  color: string;
  kind?: SwatchKind;
  /** Sentence-case text; numbers inside can use <span className="num">. */
  label: ReactNode;
  /** Native tooltip for the item. */
  title?: string;
}

export interface LegendProps {
  /** Optional lead word, 12 px/600: 'Thanh chống'. */
  title?: ReactNode;
  items: LegendItem[];
  className?: string;
  /** Accessible name of the list when there is no visible title. */
  ariaLabel?: string;
}

/** One row of legend marks (drawing legends, the 3D strut-ratio legend, the 4D legend). 12 px, wraps when narrow. */
export function Legend({ title, items, className, ariaLabel }: LegendProps) {
  return (
    <div className={cx('ui-legend', className)}>
      {title != null && <span className="ui-legend-t">{title}</span>}
      <ul className="contents" aria-label={ariaLabel}>
        {items.map((it, i) => (
          <li key={i} className="ui-legend-i" title={it.title}>
            <Swatch color={it.color} kind={it.kind} />
            <span>{it.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
