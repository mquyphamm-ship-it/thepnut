/**
 * The rail of the 4D page (left, 240 px): the page head (back link, title, design meta line, model source), the six
 * chapter rows "Các bước", the element list "Cấu kiện (n)" grouped by engineering role, and the illustrative note
 * with the assumptions behind a disclosure.
 */
import { AlertTriangle, ArrowLeft, Check, Search, X } from 'lucide-react';
import { memo, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type Dispatch } from 'react';
import { useUi } from '../../app/store';
import { displayName } from '../../components/input/model';
import { fmtInt } from '../../core/format';
import { PRESETS } from '../../core/presets';
import { STANDARDS } from '../../core/standards';
import { useStrings } from '../../i18n';
import { Button, Collapsible, cx, NumText, Select } from '../../ui';
import type { BimElement, BimModel } from '../types';
import { chapterBeats, chapterById, chapterInfo, chapterPhase, chapterSpans } from './chapters';
import { CATEGORY_COLOR, filterElements, plainMarkup, ROLE_GROUPS, roleGroups, STM_CATEGORIES, type BuildPhase } from './logic';
import type { BimAction } from './state';
import { S } from './strings';

/** The filter shows for lists longer than this. */
const FILTER_FROM = 12;

export interface RailProps {
  model: BimModel;
  /** Index of the current chapter (chapterIndexAt). */
  current: number;
  phases: Record<string, BuildPhase>;
  selectedId: string | null;
  hoveredId: string | null;
  source: string;
  sourceOptions: { value: string; label: string }[];
  onSource: (source: string) => void;
  onBack: () => void;
  dispatch: Dispatch<BimAction>;
}

