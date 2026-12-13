/**
 * Mặt bằng (spec §12): cap, column, piles, strut projections, C-C-C sub-nodes, bottom bars X / Y, cut lines A–A / B–B
 * at the shared positions and dimensions. The toolbar switches the strut, bottom-bar and bursting layers with swatch
 * toggles that double as their legend (the swatch is the drawing's own mark).
 */
import { useStrings } from '../../i18n';
import { SwatchToggle, type SwatchKind } from '../../ui';
import { useCuts } from './cuts';
import { drawPlan } from './planSheet';
import { DrawingStage } from './Stage';
import { STR } from './strings';
import type { DrawingViewProps } from './types';
import { setPlanLayer, usePlanLayers, type PlanLayers } from './viewState';

const LAYER_KEYS: (keyof PlanLayers)[] = ['strut', 'bottom', 'burst'];

/** Legend mark of each layer: struts dashed blue, bottom bars red, bursting bars (shown by the L colour). */
const SWATCH: Record<keyof PlanLayers, { color: string; kind: SwatchKind }> = {
  strut: { color: 'var(--strut)', kind: 'dash' },
  bottom: { color: 'var(--s-bot)', kind: 'line' },
  burst: { color: 'var(--s-L)', kind: 'line' },
};

export function PlanView({ result, ghost, highlightPileId, onPileClick }: DrawingViewProps) {
  const s = useStrings(STR);
  const layers = usePlanLayers();
  const cuts = useCuts();
  const names: Record<keyof PlanLayers, string> = { strut: s.layerStrut, bottom: s.layerBottom, burst: s.layerBurst };
  const tools = (
    <div className="dw-qk" role="group" aria-label={s.layerGroup}>
      {LAYER_KEYS.map((key) => (
        <SwatchToggle key={key} label={names[key]} color={SWATCH[key].color} kind={SWATCH[key].kind} pressed={layers[key]} onClick={() => setPlanLayer(key, !layers[key])} />
      ))}
    </div>
  );
  return (
    <DrawingStage
      kind="plan"
      label={s.drawingLabel(s.planTitle)}
      caption={s.captions.plan}
      tools={tools}
      empty={s.emptyPlan}
      draw={(W, uid) =>
        drawPlan(result, {
          s,
          uid,
          W,
          layers,
          cutX: cuts.x,
          cutY: cuts.y,
          ghost,
          highlight: highlightPileId,
          onPile: onPileClick,
        })
      }
    />
  );
}
