/**
 * 2D drawings of the analysis page (spec §12): Mặt bằng · Mặt đứng · Mặt cắt A–A · Mặt cắt B–B.
 * Every view takes DrawingViewProps (result, ghost?, highlightPileId?, onPileClick?).
 */
export { PlanView } from './PlanView';
export { ElevationView } from './ElevationView';
export { SectionAAView } from './SectionAAView';
export { SectionBBView } from './SectionBBView';
export type { DrawingViewProps } from './types';
export { setCuts, useCuts, type CutState } from './cuts';
export { setPlanLayer, usePlanLayers, type PlanLayers } from './viewState';
