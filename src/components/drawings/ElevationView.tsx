/**
 * Mặt đứng (spec §12): projection on the XZ plane with the STM, C-C-C / C-C-T nodes, bottle-shaped struts, bursting
 * zone, bottom bars, bursting X as lines and Y as dots, leaders, dimensions and the θ arc. Shows the B–B cut line.
 */
import { useStrings } from '../../i18n';
import { useCuts } from './cuts';
import { drawElevation } from './elevationSheet';
import { DrawingStage } from './Stage';
import { STR } from './strings';
import type { DrawingViewProps } from './types';

export function ElevationView({ result, ghost, highlightPileId, onPileClick }: DrawingViewProps) {
  const s = useStrings(STR);
  const cuts = useCuts();
  return (
    <DrawingStage
      kind="elev"
      label={s.drawingLabel(s.elevTitle)}
      caption={s.captions.elev}
      empty={s.empty}
      draw={(W, uid) =>
        drawElevation(result, { s, uid, W, cutX: cuts.x, cutY: cuts.y, ghost, highlight: highlightPileId, onPile: onPileClick })
      }
    />
  );
}
