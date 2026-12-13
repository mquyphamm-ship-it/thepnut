import { AlertTriangle } from 'lucide-react';
import { lazy, Suspense } from 'react';
import type { DesignResult } from '../../core/types';
import { useStrings } from '../../i18n';
import { Button, Legend, Skeleton, TabPanel, Tabs, type LegendItem } from '../../ui';
import { ElevationView, PlanView, SectionAAView, SectionBBView } from '../drawings';
import { DRAWING_TABS, type DrawingTab } from './model';
import { PreviewTag } from './PreviewTag';
import { S } from './strings';
import { ViewBoundary } from './ViewBoundary';

// three.js + R3F are heavy: load the 3D scene only when its tab is opened.
const PileCapScene3D = lazy(() => import('../viewer3d/PileCapScene3D').then((m) => ({ default: m.PileCapScene3D })));

export interface DrawingCardProps {
  result: DesignResult;
  ghost: DesignResult | null;
  highlightPileId: string | null;
  onPileClick: (id: string) => void;
  tab: DrawingTab;
  onTabChange: (tab: DrawingTab) => void;
  previewing: boolean;
}

const ID_BASE = 'an-dw';

/**
 * Drawing card: Mặt bằng · Mặt đứng · Mặt cắt A–A · Mặt cắt B–B · Mô hình 3D (keys 1–5, written in each tab's
 * tooltip). Each 2D view brings its own toolbar with its caption; the card adds the drawing legend under the 2D views
 * and, while an Auto-fix option is previewed, a floating tag at the stage's top-left.
 */
export function DrawingCard({ result, ghost, highlightPileId, onPileClick, tab, onTabChange, previewing }: DrawingCardProps) {
  const s = useStrings(S);
  const props = { result, ghost, highlightPileId, onPileClick };
  const tabs = DRAWING_TABS.map((v, i) => ({ value: v, label: s.tabs[v], title: s.tabTitle(s.tabs[v], i + 1) }));

  let view;
  switch (tab) {
    case 'plan':
      view = <PlanView {...props} />;
      break;
    case 'elev':
      view = <ElevationView {...props} />;
      break;
    case 'secA':
      view = <SectionAAView {...props} />;
      break;
    case 'secB':
      view = <SectionBBView {...props} />;
      break;
    default:
      view = (
        <Suspense fallback={<Skeleton3D text={s.loading3d} />}>
          <PileCapScene3D {...props} />
        </Suspense>
      );
  }

  return (
    <section className="ui-card an-draw" aria-label={s.drawings}>
      <Tabs value={tab} tabs={tabs} onChange={onTabChange} ariaLabel={s.drawings} idBase={ID_BASE} />
      <TabPanel idBase={ID_BASE} value={tab} className="an-draw-panel" data-preview={previewing ? '' : undefined}>
        {/* the 3D view labels a previewed option in its own corner card */}
        {previewing && tab !== '3d' && <PreviewTag floating />}
        <ViewBoundary
          key={tab}
          resetKey={result}
          fallback={(retry) => (
            <div className="ui-empty an-draw-empty" role="alert">
              <AlertTriangle size={20} strokeWidth={2} aria-hidden="true" />
              <p className="ui-empty-t">{tab === '3d' ? s.viewFailed3d : s.viewFailed}</p>
              {tab === '3d' && <p>{s.viewFailed3dSub}</p>}
              <Button size="sm" onClick={retry}>
                {s.retry}
              </Button>
            </div>
          )}
        >
          {view}
        </ViewBoundary>
      </TabPanel>
      {tab !== '3d' && <DrawingLegend />}
    </section>
  );
}

/** Stands for the 3D view while three.js loads: the toolbar strip and the canvas, at the view's height. */
function Skeleton3D({ text }: { text: string }) {
  return (
    <div className="an-skel3d" role="status">
      <span className="sr-only">{text}</span>
      <Skeleton h={28} w="min(420px, 60%)" />
      <Skeleton className="an-skel3d-view" radius="md" />
    </div>
  );
}

function DrawingLegend() {
  const s = useStrings(S);
  const items: LegendItem[] = [
    { color: 'var(--s-bot)', label: s.legend.bottom },
    { color: 'var(--s-L)', label: s.legend.burstL },
    { color: 'var(--s-B)', label: s.legend.burstB },
    { color: 'var(--strut)', kind: 'dash', label: s.legend.strut },
    { color: 'var(--tie)', label: s.legend.tie },
    { color: 'var(--zone-edge)', kind: 'box', label: s.legend.zone },
  ];
  return <Legend className="an-legend" items={items} ariaLabel={s.legendLabel} />;
}
