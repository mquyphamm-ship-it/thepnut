import type { ReactNode } from 'react';
import { fmt, fmtInt } from '../../core/format';
import type { DesignResult, PileResult, StressCheck } from '../../core/types';
import { useStrings } from '../../i18n';
import { Card, cx, renderSymbol } from '../../ui';
import { S } from './strings';

export interface PileTableProps {
  result: DesignResult;
  highlightPileId: string | null;
  onSelectPile: (id: string | null) => void;
}

const deg = (r: number) => (r * 180) / Math.PI;
/** A signed number as displayed: a true minus sign (−950), as on the drawings and the 4D cut panel. Display only. */
const minus = (t: string) => t.replace(/^-/, '−');

/** σ coloured by its check, with the limit in a lighter tone: "8.82/19.04". */
function Stress({ s, limit = true }: { s: StressCheck; limit?: boolean }) {
  return (
    <span className={cx(!s.ok && 'an-bad')} title={`${fmt(s.sigma, 2)} / ${fmt(s.limit, 2)} MPa`}>
      {fmt(s.sigma, 2)}
      {limit && <span className="u">/{fmt(s.limit, 2)}</span>}
    </span>
  );
}

/** Column head: the symbol (mono, real subscripts) and its unit in .u. */
const H = ({ sym, unit }: { sym: string; unit?: string }) => (
  <>
    <span className="sym">{renderSymbol(sym)}</span>
    {unit && <span className="u"> ({unit})</span>}
  </>
);

/** Per-pile results: reactions, strut geometry and forces, node and strut stresses, bursting forces. Full page width. */
export function PileTable({ result, highlightPileId, onSelectPile }: PileTableProps) {
  const s = useStrings(S);
  const sumR = result.piles.reduce((a, p) => a + p.R, 0);
  const cols: { key: string; head: ReactNode; cell: (p: PileResult) => ReactNode; activeOnly?: boolean }[] = [
    { key: 'x', head: <H sym="x" unit="mm" />, cell: (p) => minus(fmtInt(p.x)) },
    { key: 'y', head: <H sym="y" unit="mm" />, cell: (p) => minus(fmtInt(p.y)) },
    { key: 'R', head: <H sym="R" unit="kN" />, cell: (p) => <span className={cx(p.R <= 0 && 'an-warn')}>{minus(fmt(p.R, 1))}</span> },
    { key: 'l', head: <H sym="l" unit="mm" />, cell: (p) => fmt(p.l, 1), activeOnly: true },
    { key: 'th', head: <H sym="θ" unit="°" />, cell: (p) => fmt(deg(p.theta), 2), activeOnly: true },
    { key: 'C', head: <H sym="C" unit="kN" />, cell: (p) => fmt(p.C, 1), activeOnly: true },
    { key: 'Tx', head: <H sym="T_{x}" unit="kN" />, cell: (p) => minus(fmt(p.Tx, 1)), activeOnly: true },
    { key: 'Ty', head: <H sym="T_{y}" unit="kN" />, cell: (p) => minus(fmt(p.Ty, 1)), activeOnly: true },
    {
      key: 'cct',
      head: <H sym="C-C-T σ_{1} / σ_{2}" unit="MPa" />,
      cell: (p) => (
        <>
          <Stress s={p.cct.A1} limit={false} />
          <span className="u"> · </span>
          <Stress s={p.cct.A2} limit={false} />
        </>
      ),
      activeOnly: true,
    },
    { key: 'strut', head: <H sym="σ_{strut} / lim" unit="MPa" />, cell: (p) => <Stress s={p.strut} />, activeOnly: true },
    {
      key: 'burst',
      head: <H sym="T_{in} / T_{out}" unit="kN" />,
      cell: (p) => (
        <>
          <span className={p.burst.inPlane.required ? '' : 'text-ink-3'}>{fmt(p.burst.inPlane.T, 1)}</span>
          <span className="u"> / </span>
          <span className={p.burst.outPlane.required ? '' : 'text-ink-3'}>{fmt(p.burst.outPlane.T, 1)}</span>
        </>
      ),
      activeOnly: true,
    },
  ];
  const activeCols = cols.filter((x) => x.activeOnly).length;

  return (
    <Card title={s.pileTable} subtitle={s.pileTableSub} padded={false} className="an-piles no-print">
      <div className="an-tb">
        <table className="ui-table" data-sticky="">
          <thead>
            <tr>
              <th scope="col">{s.colPile}</th>
              {cols.map((c) => (
                <th key={c.key} scope="col" className="n">
                  {c.head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.piles.map((p) => {
              const selected = p.id === highlightPileId;
              const toggle = () => onSelectPile(selected ? null : p.id);
              return (
                <tr key={p.id} data-selected={selected ? '' : undefined} data-inactive={p.active ? undefined : ''} onClick={toggle}>
                  <th scope="row">
                    <button
                      type="button"
                      className="an-pile-btn"
                      aria-pressed={selected}
                      title={s.selectPile(p.id)}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggle();
                      }}
                    >
                      {p.id}
                    </button>
                  </th>
                  {cols.map((c) =>
                    !p.active && c.activeOnly ? (
                      c.key === 'l' ? (
                        <td key={c.key} colSpan={activeCols} className="an-inactive">
                          {s.inactive}
                        </td>
                      ) : null
                    ) : (
                      <td key={c.key} className="n">
                        {c.cell(p)}
                      </td>
                    ),
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{s.sumR}</th>
              <td colSpan={2} />
              <td className="n">{minus(fmt(sumR, 1))}</td>
              <td colSpan={cols.length - 3} />
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}
