/**
 * Step 2 — "Phân tích" (spec §2, §10–§14): the design's name and verdict, four key figures, the drawings beside the
 * checks and the vibrator gap, the per-pile table, then the calculation note §1–§7 closed by its notes and assumptions.
 * Auto-fix & cost optimisation opens in a drawer over the right edge; the drawings stay visible beside it.
 *
 * Hotkeys: 1–5 drawing tabs · E back to the input · A Auto-fix · [ / ] bursting Φ · Shift+↑/↓ H ± 50 · Esc unmark.
 */
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { useHotkeys } from '../app/hotkeys';
import { useDesign, useRoute, useUi } from '../app/store';
import { AnalysisHeader } from '../components/analysis/AnalysisHeader';
import { AutoFixDrawer } from '../components/analysis/AutoFixDrawer';
import { ChecksCard } from '../components/analysis/ChecksCard';
import { DrawingCard } from '../components/analysis/DrawingCard';
import { localizeRef } from '../components/analysis/localizeRef';
import { DRAWING_TABS, nextPhi, type DrawingTab } from '../components/analysis/model';
import { PileTable } from '../components/analysis/PileTable';
import { PrintDrawings } from '../components/analysis/PrintDrawings';
import { ReportView } from '../components/analysis/ReportView';
import { S } from '../components/analysis/strings';
import { SummaryTiles } from '../components/analysis/SummaryTiles';
import { Toast } from '../components/analysis/Toast';
import { useToast } from '../components/analysis/useToast';
import { VibratorGauge } from '../components/analysis/VibratorGauge';
import '../components/analysis/analysis.css';
import { calculate } from '../core/engine';
import { fmt, money, NBSP } from '../core/format';
import { DEFAULT_VN_COST_RATES, type OptimizationCandidate } from '../core/optimizer';
import { buildReport, reportNotes, reportToText } from '../core/report';
import type { DesignInput, DesignResult } from '../core/types';
import { Button, EngineText, prefersReducedMotion } from '../ui';

const TAB_KEY = 'pilecap.v2.analysisTab';

function loadTab(): DrawingTab {
  try {
    const v = localStorage.getItem(TAB_KEY);
    if (v && (DRAWING_TABS as string[]).includes(v)) return v as DrawingTab;
  } catch {
    /* storage blocked */
  }
  return 'elev'; // the tool opens on the elevation
}

/** Copies text; falls back to a hidden textarea where the async clipboard is unavailable (http, old browsers). */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Brings the drawings to the top of the view, so a previewed option is seen beside the drawer. */
function revealDrawings() {
  const el = document.querySelector<HTMLElement>('.an-page .an-draw');
  if (!el) return;
  const box = el.getBoundingClientRect();
  const top = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  // already in place (within a few pixels): do not nudge the page
  if (Math.abs(box.top - top) < 8) return;
  el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
}

