import type { ReactNode } from 'react';
import { renderSymbol } from './symbol';
import { engineRuns, glueRelations, splitNumbers, type EngineRun, type EquationRun, type NumToken } from './engineMarkup';

const NBSP = '\u00a0';

/**
 * One number token: mono digits, then the unit in .u (the UI face in running text), glued by a no-break space when the
 * source had a space. The space sits inside .u, so it is a text-width space, not a wide mono one.
 */
function NumSpan({ t }: { t: Extract<NumToken, { kind: 'num' }> }) {
  return (
    <span className="num ui-run">
      {t.value}
      {t.unit && <span className="u">{(t.sep ? NBSP : '') + t.unit}</span>}
    </span>
  );
}

/** One run of engine text: plain text, a symbol with real subscripts, or a number glued to its unit. */
function renderRun(r: EngineRun, key: number): ReactNode {
  if (r.kind === 'text') return r.text;
  if (r.kind === 'sym')
    return (
      <span key={key} className="sym ui-run">
        {renderSymbol(r.text)}
      </span>
    );
  return <NumSpan key={key} t={r} />;
}

/** Runs with their equations wrapped in span.ui-eq (no wrap inside), so a symbol stays on the line of its value. */
function renderGlued(runs: Array<EngineRun | EquationRun<EngineRun>>): ReactNode[] {
  return runs.map((r, i) =>
    r.kind === 'eq' ? (
      <span key={i} className="ui-eq">
        {r.runs.map(renderRun)}
      </span>
    ) : (
      renderRun(r, i)
    ),
  );
}

export interface NumTextProps {
  /** Running text with numbers: 'Bước 50 mm', '4 lớp × 6Φ16', 'θ = 53.96°'. */
  text: string;
  /** When given, the runs are wrapped in a <span> with this class. */
  className?: string;
}

/**
 * Running text whose numbers are set in the mono face (span.num), each glued to its unit (span.u) by a no-break space.
 * Words stay in the surrounding font. Bar marks ('8Φ25') and concrete classes ('C40/50') are one number each.
 * An equation never wraps between its sides: 'R = 2300 kN' sits in one span.ui-eq (glueRelations); the text itself,
 * its plain spaces included, is unchanged.
 */
export function NumText({ text, className }: NumTextProps) {
  const runs = renderGlued(glueRelations(splitNumbers(text)));
  return className ? <span className={className}>{runs}</span> : <>{runs}</>;
}

export interface EngineTextProps {
  /** A sentence written by the engine or a model: 'Lớp bảo vệ a_bottom phải ≥ 40 mm (TCVN 5574:2018 Bảng 19)'. */
  text: string;
  className?: string;
}

/**
 * Engine sentence for display: loose symbols are braced (engineMarkup) and drawn with real subscripts (renderSymbol),
 * numbers go through the same mono-and-unit treatment as NumText. Plain words keep their apostrophes. A symbol stays
 * on the line of its relation and value ('T_L = 593 kN', 'θ = 53.96°' never wrap inside).
 */
export function EngineText({ text, className }: EngineTextProps) {
  const runs = renderGlued(glueRelations(engineRuns(text)));
  return className ? <span className={className}>{runs}</span> : <>{runs}</>;
}