export const Rail = memo(function Rail({ model, current, phases, selectedId, hoveredId, source, sourceOptions, onSource, onBack, dispatch }: RailProps) {
  const s = useStrings(S);
  const { lang, tx } = useUi();
  const uid = useId().replace(/:/g, '');
  const r = model.result;
  const inp = r.input;
  const name = displayName(inp, PRESETS, lang);
  const meta = s.meta(STANDARDS[r.materials.standard].short, r.piles.length, inp.pileShape === 'CIRCULAR', fmtInt(inp.D), fmtInt(inp.H));
  const spans = useMemo(() => chapterSpans(model), [model]);
  // a row lands on the chapter's first beat, where it shows itself (chapters.ts chapterBeat)
  const beats = useMemo(() => chapterBeats(model), [model]);

  return (
    <aside className="bim-rail" aria-label={s.rail}>
      <header className="bim-rail-head">
        <Button variant="ghost" size="sm" icon={<ArrowLeft size={14} aria-hidden="true" />} onClick={onBack} className="bim-back">
          {s.back}
        </Button>
        <h1 className="bim-title">{s.pageTitle}</h1>
        {name && (
          <p className="bim-name" title={name}>
            {name}
          </p>
        )}
        <p className="bim-meta">
          <NumText text={meta} />
        </p>
        <div className="bim-src">
          <span className="label" aria-hidden="true">
            {s.source}
          </span>
          <Select<string> value={source} options={sourceOptions} onChange={onSource} ariaLabel={s.source} title={s.sourceTitle} size="sm" className="bim-src-select" />
        </div>
      </header>

      <section className="bim-rail-sec" aria-labelledby={`${uid}-steps`}>
        <h2 className="label bim-rail-label" id={`${uid}-steps`}>
          {s.steps}
        </h2>
        <ol className="bim-steps">
          {spans.map((sp, i) => {
            const ch = chapterById(sp.id);
            const phase = chapterPhase(i, current);
            const label = tx(ch.label);
            return (
              <li key={sp.id}>
                <button
                  type="button"
                  className="bim-step"
                  data-phase={phase}
                  data-load={sp.id === 'load' ? '' : undefined}
                  aria-current={phase === 'current' ? 'step' : undefined}
                  title={s.chapterTitle(label, s.dayRange(sp.start, sp.end))}
                  onClick={() => dispatch({ type: 'seek', t: beats[i] ?? sp.start })}
                  // the chapter's lead element lights up in 3D, unless nothing of it can be seen at the current day
                  onPointerEnter={() => dispatch({ type: 'previewChapter', id: sp.id })}
                  onPointerLeave={() => dispatch({ type: 'previewChapter', id: null })}
                >
                  <span className="bim-step-dot" aria-hidden="true">
                    {phase === 'done' && <Check size={10} strokeWidth={3} />}
                  </span>
                  <span className="bim-step-txt">
                    <span className="bim-step-name">
                      {label}
                      <span className="sr-only">{`, ${s.chapterPhase[phase]}`}</span>
                    </span>
                    <span className="bim-step-fig">
                      <NumText text={tx(chapterInfo(model.result, sp.id).line)} />
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      <ElementList model={model} phases={phases} selectedId={selectedId} hoveredId={hoveredId} dispatch={dispatch} />

      <footer className="bim-rail-foot">
        <p className="bim-foot-note">{s.footNote}</p>
        {model.assumptions.length > 0 && (
          <Collapsible title={s.showAssumptions} defaultOpen={false} className="bim-assume" bodyClassName="bim-assume-bd">
            <ul>
              {model.assumptions.map((a, i) => (
                <li key={i}>
                  <NumText text={tx(a)} />
                </li>
              ))}
            </ul>
          </Collapsible>
        )}
      </footer>
    </aside>
  );
});

// ─────────────────────────────────────────────────────────────────────────────

const STATUS_ICON = { warn: AlertTriangle, fail: X } as const;

interface ElementListProps {
  model: BimModel;
  phases: Record<string, BuildPhase>;
  selectedId: string | null;
  hoveredId: string | null;
  dispatch: Dispatch<BimAction>;
}

function ElementList({ model, phases, selectedId, hoveredId, dispatch }: ElementListProps) {
  const s = useStrings(S);
  const { tx } = useUi();
  const uid = useId().replace(/:/g, '');
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const groups = useMemo(() => roleGroups(model), [model]);
  const count = ROLE_GROUPS.reduce((n, g) => n + groups[g].length, 0);
  const filtering = query.trim().length > 0;

  // A selection made in the viewport scrolls its row into view (when the list is open).
  useEffect(() => {
    if (!selectedId) return;
    const row = listRef.current?.querySelector<HTMLElement>(`[data-el-id="${CSS.escape(selectedId)}"]`);
    if (row && row.offsetParent) row.scrollIntoView?.({ block: 'nearest' });
  }, [selectedId]);

  const rowNote = (el: BimElement): string => {
    const phase = phases[el.id] ?? 'built';
    return STM_CATEGORIES.has(el.category) ? s.stmPhase[phase] : s.phaseShort[phase];
  };

  return (
    <Collapsible title={<NumText text={s.elements(count)} />} defaultOpen={false} className="bim-els-coll" bodyClassName="bim-els-bd">
      <div ref={listRef}>
        {count > FILTER_FROM && (
          <div className="bim-filter">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              value={query}
              placeholder={s.filterPh}
              aria-label={s.filterLabel}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && query) {
                  e.stopPropagation();
                  setQuery('');
                }
              }}
            />
            {query && (
              <button type="button" className="bim-filter-x" aria-label={s.clearFilter} title={s.clearFilter} onClick={() => setQuery('')}>
                <X size={12} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
        {ROLE_GROUPS.map((g) => {
          const els = filterElements(groups[g], query);
          if (!els.length) return null;
          const hd = `${uid}-${g}`;
          return (
            <section key={g} className="bim-elg" aria-labelledby={hd}>
              <h3 className="bim-elg-hd" id={hd}>
                {s.groups[g]}
                <span className="bim-elg-n">{filtering ? `${els.length}/${groups[g].length}` : els.length}</span>
              </h3>
              <ul>
                {els.map((el) => {
                  const note = rowNote(el);
                  const Bad = el.status === 'warn' || el.status === 'fail' ? STATUS_ICON[el.status] : null;
                  const name = tx(el.name);
                  return (
                    <li key={el.id}>
                      {/* line 1: dot, mark, the name (short under its group head: "Hàng 1 · phương X"); line 2: the phase */}
                      <button
                        type="button"
                        className={cx('bim-el', el.id === hoveredId && 'is-hover')}
                        data-el-id={el.id}
                        data-phase={phases[el.id] ?? 'built'}
                        data-note={note ? '' : undefined}
                        aria-current={el.id === selectedId ? 'true' : undefined}
                        title={`${name}\n${plainMarkup(tx(el.tag))}`}
                        onClick={() => dispatch({ type: 'select', id: el.id, focus: true })}
                        onPointerEnter={() => dispatch({ type: 'hover', id: el.id })}
                        onPointerLeave={() => dispatch({ type: 'hover', id: null })}
                        onFocus={() => dispatch({ type: 'hover', id: el.id })}
                        onBlur={() => dispatch({ type: 'hover', id: null })}
                      >
                        <i className="bim-el-dot" style={{ '--c': CATEGORY_COLOR[el.category] } as CSSProperties} aria-hidden="true" />
                        <span className="bim-el-mark">{el.mark}</span>
                        <span className="bim-el-name">{tx(el.listName ?? el.name)}</span>
                        {Bad && <Bad size={12} className="bim-el-st" data-status={el.status} aria-label={s.statusWord[el.status as 'warn' | 'fail']} />}
                        {note && <span className="bim-el-note">{note}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        {filtering && ROLE_GROUPS.every((g) => filterElements(groups[g], query).length === 0) && <p className="bim-empty">{s.noMatch}</p>}
      </div>
    </Collapsible>
  );
}
