/**
 * Step 1 — "Nhập số liệu" (route #/nhap-lieu, spec §2, §3, §14; layout of the user request 26/12/2026).
 *
 *   Số liệu đầu vào
 *   Kết quả tính lại ngay khi sửa. … Đơn vị: mm, kN, kN·m, MPa.
 *   1 Tiêu chuẩn & vật liệu   2 Cọc   3 Đài & cột   …            (sticky tabs: one group shown at a time)
 *   ┌ form: the group of the tab ──────────┐  ┌ quick result + Phân tích ┐  sticky column when it fits the
 *   │                                      │  │ input check               │  viewport; else the quick result
 *   │                                      │  │ design preset (one row)   │  stays pinned and the rest scrolls
 *   └──────────────────────────────────────┘  └───────────────────────────┘
 *   ┌ live plan (≈ 1/3) ──┐ ┌ 3D foundation model: cap, column, piles (≈ 2/3) ─────────────┐  band across the page
 *   └─────────────────────┘ └──────────────────────────────────────────────────────────────┘
 * Below 1100 px: one column — tabs, form, input check, quick result with "Phân tích →", presets, plan, 3D model.
 * Every edit goes straight into the design; the result is recomputed live. Ctrl+Enter is global (App).
 */
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { AnalyseBar } from '../components/input/AnalyseBar';
import { PANEL_DOM_ID, tabDomId, useActiveSection } from '../components/input/activeSection';
import { InputToc } from '../components/input/InputToc';
import { PlanPreview } from '../components/input/PlanPreview';
import { PresetPicker } from '../components/input/PresetPicker';
import { SectionBurst } from '../components/input/SectionBurst';
import { SectionCap } from '../components/input/SectionCap';
import { SectionLoads } from '../components/input/SectionLoads';
import { SectionMaterials } from '../components/input/SectionMaterials';
import { SectionNodes } from '../components/input/SectionNodes';
import { SectionPiles } from '../components/input/SectionPiles';
import { STRINGS } from '../components/input/strings';
import { ValidationPanel } from '../components/input/ValidationPanel';
import '../components/input/input.css';
import { useStrings } from '../i18n';

/** three.js stays out of the input chunk: the 3D foundation model loads on its own. */
const FoundationModel3D = lazy(() => import('../components/input/FoundationModel3D'));

/** The staggered reveal of the group cards plays on the first paint of the session only, not on every return. */
let revealed = false;

/** Keeps --ip-top equal to the height of the app's sticky top bar (it wraps on narrow screens). */
function useTopBarOffset(ref: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current;
    const bar = document.querySelector<HTMLElement>('.app-top');
    if (!el || !bar) return;
    const set = () => el.style.setProperty('--ip-top', `${Math.round(bar.getBoundingClientRect().height)}px`);
    set();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(set);
    ro.observe(bar);
    return () => ro.disconnect();
  }, [ref]);
}

/** Smallest plan drawing (px) worth keeping the right column sticky for. */
const PLAN_MIN = 152;
/** Largest plan drawing (px) in the right column. */
const PLAN_MAX = 360;
/** Plan drawing height (px) when the column scrolls with the page. */
const PLAN_FLOW = 320;
/** Gap between the top bar and the sticky column (px). */
const GAP = 16;

/**
 * The right column stays in view (sticky) only when all of it fits between the top bar and the bottom of the page
 * area, so nothing ever slides under the top bar and the presets row is never cut. The plan drawing gives up height
 * first (down to PLAN_MIN). When even that is not enough (laptop screens) the column runs with the page and only the
 * quick result with "Phân tích" stays pinned (input.css), so the live result is always in view.
 * Writes --pv-max (plan height), --ip-go-h (height of the quick result) and data-fit="sticky" | "flow" on the column.
 */
