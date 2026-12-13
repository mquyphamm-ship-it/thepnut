/**
 * "Tiến độ & chi phí" (G): a drawer under the 3D view, in the page flow (non-modal, so playback and the hotkeys keep
 * working). The schedule of the 12 tasks (#, task, duration, cost, bars with their progress at t, today line; a row
 * jumps to the task's start) and the cumulative cost curve (sCurve) with its axis titles and the current point.
 */
import { X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, type Dispatch, type KeyboardEvent, type PointerEvent } from 'react';
import { useUi } from '../../app/store';
import { fmt, money, NBSP } from '../../core/format';
import { useStrings } from '../../i18n';
import { IconButton } from '../../ui';
import { activityProgress, costAt, currentActivity } from '../time';
import type { BimModel } from '../types';
import { useScrollMore, useSize, useWidth } from './hooks';
import { dayAtPx, ellipsis, fitRowHeight, focusActivityId, ganttLayout, sCurveLabelPos, sCurveLayout } from './logic';
import type { BimAction } from './state';
import { S } from './strings';

/** Default cost-curve height, px (before the plot box is measured, and in the stacked narrow layout). */
const S_CURVE_H = 232;

export interface ScheduleDrawerProps {
  model: BimModel;
  t: number;
  dispatch: Dispatch<BimAction>;
}

