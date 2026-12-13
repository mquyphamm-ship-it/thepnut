import { AlertTriangle, TrendingDown, TrendingUp } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useUi } from '../../app/store';
import { fmt, fmtInt, money, NBSP } from '../../core/format';
import { costOf, heightSweep, optimize, type CostBreakdown, type CostUnitRates, type OptimizationCandidate, type SweepPoint } from '../../core/optimizer';
import type { DesignInput, DesignResult } from '../../core/types';
import { useStrings } from '../../i18n';
import { Badge, Button, cx, Drawer, EngineText, Meter, Notice, NumText, Skeleton, StatusPill, Swatch } from '../../ui';
import { CostHeightChart } from './CostHeightChart';
import { maxUtilisation, parseChange, ratioPct } from './model';
import { S, type AnalysisStrings } from './strings';

export interface AutoFixDrawerProps {
  open: boolean;
  onClose: () => void;
  input: DesignInput;
  result: DesignResult;
  rates: CostUnitRates;
  /** Hover / focus on an option → its result as a ghost on the page; null when the pointer leaves. */
  onPreview: (ghost: DesignResult | null) => void;
  onApply: (candidate: OptimizationCandidate) => void;
}

interface Computed {
  input: DesignInput;
  rates: CostUnitRates;
  candidates: OptimizationCandidate[] | null;
  sweep: SweepPoint[] | null;
  error: string | null;
}

/** Thousands with a narrow space: 22 500 đ, 280 000 đ. */
const vnd = (v: number, lang: 'vi' | 'en') => `${fmtInt(v)}${NBSP}${lang === 'vi' ? 'đ' : 'VND'}`;
/** "−19.2 %" / "+5.0 %" with a true minus and a no-break space. */
const signedPct = (p: number) => `${p > 0 ? '+' : p < 0 ? '−' : ''}${fmt(Math.abs(p), 1)}${NBSP}%`;

/** What is previewed: a card (its index), the recommended line ('rec') or nothing. */
type PreviewKey = number | 'rec' | null;

/**
 * Auto-fix & cost optimisation drawer. optimize() and heightSweep() run lazily after the drawer opens (one task
 * each, so the slide-in stays smooth) and are cached for the same input and rates. Hovering or focusing an option
 * draws it as a ghost on the drawing beside the drawer; the scrim clears meanwhile (analysis.css).
 */
