import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useUi } from '../../app/store';
import { fmt, fmtInt, money, NBSP } from '../../core/format';
import type { SweepPoint } from '../../core/optimizer';
import { useStrings } from '../../i18n';
import { Collapsible, Legend, NumText } from '../../ui';
import { failRanges, nearestIndex, niceScale } from './model';
import { S } from './strings';

// Drawn at about 1:1 in the 480 px drawer (448 px body), so the 11–12 px chart text stays at least 11 px on screen.
const W = 440;
const HGT = 240;
// r: room for the direct series labels at the line ends ('Conc. + formwork' ends inside); t: room for the unit above
// the top tick label
const M = { l: 36, r: 124, t: 26, b: 30 };
const PW = W - M.l - M.r;
const PH = HGT - M.t - M.b;

type SeriesKey = 'base' | 'steel' | 'total';
/**
 * The neutral shades of the cost split above the chart (AutoFixDrawer), never the drawing colours (strut blue,
 * bursting amber and green mean something else beside the drawing): concrete + formwork, steel, and the total in ink.
 * The two grey parts are close in tone and may cross, so concrete + formwork (a straight rise) is also dashed.
 */
const COLOR: Record<SeriesKey, string> = {
  base: 'color-mix(in oklab, var(--ink) 70%, var(--sheet))',
  steel: 'var(--ink-3)',
  total: 'var(--ink)',
};
const STROKE: Record<SeriesKey, number> = { base: 2, steel: 2, total: 2.5 };
const DASH: Record<SeriesKey, string | undefined> = { base: '4 3', steel: undefined, total: undefined };
/** The series key in the tooltip: a short bar, dashed like its line. */
const keyBar = (k: SeriesKey) =>
  DASH[k] ? `repeating-linear-gradient(90deg, ${COLOR[k]} 0 4px, transparent 4px 7px)` : COLOR[k];

interface Row {
  H: number;
  ok: boolean;
  base: number;
  steel: number;
  total: number;
}

