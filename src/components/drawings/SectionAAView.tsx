/**
 * Mặt cắt A–A (spec §12): cut along L at y. Slider for y and the quick positions Giữa đài / Thanh biên / Ngoài cột
 * (and Hàng cọc, cycling through the pile rows, when the piles stand in more than one row).
 */
import { useStrings } from '../../i18n';
import { setCuts, useCuts } from './cuts';
import { cycleNext, quickY, sectionDrawable } from './geom';
import { drawSection, sectionCut } from './sectionSheet';
import { CutTools, DrawingStage, type QuickButton } from './Stage';
import { STR } from './strings';
import type { DrawingViewProps } from './types';

export function SectionAAView({ result, ghost, highlightPileId, onPileClick }: DrawingViewProps) {
  const s = useStrings(STR);
  const cuts = useCuts();
  let tools = null;
  if (sectionDrawable(result)) {
    const y = sectionCut(result, 'A', { cutX: cuts.x, cutY: cuts.y });
    const q = quickY(result);
    const near = (v: number) => Math.abs(y - v) < 0.5;
    const quick: QuickButton[] = [
      { key: 'mid', label: s.quickMid, active: near(q.mid), onClick: () => setCuts({ y: null }) },
      { key: 'edge', label: s.quickEdge, active: near(q.edge), onClick: () => setCuts({ y: q.edge }) },
      { key: 'out', label: s.quickOut, active: near(q.out), onClick: () => setCuts({ y: q.out }) },
    ];
    if (q.rows.length > 1) {
      quick.push({ key: 'row', label: s.quickRow, active: q.rows.some(near), cycle: true, title: s.quickNextRow, onClick: () => setCuts({ y: cycleNext(q.rows, y) }) });
    }
    const [lo, hi] = result.geometry.capY;
    tools = (
      <CutTools axis="y" value={y} min={lo} max={hi} onChange={(v) => setCuts({ y: v })} label={s.cutY} quick={quick} quickLabel={s.quickGroup} />
    );
  }
  return (
    <DrawingStage
      kind="secA"
      label={s.drawingLabel(s.secATitle)}
      caption={s.captions.secA}
      tools={tools}
      empty={s.empty}
      draw={(W, uid) =>
        drawSection(result, 'A', { s, uid, W, cutX: cuts.x, cutY: cuts.y, ghost, highlight: highlightPileId, onPile: onPileClick })
      }
    />
  );
}
