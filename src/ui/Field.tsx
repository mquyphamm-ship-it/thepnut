import { useCallback, useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { cx } from './cx';
import { FieldContext, type FieldContextValue } from './fieldContext';
import { renderSymbol } from './symbol';

export interface FieldProps {
  /** Plain-language description, sentence case: "Chiều cao đài". */
  label: ReactNode;
  /** Engineering symbol with simple markup: 'H', 'f_{ck}', "f'_{c}", 'a_{bottom}'. */
  symbol?: string;
  /**
   * Unit of the value. A NumberInput inside the field shows it inside the input (no need to repeat it there);
   * other controls get it as a suffix next to them.
   */
  unit?: string;
  hint?: ReactNode;
  /** Error message; marks the control invalid (aria-invalid) and paints it red. */
  error?: ReactNode;
  children: ReactNode;
  /** 'row' (default): symbol · label · control on one line, like the reference tool. 'stack': label above the control. */
  layout?: 'row' | 'stack';
  /** Width of the control column in the row layout (default 132 px). */
  controlWidth?: number | string;
  className?: string;
  /** Explicit id for the control (default: generated). */
  id?: string;
}

/**
 * Labelled form row. Wires label → control (htmlFor/id), hint and error → aria-describedby, and the unit
 * into the control through context, so <Field label="Chiều cao đài" symbol="H" unit="mm"><NumberInput …/></Field> just works.
 */
export function Field({ label, symbol, unit, hint, error, children, layout = 'row', controlWidth, className, id }: FieldProps) {
  const autoId = useId();
  const controlId = id ?? `f${autoId}`;
  const labelId = `${controlId}-label`;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;
  const [claims, setClaims] = useState(0);

  const claimUnit = useCallback(() => {
    setClaims((c) => c + 1);
    return () => setClaims((c) => c - 1);
  }, []);

  const ctx = useMemo<FieldContextValue>(
    () => ({ id: controlId, labelId, describedBy, invalid: !!error, unit, claimUnit }),
    [controlId, labelId, describedBy, error, unit, claimUnit],
  );

  const style = controlWidth != null ? ({ '--field-ctl': typeof controlWidth === 'number' ? `${controlWidth}px` : controlWidth } as CSSProperties) : undefined;

  return (
    <FieldContext.Provider value={ctx}>
      <div className={cx('ui-field', className)} data-layout={layout} data-has-symbol={symbol ? '' : undefined} data-invalid={error ? '' : undefined} style={style}>
        {symbol && (
          <span className="ui-field-sym" aria-hidden="true">
            {renderSymbol(symbol)}
          </span>
        )}
        <label id={labelId} htmlFor={controlId} className="ui-field-label">
          {label}
          {symbol && <span className="sr-only"> ({symbol.replace(/[_^{}]/g, '')})</span>}
        </label>
        <div className="ui-field-ctl">
          {children}
          {unit && claims === 0 && <span className="ui-field-unit">{unit}</span>}
        </div>
        <div className="ui-field-msg">
          {error && (
            <span id={errorId} className="ui-field-error" role="alert">
              {error}
            </span>
          )}
          {hint && (
            <span id={hintId} className="ui-field-hint">
              {hint}
            </span>
          )}
        </div>
      </div>
    </FieldContext.Provider>
  );
}
