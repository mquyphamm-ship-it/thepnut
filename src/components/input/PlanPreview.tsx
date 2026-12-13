/**
 * Live plan of the cap (right column of the input page): cap outline, hatched column, square / round piles P1…Pn with
 * their ULS reactions, strut projections, pile-group centroid (warning colour when it is off the column centre),
 * overall dimensions L × B. Piles under the pointer are shared with the coordinate table (hover sync). Piles move
 * smoothly when the layout changes (CSS transform transition; off with prefers-reduced-motion).
 */
import { useId, useMemo, useState } from 'react';
import { useDesign } from '../../app/store';
import { NBSP, fmt, fmtInt } from '../../core/format';
import { useStrings } from '../../i18n';
import { Button, Card, NumText, cx } from '../../ui';
import { inputIssues } from './model';
import { Rich } from './parts';
import { planView, type PlanDim, type PlanView } from './plan';
import { STRINGS } from './strings';

const HIDE_KEY = 'pilecap.v2.inputPlanHidden';

function readHidden(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(HIDE_KEY) === '1';
  } catch {
    return false;
  }
}

const signedMm = (v: number) => `${v < -0.5 ? '−' : ''}${fmtInt(Math.abs(v))}${NBSP}mm`;

function Dim({ d, vertical }: { d: PlanDim; vertical?: boolean }) {
  const tick = 5;
  const text = fmtInt(d.value);
  if (vertical) {
    const my = (d.y1 + d.y2) / 2;
    return (
      <g className="pv-dim">
        <line x1={d.x1} y1={d.y1} x2={d.x2} y2={d.y2} />
        <line x1={d.x1 - tick} y1={d.y1 + tick} x2={d.x1 + tick} y2={d.y1 - tick} />
        <line x1={d.x2 - tick} y1={d.y2 + tick} x2={d.x2 + tick} y2={d.y2 - tick} />
        <text x={d.x1 + 8} y={my} transform={`rotate(-90 ${d.x1 + 8} ${my})`} textAnchor="middle" dominantBaseline="hanging">
          B = {text}
        </text>
      </g>
    );
  }
  const mx = (d.x1 + d.x2) / 2;
  return (
    <g className="pv-dim">
      <line x1={d.x1} y1={d.y1} x2={d.x2} y2={d.y2} />
      <line x1={d.x1 - tick} y1={d.y1 + tick} x2={d.x1 + tick} y2={d.y1 - tick} />
      <line x1={d.x2 - tick} y1={d.y2 + tick} x2={d.x2 + tick} y2={d.y2 - tick} />
      <text x={mx} y={d.y1 + 8} textAnchor="middle" dominantBaseline="hanging">
        L = {text}
      </text>
    </g>
  );
}

interface PlanSvgProps {
  v: PlanView;
  hover: string | null;
  onHover: (id: string | null) => void;
  label: string;
  hatchId: string;
  pileTitle: (id: string, x: string, y: string) => string;
}

function PlanSvg({ v, hover, onHover, label, hatchId, pileTitle }: PlanSvgProps) {
  const round = v.shape === 'CIRCULAR';
  return (
    <svg className="pv" viewBox={`0 0 ${v.width} ${v.height}`} role="img" aria-label={label} onPointerLeave={() => onHover(null)}>
      <defs>
        <pattern id={hatchId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" className="pv-hatch" />
        </pattern>
      </defs>

      {/* axes through the column centre */}
      <line className="pv-axis" x1={v.axisX.x1} y1={v.axisX.y1} x2={v.axisX.x2} y2={v.axisX.y2} />
      <line className="pv-axis" x1={v.axisY.x1} y1={v.axisY.y1} x2={v.axisY.x2} y2={v.axisY.y2} />
      <text className="pv-axl" x={v.axisX.x2 + 3} y={v.axisX.y2} dominantBaseline="middle">
        x
      </text>
      <text className="pv-axl" x={v.axisY.x1} y={v.axisY.y1 - 4} textAnchor="middle">
        y
      </text>

      {v.cap && <rect className="pv-cap" x={v.cap.x} y={v.cap.y} width={v.cap.w} height={v.cap.h} rx="2" />}

      {/* strut projections (valid results) */}
      <g className="pv-struts">
        {v.struts.map((t) => (
          <line key={t.id} className={cx('pv-strut', hover === t.id && 'is-hot')} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} />
        ))}
      </g>

      {v.column && <rect className={cx('pv-col', v.columnOutside && 'is-bad')} x={v.column.x} y={v.column.y} width={v.column.w} height={v.column.h} fill={`url(#${hatchId})`} />}

      {/* piles: a group per pile, moved with a CSS transform so a new layout glides into place */}
      {v.piles.map((p) => {
        const hot = hover === p.id;
        const h = p.half;
        return (
          <g
            key={p.id}
            className={cx('pv-pile', hot && 'is-hot', p.bad && 'is-bad', p.tension && 'is-tension')}
            style={{ transform: `translate(${p.cx}px, ${p.cy}px)` }}
            onPointerEnter={() => onHover(p.id)}
            onPointerLeave={() => onHover(null)}
          >
            <title>{pileTitle(p.id, signedMm(p.x), signedMm(p.y))}</title>
            {round ? <circle className="pv-pile-s" r={h} /> : <rect className="pv-pile-s" x={-h} y={-h} width={2 * h} height={2 * h} />}
            {v.labelSize > 0 && (
              <text className="pv-pile-id" y={v.showR && p.R !== null ? -2 : 0} fontSize={v.labelSize} textAnchor="middle" dominantBaseline={v.showR && p.R !== null ? 'auto' : 'central'}>
                {p.id}
              </text>
            )}
            {v.showR && p.R !== null && (
              <text className="pv-pile-r" y={3} fontSize={Math.max(8, v.labelSize - 2)} textAnchor="middle" dominantBaseline="hanging">
                {fmt(p.R, 0)}
              </text>
            )}
          </g>
        );
      })}

      {/* pile-group centroid */}
      {v.centroid && (
        <g className={cx('pv-cg', v.centroid.eccentric && 'is-ecc')}>
          {v.centroid.eccentric && <line className="pv-ecc" x1={v.origin.x} y1={v.origin.y} x2={v.centroid.cx} y2={v.centroid.cy} />}
          <circle cx={v.centroid.cx} cy={v.centroid.cy} r="5" />
          <line x1={v.centroid.cx - 8} y1={v.centroid.cy} x2={v.centroid.cx + 8} y2={v.centroid.cy} />
          <line x1={v.centroid.cx} y1={v.centroid.cy - 8} x2={v.centroid.cx} y2={v.centroid.cy + 8} />
        </g>
      )}

      {v.dimL && <Dim d={v.dimL} />}
      {v.dimB && <Dim d={v.dimB} vertical />}
    </svg>
  );
}