export default function AnalysisPage() {
  const { input, update, replace, result } = useDesign();
  const { go } = useRoute();
  const { lang, tx } = useUi();
  const s = S[lang];
  const { toast, show } = useToast();

  const [tab, setTabState] = useState<DrawingTab>(loadTab);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [autoFixOpen, setAutoFixOpen] = useState(false);
  const [ghost, setGhost] = useState<DesignResult | null>(null);
  const [printing, setPrinting] = useState(false);

  const report = useMemo(() => (result.ok ? buildReport(result) : []), [result]);
  // a marked pile that no longer exists (new arrangement) is simply not marked
  const highlightPileId = highlight && result.piles.some((p) => p.id === highlight) ? highlight : null;
  const ghostShown = autoFixOpen ? ghost : null;

  const setTab = useCallback((t: DrawingTab) => {
    setTabState(t);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      /* ignore */
    }
  }, []);
  const togglePile = useCallback((id: string | null) => setHighlight((cur) => (id === null || cur === id ? null : id)), []);
  const onPileClick = useCallback((id: string) => togglePile(id), [togglePile]);

  // ── Auto-fix: the drawer covers the right edge, so the drawings scroll to the top of the view beside it ──
  useEffect(() => {
    if (!autoFixOpen) return;
    const raf = requestAnimationFrame(revealDrawings);
    return () => cancelAnimationFrame(raf);
  }, [autoFixOpen]);
  const openAutoFix = () => {
    if (result.ok) setAutoFixOpen(true);
  };

  // ── printing: the key drawings and every report section are rendered only for the print ──
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  const print = () => {
    flushSync(() => setPrinting(true));
    window.print();
  };

  const copy = async () => {
    const ok = await copyText(localizeRef(reportToText(report, lang, reportNotes(result)), lang));
    show(ok ? s.copied : s.copyFailed, ok ? 'ok' : 'fail');
  };

  // ── quick edits from the keyboard: only applied when the engine accepts the new input ──
  const tryEdit = (patch: Partial<DesignInput>, onOk: (r: DesignResult) => string, onBlocked: (why: string) => string) => {
    const next = calculate({ ...input, ...patch });
    if (!next.ok) {
      show(onBlocked(next.errors[0] ? tx(next.errors[0]) : ''), 'fail');
      return;
    }
    update(patch);
    show(onOk(next), next.allOk ? 'ok' : 'fail');
  };
  const stepH = (d: number) => {
    const H = input.H + d;
    tryEdit({ H }, (r) => s.hNow(H, r.allOk), (why) => s.hBlocked(H, why));
  };
  const stepPhi = (dir: 1 | -1) => {
    const phi = nextPhi(input.phiBurst, dir);
    if (phi === null) {
      show(s.phiEnd(input.phiBurst));
      return;
    }
    tryEdit({ phiBurst: phi }, (r) => s.phiNow(phi, r.allOk), (why) => s.phiBlocked(phi, why));
  };

  const applyCandidate = (c: OptimizationCandidate) => {
    setGhost(null);
    setAutoFixOpen(false);
    replace(c.input);
    const pct = `${c.deltaPct > 0 ? '+' : c.deltaPct < 0 ? '−' : ''}${fmt(Math.abs(c.deltaPct), 1)}${NBSP}%`;
    const money_ = money(Math.abs(c.delta), lang);
    show(s.afApplied(c.delta < 0 ? s.afAppliedSave(money_, pct) : s.afAppliedMore(money_, pct)), c.result.allOk ? 'ok' : 'info');
  };

  const tabKeys = Object.fromEntries(DRAWING_TABS.map((t, i) => [String(i + 1), () => setTab(t)]));
  useHotkeys({
    ...tabKeys,
    e: () => go('input'),
    a: openAutoFix,
    '[': () => stepPhi(-1),
    ']': () => stepPhi(1),
    'shift+arrowup': () => stepH(50),
    'shift+arrowdown': () => stepH(-50),
    ...(highlightPileId ? { escape: () => setHighlight(null) } : {}),
  });

  if (!result.ok) {
    return (
      <div className="an-page">
        <section className="ui-card an-invalid" role="alert" aria-labelledby="an-invalid-t">
          <AlertTriangle className="an-invalid-icon" size={20} strokeWidth={2} aria-hidden="true" />
          <div className="an-invalid-bd">
            <h2 id="an-invalid-t" className="an-invalid-t">
              {s.invalidTitle}
            </h2>
            <p className="an-invalid-lead">{s.invalidLead}</p>
            <ul className="an-invalid-list">
              {result.errors.map((e, i) => (
                <li key={i}>
                  <EngineText text={tx(e)} />
                </li>
              ))}
            </ul>
            <Button variant="primary" icon={<ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />} kbd="e" onClick={() => go('input')}>
              {s.invalidBack}
            </Button>
          </div>
        </section>
        <Toast toast={toast} />
      </div>
    );
  }

  return (
    <div className="an-page">
      <div className="no-print">
        <AnalysisHeader result={result} onBack={() => go('input')} onAutoFix={openAutoFix} onCopy={() => void copy()} onPrint={print} />
      </div>

      <div className="no-print">
        <SummaryTiles result={result} />
      </div>

      <div className="an-board no-print">
        <DrawingCard
          result={result}
          ghost={ghostShown}
          highlightPileId={highlightPileId}
          onPileClick={onPileClick}
          tab={tab}
          onTabChange={setTab}
          previewing={ghostShown !== null}
        />
        <div className="an-side">
          <ChecksCard result={result} ghost={ghostShown} highlightPileId={highlightPileId} onSelectPile={togglePile} />
          <VibratorGauge result={result} />
        </div>
      </div>

      <PileTable result={result} highlightPileId={highlightPileId} onSelectPile={togglePile} />

      <ReportView sections={report} result={result} printing={printing} />
      {printing && <PrintDrawings result={result} />}

      <AutoFixDrawer
        open={autoFixOpen}
        onClose={() => {
          setGhost(null);
          setAutoFixOpen(false);
        }}
        input={input}
        result={result}
        rates={DEFAULT_VN_COST_RATES}
        onPreview={setGhost}
        onApply={applyCandidate}
      />
      <Toast toast={toast} />
    </div>
  );
}
