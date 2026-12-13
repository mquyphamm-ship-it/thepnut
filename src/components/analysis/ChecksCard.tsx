import { Info } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, type RefObject } from 'react';
import { NBSP } from '../../core/format';
import type { Check, DesignResult } from '../../core/types';
import { useUi } from '../../app/store';
import { useStrings } from '../../i18n';
import { Collapsible, cx, EngineText, Legend, Meter, NumText, StatusPill, Tooltip } from '../../ui';
import { localizeRef } from './localizeRef';
import { checkValueText, glueTitleTail, groupChecks, groupPeak, meterStatus, nearestLimit, passCount, ratioPct, type CheckGroupView } from './model';
import { PreviewTag } from './PreviewTag';
import { S, type AnalysisStrings } from './strings';

export interface ChecksCardProps {
  result: DesignResult;
  /** Auto-fix option under preview: its utilisations are drawn under the current ones. */
  ghost: DesignResult | null;
  highlightPileId: string | null;
  onSelectPile: (id: string | null) => void;
}

/**
 * "Kiểm tra" card: the pass count, the four checks closest to their limit (always shown), then every check grouped by
 * CheckGroup with each group's peak ratio. Failing and warning groups come first and open; pills only where the status
 * is news (not ok).
 */
export function ChecksCard({ result, ghost, highlightPileId, onSelectPile }: ChecksCardProps) {
  const s = useStrings(S);
  const nearId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => groupChecks(result.checks), [result.checks]);
  const near = useMemo(() => nearestLimit(result.checks, 4), [result.checks]);
  const { pass, total } = passCount(result.checks);
  const ghostMap = useMemo(() => (ghost ? new Map(ghost.checks.map((c) => [c.id, c])) : null), [ghost]);
  const ghostCount = ghost ? passCount(ghost.checks) : null;
  const many = result.checks.length > 30;
  useScrollEdges(listRef, groups);
  const row = (c: Check) => (
    <CheckRow
      key={c.id}
      c={c}
      result={result}
      ghostCheck={ghostMap ? (ghostMap.get(c.id) ?? null) : undefined}
      selected={!!c.pileId && c.pileId === highlightPileId}
      onSelectPile={onSelectPile}
      s={s}
    />
  );

  return (
    <aside className="ui-card an-checks" aria-label={s.checks}>
      <header className="an-checks-hd">
        <div className="an-checks-top">
          <h2 className="ui-card-title">{s.checks}</h2>
          <span className={cx('num an-checks-sum', pass < total ? 'an-bad' : 'an-ok')}>{s.passCount(pass, total)}</span>
        </div>
        <Legend
          className="an-checks-key"
          items={[
            {
              color: 'var(--warn)',
              label: (
                <>
                  <NumText text={`≥${NBSP}85${NBSP}%`} /> {s.nearKey}
                </>
              ),
            },
          ]}
        />
      </header>
      {ghost && ghostCount && (
        <div className="an-checks-ghost" role="status">
          <PreviewTag />
          <span className={cx('num', ghostCount.pass < ghostCount.total ? 'an-bad' : 'an-ok')}>{s.previewCount(ghostCount.pass, ghostCount.total)}</span>
        </div>
      )}
      {groups.length === 0 ? (
        <p className="an-checks-empty">{s.noChecks}</p>
      ) : (
        <div ref={listRef} className="an-checks-list">
          {near.length > 0 && (
            <section className="an-near" aria-labelledby={nearId}>
              <h3 id={nearId} className="label an-near-t">
                {s.nearTitle}
              </h3>
              <ul className="an-chk-list">{near.map(row)}</ul>
            </section>
          )}
          {groups.map((g) => {
            const issue = g.fail > 0 || g.warn > 0;
            return (
              <Collapsible
                // re-mount (and open) when a group starts failing
                key={`${g.group}${issue ? '!' : ''}`}
                className="an-cgrp"
                defaultOpen={issue || !many}
                title={s.groups[g.group]}
                actions={<GroupSummary g={g} s={s} />}
              >
                <ul className="an-chk-list">{g.checks.map(row)}</ul>
              </Collapsible>
            );
          })}
        </div>
      )}
    </aside>
  );
}

/**
 * Marks a scrolling list with [data-more] while part of it lies below the fold, and [data-scrolled] once it has left
 * the top: the edge with more beyond it fades (analysis.css), so a row cut by the card edge reads as "more follows".
 * Set on the element itself, so scrolling never re-renders.
 */
function useScrollEdges(ref: RefObject<HTMLElement | null>, content: unknown) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const update = () => {
      el.toggleAttribute('data-more', el.scrollHeight - el.clientHeight - el.scrollTop > 2);
      el.toggleAttribute('data-scrolled', el.scrollTop > 2);
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    // the box (the drawing card sets the row height) and every block in it (a group opening, a preview row)
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    if (ro) {
      ro.observe(el);
      for (const child of Array.from(el.children)) ro.observe(child);
    }
    return () => {
      el.removeEventListener('scroll', update);
      ro?.disconnect();
    };
  }, [ref, content]);
}

