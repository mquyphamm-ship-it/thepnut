/**
 * The figure inside a KeyFigure (src/ui/KeyFigure.tsx) written from a display string: numbers and bar marks stay at
 * figure size, a unit steps down in .u (glued by a no-break space; ° and % stay inline), and words of two letters or
 * more step down in .w ("4 lớp × 6Φ16", "8Φ25 · 2 hàng", "R = 2300 kN"). Symbols and operators keep the figure face;
 * a negative number gets a minus sign (U+2212), not a hyphen.
 */
import { Fragment } from 'react';
import { splitNumbers } from '../../ui';
import { minusSign } from './propText';

const NBSP = ' ';
const INLINE_UNITS: ReadonlySet<string> = new Set(['°', '%']);
const WORDS = /(\p{L}{2,}(?:[  ]+\p{L}{2,})*)/u;

function Words({ text }: { text: string }) {
  const parts = text.split(WORDS);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <span key={i} className="w">
            {p}
          </span>
        ) : (
          p
        ),
      )}
    </>
  );
}

export function FigureText({ text }: { text: string }) {
  return (
    <>
      {splitNumbers(minusSign(text)).map((t, i) =>
        t.kind === 'text' ? (
          <Words key={i} text={t.text} />
        ) : (
          <Fragment key={i}>
            {t.value}
            {t.unit && (INLINE_UNITS.has(t.unit) ? t.unit : <span className="u">{(t.sep ? NBSP : '') + t.unit}</span>)}
          </Fragment>
        ),
      )}
    </>
  );
}
