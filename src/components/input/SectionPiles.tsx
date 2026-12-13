/** Section 2 — Cọc: number of piles and layout, section, pile type, D, spacing, coordinate table (spec §3, §3.1, §9). */
import { useState } from 'react';
import { useDesign, useUi } from '../../app/store';
import { NBSP, fmtInt } from '../../core/format';
import { USES_SY } from '../../core/piles';
import type { ArrangementId, DesignInput, PileShape, PileType } from '../../core/types';
import { useStrings } from '../../i18n';
import { Field, NumText, Segmented, useFieldContext } from '../../ui';
import { ArrangementPicker } from './ArrangementPicker';
import { arrangementPatch, arrangementSwitch, clauseRef, equivalentSquare, fieldDomId, inputIssues, spacingStatus } from './model';
import { NumField } from './NumField';
import { PileTable } from './PileTable';
import { FieldGrid, FormSection, InlineNotice, Rich, RuleLine, Wide } from './parts';
import { STRINGS, type InputStrings } from './strings';

const mm = (v: number) => `${fmtInt(v)}${NBSP}mm`;

/** The layout picker inside a <Field>: takes the field's id, label and hint / error ids. */
function PickerInField(props: { value: ArrangementId; shape: PileShape; onChange: (id: ArrangementId) => void; s: InputStrings }) {
  const field = useFieldContext();
  const { lang } = useUi();
  return <ArrangementPicker {...props} lang={lang} id={field?.id} labelledBy={field?.labelId} describedBy={field?.describedBy} />;
}

/** Small square / circle in front of the section options. */
function ShapeIcon({ shape }: { shape: PileShape }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      {shape === 'SQUARE' ? <rect x="1.5" y="1.5" width="9" height="9" fill="none" stroke="currentColor" strokeWidth="1.6" /> : <circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.6" />}
    </svg>
  );
}

export interface SectionPilesProps {
  no: number;
  revealIndex: number | null;
  /** Pile under the pointer (shared with the plan preview). */
  hover: string | null;
  onHover: (id: string | null) => void;
}

export function SectionPiles({ no, revealIndex, hover, onHover }: SectionPilesProps) {
  const { input, result, update, replace } = useDesign();
  const { tx, lang } = useUi();
  const s = useStrings(STRINGS);
  const issues = inputIssues(result);
  const n = result.input;
  const err = (k: 'arrangement' | 'pileShape' | 'pileType' | 'piles') => {
    const m = issues.fields[k];
    return m ? <Rich text={tx(m)} /> : undefined;
  };
  const [notice, setNotice] = useState<{ prev: DesignInput } | null>(null);

  const arrangement = input.arrangement;
  const custom = arrangement === 'CUSTOM';
  const usesSy = USES_SY[arrangement];

  const onArrangement = (to: ArrangementId) => {
    if (to === arrangement) return;
    // Leaving a typed layout keeps the old input for "Hoàn tác"; the undo survives browsing the generated layouts
    // (arrow keys) and returning to "Tự nhập" brings the typed coordinates back.
    const sw = arrangementSwitch(input, n, to, notice?.prev ?? null);
    if (sw.undo === 'save') setNotice({ prev: input });
    else if (sw.undo === 'clear') setNotice(null);
    update(sw.patch);
  };
  const editCoords = () => {
    setNotice(null);
    update(arrangementPatch(input, n, 'CUSTOM'));
  };

  const shapeOptions = [
    { value: 'SQUARE' as const, label: s.square, icon: <ShapeIcon shape="SQUARE" /> },
    { value: 'CIRCULAR' as const, label: s.circular, icon: <ShapeIcon shape="CIRCULAR" /> },
  ];
  const typeOptions = (['PRECAST', 'PHC', 'BORED'] as const).map((v) => ({ value: v, label: s.pileTypes[v] }));
  const Dok = Number.isFinite(input.D) && input.D > 0;
  const shapeHint = input.pileShape === 'CIRCULAR' && Dok ? <Rich text={s.circularHint(mm(equivalentSquare(input.D)))} /> : undefined;
  const sxHint = arrangement === 'P2' ? s.sxHintP2 : arrangement === 'P3' ? s.sxHintP3 : undefined;

  const spacing = spacingStatus(result);
  const spacingRule = spacing ? `${tx(spacing.rule)}${spacing.clause ? ` · ${clauseRef(spacing.clause)}` : ''}` : '';

  return (
    <FormSection id="piles" no={no} title={s.section.piles} subtitle={s.sectionSub.piles} revealIndex={revealIndex}>
      <FieldGrid>
        <Wide>
          <Field id={fieldDomId('arrangement')} label={s.arrangement} layout="stack" error={err('arrangement')}>
            <PickerInField value={arrangement} shape={input.pileShape} onChange={onArrangement} s={s} />
          </Field>
          <div aria-live="polite">
            {notice && !custom && (
              <InlineNotice
                className="mt-1 mb-2"
                undoLabel={s.undo}
                closeLabel={s.dismiss}
                onClose={() => setNotice(null)}
                onUndo={() => {
                  replace(notice.prev);
                  setNotice(null);
                }}
              >
                {s.customDropped}
              </InlineNotice>
            )}
          </div>
        </Wide>

        <Wide className="ip-pair">
          <Field id={fieldDomId('pileShape')} label={s.pileShape} layout="stack" error={err('pileShape')} hint={err('pileShape') ? undefined : shapeHint} className="ip-pair-a">
            <Segmented value={input.pileShape} options={shapeOptions} onChange={(v: PileShape) => update({ pileShape: v })} />
          </Field>
          <Field id={fieldDomId('pileType')} label={s.pileType} layout="stack" error={err('pileType')} hint={err('pileType') ? undefined : s.pileTypeHint[input.pileType]} className="ip-pair-b">
            <Segmented value={input.pileType} options={typeOptions} onChange={(v: PileType) => update({ pileType: v })} />
          </Field>
        </Wide>
        {input.pileType === 'PHC' && input.pileShape === 'SQUARE' && (
          <Wide>
            <RuleLine status="warn" className="mb-1 animate-fade-in">
              {s.phcSquare}
            </RuleLine>
          </Wide>
        )}

        <NumField k="D" unit="mm" step={50} min={0} />
        {!custom && <NumField k="sx" unit="mm" step={50} min={0} hint={sxHint} />}
        {usesSy && <NumField k="sy" unit="mm" step={50} min={0} className="animate-fade-in" />}

        {spacing && (
          <Wide>
            <RuleLine status={spacing.status}>
              {spacing.status === 'ok'
                ? <Rich text={s.spacingOk(mm(spacing.actual), mm(spacing.need), spacingRule)} />
                : <Rich text={s.spacingWarn(mm(spacing.actual), mm(spacing.need), spacingRule)} />}
            </RuleLine>
          </Wide>
        )}

        <Wide className="ip-group">
          <div className="ip-subhead">
            <h3 id={`${fieldDomId('piles')}-label`} className="label">
              {s.tableTitle}
            </h3>
            <span className="ip-subhead-n">
              <NumText text={s.nPiles(n.piles.length)} />
            </span>
          </div>
          <p className="ip-subhead-note">
            <Rich text={custom ? s.tableCustom : s.tableAuto(arrangement)} />
          </p>
          {err('piles') && (
            <p className="ip-subhead-err" role="alert">
              {err('piles')}
            </p>
          )}
          <PileTable input={input} result={result} issues={issues} update={update} hover={hover} onHover={onHover} onEditCoords={editCoords} s={s} lang={lang} id={fieldDomId('piles')} />
        </Wide>
      </FieldGrid>
    </FormSection>
  );
}