export function AutoFixDrawer({ open, onClose, input, result, rates, onPreview, onApply }: AutoFixDrawerProps) {
  const s = useStrings(S);
  const { lang, tx } = useUi();
  const [data, setData] = useState<Computed | null>(null);
  const cache = useRef<Computed | null>(null);
  const current = useMemo(() => costOf(result, rates), [result, rates]);
  const [previewKey, setPreviewKey] = useState<PreviewKey>(null);

  useEffect(() => {
    if (!open) return undefined;
    if (cache.current && cache.current.input === input && cache.current.rates === rates) {
      setData(cache.current); // same object → React bails out
      return undefined;
    }
    let cancelled = false;
    let t2 = 0;
    const t1 = window.setTimeout(() => {
      let next: Computed;
      try {
        next = { input, rates, candidates: optimize(input, rates), sweep: null, error: null };
      } catch (e) {
        next = { input, rates, candidates: null, sweep: null, error: e instanceof Error ? e.message : String(e) };
      }
      if (cancelled) return;
      cache.current = next;
      setData(next);
      if (next.error) return;
      t2 = window.setTimeout(() => {
        let sweep: SweepPoint[] = [];
        try {
          sweep = heightSweep(input, rates);
        } catch {
          sweep = [];
        }
        if (cancelled) return;
        const withSweep = { ...next, sweep };
        cache.current = withSweep;
        setData(withSweep);
      }, 16);
    }, 90);
    return () => {
      cancelled = true;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [open, input, rates]);

  const fresh = data && data.input === input && data.rates === rates ? data : null;
  const candidates = fresh?.candidates ?? null;

  // the cheapest feasible option that changes something is the recommendation (the one primary button)
  const bestIdx = useMemo(() => {
    if (!candidates) return -1;
    let best = -1;
    candidates.forEach((c, i) => {
      if (!c.feasible || c.changes.length === 0) return;
      if (best < 0 || c.cost.total < candidates[best].cost.total) best = i;
    });
    return best;
  }, [candidates]);
  const best = candidates && bestIdx >= 0 ? candidates[bestIdx] : null;

  const preview = (key: PreviewKey) => {
    setPreviewKey(key);
    const i = key === 'rec' ? bestIdx : key;
    const c = i === null || i < 0 || !candidates ? null : candidates[i];
    onPreview(c && c.changes.length > 0 ? c.result : null);
  };
  const close = () => {
    preview(null);
    onClose();
  };
  const apply = (c: OptimizationCandidate) => {
    preview(null);
    onApply(c);
  };

  const concreteRate = current.concreteM3 > 0 ? current.concrete / current.concreteM3 : NaN;
  const baseUtil = maxUtilisation(result);

  return (
    <Drawer open={open} onClose={close} title={s.afTitle} description={s.afDesc} width={480} className="an-autofix">
      {fresh?.error ? (
        <Notice tone="bad" role="alert">
          {s.afFailed} {fresh.error}
        </Notice>
      ) : !candidates ? (
        <div className="an-af-rec-skel" aria-hidden="true">
          <Skeleton h={44} radius="md" />
        </div>
      ) : best ? (
        <div
          className={cx('an-af-rec', previewKey === 'rec' && 'is-active')}
          onPointerEnter={(e) => {
            if (e.pointerType === 'mouse') preview('rec');
          }}
          onPointerLeave={() => preview(null)}
          onFocus={() => preview('rec')}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) preview(null);
          }}
        >
          <Notice
            tone="accent"
            action={
              <Button variant="primary" size="sm" onClick={() => apply(best)}>
                {s.afApplyShort}
              </Button>
            }
          >
            <RecommendLine c={best} s={s} lang={lang} title={tx(best.title) || s.strategies[best.strategy]} />
          </Notice>
        </div>
      ) : (
        <Notice>{s.afNoBetter}</Notice>
      )}

      {/* initial focus lands here (not on an option), so opening the drawer previews nothing */}
      <section className="an-af-now" aria-label={s.afCurrent} tabIndex={-1} data-autofocus="">
        <div className="an-af-now-hd">
          <span className="label">{s.afCurrent}</span>
          <b className="an-af-total">
            <NumText text={money(current.total, lang)} />
          </b>
        </div>
        <CostBars cost={current} s={s} lang={lang} />
        <p className="an-af-rates">
          <NumRates text={s.afRates(vnd(rates.rebarPerKg, lang), vnd(rates.formworkPerM2, lang), vnd(rates.excavationPerM3, lang), Number.isFinite(concreteRate) ? vnd(concreteRate, lang) : '–')} />
        </p>
      </section>

      {fresh?.error ? null : !candidates ? (
        <div className="an-af-list" aria-busy="true">
          <p className="sr-only" role="status">
            {s.afComputing}
          </p>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} h={196} radius="lg" />
          ))}
        </div>
      ) : (
        <ol className="an-af-list">
          {candidates.map((c, i) => (
            <StrategyCard
              key={c.strategy}
              c={c}
              best={i === bestIdx}
              active={previewKey === i}
              baseUtil={baseUtil}
              s={s}
              tx={tx}
              lang={lang}
              onEnter={() => preview(i)}
              onLeave={() => preview(null)}
              onApply={() => apply(c)}
            />
          ))}
        </ol>
      )}

      <section className="an-af-chart" aria-labelledby="an-af-chart-t">
        <h3 id="an-af-chart-t" className="an-af-h3">
          {s.chartTitle}
        </h3>
        <p className="an-af-sub">
          <NumRates text={s.chartSub} />
        </p>
        {fresh?.sweep ? (
          <CostHeightChart points={fresh.sweep} currentH={input.H} />
        ) : (
          <div className="an-chart-skel" role="status">
            <span className="sr-only">{s.chartLoading}</span>
            <Skeleton h={240} radius="md" />
          </div>
        )}
      </section>
    </Drawer>
  );
}

/** Running text whose numbers are glued to their units (prices, steps). */
function NumRates({ text }: { text: string }) {
  return <EngineText text={text} />;
}

/** "Khuyên dùng: Tổng chi phí nhỏ nhất · 12.5 tr đ · tiết kiệm 3.0 tr đ (−19.2 %)". */
function RecommendLine({ c, s, lang, title }: { c: OptimizationCandidate; s: AnalysisStrings; lang: 'vi' | 'en'; title: string }) {
  const saving = c.delta < -0.5;
  const extra = c.delta > 0.5;
  return (
    <span className="an-af-rec-tx">
      <b>{s.afRecommend}:</b> {title} · <NumText text={money(c.cost.total, lang)} />
      {(saving || extra) && (
        <>
          {' · '}
          <span className={saving ? 'an-ok' : 'an-bad'}>
            {saving ? s.afSaving : s.afExtra} <NumText text={`${money(Math.abs(c.delta), lang)} (${signedPct(c.deltaPct)})`} />
          </span>
        </>
      )}
    </span>
  );
}

/** Neutral shades for the cost split: the engineering colours stay on the drawings. */
const COST_SHADES = {
  c: 'color-mix(in oklab, var(--ink) 70%, var(--sheet))',
  s: 'var(--ink-3)',
  f: 'var(--rule)',
} as const;

