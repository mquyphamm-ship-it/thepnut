/**
 * "Kết quả sơ bộ" and "Phân tích →" (spec §2): a one-glance result picked from the engine (θ min, bottom bars,
 * bursting along L and B), one status line, and the primary action with its Ctrl + Enter hint (the shortcut itself is
 * global, in App.tsx). While the input has errors there is no result: one sentence says how many errors are left and
 * where, and "Sửa n lỗi" takes the user to the first one. The primary button stays focusable (aria-disabled) and does
 * the same. Wide screens: top of the right column (it stays pinned while the rest of the column scrolls, when the whole
 * column does not fit the window); narrow: a bar at the bottom of the window, which shows "Sửa n lỗi" while locked.
 */
import { AlertTriangle, ArrowRight, Check, X } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { useDesign, useRoute } from '../../app/store';
import { fmt } from '../../core/format';
import { useStrings } from '../../i18n';
import { Button, KeyFigure, NumText, ariaKeyShortcut } from '../../ui';
import { focusField, scrollToSection } from './dom';
import { blockingCount, inputIssues, quickResult, SECTION_IDS, type InputIssues, type QuickBars } from './model';
import { STRINGS, type InputStrings } from './strings';

/** "2 lớp × 7Φ16": the layer count and the bar mark in mono, the words in the UI face (.w). */
function bars(b: QuickBars | null, s: InputStrings): ReactNode {
  if (!b) return <span className="w">{s.notNeeded}</span>;
  return (
    <>
      {b.layers}
      <span className="w"> {s.layersWord(b.layers)} </span>
      {b.perLayer}Φ{b.phi}
    </>
  );
}

/** Where the errors are: "nhóm 3 Đài & cột", "nhóm 2 Cọc và nhóm 3 Đài & cột", "3 nhóm"; null when no field is marked. */
function errorPlace(issues: InputIssues, s: InputStrings): string | null {
  const groups = SECTION_IDS.flatMap((id, i) => (issues.bySection[id] > 0 ? [s.groupRef(i + 1, s.section[id])] : []));
  if (groups.length === 0) return null;
  if (groups.length === 1) return groups[0];
  if (groups.length === 2) return s.groupsAnd(groups[0], groups[1]);
  return s.groupsMany(groups.length);
}

export function AnalyseBar() {
  const { result } = useDesign();
  const { go } = useRoute();
  const s = useStrings(STRINGS);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const hintId = `ip-go-hint-${uid}`;
  const titleId = `ip-go-title-${uid}`;
  const issues = inputIssues(result);
  const blocking = blockingCount(result);
  const q = quickResult(result);

  const toFirstError = () => {
    if (issues.first) focusField(issues.first);
    else scrollToSection('materials');
  };
  const onAnalyse = () => {
    if (result.ok) go('analysis');
    else toFirstError();
  };

  return (
    <section className="ip-go ui-card" data-locked={q ? undefined : ''} aria-labelledby={titleId}>
      <div className="ip-go-hd">
        <h2 id={titleId} className="ip-go-title">
          {s.summary}
        </h2>
        {q && (
          <p className="ip-go-status" data-status={q.allOk ? 'ok' : 'fail'} aria-live="polite">
            {q.allOk ? <Check size={16} strokeWidth={2.4} aria-hidden="true" /> : <X size={16} strokeWidth={2.4} aria-hidden="true" />}
            <NumText className="min-w-0" text={q.allOk ? s.summaryChecks(q.passed, q.total) : s.checksFail(q.failCount)} />
          </p>
        )}
      </div>

      {q ? (
        <div className="ip-go-figs">
          <KeyFigure label={s.thetaMin}>
            {/* keyed by the value: a new value fades in */}
            <span key={q.thetaMin ?? 'none'} className="ip-go-v">
              {q.thetaMin !== null ? `${fmt(q.thetaMin, 2)}°` : '–'}
            </span>
          </KeyFigure>
          <KeyFigure label={s.summaryBottom}>
            <span key={`${q.bottom.n}-${q.bottom.phi}-${q.bottom.rows}`} className="ip-go-v">
              {q.bottom.n}Φ{q.bottom.phi}
              {q.bottom.rows > 0 && (
                <>
                  {/* "8Φ25 · 2 hàng": the row count in mono like the bar mark, the words in the UI face */}
                  <span className="w">{' · '}</span>
                  {q.bottom.rows}
                  <span className="w"> {s.rowsWord(q.bottom.rows)}</span>
                </>
              )}
            </span>
          </KeyFigure>
          <KeyFigure label={s.summaryBurstL} sub={q.burstX && !q.burstX.required ? s.nominal : undefined}>
            <span key={q.burstX ? `${q.burstX.layers}-${q.burstX.perLayer}-${q.burstX.phi}` : 'none'} className="ip-go-v">
              {bars(q.burstX, s)}
            </span>
          </KeyFigure>
          <KeyFigure label={s.summaryBurstB} sub={q.burstY && !q.burstY.required ? s.nominal : undefined}>
            <span key={q.burstY ? `${q.burstY.layers}-${q.burstY.perLayer}-${q.burstY.phi}` : 'none'} className="ip-go-v">
              {bars(q.burstY, s)}
            </span>
          </KeyFigure>
        </div>
      ) : (
        <div className="ip-go-locked">
          <p id={hintId} className="ip-go-why" aria-live="polite">
            <AlertTriangle size={16} strokeWidth={2.2} aria-hidden="true" />
            <NumText className="min-w-0" text={s.analyseLocked(blocking, errorPlace(issues, s))} />
          </p>
          <Button size="sm" variant="danger" onClick={toFirstError}>
            <NumText className="ip-go-fix" text={s.fixErrors(blocking)} />
          </Button>
        </div>
      )}

      <div className="ip-go-act">
        <Button
          variant="primary"
          className="ip-go-btn"
          iconRight={<ArrowRight size={16} aria-hidden="true" />}
          aria-keyshortcuts={ariaKeyShortcut('ctrl+enter')}
          aria-disabled={q ? undefined : true}
          aria-describedby={hintId}
          onClick={onAnalyse}
        >
          {s.analyse}
        </Button>
        {q && (
          <p id={hintId} className="ip-go-hint">
            {s.analyseReady} <span className="ui-keys">Ctrl + Enter</span>
          </p>
        )}
      </div>
    </section>
  );
}
