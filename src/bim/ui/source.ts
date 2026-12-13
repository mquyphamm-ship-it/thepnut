/**
 * Model source of the BIM workspace: the open design (useDesign().result) or a preset of src/core/presets.ts
 * calculated locally — the demo never writes to the user's design. Building is guarded: a builder that throws or
 * returns null gives a fallback state instead of a crash.
 */
import { calculate } from '../../core/engine';
import { PRESETS } from '../../core/presets';
import type { DesignResult, Lang } from '../../core/types';
import type { BimModel } from '../types';

export const CURRENT_SOURCE = 'current';

/** Engine result of a source id ('current' or a preset id); unknown ids fall back to the open design. */
export function resultForSource(source: string, current: DesignResult): DesignResult {
  if (source === CURRENT_SOURCE) return current;
  const preset = PRESETS.find((p) => p.id === source);
  return preset ? calculate(preset.input) : current;
}

export interface BuiltModel {
  model: BimModel | null;
  /** invalid: the engine result has input errors · failed: the builder threw or returned null. */
  error: 'invalid' | 'failed' | null;
  message?: string;
}

/** Runs the model builder without letting it crash the page. */
export function safeBuild(result: DesignResult, build: (r: DesignResult) => BimModel | null): BuiltModel {
  if (!result.ok) return { model: null, error: 'invalid' };
  try {
    const model = build(result);
    return model ? { model, error: null } : { model: null, error: 'failed' };
  } catch (e) {
    return { model: null, error: 'failed', message: e instanceof Error ? e.message : String(e) };
  }
}

/** Options of the "Nguồn mô hình" select. */
export function sourceOptions(lang: Lang, labels: { current: string; currentInvalid: string }, currentOk: boolean): { value: string; label: string }[] {
  return [{ value: CURRENT_SOURCE, label: currentOk ? labels.current : labels.currentInvalid }, ...PRESETS.map((p) => ({ value: p.id, label: p.title[lang] }))];
}