function useAsideFit(gridRef: RefObject<HTMLDivElement | null>, asideRef: RefObject<HTMLElement | null>, pageRef: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const grid = gridRef.current;
    const aside = asideRef.current;
    const page = pageRef.current;
    if (!grid || !aside || !page) return;
    const wide = typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 1100px)') : null;
    const frame = { id: 0, live: true };
    const fit = () => {
      frame.id = 0;
      if (!wide?.matches) {
        aside.removeAttribute('data-fit');
        aside.style.removeProperty('--pv-max');
        aside.style.removeProperty('--ip-go-h');
        return;
      }
      const top = parseFloat(getComputedStyle(page).getPropertyValue('--ip-top')) || 56;
      const doc = document.documentElement;
      // space under the grid at the end of the page (page padding, footer)
      const below = Math.max(0, doc.scrollHeight - (grid.getBoundingClientRect().bottom + window.scrollY));
      const room = window.innerHeight - top - GAP - Math.min(below, window.innerHeight / 3);
      const plan = aside.querySelector<SVGElement>('.ip-plan .pv');
      const planH = plan ? plan.getBoundingClientRect().height : 0;
      const rest = aside.getBoundingClientRect().height - planH;
      const planRoom = room - rest;
      const sticky = plan ? planRoom >= PLAN_MIN : rest <= room;
      const next = `${Math.round(sticky ? Math.min(PLAN_MAX, planRoom) : PLAN_FLOW)}px`;
      if (aside.style.getPropertyValue('--pv-max') !== next) aside.style.setProperty('--pv-max', next);
      const mode = sticky ? 'sticky' : 'flow';
      if (aside.getAttribute('data-fit') !== mode) aside.setAttribute('data-fit', mode);
      const go = aside.querySelector<HTMLElement>('.ip-go');
      const goH = `${Math.round(go ? go.getBoundingClientRect().height : 0)}px`;
      if (aside.style.getPropertyValue('--ip-go-h') !== goH) aside.style.setProperty('--ip-go-h', goH);
    };
    const schedule = () => {
      if (frame.live && !frame.id) frame.id = requestAnimationFrame(fit);
    };
    fit();
    window.addEventListener('resize', schedule);
    // late layout changes outside the observed boxes (fonts, the footer) are caught on the next scroll
    window.addEventListener('scroll', schedule, { passive: true });
    wide?.addEventListener('change', schedule);
    // the column, the grid, and the page around it (the footer under the grid sets the room at the end of the page)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    if (ro) {
      ro.observe(grid);
      ro.observe(document.body);
      for (const child of Array.from(aside.children)) ro.observe(child);
    }
    document.fonts?.ready.then(schedule, () => {});
    return () => {
      frame.live = false;
      if (frame.id) cancelAnimationFrame(frame.id);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule);
      wide?.removeEventListener('change', schedule);
      ro?.disconnect();
    };
  }, [gridRef, asideRef, pageRef]);
}

export default function InputPage() {
  const s = useStrings(STRINGS);
  const [hover, setHover] = useState<string | null>(null);
  const [reveal] = useState(() => !revealed);
  const ref = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  useTopBarOffset(ref);
  useAsideFit(gridRef, asideRef, ref);
  useEffect(() => {
    revealed = true;
  }, []);
  const at = (i: number) => (reveal ? i : null);
  const tab = useActiveSection();

  return (
    <div ref={ref} className="ip-page">
      <header className="ip-head">
        <h2 className="h-page ip-title">{s.pageTitle}</h2>
        <p className="ip-sub">{s.pageSub}</p>
      </header>

      <div ref={gridRef} className="ip-grid">
        <div className="ip-form">
          <InputToc />
          {/* one group at a time (tabs, 26/12/2026); the key replays the short fade when the tab changes */}
          <div key={tab} id={PANEL_DOM_ID} role="tabpanel" aria-labelledby={tabDomId(tab)} className="ip-sections ip-panel @container">
            {tab === 'materials' && <SectionMaterials no={1} revealIndex={at(0)} />}
            {tab === 'piles' && <SectionPiles no={2} revealIndex={at(0)} hover={hover} onHover={setHover} />}
            {tab === 'cap' && <SectionCap no={3} revealIndex={at(0)} />}
            {tab === 'loads' && <SectionLoads no={4} revealIndex={at(0)} />}
            {tab === 'nodes' && <SectionNodes no={5} revealIndex={at(0)} />}
            {tab === 'burst' && <SectionBurst no={6} revealIndex={at(0)} />}
          </div>
        </div>

        <aside ref={asideRef} className="ip-aside" aria-label={s.asideLabel}>
          <AnalyseBar />
          <ValidationPanel />
          <PresetPicker />
        </aside>
      </div>

      <section className="ip-band" aria-label={s.bandLabel}>
        <PlanPreview hover={hover} onHover={setHover} />
        <Suspense
          fallback={
            <div className="ui-card ip-m3d ip-m3d-loading" role="status">
              {s.model3dLoading}
            </div>
          }
        >
          <FoundationModel3D hover={hover} onHover={setHover} />
        </Suspense>
      </section>
    </div>
  );
}
