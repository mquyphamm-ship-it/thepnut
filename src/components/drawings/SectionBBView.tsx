/**
 * Mặt cắt B–B (spec §12): cut along B at x. Slider for x and the quick positions Tim cọc (cycling through the pile
 * axes) / Giữa thanh chống (of the marked pile, else the left-most one) / Tim cột.
 */
import { useStrings } from '../../i18n';
import { setCuts, useCuts } from './cuts';
import { cycleNext, quickX, sectionDrawable } from './geom';
import { drawSection, sectionCut } from './sectionSheet';
import { CutTools, DrawingStage, type QuickButton } from './Stage';
import { STR } from './strings';
import type { DrawingViewProps } from './types';

export function SectionBBView({ result, ghost, highlightPileId, onPileClick }: DrawingViewProps) {
  const s = useStrings(STR);
  const cuts = useCuts();
  let tools = null;
  if (sectionDrawable(result)) {
    const x = sectionCut(result, 'B', { cutX: cuts.x, cutY: cuts.y });
    const q = quickX(result, highlightPileId);
    const near = (v: number) => Math.abs(x - v) < 0.5;
    const quick: QuickButton[] = [
      {
        key: 'pile',
        label: s.quickPile,
        active: q.piles.some(near),
        cycle: q.piles.length > 1,
        title: q.piles.length > 1 ? s.quickNextPile : undefined,
        onClick: () => setCuts({ x: cycleNext(q.piles, x) }),
      },
      { key: 'strut', label: s.quickStrut, active: near(q.strut), onClick: () => setCuts({ x: q.strut }) },
      { key: 'col', label: s.quickCol, active: near(q.col), onClick: () => setCuts({ x: q.col }) },
    ];
    const [lo, hi] = result.geometry.capX;
    tools = (
      <CutTools axis="x" value={x} min={lo} max={hi} onChange={(v) => setCuts({ x: v })} label={s.cutX} quick={quick} quickLabel={s.quickGroup} />
    );
  }
  return (
    <DrawingStage
      kind="secB"
      label={s.drawingLabel(s.secBTitle)}
      caption={s.captions.secB}
      tools={tools}
      empty={s.empty}
      draw={(W, uid) =>
        drawSection(result, 'B', { s, uid, W, cutX: cuts.x, cutY: cuts.y, ghost, highlight: highlightPileId, onPile: onPileClick })
      }
    />
  );
}
