import { Fragment, type ReactNode } from 'react';
import { fmt, fmtInt, NBSP } from '../../core/format';
import type { DesignResult } from '../../core/types';
import { useStrings } from '../../i18n';
import { KeyFigure, NumText, renderSymbol } from '../../ui';
import { burstSummary, bottomRowCounts, stmSummary, type BurstSummary } from './model';
import { S, type AnalysisStrings } from './strings';
import { TweenNum } from './TweenNum';

/** An engine symbol in running text: mono with real subscripts, never broken. */
const Sy = ({ m }: { m: string }) => <span className="sym ui-run">{renderSymbol(m)}</span>;
/** A number and its unit, glued by a no-break space inside one .num (spec §14: a number never breaks from its unit). */
const Q = ({ n, u }: { n: ReactNode; u: string }) => (
  <span className="num ui-run">
    {n}
    <span className="u">
      {NBSP}
      {u}
    </span>
  </span>
);
/** A word inside a figure: steps down to the UI face (lớp, ×). */
const W = ({ children }: { children: ReactNode }) => <span className="w">{children}</span>;
/** The degree sign of a figure, set close to its number (the mono '°' sits mid-cell): '53.96°'. */
const Deg = () => <span className="an-kf-deg">°</span>;

type Part = ReactNode | false | null | undefined;

/**
 * A detail line made of label-and-value pieces joined by ' · '. Each piece stays whole and the separator opens the
 * piece after it, so a line breaks only before a '·': never between a label and its value, never after a '·'.
 */
function Line({ parts }: { parts: Part[] }) {
  const items = parts.filter((p): p is ReactNode => p !== false && p !== null && p !== undefined);
  if (items.length === 0) return null;
  return (
    <p>
      {items.map((n, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span className="whitespace-nowrap">
            {i > 0 && `·${NBSP}`}
            {n}
          </span>
        </Fragment>
      ))}
    </p>
  );
}

/** "4 lớp × 6Φ16" with the counts gliding; "Không cần" when no bar is provided. */
function BurstFigure({ b, s }: { b: BurstSummary; s: AnalysisStrings }) {
  if (!b.provided) return <span className="an-kf-word">{s.notNeeded}</span>;
  return (
    <>
      <TweenNum value={b.layers} digits={0} />
      <W>
        {NBSP}
        {s.layers} ×{NBSP}
      </W>
      <TweenNum value={b.perLayer} digits={0} />Φ{b.phi}
    </>
  );
}

/** The detail lines of a bursting direction: pitch (and the horizontal equivalent), areas, what governs. */
function BurstSub({ b, s, horiz, along }: { b: BurstSummary; s: AnalysisStrings; horiz: boolean; along: string }) {
  if (!b.provided) {
    if (!(b.Tmax > 0)) return <p>{renderSymbol(s.notNeededSub)}</p>;
    return (
      <Line
        parts={[
          <>
            <Sy m="T_{max}" /> = <Q n={<TweenNum value={b.Tmax} digits={1} />} u="kN" />
          </>,
          <>
            ≤ 0.5·<Sy m="T_{b,cr}" /> = <Q n={fmt(b.halfAtMax, 1)} u="kN" />
          </>,
        ]}
      />
    );
  }
  const gov = s.governs[b.governs];
  return (
    <>
      <Line
        parts={[
          b.pitch !== null && b.perLayer > 1 && (
            <>
              <span className="num ui-run">
                {s.pitchMark}
                {fmtInt(b.pitch)}
              </span>{' '}
              {along}
            </>
          ),
          horiz && s.horizEq,
          !b.required && s.constructive,
        ]}
      />
      <Line
        parts={[
          <>
            {s.need} <Q n={<TweenNum value={b.Aforce} digits={0} />} u="mm²" />
          </>,
          <>
            {s.provided} <Q n={<TweenNum value={b.prov} digits={0} />} u="mm²" />
          </>,
        ]}
      />
      {gov && <p className="an-kf-gov">{gov}</p>}
    </>
  );
}

/** "X: 2 hàng (4 + 4)": the bottom bar rows of one direction, the count in mono. */
function Rows({ dir, rows, s }: { dir: 'X' | 'Y'; rows: number[]; s: AnalysisStrings }) {
  return (
    <>
      {dir}: <NumText text={s.rows(rows.length || 1)} />
      {rows.length > 1 && (
        <>
          {' '}
          <span className="num ui-run">({rows.join(' + ')})</span>
        </>
      )}
    </>
  );
}

