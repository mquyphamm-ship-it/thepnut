/**
 * Input check of the right column: the engine's blocking errors (result.errors, as written by the engine), the fields
 * they belong to (buttons that focus the field), the engine's warnings and notes. "Go to the first error" has one home,
 * the "Sửa n lỗi" button of the quick result; the field buttons here go to each field. Engine sentences go through
 * EngineText, so 'a_bottom' reads a<sub>bottom</sub> and numbers sit in the mono face. When the input is clean the card
 * says so in one line, without a status pill.
 */
import { AlertTriangle, Info, X } from 'lucide-react';
import { useDesign, useUi } from '../../app/store';
import { NBSP, fmtInt } from '../../core/format';
import { useStrings } from '../../i18n';
import { Card, EngineText, NumText, StatusPill, symbolText } from '../../ui';
import { focusField } from './dom';
import { fieldLabel, fieldSymbol } from './fields';
import { blockingCount, clauseRef, inputIssues, inputNotices, issueFields, spacingAdvice } from './model';
import { Rich, RuleLine } from './parts';
import { STRINGS } from './strings';

const mm = (v: number) => `${fmtInt(v)}${NBSP}mm`;

export function ValidationPanel() {
  const { input, result } = useDesign();
  const { tx } = useUi();
  const s = useStrings(STRINGS);
  const issues = inputIssues(result);
  const { warnings, notes } = inputNotices(result);
  const blocking = blockingCount(result);
  const fields = issueFields(issues);
  // The 2.5D spacing advice of EC2 / AS 3600 / ACI 318 is an engine check without a Warning (spec §9): list it too.
  const advice = spacingAdvice(result);
  const nWarn = warnings.length + (advice ? 1 : 0);
  const clean = blocking === 0 && nWarn === 0;

  return (
    <Card
      className="ip-check"
      title={s.validation}
      actions={
        <span aria-live="polite">
          {!clean && (
            <StatusPill status={blocking > 0 ? 'fail' : 'warn'} size="sm">
              {/* one span: the pill is a flex row with a gap, so loose text runs would each be spaced apart */}
              <NumText className="min-w-0" text={blocking > 0 ? s.statusErrors(blocking) : s.statusWarnings(nWarn)} />
            </StatusPill>
          )}
        </span>
      }
    >
      {blocking > 0 && (
        <div className="ui-group ip-check-grp" data-tone="fail">
          <h3 className="label">{s.blocking}</h3>
          <ul className="ip-check-list">
            {result.errors.map((e, i) => (
              <li key={i}>
                <X size={14} strokeWidth={2.6} aria-hidden="true" className="ip-check-ic" />
                <EngineText className="ip-check-tx" text={tx(e)} />
              </li>
            ))}
          </ul>
          {fields.length > 0 && (
            <div className="ip-fix">
              <span className="ip-fix-l">{s.fieldsToFix}</span>
              <ul className="ip-fix-list">
                {fields.map((k) => {
                  const label = fieldLabel(k, s, input);
                  const sym = fieldSymbol(k, input);
                  return (
                    <li key={k}>
                      <button type="button" className="ip-fix-btn" aria-label={s.gotoField(label)} title={symbolText(tx(issues.fields[k]!))} onClick={() => focusField(k)}>
                        {sym && (
                          <span className="ip-fix-sym" aria-hidden="true">
                            <Rich text={sym} />
                          </span>
                        )}
                        <span>{label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}

      {nWarn > 0 && (
        <div className="ui-group ip-check-grp" data-tone="warn">
          <h3 className="label">{s.warnings}</h3>
          <ul className="ip-check-list">
            {warnings.map((w, i) => (
              <li key={`${w.code}-${i}`}>
                <AlertTriangle size={14} strokeWidth={2.4} aria-hidden="true" className="ip-check-ic" />
                <EngineText className="ip-check-tx" text={tx(w.text)} />
              </li>
            ))}
            {advice && (
              <li key="pile-spacing">
                <AlertTriangle size={14} strokeWidth={2.4} aria-hidden="true" className="ip-check-ic" />
                <EngineText
                  className="ip-check-tx"
                  text={s.spacingWarn(mm(advice.actual), mm(advice.need), `${tx(advice.rule)}${advice.clause ? ` · ${clauseRef(advice.clause)}` : ''}`)}
                />
              </li>
            )}
          </ul>
        </div>
      )}

      {clean && (
        <div className="ui-group">
          <RuleLine status="ok">{s.allGood}</RuleLine>
        </div>
      )}

      {notes.length > 0 && (
        <div className="ui-group ip-check-grp" data-tone="info">
          <h3 className="label">{s.notes}</h3>
          <ul className="ip-check-list">
            {notes.map((w, i) => (
              <li key={`${w.code}-${i}`}>
                <Info size={14} strokeWidth={2.4} aria-hidden="true" className="ip-check-ic" />
                <EngineText className="ip-check-tx" text={tx(w.text)} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
