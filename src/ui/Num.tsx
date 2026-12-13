import { fmt, fmtInt } from '../core/format';
import { cx } from './cx';

export interface NumProps {
  value: number;
  /** Decimals (default 1). 0 uses fmtInt (thousands grouped from 10 000). */
  digits?: number;
  unit?: string;
  /** Prefix "+" on positive values. */
  signed?: boolean;
  className?: string;
  title?: string;
}

/** Units written right after the number, with no space ('53.96°'). */
const GLUED = new Set(['°', '′', '″']);

/** A number in the tabular mono face, glued to its unit with a no-break space (never wraps between them). */
export function Num({ value, digits = 1, unit, signed, className, title }: NumProps) {
  const text = digits === 0 ? fmtInt(value) : fmt(value, digits);
  if (unit && GLUED.has(unit))
    return (
      <span className={cx('num', className)} title={title}>
        {signed && Number.isFinite(value) && value > 0 ? '+' : ''}
        {text}
        <span className="u">{unit}</span>
      </span>
    );
  return (
    <span className={cx('num', className)} title={title}>
      {signed && Number.isFinite(value) && value > 0 ? '+' : ''}
      {text}
      {unit && (
        <>
          {'\u00a0'}
          <span className="u">{unit}</span>
        </>
      )}
    </span>
  );
}
