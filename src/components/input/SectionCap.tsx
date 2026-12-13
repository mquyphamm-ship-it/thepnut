/** Section 3 — Đài & cột: column a_c × b_c, automatic or manual cap size, depth H with the smallest strut angle (spec §3, §3.1, §5). */
import { AlertTriangle, Check, X } from 'lucide-react';
import { useDesign, useUi } from '../../app/store';
import { NBSP, fmt, fmtInt } from '../../core/format';
import { useStrings } from '../../i18n';
import { Field, NumText, Switch } from '../../ui';
import { autoDimExpr, pileSpans, thetaStatus, type ThetaStatus } from './model';
import { NumField } from './NumField';
import { FieldGrid, FormSection, Rich, Wide } from './parts';
import { STRINGS } from './strings';

const mm = (v: number) => `${fmtInt(v)}${NBSP}mm`;
const deg = (v: number) => `${fmt(v, 2)}°`;

/** Tiny elevation sketch of the flattest strut: column node → pile, with the angle θ (decorative, labelled). */
function ThetaSketch({ theta, label }: { theta: ThetaStatus | null; label: string }) {
  const W = 92;
  const Hh = 52;
  const base = { x: 10, y: Hh - 10 };
  const t = theta ? (Math.min(Math.max(theta.deg, 5), 85) * Math.PI) / 180 : (45 * Math.PI) / 180;
  // the strut rises from the pile (bottom left) to the node; fit the longer side into the box
  const len = Math.min((W - 22) / Math.cos(t), (Hh - 18) / Math.sin(t));
  const top = { x: base.x + len * Math.cos(t), y: base.y - len * Math.sin(t) };
  const arc = 18;
  const arcEnd = { x: base.x + arc * Math.cos(t), y: base.y - arc * Math.sin(t) };
  const status = theta?.status ?? 'ok';
  return (
    <svg className="ip-theta" data-status={theta ? status : undefined} width={W} height={Hh} viewBox={`0 0 ${W} ${Hh}`} role="img" aria-label={label}>
      <line x1={base.x - 4} y1={base.y} x2={W - 6} y2={base.y} className="ip-theta-base" />
      <line x1={base.x} y1={base.y} x2={top.x.toFixed(1)} y2={top.y.toFixed(1)} className="ip-theta-strut" />
      <path d={`M ${base.x + arc} ${base.y} A ${arc} ${arc} 0 0 0 ${arcEnd.x.toFixed(1)} ${arcEnd.y.toFixed(1)}`} className="ip-theta-arc" />
      <circle cx={top.x.toFixed(1)} cy={top.y.toFixed(1)} r="2.6" className="ip-theta-node" />
      <rect x={base.x - 5} y={base.y} width="10" height="7" className="ip-theta-pile" />
    </svg>
  );
}

const STATUS_ICON = { ok: Check, warn: AlertTriangle, fail: X } as const;

export function SectionCap({ no, revealIndex }: { no: number; revealIndex: number | null }) {
  const { input, result, update } = useDesign();
  const { tx } = useUi();
  const s = useStrings(STRINGS);
  const n = result.input;
  const auto = input.autoSize;

  // Automatic size: the engine's normalised L, B, explained with the terms of spec §3.1.
  const spans = pileSpans(n.piles);
  const okL = Number.isFinite(n.L) && n.L > 0;
  const okB = Number.isFinite(n.B) && n.B > 0;
  const exprL = autoDimExpr(spans.x, n.D, n.edge);
  const exprB = autoDimExpr(spans.y, n.D, n.edge);
  const hintL = auto ? (okL && exprL ? s.autoDim(`L = ${exprL} = ${mm(n.L)}`) : undefined) : s.manualHint;
  const hintB = auto ? (okB && exprB ? s.autoDim(`B = ${exprB} = ${mm(n.B)}`) : undefined) : s.manualHint;

  const setAuto = (on: boolean) => {
    // Turning it off starts the manual size from the current automatic one (the cap does not jump).
    if (on) update({ autoSize: true });
    else update({ autoSize: false, L: okL ? Math.round(n.L) : input.L, B: okB ? Math.round(n.B) : input.B });
  };

  const theta = thetaStatus(result);
  const z = result.geometry.z;
  const Icon = theta ? STATUS_ICON[theta.status] : null;

  return (
    <FormSection id="cap" no={no} title={s.section.cap} subtitle={s.sectionSub.cap} revealIndex={revealIndex}>
      <FieldGrid>
        <NumField k="ac" unit="mm" step={50} min={0} />
        <NumField k="bc" unit="mm" step={50} min={0} />

        <Field label={s.autoSize} hint={<Rich text={s.autoSizeHint} />}>
          <Switch checked={auto} onChange={setAuto} />
        </Field>
        <NumField k="edge" unit="mm" step={10} min={0} disabled={!auto} hint={auto ? undefined : s.edgeOff} />

        <NumField k="L" unit="mm" step={50} min={0} readOnly={auto} value={auto ? (okL ? Math.round(n.L) : null) : undefined} hint={hintL} />
        <NumField k="B" unit="mm" step={50} min={0} readOnly={auto} value={auto ? (okB ? Math.round(n.B) : null) : undefined} hint={hintB} />

        <NumField k="H" unit="mm" step={50} min={0} />
        <Wide className="ip-group">
          <div className="ip-theta-row">
            <ThetaSketch theta={theta} label={s.thetaAria(theta ? deg(theta.deg) : '–')} />
            {theta ? (
              <div className="ip-theta-txt">
                <dl className="ip-theta-kf">
                  <div>
                    <dt className="label">{s.thetaMin}</dt>
                    <dd className="ip-theta-v" data-status={theta.status}>
                      {Icon && <Icon size={16} strokeWidth={2.4} aria-hidden="true" />}
                      {/* keyed by the value: a new angle fades in */}
                      <span key={deg(theta.deg)} className="ip-theta-num">
                        {deg(theta.deg)}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt className="label">{s.leverArm}</dt>
                    <dd className="ip-theta-z">
                      <Rich text={`z = ${mm(z)}`} />
                    </dd>
                  </div>
                </dl>
                {theta.note && (
                  <p className="ip-theta-note" data-status={theta.status}>
                    <Rich text={tx(theta.note)} />
                  </p>
                )}
              </div>
            ) : (
              <p className="ip-pending">
                <NumText text={s.thetaPending} />
              </p>
            )}
          </div>
        </Wide>
      </FieldGrid>
    </FormSection>
  );
}
