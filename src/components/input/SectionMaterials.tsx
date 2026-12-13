/** Section 1 — Tiêu chuẩn & vật liệu (spec §3, §4). */
import { useId, useRef, useState, type ReactNode } from 'react';
import { useDesign, useUi } from '../../app/store';
import { NBSP, fmt, fmtInt } from '../../core/format';
import { STANDARDS, tcvnConcreteRow, tcvnSteelRow } from '../../core/standards';
import type { DesignInput, MaterialSet, StandardId } from '../../core/types';
import { useStrings } from '../../i18n';
import { Field, NumberInput, Segmented, Select, Switch } from '../../ui';
import { convertMaterials, fieldDomId, inputIssues, STANDARD_TABS, type FieldKey, type MaterialConversion } from './model';
import { FieldGrid, FormSection, InlineNotice, Rich, Wide } from './parts';
import { STRINGS, type InputStrings } from './strings';

const CUSTOM = '__custom';
const GAMMA_B1 = [
  { value: 1, label: '1.0' },
  { value: 0.9, label: '0.9' },
];
const GAMMA_CB = [1, 0.9, 0.8, 0.7].map((v) => ({ value: String(v), label: v.toFixed(1) }));

interface MaterialSelectProps {
  value: number;
  options: { value: number; label: string }[];
  allowCustom: boolean;
  /** Unit of the custom number ('MPa'). */
  unit: string;
  customText: string;
  customAria: string;
  onChange: (v: number) => void;
}

/** Select of the standard's usual values, plus "Giá trị khác…" with a number field when the standard allows it. */
function MaterialSelect({ value, options, allowCustom, unit, customText, customAria, onChange }: MaterialSelectProps) {
  const known = options.some((o) => o.value === value);
  const [customMode, setCustomMode] = useState(false);
  const showCustom = allowCustom && (customMode || !known);
  const numId = useId();
  const numRef = useRef<HTMLInputElement>(null);
  const opts = options.map((o) => ({ value: String(o.value), label: o.label }));
  if (allowCustom) opts.push({ value: CUSTOM, label: customText });
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Select
        value={showCustom ? CUSTOM : String(value)}
        options={opts}
        customLabel={(v) => (Number.isFinite(Number(v)) ? v : '–')}
        onChange={(v) => {
          if (v === CUSTOM) {
            setCustomMode(true);
            requestAnimationFrame(() => numRef.current?.focus());
          } else {
            setCustomMode(false);
            onChange(Number(v));
          }
        }}
      />
      {showCustom && (
        <NumberInput
          ref={numRef}
          id={numId}
          ariaLabel={customAria}
          value={Number.isFinite(value) ? value : null}
          unit={unit}
          min={0}
          step={5}
          onChange={(v) => onChange(v ?? NaN)}
          className="animate-fade-in"
        />
      )}
    </div>
  );
}

const MPA = `${NBSP}MPa`;

/** Derived design strengths shown under a concrete field, as one sentence (symbols in markup, numbers with units). */
function concreteHint(std: StandardId, value: number, fcd: number, gammaB1: number, s: InputStrings, reduced: boolean): string | undefined {
  if (!(Number.isFinite(value) && value > 0)) return undefined;
  switch (std) {
    case 'EC2':
      return `f_{1cd} = 0.85·f_{ck}/1.5 = ${fmt(fcd, 1)}${MPA}`;
    case 'TCVN': {
      const row = tcvnConcreteRow(value);
      if (!row) return undefined;
      const parts = [`R_{b} = ${fmt(row.Rb, 1)}${MPA}`, `R_{bt} = ${fmt(row.Rbt, 2)}${MPA}`];
      if (gammaB1 !== 1) parts.push(`γ_{b1}R_{b} = ${fmt(gammaB1 * row.Rb, 1)}${MPA}`);
      if (reduced) parts.push(s.pileConcreteReduced);
      return parts.join(' · ');
    }
    case 'AS3600':
      return `0.9·f'_{c} = ${fmt(fcd, 1)}${MPA}`;
    case 'ACI318':
    default:
      return `0.85·f'_{c} = ${fmt(fcd, 1)}${MPA}`;
  }
}

function steelHint(std: StandardId, value: number, m: MaterialSet): string | undefined {
  if (!(Number.isFinite(value) && value > 0)) return undefined;
  switch (std) {
    case 'EC2':
      return `f_{yd} = f_{yk}/1.15 = ${fmt(m.fydTie, 1)}${MPA}`;
    case 'TCVN': {
      const row = tcvnSteelRow(value);
      if (!row) return undefined;
      return `R_{s} = ${fmtInt(row.Rs)}${MPA} · R_{sw} = ${fmtInt(row.Rsw)}${MPA}`;
    }
    case 'AS3600':
      return `φ_{st}·f_{sy} = ${fmtInt(m.fydTie)}${MPA}`;
    case 'ACI318':
    default:
      return `φ·f_{y} = ${fmtInt(m.fydTie)}${MPA}`;
  }
}

