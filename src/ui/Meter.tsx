import { ratioStatus, type RatioStatus } from '../core/format';
import { cx } from './cx';

export interface MeterProps {
  /** demand / capacity; 1 = fully used. Values above 1 fill the bar and hatch it. */
  ratio: number;
  /** Override the colour status (default from the ratio: ok < 0.85 ≤ warn ≤ 1 < fail). */
  status?: RatioStatus;
  /** Accessible name, e.g. "Nút C-C-C · A1". */
  label?: string;
  className?: string;
}

/** Utilisation bar (role="meter"). */
export function Meter({ ratio, status, label, className }: MeterProps) {
  const finite = Number.isFinite(ratio);
  const st = status ?? ratioStatus(ratio);
  const pct = finite ? Math.max(0, Math.min(1, ratio)) * 100 : 100;
  const over = !finite || ratio > 1 + 1e-9;
  return (
    <span
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={finite ? Math.round(ratio * 1000) / 10 : 100}
      aria-valuetext={finite ? `${(ratio * 100).toFixed(1)} %` : '∞'}
      className={cx('ui-meter', className)}
      data-status={st}
      data-over={over ? '' : undefined}
    >
      <span className="ui-meter-fill" style={{ width: `${pct}%` }} />
    </span>
  );
}