/** "không xếp đủ trong 3 hàng": in red, and free to wrap (it is the one long piece of a line). */
const NoFit = ({ s }: { s: AnalysisStrings }) => (
  <span className="an-bad whitespace-normal">
    <NumText text={s.noFit} />
  </span>
);

/**
 * The four key figures of the design, one sheet: STM, bottom bars, bursting along L (X bars) and along B (Y bars).
 * Each label carries its drawing-legend mark; the figures are mono 600 26 px and glide to new values (TweenNum).
 */
export function SummaryTiles({ result }: { result: DesignResult }) {
  const s = useStrings(S);
  const stm = stmSummary(result);
  const bx = result.bottom.X;
  const by = result.bottom.Y;
  const L = burstSummary(result, 'X');
  const B = burstSummary(result, 'Y');
  const sameTheta = !Number.isFinite(stm.thetaMin) || Math.abs(stm.thetaMax - stm.thetaMin) < 0.005;
  const rowsX = bottomRowCounts(result, 'X');
  const rowsY = bottomRowCounts(result, 'Y');

  return (
    <section className="ui-card an-kf" aria-label={s.figures}>
      <div className="ui-kf-row">
        <KeyFigure
          size="l"
          label={s.tileStm}
          swatch={{ color: 'var(--strut)', kind: 'dash' }}
          sub={
            <>
              <Line
                parts={[
                  <>
                    <Sy m="C_{max}" /> = <Q n={<TweenNum value={stm.Cmax} digits={1} />} u="kN" />
                  </>,
                  <>
                    <Sy m="R_{max}" /> = <Q n={<TweenNum value={stm.Rmax} digits={1} />} u="kN" />
                  </>,
                ]}
              />
              <Line
                parts={[
                  <>
                    <Sy m="T_{X}" /> = <Q n={<TweenNum value={stm.TX} digits={1} />} u="kN" />
                  </>,
                  <>
                    <Sy m="T_{Y}" /> = <Q n={<TweenNum value={stm.TY} digits={1} />} u="kN" />
                  </>,
                ]}
              />
            </>
          }
        >
          <span className="an-kf-sym">
            θ<span className="an-kf-eq">=</span>
          </span>
          {sameTheta ? (
            <>
              <TweenNum value={stm.thetaMin} digits={2} />
              <Deg />
            </>
          ) : (
            <>
              <TweenNum value={stm.thetaMin} digits={1} />–<TweenNum value={stm.thetaMax} digits={1} />
              <Deg />
            </>
          )}
        </KeyFigure>

        <KeyFigure
          size="l"
          label={s.tileBottom}
          swatch={{ color: 'var(--s-bot)' }}
          sub={
            <>
              <Line
                parts={[
                  <Rows key="rows" dir="X" rows={rowsX} s={s} />,
                  <>
                    {s.need} <Q n={<TweenNum value={bx.Adesign} digits={0} />} u="mm²" />
                  </>,
                  <>
                    {s.provided} <Q n={<TweenNum value={bx.prov} digits={0} />} u="mm²" />
                  </>,
                  !bx.fit && <NoFit key="fit" s={s} />,
                ]}
              />
              <Line
                parts={[
                  <Rows key="rows" dir="Y" rows={rowsY} s={s} />,
                  by.T <= 0 && s.constructive,
                  <>
                    {s.need} <Q n={<TweenNum value={by.Adesign} digits={0} />} u="mm²" />
                  </>,
                  <>
                    {s.provided} <Q n={<TweenNum value={by.prov} digits={0} />} u="mm²" />
                  </>,
                  !by.fit && <NoFit key="fit" s={s} />,
                ]}
              />
            </>
          }
        >
          <W>X{NBSP}</W>
          <TweenNum value={bx.n} digits={0} />Φ{bx.phi}
          <span className="an-kf-sep" aria-hidden="true">
            ·
          </span>
          <W>Y{NBSP}</W>
          <TweenNum value={by.n} digits={0} />Φ{by.phi}
        </KeyFigure>

        <KeyFigure size="l" label={s.tileBurstL} swatch={{ color: 'var(--s-L)' }} sub={<BurstSub b={L} s={s} horiz along={s.alongB} />}>
          <BurstFigure b={L} s={s} />
        </KeyFigure>

        <KeyFigure size="l" label={s.tileBurstB} swatch={{ color: 'var(--s-B)' }} sub={<BurstSub b={B} s={s} horiz={false} along={s.alongL} />}>
          <BurstFigure b={B} s={s} />
        </KeyFigure>
      </div>
    </section>
  );
}
