import { useId, type ReactNode } from 'react';
import { cx } from './cx';
import { useFieldContext } from './fieldContext';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Visible label (clicking it toggles too). Omit inside a <Field>, which labels it. */
  label?: ReactNode;
  /** Accessible name when there is no visible label. */
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
}

/** On/off toggle (role="switch"). Space/Enter toggles; the knob slides. */
export function Switch({ checked, onChange, label, ariaLabel, disabled, className, id }: SwitchProps) {
  const field = useFieldContext();
  const autoId = useId();
  const controlId = id ?? field?.id ?? `sw${autoId}`;
  const labelId = `${controlId}-sw-label`;
  return (
    <span className={cx('ui-switch', className)} data-disabled={disabled ? '' : undefined}>
      <button
        type="button"
        role="switch"
        id={controlId}
        aria-checked={checked}
        aria-label={label ? undefined : ariaLabel}
        aria-labelledby={label ? labelId : ariaLabel ? undefined : field?.labelId}
        aria-describedby={field?.describedBy}
        disabled={disabled}
        className="ui-switch-track"
        onClick={() => onChange(!checked)}
      />
      {label && (
        <span
          id={labelId}
          onClick={() => {
            if (!disabled) onChange(!checked);
          }}
        >
          {label}
        </span>
      )}
    </span>
  );
}
