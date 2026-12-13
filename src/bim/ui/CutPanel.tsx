/**
 * "Cắt đài" (S): a small panel under the toolbar, right. The cut is A–A or B–B at the analysis page's quick positions
 * (cap middle, edge bar, outside the column; pile axes, strut middle, column axis), and links to the same section on
 * the analysis page at the same position. Non-modal: the hotkeys keep working while it is open.
 */
import { ArrowRight, X } from 'lucide-react';
import type { Dispatch } from 'react';
import { setCuts } from '../../components/drawings/cuts';
import { cycleNext, quickX, quickY } from '../../components/drawings/geom';
import { fmtInt } from '../../core/format';
import { useStrings } from '../../i18n';
import { Button, IconButton, NumText, Segmented } from '../../ui';
import type { BimModel } from '../types';
import type { AnalysisTab } from './chapters';
import { minusSign } from './propText';
import type { BimAction, Cut, CutKind } from './state';
import { S } from './strings';

export interface CutPanelProps {
  model: BimModel;
  cut: Cut;
  /** Engine pile id of the selected element (strut middle of that pile), if any. */
  pileId?: string | null;
  /**
   * Folded to its controls (the cut kind and the quick positions) while the selection card shares the column: the
   * position line and the section link step aside, so the card keeps room for its body.
   */
  compact?: boolean;
  dispatch: Dispatch<BimAction>;
  onOpenTab: (tab: AnalysisTab) => void;
}

const same = (a: number, b: number) => Math.abs(a - b) < 0.5;

export function CutPanel({ model, cut, pileId, compact = false, dispatch, onOpenTab }: CutPanelProps) {
  const s = useStrings(S);
  const r = model.result;
  const set = (kind: CutKind, pos?: number) => dispatch({ type: 'cut', kind, pos });

  const quick: { key: string; label: string; pressed: boolean; title?: string; onClick: () => void }[] = [];
  if (cut.kind === 'A') {
    const q = quickY(r);
    for (const k of ['mid', 'edge', 'out'] as const) quick.push({ key: k, label: s.cutQuickA[k], pressed: same(cut.pos, q[k]), onClick: () => set('A', q[k]) });
  } else if (cut.kind === 'B') {
    const q = quickX(r, pileId);
    const onPile = q.piles.some((x) => same(x, cut.pos));
    quick.push({ key: 'piles', label: s.cutQuickB.piles, pressed: onPile, title: q.piles.length > 1 ? s.cutPilesTitle : undefined, onClick: () => set('B', cycleNext(q.piles, cut.pos)) });
    quick.push({ key: 'strut', label: s.cutQuickB.strut, pressed: !onPile && same(cut.pos, q.strut), onClick: () => set('B', q.strut) });
    quick.push({ key: 'col', label: s.cutQuickB.col, pressed: !onPile && same(cut.pos, q.col), onClick: () => set('B', q.col) });
  }

  const openSection = () => {
    if (cut.kind === 'A') {
      setCuts({ y: cut.pos });
      onOpenTab('secA');
    } else if (cut.kind === 'B') {
      setCuts({ x: cut.pos });
      onOpenTab('secB');
    }
  };

  const key = cut.kind === 'A' ? 'A–A' : 'B–B';
  return (
    <section className="bim-cut ui-overlay" data-compact={compact ? '' : undefined} aria-labelledby="bim-cut-title">
      <div className="bim-cut-hd">
        <h2 className="bim-cut-title" id="bim-cut-title">
          {s.cut}
        </h2>
        <IconButton variant="ghost" size="sm" label={s.cutClose} icon={<X size={14} aria-hidden="true" />} onClick={() => dispatch({ type: 'cutPanel', open: false })} className="bim-cut-x" />
      </div>
      <Segmented<CutKind>
        value={cut.kind}
        size="sm"
        full
        ariaLabel={s.cutKindsAria}
        options={(['none', 'A', 'B'] as const).map((k) => ({ value: k, label: s.cutKinds[k] }))}
        onChange={(k) => set(k)}
      />
      {cut.kind === 'none' ? (
        !compact && <p className="bim-cut-note">{s.cutNone}</p>
      ) : (
        <>
          <div className="bim-cut-quick" role="group" aria-label={s.cutQuickAria}>
            {quick.map((q) => (
              <Button key={q.key} variant="ghost" size="sm" aria-pressed={q.pressed} title={q.title} onClick={q.onClick} className="bim-cut-q">
                {q.label}
              </Button>
            ))}
          </div>
          {!compact && (
            <>
              <p className="bim-cut-at">
                <NumText text={s.cutAt(cut.kind === 'A' ? 'y' : 'x', minusSign(fmtInt(cut.pos)))} />
              </p>
              <Button variant="ghost" size="sm" iconRight={<ArrowRight size={14} aria-hidden="true" />} title={s.seeOnTitle} onClick={openSection} className="bim-cut-link">
                {s.cutLink(key)}
              </Button>
            </>
          )}
        </>
      )}
    </section>
  );
}
