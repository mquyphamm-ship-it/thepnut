/**
 * One numeric input row of the form (groups 2–6), wired the way group 1 does it: label and symbol of the current
 * standard (fields.ts), unit inside the input, the field's input error under it (aria-invalid / aria-describedby by
 * <Field>), the hint only while there is no error. Edits commit straight into the design (results recompute live).
 * Text hints go through Rich, so their symbols get subscripts and their numbers the mono face.
 */
import type { ReactNode } from 'react';
import { useDesign, useUi } from '../../app/store';
import type { DesignInput } from '../../core/types';
import { useStrings } from '../../i18n';
import { Field, NumberInput } from '../../ui';
import { fieldLabel, fieldSymbol } from './fields';
import { fieldDomId, inputIssues, type FieldKey } from './model';
import { Rich } from './parts';
import { STRINGS } from './strings';

/** Input fields that hold a number (or a nullable number). */
export type NumKey = {
  [K in keyof DesignInput]: DesignInput[K] extends number | null ? (K extends FieldKey ? K : never) : never;
}[keyof DesignInput];

export interface NumFieldProps {
  k: NumKey;
  unit?: string;
  /** A sentence (symbols in markup, numbers with units) or a ready node. */
  hint?: ReactNode;
  /** Arrow-key step (Shift × 10). */
  step?: number;
  min?: number;
  /** Empty commits null (pileCapacity, sMaxOverride) instead of an invalid NaN. */
  nullable?: boolean;
  placeholder?: string;
  /** Shown instead of the stored value (computed L, B while the cap is sized automatically). */
  value?: number | null;
  readOnly?: boolean;
  disabled?: boolean;
  className?: string;
}

const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function NumField({ k, unit, hint, step = 1, min, nullable, placeholder, value, readOnly, disabled, className }: NumFieldProps) {
  const { input, result, update } = useDesign();
  const { tx } = useUi();
  const s = useStrings(STRINGS);
  const issue = inputIssues(result).fields[k];
  const error = issue && !readOnly && !disabled ? <Rich text={tx(issue)} /> : undefined;
  const shown = value !== undefined ? value : finite(input[k]);
  const help = typeof hint === 'string' ? <Rich text={hint} /> : hint;
  return (
    <Field
      id={fieldDomId(k)}
      label={fieldLabel(k, s, input)}
      symbol={fieldSymbol(k, input) || undefined}
      unit={unit}
      error={error}
      hint={error ? undefined : help}
      className={className}
    >
      <NumberInput
        value={shown}
        step={step}
        min={min}
        placeholder={placeholder}
        readOnly={readOnly}
        disabled={disabled}
        onChange={(v) => update({ [k]: v ?? (nullable ? null : NaN) } as Partial<DesignInput>)}
      />
    </Field>
  );
}
