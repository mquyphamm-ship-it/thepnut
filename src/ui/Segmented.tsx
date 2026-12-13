import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from './cx';
import { useFieldContext } from './fieldContext';
import { useIndicator } from './useIndicator';

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
  /** Tooltip / accessible description (use it when label is an icon only). */
  title?: string;
}

export interface SegmentedProps<T extends string | number> {
  /** The checked option. A value that matches no option checks nothing (e.g. a slider between preset positions). */
  value: T;
  options: SegmentedOption<T>[];
  onChange: (v: T) => void;
  ariaLabel?: string;
  /** md = 36 px (default), sm = 28 px. */
  size?: 'sm' | 'md';
  /** Stretch to the container width, options sharing it equally. Use only below 560 px; it sizes to its content otherwise. */
  full?: boolean;
  disabled?: boolean;
  className?: string;
}

/**
 * Radio group drawn as a segmented control with a sliding indicator. Arrow keys move the selection.
 * When `value` matches no option: no indicator, no option aria-checked, and the first enabled option is tabbable.
 */
export function Segmented<T extends string | number>({ value, options, onChange, ariaLabel, size = 'md', full, disabled, className }: SegmentedProps<T>) {
  const field = useFieldContext();
  const listRef = useRef<HTMLDivElement>(null);
  const ind = useIndicator(listRef, '[aria-checked="true"]', `${String(value)}|${options.length}`);
  const enabled = options.filter((o) => !o.disabled && !disabled);
  const selectedEnabled = options.some((o) => o.value === value && !o.disabled);
  const firstEnabled = options.findIndex((o) => !o.disabled);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(e.key) || enabled.length === 0) return;
    e.preventDefault();
    // From the checked option, or (no selection) from the focused one.
    let i = enabled.findIndex((o) => o.value === value);
    if (i < 0) {
      const focused = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.value : undefined;
      i = enabled.findIndex((o) => String(o.value) === focused);
    }
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
    let next: number;
    if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = enabled.length - 1;
    else if (i < 0) next = dir > 0 ? 0 : enabled.length - 1;
    else next = (i + dir + enabled.length) % enabled.length;
    const target = enabled[next];
    onChange(target.value);
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLButtonElement>(`[data-value="${CSS.escape(String(target.value))}"]`)?.focus());
  };

  // A disabled group dims its selection too, so the control does not look live (only when something is selected).
  const indStyle = disabled && ind.visible ? { ...ind.style, opacity: 0.45 } : ind.style;

  return (
    <div
      ref={listRef}
      role="radiogroup"
      id={field?.id}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabel ? undefined : field?.labelId}
      aria-describedby={field?.describedBy}
      aria-disabled={disabled || undefined}
      className={cx('ui-seg', className)}
      data-size={size}
      data-full={full ? '' : undefined}
      onKeyDown={onKeyDown}
    >
      <span className="ui-seg-ind" data-instant={ind.instant ? '' : undefined} style={indStyle} aria-hidden="true" />
      {options.map((o, idx) => {
        const checked = o.value === value;
        const focusable = checked || (!selectedEnabled && idx === firstEnabled);
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={checked}
            data-value={String(o.value)}
            tabIndex={focusable ? 0 : -1}
            disabled={disabled || o.disabled}
            title={o.title}
            className="ui-seg-btn"
            onClick={() => {
              if (!checked) onChange(o.value);
            }}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