export interface PlanPreviewProps {
  hover: string | null;
  onHover: (id: string | null) => void;
}

export function PlanPreview({ hover, onHover }: PlanPreviewProps) {
  const { result } = useDesign();
  const s = useStrings(STRINGS);
  const issues = inputIssues(result);
  const view = useMemo(() => planView(result, issues), [result, issues]);
  const [hidden, setHidden] = useState(readHidden);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const bodyId = `ip-plan-${uid}`;
  const hatchId = `ip-hatch-${uid}`;

  const n = result.input;
  const nPiles = n.piles.length;
  const dims = [n.L, n.B, n.H].map((v) => (Number.isFinite(v) ? fmtInt(v) : '–')).join(' × ') + `${NBSP}mm`;
  const toggle = () => {
    const next = !hidden;
    setHidden(next);
    try {
      localStorage.setItem(HIDE_KEY, next ? '1' : '0');
    } catch {
      /* storage blocked: keep it in memory */
    }
  };

  const anyBad = !!view && (view.piles.some((p) => p.bad) || view.columnOutside);
  const anyTension = !!view && view.piles.some((p) => p.tension);
  const ecc = view?.centroid?.eccentric ? view.centroid : null;

  return (
    <Card
      className="ip-plan"
      data-collapsed={hidden ? '' : undefined}
      title={s.preview}
      subtitle={<NumText text={s.previewSub(nPiles, dims)} />}
      actions={
        <Button size="sm" variant="ghost" className="ip-plan-toggle" aria-expanded={!hidden} aria-controls={bodyId} onClick={toggle}>
          {hidden ? s.showPreview : s.hidePreview}
        </Button>
      }
      padded={false}
    >
      <div id={bodyId} className="ip-plan-body">
        {view ? (
          <PlanSvg v={view} hover={hover} onHover={onHover} label={s.previewAria(nPiles, dims)} hatchId={hatchId} pileTitle={s.pileTitle} />
        ) : (
          <p className="ip-plan-empty">{s.previewEmpty}</p>
        )}
        {ecc && (
          <p className="ip-plan-ecc">
            <Rich text={s.eccentricLine(signedMm(ecc.x), signedMm(ecc.y))} />
          </p>
        )}
        <ul className="ip-legend" aria-label={s.preview}>
          <li>
            <i data-kind="col" aria-hidden="true" />
            {s.legendColumn}
          </li>
          <li>
            <i data-kind={n.pileShape === 'CIRCULAR' ? 'pile-round' : 'pile'} aria-hidden="true" />
            {s.legendPile}
          </li>
          {result.ok && (
            <li>
              <i data-kind="strut" aria-hidden="true" />
              {s.legendStrut}
            </li>
          )}
          <li>
            <i data-kind={ecc ? 'cg-ecc' : 'cg'} aria-hidden="true" />
            {ecc ? s.legendEccentric : s.legendCentroid}
          </li>
          {view?.showR && (
            <li>
              <i data-kind="pile-r" aria-hidden="true">
                R
              </i>
              {s.legendR}
            </li>
          )}
          {anyTension && (
            <li>
              <i data-kind="tension" aria-hidden="true" />
              {s.legendTension}
            </li>
          )}
          {anyBad && (
            <li>
              <i data-kind="bad" aria-hidden="true" />
              {s.legendBad}
            </li>
          )}
        </ul>
      </div>
    </Card>
  );
}