/** Right side of a group head: the peak ratio, a short meter and the pass count (a tinted pill only on an issue). */
function GroupSummary({ g, s }: { g: CheckGroupView; s: AnalysisStrings }) {
  const peak = groupPeak(g.checks);
  const okCount = g.checks.length - g.fail;
  const count = `${okCount}/${g.checks.length}`;
  return (
    <span className="an-cgrp-sum">
      {peak && (
        <>
          <span className="num an-cgrp-r">{ratioPct(peak.ratio)}</span>
          <Meter ratio={peak.ratio} status={meterStatus(peak)} label={s.groupPeak(ratioPct(peak.ratio))} className="an-cgrp-meter" />
        </>
      )}
      {g.fail > 0 || g.warn > 0 ? (
        <StatusPill status={g.fail > 0 ? 'fail' : 'warn'} size="sm" className="an-cgrp-pill">
          <span className="num">{count}</span>
        </StatusPill>
      ) : (
        <span className="num an-cgrp-c">{count}</span>
      )}
    </span>
  );
}

interface RowProps {
  c: Check;
  result: DesignResult;
  /** undefined = no preview; null = the option has no such check. */
  ghostCheck: Check | null | undefined;
  selected: boolean;
  onSelectPile: (id: string | null) => void;
  s: AnalysisStrings;
}

function CheckRow({ c, result, ghostCheck, selected, onSelectPile, s }: RowProps) {
  const { tx, lang } = useUi();
  const title = tx(c.title);
  // shown with its short last part glued on ('A3 · P1'); the meter label keeps the plain title
  const shownTitle = glueTitleTail(title);
  // TCVN citations are single-language in the engine ('… (Bảng 19)'): 'Table 19' in EN mode
  const clause = localizeRef(c.clause, lang);
  const note = c.note ? tx(c.note) : '';
  const chosen = c.id === 'cct.chosen';
  const value = chosen ? chosenText(result, s) : checkValueText(c);
  const pileId = c.pileId;
  const select = pileId ? () => onSelectPile(selected ? null : pileId) : undefined;

  return (
    <li className="an-chk" data-status={c.status} data-selected={selected ? '' : undefined} data-clickable={pileId ? '' : undefined} onClick={select}>
      <div className="an-chk-top">
        {pileId ? (
          <button
            type="button"
            className="an-chk-title an-chk-btn"
            aria-pressed={selected}
            title={s.selectPile(pileId)}
            onClick={(e) => {
              e.stopPropagation();
              select?.();
            }}
          >
            <EngineText text={shownTitle} />
          </button>
        ) : (
          <span className="an-chk-title">
            <EngineText text={shownTitle} />
          </span>
        )}
        {(clause || note) && (
          <Tooltip
            content={
              <>
                {clause && (
                  <span className="block">
                    {s.clause}: {clause}
                  </span>
                )}
                {note && (
                  <span className="block">
                    <EngineText text={note} />
                  </span>
                )}
              </>
            }
          >
            <button type="button" className="an-chk-info" aria-label={`${s.clause}: ${clause ?? ''} ${note}`.trim()} onClick={(e) => e.stopPropagation()}>
              <Info size={14} strokeWidth={2} aria-hidden="true" />
            </button>
          </Tooltip>
        )}
        {c.status !== 'ok' && (
          <StatusPill status={c.status} size="sm" className="an-chk-pill">
            {s.status[c.status]}
          </StatusPill>
        )}
      </div>
      <div className="an-chk-val">
        <span className="num an-chk-txt">{value}</span>
        {!chosen && (
          <>
            <Meter ratio={c.ratio} status={meterStatus(c)} label={title} />
            <span className="num an-chk-pct">{ratioPct(c.ratio)}</span>
          </>
        )}
      </div>
      {ghostCheck !== undefined && !chosen && (
        <div className="an-chk-val an-chk-ghostrow">
          {ghostCheck ? (
            <>
              <span className="num an-chk-txt">
                <span className="an-chk-arrow" aria-hidden="true">
                  →
                </span>
                {checkValueText(ghostCheck)}
              </span>
              <Meter ratio={ghostCheck.ratio} status={meterStatus(ghostCheck)} label={`${title} · ${s.previewTag}`} className="an-meter-ghost" />
              <span className="num an-chk-pct">{ratioPct(ghostCheck.ratio)}</span>
            </>
          ) : (
            <span className="an-chk-txt an-chk-missing">
              <span className="an-chk-arrow" aria-hidden="true">
                →
              </span>
              {s.ghostMissing}
            </span>
          )}
        </div>
      )}
    </li>
  );
}

function chosenText(result: DesignResult, s: AnalysisStrings): string {
  if (result.cctChosen === null) return s.noOption;
  const opt = result.cctOptions.find((o) => o.id === result.cctChosen);
  return s.chosenOption(result.cctChosen, opt?.rows ?? result.cctChosen);
}
