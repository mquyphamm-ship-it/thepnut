/** Section 6 — Thép bursting: Φ, clear gap, σ_s at SLS, optional maximum horizontal pitch (spec §3, §7, §8). */
import { RotateCcw } from 'lucide-react';
import { useDesign, useUi } from '../../app/store';
import { PHI_BURST_OPTIONS } from '../../core/defaults';
import { NBSP, fmtInt } from '../../core/format';
import { STANDARDS } from '../../core/standards';
import type { BurstLayout } from '../../core/types';
import { useStrings } from '../../i18n';
import { Button, Field, Select } from '../../ui';
import { fieldLabel, fieldSymbol } from './fields';
import { burstPitchRule, clauseRef, clearGapRule, fieldDomId, inputIssues } from './model';
import { NumField } from './NumField';
import { FieldGrid, FormSection, Rich, Wide } from './parts';
import { STRINGS, type InputStrings } from './strings';

const mm = (v: number) => `${fmtInt(v)}${NBSP}mm`;
const mm2 = (v: number) => `${fmtInt(v)}${NBSP}mm²`;

/** "4 lớp × 6Φ16 · A cần 4535 mm², bố trí 4825 mm²" of one bursting direction (engine result). */
function BurstLine({ label, b, s }: { label: string; b: BurstLayout; s: InputStrings }) {
  const provided = b.layers > 0 && b.perLayer > 0;
  return (
    <li className="ip-readout-row">
      <span className="ip-readout-k">{label}</span>
      <span className="ip-readout-v">
        {provided ? (
          <>
            <b>
              <Rich text={s.layersBars(b.layers, b.perLayer, b.phi)} />
            </b>
            {!b.required && <> · {s.nominal}</>}
            {!b.fit && <span className="text-bad"> · {s.noFitLayer}</span>}
            <span className="ip-readout-d">
              {' · '}
              <Rich text={`A ${s.need} ${mm2(b.Aforce)}, ${s.provided} ${mm2(b.prov)}`} />
            </span>
          </>
        ) : (
          <b>{s.notNeeded}</b>
        )}
      </span>
    </li>
  );
}

export function SectionBurst({ no, revealIndex }: { no: number; revealIndex: number | null }) {
  const { input, result, update } = useDesign();
  const { tx } = useUi();
  const s = useStrings(STRINGS);
  const issues = inputIssues(result);
  const clear = clearGapRule(result.input, input.phiBurst);
  const pitch = burstPitchRule(result.input);
  const stdShort = STANDARDS[input.standard]?.short ?? input.standard;
  const phiErr = issues.fields.phiBurst;
  const phiOptions = PHI_BURST_OPTIONS.map((d) => ({ value: d, label: `Φ${d}` }));
  const overridden = input.sMaxOverride !== null;

  return (
    <FormSection id="burst" no={no} title={s.section.burst} subtitle={s.sectionSub.burst} revealIndex={revealIndex}>
      <FieldGrid>
        <Field
          id={fieldDomId('phiBurst')}
          label={fieldLabel('phiBurst', s, input)}
          symbol={fieldSymbol('phiBurst', input)}
          error={phiErr ? <Rich text={tx(phiErr)} /> : undefined}
          hint={phiErr ? undefined : <Rich text={s.phiBurstHint} />}
        >
          <Select value={input.phiBurst} options={phiOptions} customLabel={(v) => (Number.isFinite(v) ? `Φ${v}` : '–')} onChange={(v) => update({ phiBurst: v })} />
        </Field>
        <NumField k="clearBurst" unit="mm" step={5} min={0} hint={clear ? s.clearHint(`${mm(clear.value)} (${clauseRef(clear.clause)})`) : undefined} />
        <NumField k="sigmaS" unit="MPa" step={10} min={0} hint={s.sigmaSHint} />
        <div className="min-w-0">
          <NumField k="sMaxOverride" unit="mm" step={25} min={0} nullable placeholder={fmtInt(pitch.value)} hint={s.sMaxHintY(stdShort, mm(pitch.value), clauseRef(pitch.clause))} />
          {overridden && (
            <div className="ip-field-after">
              <Button size="sm" variant="ghost" icon={<RotateCcw size={14} strokeWidth={2} aria-hidden="true" />} onClick={() => update({ sMaxOverride: null })} className="animate-fade-in">
                {s.sMaxClear}
              </Button>
            </div>
          )}
        </div>

        <Wide className="ip-group ip-readout">
          <h3 className="label">{s.resultNow}</h3>
          {result.ok ? (
            <ul>
              <BurstLine label={s.burstX} b={result.burst.X} s={s} />
              <BurstLine label={s.burstY} b={result.burst.Y} s={s} />
            </ul>
          ) : (
            <p className="ip-pending">{s.resultPending}</p>
          )}
        </Wide>
      </FieldGrid>
    </FormSection>
  );
}