function starPath(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const rr = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`);
  }
  return `M${pts.join('L')}Z`;
}

/**
 * Cost against cap depth H (heightSweep): concrete + formwork (dashed), steel and the total (in ink, on top), each named
 * at its line end; a star at the cheapest passing H (named in the line above the plot), red hatching where the design fails,
 * a dashed line at the current H. Hover or arrow keys read every point; the same numbers are in the table below.
 */
export function CostHeightChart({ points, currentH }: { points: SweepPoint[]; currentH: number }) {
  const s = useStrings(S);
  const { lang } = useUi();
  const uid = useId().replace(/:/g, '');
  const [hover, setHover] = useState<number | null>(null);

  const rows = useMemo<Row[]>(
    () =>
      [...points]
        .filter((p) => Number.isFinite(p.H))
        .sort((a, b) => a.H - b.H)
        .map((p) => ({ H: p.H, ok: p.ok, steel: p.steelCost, total: p.total, base: p.total - p.steelCost })),
    [points],
  );

  const geo = useMemo(() => {
    if (rows.length === 0) return null;
    const hMin = rows[0].H;
    const hMax = rows[rows.length - 1].H;
    const maxV = Math.max(...rows.map((r) => (Number.isFinite(r.total) ? r.total : 0)));
    const ys = niceScale(maxV, 4);
    const x = (h: number) => M.l + (hMax === hMin ? PW / 2 : ((h - hMin) / (hMax - hMin)) * PW);
    const y = (v: number) => M.t + PH - (Math.max(0, v) / ys.max) * PH;
    const path = (k: SeriesKey) => {
      let d = '';
      let pen = false;
      for (const r of rows) {
        const v = r[k];
        if (!Number.isFinite(v)) {
          pen = false;
          continue;
        }
        d += `${pen ? 'L' : 'M'}${x(r.H).toFixed(1)},${y(v).toFixed(1)}`;
        pen = true;
      }
      return d;
    };
    let opt = -1;
    rows.forEach((r, i) => {
      if (r.ok && Number.isFinite(r.total) && (opt < 0 || r.total < rows[opt].total)) opt = i;
    });
    const step = rows.length > 1 ? (x(rows[1].H) - x(rows[0].H)) / 2 : PW / 2;
    const bands = failRanges(rows.map((r) => r.ok)).map(([a, b]) => {
      const x0 = a === 0 ? M.l : (x(rows[a - 1].H) + x(rows[a].H)) / 2;
      const x1 = b === rows.length - 1 ? M.l + PW : (x(rows[b].H) + x(rows[b + 1].H)) / 2;
      return { x0: Math.max(M.l, rows.length === 1 ? x(rows[0].H) - step : x0), x1: Math.min(M.l + PW, rows.length === 1 ? x(rows[0].H) + step : x1) };
    });
    const ticksY: number[] = [];
    for (let v = 0; v <= ys.max + 1e-6; v += ys.step) ticksY.push(v);
    const nX = Math.min(5, rows.length);
    const ticksX = Array.from({ length: nX }, (_, i) => rows[Math.round((i * (rows.length - 1)) / Math.max(1, nX - 1))].H);
    // direct labels at the right end, pushed apart by at least 14 px
    const last = rows[rows.length - 1];
    const labels = (['total', 'base', 'steel'] as SeriesKey[])
      .map((k) => ({ k, y: Number.isFinite(last[k]) ? y(last[k]) : NaN }))
      .filter((l) => Number.isFinite(l.y))
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i += 1) if (labels[i].y - labels[i - 1].y < 14) labels[i].y = labels[i - 1].y + 14;
    return { hMin, hMax, ys, x, y, path, opt, bands, ticksY, ticksX: [...new Set(ticksX)], labels };
  }, [rows]);

  if (!geo || rows.length === 0) return <p className="an-chart-empty">{s.chartEmpty}</p>;

  const { x, y } = geo;
  const xs = rows.map((r) => x(r.H));
  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg) return;
    const box = svg.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    setHover(nearestIndex(xs, px));
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const cur = hover ?? (geo.opt >= 0 ? geo.opt : 0);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, cur + (e.key === 'ArrowRight' ? 1 : -1)));
    setHover(next);
  };
  const h = hover !== null ? rows[hover] : null;
  const nameOf: Record<SeriesKey, string> = { base: s.chartBase, steel: s.chartSteel, total: s.chartTotal };
  const shortOf: Record<SeriesKey, string> = { base: s.chartBaseShort, steel: s.chartSteel, total: s.chartTotal };
  const mTick = (v: number) => fmt(v / 1e6, geo.ys.step < 1e6 ? 1 : 0);
  const showNow = currentH >= geo.hMin && currentH <= geo.hMax;
  const optRow = geo.opt >= 0 ? rows[geo.opt] : null;

  return (
    <div className="an-chart">
      <div className="an-chart-top">
        {optRow ? (
          <p className="an-chart-opt">
            <svg viewBox="-9 -9 18 18" width="14" height="14" aria-hidden="true" className="an-chart-star">
              <path d={starPath(0, 0, 8)} />
            </svg>
            <span>
              {s.chartOpt}: H = <NumText text={`${fmtInt(optRow.H)}${NBSP}mm · ${money(optRow.total, lang)}`} />
            </span>
          </p>
        ) : (
          <span />
        )}
        <Legend className="an-chart-key" items={[{ color: 'var(--bad)', kind: 'hatch', label: s.chartFail }]} />
      </div>
      <div className="an-chart-plot">
        <svg
          viewBox={`0 0 ${W} ${HGT}`}
          className="an-chart-svg"
          role="img"
          tabIndex={0}
          aria-label={s.chartAria(rows.length, geo.hMin, geo.hMax)}
          onKeyDown={onKey}
          onFocus={() => setHover((v) => v ?? (geo.opt >= 0 ? geo.opt : 0))}
          onBlur={() => setHover(null)}
        >
          <defs>
            <pattern id={`${uid}-hatch`} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
              <rect width="6" height="6" style={{ fill: 'var(--bad-bg)' }} />
              <line x1="0" y1="0" x2="0" y2="6" style={{ stroke: 'var(--bad)' }} strokeWidth="1.6" strokeOpacity="0.55" />
            </pattern>
          </defs>
          {/* grid + y axis; the unit sits above the plot, left-aligned with it */}
          <g className="an-ch-axis">
            {geo.ticksY.map((v) => (
              <g key={v}>
                <line x1={M.l} x2={M.l + PW} y1={y(v)} y2={y(v)} className="an-ch-grid" />
                <text x={M.l - 6} y={y(v) + 4} textAnchor="end">
                  {mTick(v)}
                </text>
              </g>
            ))}
            <text x={M.l} y={M.t - 14} textAnchor="start" className="an-ch-unit">
              {s.chartUnit}
            </text>
            {geo.ticksX.map((hv) => (
              <text key={hv} x={x(hv)} y={M.t + PH + 16} textAnchor="middle">
                {fmtInt(hv)}
              </text>
            ))}
            <text x={M.l + PW + 24} y={M.t + PH + 16} textAnchor="start" className="an-ch-unit">
              H (mm)
            </text>
          </g>
          {/* failing ranges */}
          {geo.bands.map((b, i) => (
            <rect key={i} x={b.x0} y={M.t} width={Math.max(0, b.x1 - b.x0)} height={PH} fill={`url(#${uid}-hatch)`} opacity={0.75} />
          ))}
          {/* current H */}
          {showNow && (
            <g className="an-ch-now">
              <line x1={x(currentH)} x2={x(currentH)} y1={M.t} y2={M.t + PH} />
              <text x={x(currentH) + 4} y={M.t + 12}>
                {s.chartNow}
              </text>
            </g>
          )}
          {/* series: total last so it sits on top */}
          {(['base', 'steel', 'total'] as SeriesKey[]).map((k) => (
            <path
              key={k}
              d={geo.path(k)}
              fill="none"
              style={{ stroke: COLOR[k] }}
              strokeWidth={STROKE[k]}
              strokeDasharray={DASH[k]}
              strokeLinejoin="round"
              strokeLinecap={DASH[k] ? 'butt' : 'round'}
            />
          ))}
          {/* direct labels */}
          {geo.labels.map((l) => (
            <g key={l.k} className="an-ch-dl">
              <line x1={M.l + PW + 3} x2={M.l + PW + 11} y1={l.y} y2={l.y} style={{ stroke: COLOR[l.k] }} strokeWidth={STROKE[l.k]} strokeDasharray={DASH[l.k]} />
              <text x={M.l + PW + 14} y={l.y + 4}>
                {shortOf[l.k]}
              </text>
            </g>
          ))}
          {/* cheapest passing H: the star stays on the curve, its text is in the line above the plot */}
          {optRow && (
            <g className="an-ch-opt">
              <path d={starPath(x(optRow.H), y(optRow.total), 8)} />
            </g>
          )}
          {/* crosshair */}
          {h && (
            <g className="an-ch-cross" aria-hidden="true">
              <line x1={x(h.H)} x2={x(h.H)} y1={M.t} y2={M.t + PH} />
              {(['base', 'steel', 'total'] as SeriesKey[]).map((k) =>
                Number.isFinite(h[k]) ? <circle key={k} cx={x(h.H)} cy={y(h[k])} r={4} style={{ fill: COLOR[k] }} /> : null,
              )}
            </g>
          )}
          <rect x={M.l} y={M.t} width={PW} height={PH} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
        </svg>
        {h && (
          <div
            className="an-chart-tip"
            // the tip (about 220 px) opens towards the roomier side and never past the drawer edge
            data-side={x(h.H) > W * 0.42 ? 'left' : 'right'}
            style={{ left: `${(x(h.H) / W) * 100}%`, top: `${(M.t / HGT) * 100}%` }}
            role="status"
          >
            <b>
              H = <NumText text={`${fmtInt(h.H)}${NBSP}mm`} />
            </b>
            {(['total', 'base', 'steel'] as SeriesKey[]).map((k) => (
              <span key={k} className="an-chart-tip-row">
                <i style={{ background: keyBar(k) }} />
                <b>
                  <NumText text={money(h[k], lang)} />
                </b>
                <span>{nameOf[k]}</span>
              </span>
            ))}
            {!h.ok && <span className="an-bad">{s.chartFail}</span>}
          </div>
        )}
      </div>
      <Collapsible title={s.chartTable} defaultOpen={false} className="an-chart-tbl">
        <div className="an-tb">
          <table className="ui-table" data-sticky="">
            <thead>
              <tr>
                <th scope="col">
                  H <span className="u">(mm)</span>
                </th>
                <th scope="col" className="n">
                  {s.chartBase}
                </th>
                <th scope="col" className="n">
                  {s.chartSteel}
                </th>
                <th scope="col" className="n">
                  {s.chartTotal}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.H} data-inactive={r.ok ? undefined : ''} data-selected={i === geo.opt ? '' : undefined}>
                  <th scope="row" className="num">
                    {fmtInt(r.H)}
                    {!r.ok && <span className="an-bad"> · {s.chartFail}</span>}
                  </th>
                  <td className="n">{money(r.base, lang)}</td>
                  <td className="n">{money(r.steel, lang)}</td>
                  <td className="n">{money(r.total, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Collapsible>
    </div>
  );
}