export function ScheduleDrawer({ model, t, dispatch }: ScheduleDrawerProps) {
  const s = useStrings(S);
  const uid = useId().replace(/:/g, '');
  const bodyRef = useRef<HTMLDivElement>(null);
  const body = useSize(bodyRef, 760, 0);
  return (
    <section className="bim-sched" aria-labelledby={`${uid}-title`}>
      <header className="bim-sched-hd">
        <h2 id={`${uid}-title`} className="bim-sched-title">
          {s.schedule}
        </h2>
        <p className="bim-sched-desc">{s.schedDesc}</p>
        <IconButton variant="ghost" size="sm" label={s.closeSched} icon={<X size={14} aria-hidden="true" />} onClick={() => dispatch({ type: 'schedule', open: false })} className="bim-sched-x" />
      </header>
      <div className="bim-sched-bd" ref={bodyRef}>
        <ScheduleChart model={model} t={t} dispatch={dispatch} bodyHeight={body.height} />
        <CostCurve model={model} t={t} dispatch={dispatch} />
      </div>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

/** Colour of a task bar: neutral, the current task in the accent, the load in the strut colour. */
const barColor = (id: string, current: boolean) => (id === 'load' ? 'var(--strut)' : current ? 'var(--accent)' : 'var(--ink-3)');

export function ScheduleChart({ model, t, dispatch, bodyHeight = 0 }: ScheduleDrawerProps & { bodyHeight?: number }) {
  const s = useStrings(S);
  const { lang, tx } = useUi();
  const ref = useRef<HTMLDivElement>(null);
  const width = useWidth(ref, 760);
  useScrollMore(ref);
  const rowH = fitRowHeight(bodyHeight, model.activities.length, 24);
  const g = useMemo(() => ganttLayout(model.activities, model.duration, width, rowH), [model.activities, model.duration, width, rowH]);
  const cur = currentActivity(model, t);
  const curId = cur?.id ?? null;
  const focusId = focusActivityId(model, t);
  const xt = g.x(t);
  const barH = 10;

  // Keep the current task's row in view (on opening, as playback moves on, and at the end: the last task) when the
  // drawer holds fewer rows than the tasks. The scroll position is set directly (no smooth scroll, no ancestor
  // scrolled); the sticky heading strip covers the top g.top px of the scroller.
  useEffect(() => {
    const box = ref.current;
    const row = focusId ? box?.querySelector(`[data-act="${focusId}"]`) : null;
    if (!box || !row) return;
    // the chart box scrolls; in the stacked narrow layout the drawer body does
    const scroller = box.scrollHeight > box.clientHeight + 1 ? box : box.parentElement;
    if (!scroller) return;
    const b = scroller.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    if (r.bottom > b.bottom - 4) scroller.scrollTop += r.bottom - b.bottom + 4;
    else if (r.top < b.top + g.top) scroller.scrollTop -= b.top + g.top - r.top;
  }, [focusId, g.top, g.rowH]);

  const onKey = (e: KeyboardEvent<SVGGElement>, start: number) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    dispatch({ type: 'seek', t: start });
  };

  const baseline = (y: number) => y + g.rowH / 2 + 4;

  return (
    <div className="bim-gantt" ref={ref}>
      {/* heading strip (column heads, day ticks): a separate SVG that stays on top while the rows scroll */}
      <svg width={g.width} height={g.top} viewBox={`0 0 ${g.width} ${g.top}`} className="bim-chart-svg bim-gantt-head" aria-hidden="true">
        <g className="bim-ch-head">
          <text x={g.col.wbs} y={16}>
            {s.colNo}
          </text>
          <text x={g.col.name} y={16}>
            {s.colName}
          </text>
          <text x={g.col.durEnd} y={16} textAnchor="end">
            {s.colDur}
          </text>
          <text x={g.col.costEnd} y={16} textAnchor="end">
            {s.colCost}
          </text>
        </g>
        <g className="bim-ch-axis">
          {g.ticks.map((k) => (
            <g key={k.t}>
              <line x1={k.x} x2={k.x} y1={g.top - 3} y2={g.top} className="bim-ch-grid" />
              <text x={k.x} y={16} textAnchor="middle">
                {fmt(k.t, 0)}
              </text>
            </g>
          ))}
        </g>
        <g className="bim-ch-now">
          <line x1={xt} x2={xt} y1={g.top - 4} y2={g.top} />
        </g>
      </svg>
      {/* rows, in the same coordinates (the viewBox starts at g.top) */}
      <svg
        width={g.width}
        height={g.height - g.top}
        viewBox={`0 ${g.top} ${g.width} ${g.height - g.top}`}
        className="bim-chart-svg"
        role="group"
        aria-label={s.ganttAria(model.activities.length, money(model.totals.cost, lang))}
      >
        <g className="bim-ch-axis" aria-hidden="true">
          {g.ticks.map((k) => (
            <line key={k.t} x1={k.x} x2={k.x} y1={g.top} y2={g.height - 4} className="bim-ch-grid" />
          ))}
        </g>
        {g.rows.map((r) => {
          const a = r.activity;
          const p = activityProgress(a, t);
          const name = tx(a.name);
          const dur = s.days(a.duration);
          const cost = money(a.cost, lang);
          const current = curId === a.id;
          const color = barColor(a.id, current);
          const qty = a.quantity ? ` · ${tx(a.quantity.label) || s.quantity}: ${fmt(a.quantity.value, a.quantity.digits)}${a.quantity.unit ? `${NBSP}${a.quantity.unit}` : ''}` : '';
          return (
            <g
              key={a.id}
              className="bim-grow"
              role="button"
              tabIndex={0}
              aria-label={s.rowAria(a.wbs, name, dur, cost)}
              data-act={a.id}
              data-current={current ? '' : undefined}
              onClick={() => dispatch({ type: 'seek', t: a.start })}
              onKeyDown={(e) => onKey(e, a.start)}
            >
              <title>{`${a.wbs}. ${name} · ${dur} · ${cost}${qty}\n${s.basis}: ${tx(a.basis)}`}</title>
              <rect className="bim-grow-bg" x={1} y={r.y} width={g.width - 2} height={g.rowH} rx={4} />
              <text className="bim-ch-no" x={g.col.wbs} y={baseline(r.y)}>
                {a.wbs}
              </text>
              <text className="bim-ch-name" x={g.col.name} y={baseline(r.y)}>
                {ellipsis(name, g.nameChars)}
              </text>
              <text className="bim-ch-num" x={g.col.durEnd} y={baseline(r.y)} textAnchor="end">
                {dur}
              </text>
              <text className="bim-ch-num" x={g.col.costEnd} y={baseline(r.y)} textAnchor="end">
                {a.cost > 0 ? cost : '–'}
              </text>
              <rect x={r.x} y={r.y + (g.rowH - barH) / 2} width={r.w} height={barH} rx={2} style={{ fill: color }} opacity={0.35} />
              {p > 0 && <rect x={r.x} y={r.y + (g.rowH - barH) / 2} width={Math.max(1, r.w * p)} height={barH} rx={2} style={{ fill: color }} />}
            </g>
          );
        })}
        <g className="bim-ch-now" aria-hidden="true">
          <line x1={xt} x2={xt} y1={g.top} y2={g.height - 2} />
        </g>
      </svg>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

export function CostCurve({ model, t, dispatch }: ScheduleDrawerProps) {
  const s = useStrings(S);
  const { lang } = useUi();
  const ref = useRef<HTMLDivElement>(null);
  // laid out to the plot box (width and height): a fixed height would be clipped in a short drawer
  const size = useSize(ref, 420, S_CURVE_H);
  const g = sCurveLayout(model, t, size.width, size.height > 0 ? size.height : S_CURVE_H);
  const now = costAt(model, t);
  const cx = g.x(t);
  const cy = g.y(now);
  const mTick = (v: number) => fmt(v / 1e6, g.yStep < 1e6 ? 1 : 0);
  const nowText = money(now, lang);
  // clear of the curve (12 px 600 monospace: 0.6 em a character)
  const label = sCurveLabelPos(model, g, t, nowText.length * 7.2);

  const onClick = (e: PointerEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg) return;
    const box = svg.getBoundingClientRect();
    const px = box.width > 0 ? ((e.clientX - box.left) / box.width) * g.width : 0;
    dispatch({ type: 'seek', t: dayAtPx(px, g.m.l, g.plotW, model.duration) });
  };

  return (
    <div className="bim-scurve" ref={ref}>
      <svg width={g.width} height={g.height} viewBox={`0 0 ${g.width} ${g.height}`} className="bim-chart-svg" role="img" aria-label={s.sAria(money(g.total, lang), s.days(model.duration), money(now, lang))}>
        <g className="bim-ch-axis">
          {g.yTicks.map((k) => (
            <g key={k.v}>
              <line x1={g.m.l} x2={g.m.l + g.plotW} y1={k.y} y2={k.y} className="bim-ch-grid" />
              <text x={g.m.l - 6} y={k.y + 4} textAnchor="end">
                {mTick(k.v)}
              </text>
            </g>
          ))}
          {g.xTicks.map((k) => (
            <text key={k.t} x={k.x} y={g.m.t + g.plotH + 16} textAnchor="middle">
              {fmt(k.t, 0)}
            </text>
          ))}
          <line x1={g.m.l} x2={g.m.l + g.plotW} y1={g.m.t + g.plotH} y2={g.m.t + g.plotH} className="bim-ch-base" />
        </g>
        {/* axis titles: the cost above the plot, left-aligned with it; the days centred under the ticks */}
        <text x={g.m.l} y={g.m.t - 14} className="bim-ch-title">
          {s.sAxis}
        </text>
        <text x={g.m.l + g.plotW / 2} y={g.m.t + g.plotH + 36} textAnchor="middle" className="bim-ch-title">
          {s.axisDay}
        </text>
        {g.area && <path d={g.area} className="bim-ch-area" />}
        <path d={g.path} className="bim-ch-line" fill="none" />
        <g className="bim-ch-now">
          <line x1={cx} x2={cx} y1={g.m.t} y2={g.m.t + g.plotH} />
        </g>
        <circle cx={cx} cy={cy} r={4} className="bim-ch-dot" />
        <text x={label.x} y={label.y} textAnchor={label.anchor} className="bim-ch-val">
          {nowText}
        </text>
        <rect x={g.m.l} y={g.m.t} width={g.plotW} height={g.plotH} fill="transparent" className="bim-ch-hit" onPointerUp={onClick} />
      </svg>
    </div>
  );
}
