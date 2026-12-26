/**
 * Tabs of the form (user request 26/12/2026): groups 1–6 as text tabs, one group shown at a time so each has room,
 * with the number of fields to fix when there are any. A click (or ← → Home End on the strip) opens the group; the
 * current tab carries a sliding accent underline. On a narrow strip the tabs scroll sideways, the hidden side fades
 * out, and the current tab is kept in view.
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useDesign } from '../../app/store';
import { useStrings } from '../../i18n';
import { cx, prefersReducedMotion, useIndicator } from '../../ui';
import { PANEL_DOM_ID, setActiveSection, tabDomId, useActiveSection } from './activeSection';
import { inputIssues, SECTION_IDS, type SectionId } from './model';
import { STRINGS } from './strings';
import { edgeFade, revealScroll, type EdgeFade } from './toc';

export function InputToc() {
  const { result } = useDesign();
  const s = useStrings(STRINGS);
  const issues = inputIssues(result);
  const navRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const active = useActiveSection();
  const ind = useIndicator(listRef, '[aria-selected="true"]', active);
  const [fade, setFade] = useState<EdgeFade>(undefined);

  // fade mask on the side(s) that hide tabs
  useLayoutEffect(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    const update = () => setFade(edgeFade(sc.scrollLeft, sc.scrollWidth, sc.clientWidth));
    update();
    sc.addEventListener('scroll', update, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(sc);
    if (listRef.current) ro?.observe(listRef.current);
    return () => {
      sc.removeEventListener('scroll', update);
      ro?.disconnect();
    };
  }, []);

  // keep the current tab in view when the strip scrolls sideways
  useEffect(() => {
    const sc = scrollRef.current;
    const tab = sc?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!sc || !tab || sc.scrollWidth <= sc.clientWidth) return;
    const left = revealScroll(tab.offsetLeft, tab.offsetLeft + tab.offsetWidth, sc.scrollLeft, sc.clientWidth);
    if (left !== null) sc.scrollTo({ left, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [active]);

  const open = (id: SectionId) => {
    setActiveSection(id);
    document.getElementById(tabDomId(id))?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const i = SECTION_IDS.indexOf(active);
    const n = SECTION_IDS.length;
    const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    open(SECTION_IDS[to]);
  };

  return (
    <nav ref={navRef} className="ip-toc" aria-label={s.toc}>
      <div ref={scrollRef} className="ip-toc-scroll" data-fade={fade}>
        <ol ref={listRef} className="ip-toc-list" role="tablist" aria-label={s.toc} onKeyDown={onKeyDown}>
          {SECTION_IDS.map((id, i) => {
            const n = issues.bySection[id];
            const title = s.section[id];
            return (
              <li key={id} role="presentation">
                <button
                  type="button"
                  role="tab"
                  id={tabDomId(id)}
                  className={cx('ip-toc-btn', n > 0 && 'has-err')}
                  aria-selected={active === id}
                  aria-controls={PANEL_DOM_ID}
                  tabIndex={active === id ? 0 : -1}
                  aria-label={s.sectionStatus(`${i + 1}. ${title}`, n > 0 ? s.errorCount(n) : s.sectionOk)}
                  onClick={() => setActiveSection(id)}
                >
                  <span className="ip-toc-no" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span className="ip-toc-t">{title}</span>
                  {n > 0 && (
                    <span className="ip-toc-err" aria-hidden="true">
                      {n}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
        <span className="ui-tab-ind" data-instant={ind.instant ? '' : undefined} style={ind.style} aria-hidden="true" />
      </div>
    </nav>
  );
}
