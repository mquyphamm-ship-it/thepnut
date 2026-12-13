/** Section 4 — Tải trọng: N_ULS, N_SLS, M_x, M_y, cap self-weight, optional pile capacity R_d (spec §3, §5.1, §9). */
import { useDesign, useUi } from '../../app/store';
import { NBSP, fmt, fmtInt } from '../../core/format';
import { useStrings } from '../../i18n';
import { Field, Switch } from '../../ui';
import { capacityCheck, capSelfWeight } from './model';
import { NumField } from './NumField';
import { FieldGrid, FormSection, Rich, RuleLine, Wide } from './parts';
import { STRINGS } from './strings';

const kN = (v: number, digits = 0) => `${digits === 0 ? fmtInt(v) : fmt(v, digits)}${NBSP}kN`;

export function SectionLoads({ no, revealIndex }: { no: number; revealIndex: number | null }) {
  const { input, result, update } = useDesign();
  const { tx } = useUi();
  const s = useStrings(STRINGS);
  const g = capSelfWeight(result.input);
  const check = capacityCheck(result);
  const hasRd = input.pileCapacity !== null;

  return (
    <FormSection id="loads" no={no} title={s.section.loads} subtitle={s.sectionSub.loads} revealIndex={revealIndex}>
      <FieldGrid>
        <NumField k="Nuls" unit="kN" step={100} min={0} />
        <NumField k="Nsls" unit="kN" step={100} min={0} hint={s.NslsHint} />
        <NumField k="Mx" unit="kN·m" step={10} hint={s.MxHint} />
        <NumField k="My" unit="kN·m" step={10} hint={s.MyHint} />

        <Field label={s.selfWeight} hint={Number.isFinite(g) ? <Rich text={s.selfWeightHint(kN(g, 1))} /> : undefined}>
          <Switch checked={input.includeSelfWeight} onChange={(v) => update({ includeSelfWeight: v })} />
        </Field>
        {/* empty = no check: the well reads "không kiểm tra" without a unit after it (input.css .ip-rd) */}
        <NumField k="pileCapacity" unit="kN" step={100} min={0} nullable placeholder={s.pileCapacityEmpty} hint={s.pileCapacityHint} className="ip-rd" />

        {hasRd && (
          <Wide>
            {check ? (
              <RuleLine status={check.status} className="animate-fade-in">
                <Rich text={s.capacityLine(kN(check.demand, 1), check.pileId ?? '–', kN(check.capacity), check.status !== 'fail')} />
                {/* the engine note reads "… (γ_f = 1.1)": symbol markup */}
                {check.note && (
                  <span className="text-ink-3">
                    {' '}
                    <Rich text={tx(check.note)} />
                  </span>
                )}
              </RuleLine>
            ) : (
              <p className="ip-pending ip-rule-pad">{s.capacityPending}</p>
            )}
          </Wide>
        )}
      </FieldGrid>
    </FormSection>
  );
}
