/**
 * The selection card (top-right over the 3D view, only while something is selected): the element's name, mark and
 * status, its key figures, its values grouped by hairlines (symbol, value, clause, status colour on check rows), its
 * live state on the schedule, and the actions: zoom to (F), hide (H), show only this (I), and the analysis drawing.
 * A truss element selected before the load says when it appears and links to the load path.
 */
import { ArrowRight, X } from 'lucide-react';
import { useId, useRef, type Dispatch, type ReactNode } from 'react';
import { useUi } from '../../app/store';
import { fmt, pct } from '../../core/format';
import { useStrings } from '../../i18n';
import { Button, EngineText, IconButton, KeyFigure, NumText, renderSymbol, StatusPill, Tooltip } from '../../ui';
import { activityById, elementState } from '../time';
import { PROP_GROUP_LABEL } from '../types';
import type { BimElement, BimModel, BimProp, PropGroup } from '../types';
import type { AnalysisTab } from './chapters';
import { FigureText } from './FigureText';
import { useScrollMore } from './hooks';
import { CATEGORY_TAB } from './links';
import { elementPhase, STM_CATEGORIES, textOf, windowDays } from './logic';
import { clauseText, featuredProps, governing, isProse, machinePresence, minusSign, nodeNames, symbolRuns } from './propText';
import type { BimAction } from './state';
import { S } from './strings';

const GROUP_ORDER: readonly PropGroup[] = ['identity', 'geometry', 'forces', 'checks', 'quantities', 'schedule'];

export interface SelectionCardProps {
  model: BimModel;
  el: BimElement;
  /** Days; the element's state on the schedule. */
  t: number;
  dispatch: Dispatch<BimAction>;
  onOpenTab: (tab: AnalysisTab) => void;
}

/** Text with the model's symbol markup ('A_req = T/f_yd') drawn with subscripts; node names never break. */
function rich(text: string): ReactNode {
  const runs = symbolRuns(nodeNames(text));
  if (!runs.some((r) => r.symbol)) return runs.map((r) => r.text).join('');
  return runs.map((r, i) =>
    r.symbol ? (
      <span key={i} className="sym">
        {renderSymbol(r.text)}
      </span>
    ) : (
      r.text
    ),
  );
}

/**
 * A value: a number with its unit in mono (a minus sign, not a hyphen, before a negative one); prose in the UI font,
 * with its numbers and bar marks still in mono ("8Φ25 · 2 hàng") and its symbols drawn with subscripts.
 */
function Value({ text }: { text: string }) {
  const shown = minusSign(text);
  if (isProse(shown)) return <EngineText className="bim-prop-text" text={nodeNames(shown)} />;
  return <>{rich(shown)}</>;
}

function Row({ label, symbol, value, status, clause, wide }: { label: ReactNode; symbol?: string; value: ReactNode; status?: 'ok' | 'warn' | 'fail'; clause?: ReactNode; wide?: boolean }) {
  return (
    <div className="bim-prop" data-status={status} data-wide={wide ? '' : undefined}>
      <dt>
        <span className="bim-prop-label">
          {label}
          {symbol && (
            <>
              {' '}
              <span className="sym bim-prop-sym">{renderSymbol(symbol)}</span>
            </>
          )}
        </span>
        {clause && <span className="bim-prop-clause">{clause}</span>}
      </dt>
      <dd>{value}</dd>
    </div>
  );
}

