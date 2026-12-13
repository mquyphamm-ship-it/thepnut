import { useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type Ref } from 'react';
import { cx } from './cx';
import { useFieldContext } from './fieldContext';
import { formatNumberInput, parseNumberInput, stepValue } from './parseNumber';

export interface NumberInputProps {
  value: number | null;
  /** Called on commit only (blur, Enter, arrow-key step), never on every keystroke. Empty text commits null. */
  onChange: (v: number | null) => void;
  /** Unit shown inside the field (falls back to the unit of the surrounding <Field>). */
  unit?: string;
  min?: number;
  max?: number;
  /** Arrow-key step (default 1). Shift × 10, Alt × 0.1, PageUp/PageDown × 10. */
  step?: number;
  placeholder?: string;
  /** Accessible name when the input is not inside a <Field> with a label. */
  ariaLabel?: string;
  id?: string;
  disabled?: boolean;
  readOnly?: boolean;
  /** Force the invalid look (the surrounding Field's error does it too; out-of-range values do it automatically). */
  invalid?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  /** Text alignment of the digits (default right, as in the reference tool). */
  align?: 'left' | 'right';
  name?: string;
  title?: string;
  ref?: Ref<HTMLInputElement>;
}

/**
 * Numeric text field for engineering inputs.
 * - accepts "," or "." decimals, spaces, and simple arithmetic ("2*950");
 * - keeps exactly what the user types while focused (the caret never jumps) and commits on blur or Enter;
 * - ↑/↓ step (Shift ×10, Alt ×0.1), clamped to min/max; Esc reverts the edit;
 * - shows the unit inside the field.
 */
export function NumberInput({
  value,
  onChange,
  unit,
  min,
  max,
  step = 1,
  placeholder,
  ariaLabel,
  id,
  disabled,
  readOnly,
  invalid,
  size = 'md',
  className,
  align = 'right',
  name,
  title,
  ref,
}: NumberInputProps) {
  const field = useFieldContext();
  const shownUnit = unit ?? field?.unit;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const pointerFocus = useRef(false);
  const caretFromEnd = useRef<number | null>(null);

  // Tell the Field that its unit is shown in here (so it does not print a second one).
  const claimUnit = field?.claimUnit;
  const claims = unit === undefined && !!field?.unit;
  useLayoutEffect(() => (claims && claimUnit ? claimUnit() : undefined), [claims, claimUnit]);

  // Restore the caret (counted from the end) after an arrow-key step rewrote the text.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (el && caretFromEnd.current !== null && document.activeElement === el) {
      const pos = Math.max(0, el.value.length - caretFromEnd.current);
      el.setSelectionRange(pos, pos);
    }
    caretFromEnd.current = null;
  }, [draft]);

  const text = draft ?? formatNumberInput(value);
  const outOfRange = value !== null && ((min !== undefined && value < min) || (max !== undefined && value > max));
  const isInvalid = !!invalid || !!field?.invalid || outOfRange;

  const commit = (raw: string): number | null | undefined => {
    if (raw.trim() === '') {
      if (value !== null) onChange(null);
      return null;
    }
    const v = parseNumberInput(raw);
    if (v === null) return undefined; // unreadable: revert
    if (v !== value) onChange(v);
    return v;
  };

  const clamp = (v: number) => {
    let r = v;
    if (min !== undefined && r < min) r = min;
    if (max !== undefined && r > max) r = max;
    return r;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (readOnly || disabled || e.nativeEvent.isComposing) return;
    const el = e.currentTarget;
    if (e.key === 'Enter') {
      const v = commit(el.value);
      setDraft(v === undefined ? formatNumberInput(value) : formatNumberInput(v));
      return; // let Ctrl+Enter bubble to the global hotkeys
    }
    if (e.key === 'Escape') {
      const original = formatNumberInput(value);
      if (el.value !== original) {
        e.preventDefault();
        e.stopPropagation();
        setDraft(original);
      }
      return;
    }
    const up = e.key === 'ArrowUp' || e.key === 'PageUp';
    const down = e.key === 'ArrowDown' || e.key === 'PageDown';
    if (!up && !down) return;
    e.preventDefault();
    let mult = 1;
    if (e.shiftKey || e.key === 'PageUp' || e.key === 'PageDown') mult = 10;
    else if (e.altKey) mult = 0.1;
    const base = parseNumberInput(el.value) ?? value ?? min ?? 0;
    const next = clamp(stepValue(base, (up ? 1 : -1) * step * mult));
    caretFromEnd.current = el.value.length - (el.selectionEnd ?? el.value.length);
    setDraft(formatNumberInput(next));
    if (next !== value) onChange(next);
  };

  const onFocus = (e: FocusEvent<HTMLInputElement>) => {
    setDraft(formatNumberInput(value));
    // Keyboard focus selects the number (type to replace); a click keeps the caret where it landed.
    if (!pointerFocus.current) {
      const el = e.currentTarget;
      requestAnimationFrame(() => {
        if (document.activeElement === el) el.select();
      });
    }
    pointerFocus.current = false;
  };

  const onBlur = (e: FocusEvent<HTMLInputElement>) => {
    commit(e.currentTarget.value);
    setDraft(null);
  };

  const setRefs = (el: HTMLInputElement | null) => {
    inputRef.current = el;
    if (typeof ref === 'function') ref(el);
    else if (ref) ref.current = el;
  };

  return (
    <div className={cx('ui-num', className)} data-size={size} data-invalid={isInvalid ? '' : undefined} data-disabled={disabled ? '' : undefined} title={title}>
      <input
        ref={setRefs}
        id={id ?? field?.id}
        name={name}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        role="spinbutton"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabel ? undefined : field?.labelId}
        aria-describedby={field?.describedBy}
        aria-invalid={isInvalid || undefined}
        aria-valuenow={value ?? undefined}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuetext={value === null ? undefined : shownUnit ? `${formatNumberInput(value)} ${shownUnit}` : undefined}
        placeholder={placeholder}
        disabled={disabled}
        readOnly={readOnly}
        value={text}
        style={align === 'left' ? { textAlign: 'left' } : undefined}
        onPointerDown={() => {
          pointerFocus.current = true;
        }}
        onFocus={onFocus}
        onBlur={onBlur}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKeyDown}
      />
      {shownUnit && (
        <span className="ui-num-unit" aria-hidden="true">
          {shownUnit}
        </span>
      )}
    </div>
  );
}
