/**
 * Sticky table of contents of the form: groups 1–6 as text tabs, with the number of fields to fix when there are any.
 * A click scrolls the group under the bars and focuses it. The group being read carries a sliding accent underline
 * (scroll spy); at the end of the page the last group is current, and when focus moves into a group ("Sửa 1 lỗi", Tab,
 * a click in a field) that group is current. On a narrow strip the tabs scroll sideways, the hidden side fades out,
 * and the current tab is kept in view.
 */
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useDesign } from '../../app/store';
import { useStrings } from '../../i18n';
import { cx, prefersReducedMotion, useIndicator } from '../../ui';
import { scrollToSection } from './dom';
import { inputIssues, SECTION_IDS, sectionDomId, type SectionId } from './model';
import { STRINGS } from './strings';
import { edgeFade, revealScroll, spySection, type EdgeFade } from './toc';

/** Distance below the strip at which a group counts as "being read" (px). */
const READING_OFFSET = 72;

/** Keys that scroll the page when no control takes them. */
const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' ', 'Spacebar']);
/** Targets that use those keys themselves (caret, steps, radio arrows, button activation). */
const KEY_USERS = 'input, select, textarea, button, a[href], [role="radio"], [role="slider"], [role="spinbutton"], [role="tab"], [contenteditable="true"]';

/** The form group (section card) an element sits in, or null. */
function sectionOf(target: EventTarget | null): SectionId | null {
  const el = target instanceof Element ? target.closest('.ip-sec') : null;
  return el ? (SECTION_IDS.find((id) => sectionDomId(id) === el.id) ?? null) : null;
}

/**
 * The group being read. A click on a tab, or focus moving into a group, pins that group until the user scrolls by hand
 * (wheel, touch, pointer, scroll keys), so a short group near the end is not overruled by its neighbour when the smooth
 * scroll stops, and a field brought to the middle of the window marks its own group.
 */
function useScrollSpy(stripRef: RefObject<HTMLElement | null>) {
  const [active, setActive] = useState<SectionId>('materials');
  const pinned = useRef<SectionId | null>(null);

  useEffect(() => {
    const frame = { id: 0 };
    const measure = () => {
      frame.id = 0;
      if (pinned.current) return;
      const strip = stripRef.current;
      const line = (strip ? strip.getBoundingClientRect().bottom : 0) + READING_OFFSET;
      const tops = SECTION_IDS.map((id) => document.getElementById(sectionDomId(id))?.getBoundingClientRect().top ?? Infinity);
      const doc = document.documentElement;
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= doc.scrollHeight - 4;
      const i = spySection(tops, line, atEnd);
      if (i >= 0) setActive(SECTION_IDS[i]);
    };
    const schedule = () => {
      if (!frame.id) frame.id = requestAnimationFrame(measure);
    };
    const unpin = () => {
      if (!pinned.current) return;
      pinned.current = null;
      schedule();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !SCROLL_KEYS.has(e.key)) return;
      if (e.target instanceof Element && e.target.closest(KEY_USERS)) return;
      unpin();
    };
    const onFocus = (e: FocusEvent) => {
      const id = sectionOf(e.target);
      if (!id) return;
      pinned.current = id;
      setActive(id);
    };
    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('wheel', unpin, { passive: true });
    window.addEventListener('touchstart', unpin, { passive: true });
    window.addEventListener('pointerdown', unpin, { passive: true });
    window.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocus);
    return () => {
      if (frame.id) cancelAnimationFrame(frame.id);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('wheel', unpin);
      window.removeEventListener('touchstart', unpin);
      window.removeEventListener('pointerdown', unpin);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', onFocus);
    };
  }, [stripRef]);

  const pin = (id: SectionId) => {
    pinned.current = id;
    setActive(id);
  };
  return { active, pin };
}

export function InputToc() {
  const { result } = useDesign();
  const s = useStrings(STRINGS);
  const issues = inputIssues(result);
  const navRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const { active, pin } = useScrollSpy(navRef);
  const ind = useIndicator(listRef, '[aria-current="location"]', active);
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
    const tab = sc?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!sc || !tab || sc.scrollWidth <= sc.clientWidth) return;
    const left = revealScroll(tab.offsetLeft, tab.offsetLeft + tab.offsetWidth, sc.scrollLeft, sc.clientWidth);
    if (left !== null) sc.scrollTo({ left, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [active]);

  return (
    <nav ref={navRef} className="ip-toc" aria-label={s.toc}>
      <div ref={scrollRef} className="ip-toc-scroll" data-fade={fade}>
        <ol ref={listRef} className="ip-toc-list">
          {SECTION_IDS.map((id, i) => {
            const n = issues.bySection[id];
            const title = s.section[id];
            return (
              <li key={id}>
                <button
                  type="button"
                  className={cx('ip-toc-btn', n > 0 && 'has-err')}
                  aria-current={active === id ? 'location' : undefined}
                  aria-label={s.sectionStatus(`${i + 1}. ${title}`, n > 0 ? s.errorCount(n) : s.sectionOk)}
                  onClick={() => {
                    pin(id);
                    scrollToSection(id);
                  }}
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