export function SelectionCard({ model, el, t, dispatch, onOpenTab }: SelectionCardProps) {
  const s = useStrings(S);
  const { lang, tx } = useUi();
  const uid = useId().replace(/:/g, '');
  const name = tx(el.name);
  const bodyRef = useRef<HTMLDivElement>(null);
  useScrollMore(bodyRef);
  // the pill says the status; the largest check ratio beside it is named, and its check is in the tooltip
  const gov = el.status ? governing(el, model.result.checks) : { ratio: null, check: null };
  const ratio = gov.ratio;
  const govTip = gov.check ? `${tx(gov.check.title)} · ${fmt(gov.check.ratio, 2)}` : null;
  const featured = featuredProps(el);
  const featuredSet = new Set(featured.filter((f) => f.prop.group !== 'checks').map((f) => f.prop));
  const phase = elementPhase(model, el, t);
  const stm = STM_CATEGORIES.has(el.category);
  const tab = CATEGORY_TAB[el.category];

  const byGroup = new Map<PropGroup, BimProp[]>();
  for (const p of el.props) {
    if (featuredSet.has(p)) continue;
    // the mark is in the head only
    if (p.group === 'identity' && textOf(p.value, lang) === el.mark) continue;
    const list = byGroup.get(p.group) ?? [];
    list.push(p);
    byGroup.set(p.group, list);
  }

  return (
    <section className="bim-sel ui-overlay" aria-labelledby={`${uid}-name`}>
      <header className="bim-sel-hd">
        <div className="bim-sel-id">
          <h2 className="bim-sel-name" id={`${uid}-name`}>
            {name}
          </h2>
          <p className="bim-sel-sub">
            <span className="bim-sel-mark" aria-label={`${s.markLabel} ${el.mark}`}>
              {el.mark}
            </span>
            {el.status && (
              <StatusPill status={el.status} size="sm">
                {s.statusWord[el.status]}
              </StatusPill>
            )}
            {ratio != null &&
              (govTip ? (
                <Tooltip content={<EngineText text={nodeNames(s.govTip(govTip))} />} delay={200}>
                  <span className="bim-sel-gov" tabIndex={0} aria-label={s.govAria(fmt(ratio, 2), nodeNames(govTip))}>
                    <NumText text={s.govRatio(fmt(ratio, 2))} />
                  </span>
                </Tooltip>
              ) : (
                <span className="bim-sel-gov">
                  <NumText text={s.govRatio(fmt(ratio, 2))} />
                </span>
              ))}
          </p>
        </div>
        <IconButton variant="ghost" size="sm" label={s.closeSelection} icon={<X size={14} aria-hidden="true" />} onClick={() => dispatch({ type: 'select', id: null })} className="bim-sel-x" />
      </header>

      <div className="bim-sel-bd" ref={bodyRef}>
        {stm && phase === 'planned' && (
          <p className="bim-sel-hint">
            {/* the sentence and its link sit side by side, or the link drops to its own line (never a stray "·") */}
            <span>{s.hintStm[el.category as 'strut' | 'tie' | 'node' | 'force']}</span>
            <button type="button" className="bim-link" onClick={() => dispatch({ type: 'watchLoad' })}>
              {s.watchLoad}
              <ArrowRight size={12} aria-hidden="true" />
            </button>
          </p>
        )}

        {featured.length > 0 && (
          <div className="bim-kf">
            {featured.map(({ spec, prop }) => (
              <KeyFigure
                key={spec.symbol}
                size="s"
                status={prop.group === 'checks' ? prop.status : undefined}
                label={
                  <>
                    {tx(spec.label)} <span className="sym">{renderSymbol(spec.symbol)}</span>
                  </>
                }
              >
                <FigureText text={textOf(prop.value, lang)} />
              </KeyFigure>
            ))}
          </div>
        )}

        {GROUP_ORDER.map((g) => {
          const rows = byGroup.get(g) ?? [];
          const isSchedule = g === 'schedule';
          if (!rows.length && !isSchedule) return null;
          return (
            <section key={g} className="bim-pgroup" aria-labelledby={`${uid}-${g}`}>
              <h3 className="bim-pgroup-hd" id={`${uid}-${g}`}>
                {tx(PROP_GROUP_LABEL[g])}
              </h3>
              <dl className="bim-props">
                {isSchedule && <ScheduleRows model={model} el={el} t={t} />}
                {rows.map((p, i) => {
                  const text = textOf(p.value, lang);
                  return (
                    <Row
                      key={i}
                      label={rich(tx(p.label))}
                      symbol={p.symbol}
                      value={<Value text={text} />}
                      // status colour on check rows; a geometry or force row with a check shows it only when it warns or fails
                      status={g === 'checks' || p.status !== 'ok' ? p.status : undefined}
                      clause={p.clause ? <EngineText text={clauseText(p.clause, lang)} /> : undefined}
                      wide={isProse(text) && text.length > 24}
                    />
                  );
                })}
              </dl>
            </section>
          );
        })}
        {el.props.length === 0 && <p className="bim-empty">{s.noProps}</p>}
      </div>

      <footer className="bim-sel-ft">
        <Button variant="ghost" size="sm" aria-keyshortcuts="F" title={s.keyTitle(s.zoomTo, 'F')} onClick={() => dispatch({ type: 'focusSelection' })}>
          {s.zoomTo}
        </Button>
        <Button variant="ghost" size="sm" aria-keyshortcuts="H" title={s.keyTitle(s.hide, 'H')} onClick={() => dispatch({ type: 'hideSelection' })}>
          {s.hide}
        </Button>
        <Button variant="ghost" size="sm" aria-keyshortcuts="I" title={s.keyTitle(s.isolate, 'I')} onClick={() => dispatch({ type: 'isolateSelection' })}>
          {s.isolate}
        </Button>
        {tab && <span className="bim-ft-break" aria-hidden="true" />}
        {tab && (
          <Button variant="ghost" size="sm" iconRight={<ArrowRight size={14} aria-hidden="true" />} title={s.seeOnTitle} onClick={() => onOpenTab(tab)} className="bim-sel-link">
            {s.onDrawing}
          </Button>
        )}
      </footer>
    </section>
  );
}

/** The element's live state on the schedule (built / loading / removed at t) and its windows. */
function ScheduleRows({ model, el, t }: { model: BimModel; el: BimElement; t: number }) {
  const s = useStrings(S);
  const { tx } = useUi();
  const st = elementState(model, el, t);
  const phase = elementPhase(model, el, t);
  const progress = phase === 'removing' ? st.removed : st.built;
  // Machines are on site (and drawn) only while one of their activities runs.
  const machine = machinePresence(model, el, t);
  const act = machine ? (machine.working ?? undefined) : el.activityId ? activityById(model, el.activityId) : undefined;
  const builtDays = el.activityId ? windowDays(model, el.activityId, el.window) : null;
  const removedDays = el.removedBy ? windowDays(model, el.removedBy.activityId, el.removedBy.window) : null;
  const removedAct = el.removedBy ? activityById(model, el.removedBy.activityId) : undefined;
  const stm = STM_CATEGORIES.has(el.category);
  const stateText = machine ? (machine.working ? s.machineWorking : s.machineAway) : stm ? s.stmFull(phase, pct(progress, 0)) : s.phaseFull(phase, pct(progress, 0));
  return (
    <>
      <Row label={<NumText text={s.state4d(t)} />} value={<span className="bim-phase bim-prop-text" data-phase={machine ? (machine.working ? 'building' : 'planned') : phase}>{stateText}</span>} />
      {act && <Row label={s.activity} value={<span className="bim-prop-text">{`${act.wbs}. ${tx(act.name)}`}</span>} wide />}
      {builtDays && <Row label={s.builtWindow} value={<span className="num">{s.dayRangeFull(builtDays[0], builtDays[1])}</span>} />}
      {removedDays && (
        <Row label={s.removedWindow} value={<span className="num" title={removedAct ? tx(removedAct.name) : undefined}>{s.dayRangeFull(removedDays[0], removedDays[1])}</span>} />
      )}
    </>
  );
}
