import type { DesignResult } from '../../core/types';
import { useStrings } from '../../i18n';
import { ElevationView, PlanView, SectionAAView, SectionBBView } from '../drawings';
import { S } from './strings';
import { ViewBoundary } from './ViewBoundary';

/**
 * Key drawings for the printed note (A4): plan, elevation and both sections. Mounted only while printing, so the
 * screen does not pay for four extra SVGs; their zoom bars and sliders are hidden by the print CSS.
 */
export function PrintDrawings({ result }: { result: DesignResult }) {
  const s = useStrings(S);
  const views = [
    { key: 'plan', title: s.tabs.plan, el: <PlanView result={result} /> },
    { key: 'elev', title: s.tabs.elev, el: <ElevationView result={result} /> },
    { key: 'secA', title: s.tabs.secA, el: <SectionAAView result={result} /> },
    { key: 'secB', title: s.tabs.secB, el: <SectionBBView result={result} /> },
  ];
  return (
    <section className="print-only an-print-dw" aria-label={s.printDrawings}>
      <h2 className="an-rep-title">{s.printDrawings}</h2>
      {views.map((v) => (
        // each drawing carries its own title block, as in the reference tool
        <figure key={v.key} className="an-print-fig print-avoid-break" aria-label={v.title}>
          <ViewBoundary fallback={() => <p className="an-rep-empty">{s.viewFailed}</p>}>{v.el}</ViewBoundary>
        </figure>
      ))}
    </section>
  );
}
