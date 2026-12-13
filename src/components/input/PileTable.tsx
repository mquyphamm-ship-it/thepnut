import { Crosshair, ListOrdered, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { DesignContextValue } from '../../app/store';
import { fmt, fmtInt } from '../../core/format';
import type { DesignInput, DesignResult, Lang } from '../../core/types';
import { Button, IconButton, NumberInput, NumText, Tooltip, cx } from '../../ui';
import { addPile, centrePiles, MAX_PILES, pileCellId, renumberPiles, type InputIssues } from './model';
import { Rich } from './parts';
import type { InputStrings } from './strings';

export interface PileTableProps {
  input: DesignInput;
  result: DesignResult;
  issues: InputIssues;
  update: DesignContextValue['update'];
  hover: string | null;
  onHover: (id: string | null) => void;
  /** Switch a generated layout to CUSTOM (copying its coordinates). */
  onEditCoords: () => void;
  s: InputStrings;
  lang: Lang;
  id?: string;
}

/** A displayed number with a true minus sign ('−950', as on the drawings), not the ASCII hyphen. Display only. */
const minus = (t: string) => t.replace(/^-/, '−');

/** Pile coordinate table: read-only for generated layouts, editable (add / remove / renumber / centre) for CUSTOM. */
export function PileTable({ input, result, issues, update, hover, onHover, onEditCoords, s, lang, id }: PileTableProps) {
  const custom = input.arrangement === 'CUSTOM';
  const rows = custom ? input.piles : result.input.piles;
  const showR = result.ok || result.piles.some((p) => p.R !== 0);
  const reactions = result.piles;
  let maxR = -Infinity;
  let maxId = '';
  let sumR = 0;
  for (const p of reactions) {
    sumR += p.R;
    if (p.R > maxR) {
      maxR = p.R;
      maxId = p.id;
    }
  }
  const spacing = Number.isFinite(input.sx) && input.sx > 0 ? input.sx : 3 * (Number.isFinite(input.D) ? input.D : 400);

  const setXY = (row: number, axis: 'x' | 'y', v: number | null) =>
    update((prev) => ({ ...prev, piles: prev.piles.map((p, j) => (j === row ? { ...p, [axis]: v ?? NaN } : p)) }));
  const remove = (row: number) => update((prev) => ({ ...prev, piles: prev.piles.filter((_, j) => j !== row) }));
  const add = () => {
    const at = input.piles.length;
    update((prev) => ({ ...prev, piles: addPile(prev.piles, spacing) }));
    requestAnimationFrame(() => document.getElementById(pileCellId(at, 'x'))?.focus());
  };

  const rowIssues = custom ? Object.entries(issues.piles) : [];

  return (
    <div id={id} tabIndex={-1} className="ip-piles outline-none">
      <div className="ip-piles-scroll">
        <table className="ui-table ip-piles-t" data-sticky="" data-custom={custom ? '' : undefined}>
          <caption className="sr-only">{s.tableCaption}</caption>
          <colgroup>
            <col className="ip-col-id" />
            <col className="ip-col-xy" />
            <col className="ip-col-xy" />
            <col className="ip-col-r" />
            {custom && <col className="ip-col-act" />}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{s.colPile}</th>
              <th scope="col" className="n">
                x <span className="u">(mm)</span>
              </th>
              <th scope="col" className="n">
                y <span className="u">(mm)</span>
              </th>
              <th scope="col" className="n">
                {s.colR} <span className="u">(kN)</span>
              </th>
              {custom && (
                <th scope="col">
                  <span className="sr-only">{s.colActions}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((p, i) => {
              const r = reactions[i];
              const bad = issues.badPiles.has(p.id);
              const hot = hover === p.id;
              const msgs = issues.piles[p.id];
              return (
                <tr
                  key={custom ? i : p.id}
                  data-selected={hot ? '' : undefined}
                  data-bad={bad && !hot ? '' : undefined}
                  onPointerEnter={() => onHover(p.id)}
                  onPointerLeave={() => onHover(null)}
                  onFocus={() => onHover(p.id)}
                  onBlur={() => onHover(null)}
                >
                  <th scope="row" className="ip-pile-id">
                    <span className={cx('inline-flex items-center gap-1', bad ? 'text-bad' : 'text-ink')}>
                      {bad && <X size={12} strokeWidth={3} aria-hidden="true" />}
                      {p.id}
                      {bad && msgs && <span className="sr-only">: {msgs.map((m) => m[lang]).join(' ')}</span>}
                    </span>
                  </th>
                  {custom ? (
                    <>
                      <td className="ip-pile-in">
                        <NumberInput
                          id={pileCellId(i, 'x')}
                          size="sm"
                          value={Number.isFinite(p.x) ? p.x : null}
                          onChange={(v) => setXY(i, 'x', v)}
                          ariaLabel={`x ${p.id} (mm)`}
                          invalid={bad}
                          step={1}
                        />
                      </td>
                      <td className="ip-pile-in">
                        <NumberInput
                          id={pileCellId(i, 'y')}
                          size="sm"
                          value={Number.isFinite(p.y) ? p.y : null}
                          onChange={(v) => setXY(i, 'y', v)}
                          ariaLabel={`y ${p.id} (mm)`}
                          invalid={bad}
                          step={1}
                        />
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="n">
                        <span className="num">{minus(fmtInt(p.x))}</span>
                      </td>
                      <td className="n">
                        <span className="num">{minus(fmtInt(p.y))}</span>
                      </td>
                    </>
                  )}
                  <td className="n">
                    {showR && r ? (
                      r.R > 0 ? (
                        <span className="num">{fmt(r.R, 1)}</span>
                      ) : (
                        <span title={s.rTension} className="text-bad">
                          <span className="num">{minus(fmt(r.R, 1))}</span>
                          <span className="sr-only"> — {s.rTension}</span>
                        </span>
                      )
                    ) : (
                      <span className="text-ink-3">–</span>
                    )}
                  </td>
                  {custom && (
                    <td className="ip-pile-act">
                      <Tooltip content={rows.length <= 2 ? s.minPiles : s.removePile(p.id)}>
                        <IconButton
                          size="sm"
                          variant="ghost"
                          label={s.removePile(p.id)}
                          title=""
                          icon={<Trash2 size={14} strokeWidth={2} aria-hidden="true" />}
                          aria-disabled={rows.length <= 2 || undefined}
                          onClick={() => {
                            if (rows.length > 2) remove(i);
                          }}
                        />
                      </Tooltip>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {rowIssues.length > 0 && (
        <ul className="ip-piles-err" aria-live="polite">
          {rowIssues.map(([pid, list]) => (
            <li key={pid}>
              <span className="num">{pid}</span>: <Rich text={list.map((m) => m[lang]).join(' ')} />
            </li>
          ))}
        </ul>
      )}

      <div className="ip-piles-ft">
        {custom ? (
          <>
            <Button
              size="sm"
              icon={<Plus size={14} strokeWidth={2} aria-hidden="true" />}
              onClick={add}
              disabled={rows.length >= MAX_PILES}
              title={rows.length >= MAX_PILES ? s.maxPiles(MAX_PILES) : undefined}
            >
              {s.addPile}
            </Button>
            <Button size="sm" variant="ghost" icon={<ListOrdered size={14} strokeWidth={2} aria-hidden="true" />} title={s.renumberHint} onClick={() => update((prev) => ({ ...prev, piles: renumberPiles(prev.piles) }))}>
              {s.renumber}
            </Button>
            <Button size="sm" variant="ghost" icon={<Crosshair size={14} strokeWidth={2} aria-hidden="true" />} title={s.centreHint} onClick={() => update((prev) => ({ ...prev, piles: centrePiles(prev.piles) }))}>
              {s.centre}
            </Button>
          </>
        ) : (
          <Button size="sm" icon={<Pencil size={14} strokeWidth={2} aria-hidden="true" />} onClick={onEditCoords}>
            {s.editCoords}
          </Button>
        )}
        <p className="ip-piles-sum">
          {showR && Number.isFinite(maxR) ? (
            <>
              {/* numbers glued to their unit by a text-width no-break space (NumText), the pile id in mono */}
              <NumText text={`${s.sumR} ${minus(fmtInt(sumR))} kN · ${s.maxR} ${minus(fmt(maxR, 1))} kN`} /> <span className="num">({maxId})</span>
            </>
          ) : (
            s.rPending
          )}
        </p>
      </div>
    </div>
  );
}
