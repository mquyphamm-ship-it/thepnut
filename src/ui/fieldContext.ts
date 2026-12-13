import { createContext, useContext } from 'react';

/** What a <Field> tells the control inside it (NumberInput, Select, Segmented, Switch). */
export interface FieldContextValue {
  /** id for the control (the <label htmlFor> points at it). */
  id: string;
  labelId: string;
  /** ids of the hint / error lines, for aria-describedby. */
  describedBy: string | undefined;
  invalid: boolean;
  unit: string | undefined;
  /** A control that shows the Field's unit inside itself calls this; it returns the release function. */
  claimUnit: () => () => void;
}

export const FieldContext = createContext<FieldContextValue | null>(null);

export function useFieldContext(): FieldContextValue | null {
  return useContext(FieldContext);
}
