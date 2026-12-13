import { ChevronDown } from 'lucide-react';
import type { Ref } from 'react';
import { cx } from './cx';
import { useFieldContext } from './fieldContext';

export interface SelectOption<T extends string | number> {
  value: T;
  label: string;
  disabled?: boolean;
}

export interface SelectProps<T extends string | number> {
  value: T;
  options: SelectOption<T>[];
  onChange: (v: T) => void;
  ariaLabel?: string;
  id?: string;
  disabled?: boolean;
  invalid?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  /** Label for a current value that is not in the options (e.g. a custom concrete strength); default String(value). */
  customLabel?: (v: T) => string;
  title?: string;
  ref?: Ref<HTMLSelectElement>;
}

/** Native select (keyboard, screen readers and mobile pickers for free), styled as a field well. */
export function Select<T extends string | number>({ value, options, onChange, ariaLabel, id, disabled, invalid, size = 'md', className, customLabel, title, ref }: SelectProps<T>) {
  const field = useFieldContext();
  const known = options.some((o) => o.value === value);
  const isInvalid = !!invalid || !!field?.invalid;
  return (
    <div className={cx('ui-select', className)} data-size={size} data-invalid={isInvalid ? '' : undefined} data-disabled={disabled ? '' : undefined} title={title}>
      <select
        ref={ref}
        id={id ?? field?.id}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabel ? undefined : field?.labelId}
        aria-describedby={field?.describedBy}
        aria-invalid={isInvalid || undefined}
        disabled={disabled}
        value={String(value)}
        onChange={(e) => {
          const picked = options.find((o) => String(o.value) === e.target.value);
          if (picked) onChange(picked.value);
        }}
      >
        {!known && (
          <option value={String(value)} disabled>
            {customLabel ? customLabel(value) : String(value)}
          </option>
        )}
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="ui-select-chev" aria-hidden="true" />
    </div>
  );
}