function CostBars({ cost, s, lang }: { cost: CostBreakdown; s: AnalysisStrings; lang: 'vi' | 'en' }) {
  const parts = [
    { k: 'c' as const, label: s.afConcrete, v: cost.concrete, q: `${fmt(cost.concreteM3, 2)}${NBSP}m³` },
    { k: 's' as const, label: s.afSteel, v: cost.steel, q: `${fmtInt(cost.steelKg)}${NBSP}kg` },
    { k: 'f' as const, label: s.afForm, v: cost.formworkExcavation, q: '' },
  ];
  const total = Math.max(1, parts.reduce((a, p) => a + Math.max(0, p.v), 0));
  return (
    <>
      <div className="an-af-stack" aria-hidden="true">
        {parts.map((p) => (
          <span key={p.k} style={{ width: `${(Math.max(0, p.v) / total) * 100}%`, background: COST_SHADES[p.k] }} />
        ))}
      </div>
      <ul className="an-af-parts">
        {parts.map((p) => (
          <li key={p.k}>
            <Swatch color={COST_SHADES[p.k]} kind="dot" />
            <span>{p.label}</span>
            <b>
              <NumText text={money(p.v, lang)} />
            </b>
            <span className="an-af-q">
              <NumText text={p.q} />
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

interface CardProps {
  c: OptimizationCandidate;
  best: boolean;
  active: boolean;
  baseUtil: number;
  s: AnalysisStrings;
  tx: (t: { vi: string; en: string }) => string;
  lang: 'vi' | 'en';
  onEnter: () => void;
  onLeave: () => void;
  onApply: () => void;
}

function StrategyCard({ c, best, active, baseUtil, s, tx, lang, onEnter, onLeave, onApply }: CardProps) {
  const unchanged = c.changes.length === 0;
  const saving = c.delta < -0.5;
  const extra = c.delta > 0.5;
  const util = maxUtilisation(c.result);
  const title = tx(c.title) || s.strategies[c.strategy];
  const titleId = `an-af-${c.strategy}`;
  return (
    <li
      className={cx('an-af-card', active && 'is-active')}
      data-best={best ? '' : undefined}
      data-feasible={c.feasible ? '' : undefined}
      aria-labelledby={titleId}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') onEnter();
      }}
      onPointerLeave={onLeave}
      onFocus={onEnter}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onLeave();
      }}
    >
      <div className="an-af-card-hd">
        <h3 id={titleId} className="an-af-title">
          {title}
        </h3>
        {best && <Badge tone="accent">{s.afBest}</Badge>}
        {!c.feasible && (
          <StatusPill status="fail" size="sm">
            {s.afInfeasible}
          </StatusPill>
        )}
      </div>
      {tx(c.description) && (
        <p className="an-af-desc">
          <EngineText text={tx(c.description)} />
        </p>
      )}
      {!c.feasible && c.reason && (
        <p className="an-af-reason">
          <AlertTriangle size={14} strokeWidth={2} aria-hidden="true" />
          <span>
            <EngineText text={tx(c.reason)} />
          </span>
        </p>
      )}
      {unchanged ? (
        <p className="an-af-desc">{s.afNoChange}</p>
      ) : (
        <dl className="an-af-changes" aria-label={s.afChanges}>
          {c.changes.map((ch, i) => {
            const text = tx(ch);
            const d = parseChange(text);
            return d ? (
              <div key={i}>
                <dt>{d.label}</dt>
                <dd>
                  <span className="an-af-from">
                    <NumText text={d.from} />
                  </span>
                  <span className="an-af-arrow" aria-hidden="true">
                    →
                  </span>
                  <span className="an-af-to">
                    <NumText text={d.to} />
                  </span>
                </dd>
              </div>
            ) : (
              <div key={i}>
                <dt className="an-af-wide">
                  <EngineText text={text} />
                </dt>
              </div>
            );
          })}
        </dl>
      )}
      <div className="an-af-money">
        <b className="an-af-cost">
          <NumText text={money(c.cost.total, lang)} />
        </b>
        <span className={cx('an-af-delta', saving ? 'an-ok' : extra ? 'an-bad' : 'an-mute')}>
          {saving || extra ? (
            <>
              {saving ? <TrendingDown size={14} strokeWidth={2} aria-hidden="true" /> : <TrendingUp size={14} strokeWidth={2} aria-hidden="true" />}
              <span>
                {saving ? s.afSaving : s.afExtra} <NumText text={`${money(Math.abs(c.delta), lang)} (${signedPct(c.deltaPct)})`} />
              </span>
            </>
          ) : (
            s.afSame
          )}
        </span>
      </div>
      <div className="an-af-util" role="group" aria-label={s.afMaxUtil}>
        <span className="an-af-util-l">{s.afMaxUtil}</span>
        <span className="an-af-util-row" data-base="">
          <span className="an-af-util-k">{s.afUtilNow}</span>
          <Meter ratio={baseUtil} label={`${s.afMaxUtil} · ${s.afUtilNow}`} className="an-meter-base" />
          <span className="num">{ratioPct(baseUtil)}</span>
        </span>
        <span className="an-af-util-row">
          <span className="an-af-util-k">{s.afUtilOption}</span>
          <Meter ratio={util} label={`${s.afMaxUtil} · ${title}`} />
          <span className="num">{ratioPct(util)}</span>
        </span>
      </div>
      <div className="an-af-act">
        <Button size="sm" disabled={!c.feasible || unchanged} onClick={onApply}>
          {unchanged ? s.afInUse : s.afApply}
        </Button>
      </div>
    </li>
  );
}
