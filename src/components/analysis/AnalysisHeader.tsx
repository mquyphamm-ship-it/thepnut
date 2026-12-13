import { ArrowLeft, ClipboardCopy, Printer, Wrench } from 'lucide-react';
import { useSyncExternalStore, type ReactElement } from 'react';
import { useUi } from '../../app/store';
import { fmtInt, NBSP } from '../../core/format';
import { PRESETS } from '../../core/presets';
import { STANDARDS } from '../../core/standards';
import type { DesignResult } from '../../core/types';
import { useStrings } from '../../i18n';
import { Button, StatusPill, Tooltip } from '../../ui';
import { displayName } from '../input/model';
import { S } from './strings';

export interface AnalysisHeaderProps {
  result: DesignResult;
  onBack: () => void;
  onAutoFix: () => void;
  onCopy: () => void;
  onPrint: () => void;
}

/** Below this width the two ghost actions show their icon only (the label moves to a tooltip). */
const COMPACT_MQ = '(max-width: 1479.98px)';

function subscribe(cb: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia(COMPACT_MQ);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
const compactNow = () => (typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(COMPACT_MQ).matches);

/** A ghost action whose label collapses to an icon below 1480 px; the tooltip then carries the label. */
function GhostAction({ icon, label, compact, onClick }: { icon: ReactElement; label: string; compact: boolean; onClick: () => void }) {
  const btn = (
    <Button variant="ghost" icon={icon} aria-label={compact ? label : undefined} onClick={onClick}>
      <span className="an-act-txt">{label}</span>
    </Button>
  );
  return compact ? <Tooltip content={label}>{btn}</Tooltip> : btn;
}

/**
 * Page header: the design name as the page title with the one verdict pill, one mono meta line under it, and the
 * page actions on the title row (Sửa số liệu · E, Auto-fix · A, then the ghost note actions).
 */
export function AnalysisHeader({ result, onBack, onAutoFix, onCopy, onPrint }: AnalysisHeaderProps) {
  const s = useStrings(S);
  const { lang } = useUi();
  const inp = result.input;
  // a preset's name is marked "(đã sửa)" / "(modified)" once the design no longer matches it
  const name = displayName(inp, PRESETS, lang) || s.pageTitle;
  const compact = useSyncExternalStore(subscribe, compactNow, () => false);
  const std = STANDARDS[inp.standard]?.short ?? inp.standard;
  const meta = [
    std,
    `${s.piles(inp.piles.length)} ${s.shape[inp.pileShape]} D${fmtInt(inp.D)}`,
    `H${NBSP}${fmtInt(inp.H)}${NBSP}mm`,
    `N${NBSP}${fmtInt(inp.Nuls)}${NBSP}kN`,
  ];

  return (
    <header className="an-head">
      <div className="an-head-id">
        <h2 className="h-page an-head-title" title={name}>
          {name}
        </h2>
        <StatusPill status={result.allOk ? 'ok' : 'fail'} className="an-head-pill">
          {result.allOk ? s.statusOk : s.statusFail(result.failCount)}
        </StatusPill>
      </div>
      <p className="an-head-meta">{meta.join(' · ')}</p>
      <div className="an-head-act no-print" role="group" aria-label={s.actions}>
        <Button icon={<ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />} kbd="e" onClick={onBack}>
          {s.back}
        </Button>
        <Button variant="primary" icon={<Wrench size={16} strokeWidth={2} aria-hidden="true" />} kbd="a" onClick={onAutoFix}>
          {s.autoFix}
        </Button>
        <span className="an-head-sep" aria-hidden="true" />
        <GhostAction icon={<ClipboardCopy size={16} strokeWidth={2} aria-hidden="true" />} label={s.copy} compact={compact} onClick={onCopy} />
        <GhostAction icon={<Printer size={16} strokeWidth={2} aria-hidden="true" />} label={s.print} compact={compact} onClick={onPrint} />
      </div>
    </header>
  );
}
