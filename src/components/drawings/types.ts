import type { DesignResult } from '../../core/types';

/** Props shared by the four drawings (DrawingCard passes all of them, PrintDrawings only `result`). */
export interface DrawingViewProps {
  result: DesignResult;
  /** Auto-fix candidate drawn as a dashed overlay. */
  ghost?: DesignResult | null;
  /** Pile marked on every drawing (and its strut). */
  highlightPileId?: string | null;
  /** Makes the piles clickable. */
  onPileClick?: (id: string) => void;
}
