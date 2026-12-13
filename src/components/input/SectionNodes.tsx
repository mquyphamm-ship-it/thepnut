/** Section 5 — Nút & thép đáy: a_bottom, a (lever arm z), cover, bottom bars Φ, clear gap, row pitch (spec §3, §6, §8.4). */
import { useDesign, useUi } from '../../app/store';
import { BAR_DIAMETERS } from '../../core/defaults';
import { NBSP, fmtInt } from '../../core/format';
import type { BottomDirection } from '../../core/types';
import { useStrings } from '../../i18n';
import { Field, Select } from '../../ui';
import { fieldLabel, fieldSymbol } from './fields';
import { clauseRef, clearGapRule, coverStatus, fieldDomId, inputIssues } from './model';
import { NumField } from './NumField';
import { FieldGrid, FormSection, Rich, RuleLine, Wide } from './parts';
import { STRINGS, type InputStrings } from './strings';

const mm = (v: number) => `${fmtInt(v)}${NBSP}mm`;
const mm2 = (v: number) => `${fmtInt(v)}${NBSP}mm²`;

/** "8Φ25 · 2 hàng · A_s cần 3849 mm², bố trí 3927 mm²" of one bottom direction (engine result). */
function BottomLine({ label, b, s }: { label: string; b: BottomDirection; s: InputStrings }) {
  return (
    <li className="ip-readout-row">
      <span className="ip-readout-k">{label}</span>
      <span className="ip-readout-v">
        <b className="num">
          {b.n}Φ{b.phi}
        </b>
        {b.rows.length > 0 && (
          <>
            {' · '}
            <Rich text={s.rows(b.rows.length)} />
          </>
        )}
        {!b.fit && <span className="text-bad"> · {s.noFit}</span>}
        <span className="ip-readout-d">
          {' · '}
          <Rich text={`A_{s} ${s.need} ${mm2(b.Adesign)}, ${s.provided} ${mm2(b.prov)}`} />
        </span>
      </span>
    </li>
  );
}

export function SectionNodes({ no, revealIndex }: { no: number; revealIndex: number | null }) {
  const { input, result, update } = useDesign();
  const { tx } = useUi();
  const s = useStrings(STRINGS);
  const issues = inputIssues(result);
  const z = result.geometry.z;
  const cover = coverStatus(result);
  const clear = clearGapRule(result.input, input.phiBottom);
  const phiErr = issues.fields.phiBottom;
  const phiOptions = BAR_DIAMETERS.map((d) => ({ value: d, label: `Φ${d}` }));

  return (
    <FormSection id="nodes" no={no} title={s.section.nodes} subtitle={s.sectionSub.nodes} revealIndex={revealIndex}>
      <FieldGrid>
        <NumField k="aBottom" unit="mm" step={5} min={0} hint={s.aBottomHint} />
        <NumField k="a" unit="mm" step={10} min={0} />
        {result.ok && z > 0 && (
          <Wide>
            <RuleLine status="ok">
              <Rich text={s.zLine(mm(z))} />
            </RuleLine>
          </Wide>
        )}

        <NumField k="cover" unit="mm" step={5} min={0} hint={cover ? s.coverHint(mm(cover.min), clauseRef(cover.clause)) : undefined} />
        <Field
          id={fieldDomId('phiBottom')}
          label={fieldLabel('phiBottom', s, input)}
          symbol={fieldSymbol('phiBottom', input)}
          error={phiErr ? <Rich text={tx(phiErr)} /> : undefined}
          hint={phiErr ? undefined : <Rich text={s.phiBottomHint} />}
        >
          <Select value={input.phiBottom} options={phiOptions} customLabel={(v) => (Number.isFinite(v) ? `Φ${v}` : '–')} onChange={(v) => update({ phiBottom: v })} />
        </Field>
        {cover && cover.status !== 'ok' && (
          <Wide>
            <RuleLine status={cover.status} className="animate-fade-in">
              {cover.status === 'fail' && <Rich text={`${s.cover} ${Number.isFinite(input.cover) ? mm(input.cover) : '–'} < ${mm(cover.min)} (${clauseRef(cover.clause)}).`} />}
              {cover.note && (
                <>
                  {' '}
                  <Rich text={tx(cover.note)} />
                </>
              )}
            </RuleLine>
          </Wide>
        )}

        <NumField k="clearBottom" unit="mm" step={5} min={0} hint={clear ? s.clearHint(`${mm(clear.value)} (${clauseRef(clear.clause)})`) : undefined} />
        <NumField k="rowPitch" unit="mm" step={5} min={0} hint={s.rowPitchHint} />

        <Wide className="ip-group ip-readout">
          <h3 className="label">{s.resultNow}</h3>
          {result.ok ? (
            <ul>
              <BottomLine label={s.bottomX} b={result.bottom.X} s={s} />
              <BottomLine label={s.bottomY} b={result.bottom.Y} s={s} />
            </ul>
          ) : (
            <p className="ip-pending">{s.resultPending}</p>
          )}
        </Wide>
      </FieldGrid>
    </FormSection>
  );
}