/** A hint sentence as a node (undefined stays undefined, so the field shows no hint row). */
const rich = (text: string | undefined): ReactNode => (text ? <Rich text={text} /> : undefined);

export function SectionMaterials({ no, revealIndex }: { no: number; revealIndex: number | null }) {
  const { input, result, update, replace } = useDesign();
  const { tx } = useUi();
  const s = useStrings(STRINGS);
  const issues = inputIssues(result);
  const err = (k: FieldKey) => {
    const m = issues.fields[k];
    return m ? <Rich text={tx(m)} /> : undefined;
  };
  const std = input.standard;
  const info = STANDARDS[std];
  const tcvn = std === 'TCVN';
  const bored = input.pileType === 'BORED';
  const reduced = tcvn && bored && input.boredPileReduction;
  const [notice, setNotice] = useState<{ prev: DesignInput; conv: MaterialConversion } | null>(null);

  const onStandard = (to: StandardId) => {
    if (to === std) return;
    const conv = convertMaterials(input, to);
    setNotice({ prev: input, conv });
    update(conv.patch);
  };

  const unit = info.concreteUnit || 'MPa';
  const what = { cap: s.convCap, pile: s.convPile, steel: s.convSteel };

  return (
    <FormSection id="materials" no={no} title={s.section.materials} subtitle={s.sectionSub.materials} revealIndex={revealIndex}>
      <FieldGrid>
        <Wide>
          <Field id={fieldDomId('standard')} label={s.standard} layout="stack" hint={rich(tx(info.name))} error={err('standard')}>
            <Segmented value={std} options={STANDARD_TABS} onChange={onStandard} />
          </Field>
          <div aria-live="polite">
            {notice && notice.conv.patch.standard === std && (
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
                <b className="font-semibold">{s.converted(STANDARD_TABS.find((o) => o.value === std)?.label ?? std)}</b>{' '}
                {notice.conv.changes.map((c, i) => (
                  <span key={c.what}>
                    {i > 0 && ', '}
                    {what[c.what]} <span className="num ui-run">{c.from} → {c.to}</span>
                  </span>
                ))}
                . <span className="text-ink-2">{rich(s.convertedRule)}</span>
              </InlineNotice>
            )}
          </div>
        </Wide>

        <Field
          id={fieldDomId('concreteCap')}
          label={s.concreteCap}
          symbol={info.concreteSymbol}
          error={err('concreteCap')}
          hint={err('concreteCap') ? undefined : rich(concreteHint(std, input.concreteCap, result.materials.fcdCap, input.gammaB1, s, false))}
        >
          <MaterialSelect
            key={std}
            value={input.concreteCap}
            options={info.concreteOptions}
            allowCustom={info.allowCustomConcrete}
            unit={unit}
            customText={s.customValue}
            customAria={s.customAria(s.concreteCap)}
            onChange={(v) => update({ concreteCap: v })}
          />
        </Field>
        <Field
          id={fieldDomId('concretePile')}
          label={s.concretePile}
          symbol={info.concreteSymbol}
          error={err('concretePile')}
          hint={err('concretePile') ? undefined : rich(concreteHint(std, input.concretePile, result.materials.fcdPile, input.gammaB1, s, reduced))}
        >
          <MaterialSelect
            key={std}
            value={input.concretePile}
            options={info.pileConcreteOptions}
            allowCustom={info.allowCustomConcrete}
            unit={unit}
            customText={s.customValue}
            customAria={s.customAria(s.concretePile)}
            onChange={(v) => update({ concretePile: v })}
          />
        </Field>
        <Field id={fieldDomId('steel')} label={s.steel} symbol={info.steelSymbol} error={err('steel')} hint={err('steel') ? undefined : rich(steelHint(std, input.steel, result.materials))}>
          <MaterialSelect
            key={std}
            value={input.steel}
            options={info.steelOptions}
            allowCustom={!tcvn}
            unit="MPa"
            customText={s.customValue}
            customAria={s.customAria(s.steel)}
            onChange={(v) => update({ steel: v })}
          />
        </Field>

        {tcvn && (
          <Field id={fieldDomId('gammaB1')} label={s.gammaB1} symbol="γ_{b1}" error={err('gammaB1')} hint={err('gammaB1') ? undefined : rich(s.gammaB1Hint)} className="animate-fade-in">
            <Segmented value={input.gammaB1} options={GAMMA_B1} onChange={(v) => update({ gammaB1: v })} />
          </Field>
        )}
        {tcvn && bored && (
          <Field label={s.boredReduction} hint={rich(s.boredReductionHint)} className="animate-fade-in">
            <Switch checked={input.boredPileReduction} onChange={(v) => update({ boredPileReduction: v })} />
          </Field>
        )}
        {reduced && (
          <Field id={fieldDomId('gammaCbPrime')} label={s.gammaCb} symbol="γ'_{cb}" error={err('gammaCbPrime')} className="animate-fade-in">
            <Select value={String(input.gammaCbPrime)} options={GAMMA_CB} onChange={(v) => update({ gammaCbPrime: Number(v) })} />
          </Field>
        )}
      </FieldGrid>
    </FormSection>
  );
}
