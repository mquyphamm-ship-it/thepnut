/**
 * DOM side of the input page: open the tab of a field or a group, bring it into view and focus it.
 * (The ids come from model.ts: fieldDomId, sectionDomId; the groups are tabs, activeSection.ts.)
 */
import { prefersReducedMotion } from '../../ui';
import { getActiveSection, setActiveSection } from './activeSection';
import { FIELD_SECTION, fieldDomId, sectionDomId, type FieldKey, type SectionId } from './model';

const CONTROL = 'input, select, textarea, button';
/** Inside a composite control: the invalid part first, then the selected option, then the first control. */
const INNER = ['[aria-invalid="true"]', '[role="radio"][aria-checked="true"]', '[role="radio"][tabindex="0"]', CONTROL];

const behaviour = (): ScrollBehavior => (prefersReducedMotion() ? 'auto' : 'smooth');

function focusTarget(el: HTMLElement): HTMLElement {
  if (el.matches(CONTROL)) return el;
  for (const sel of INNER) {
    const hit = el.querySelector<HTMLElement>(sel);
    if (hit && !hit.hasAttribute('disabled')) return hit;
  }
  return el;
}

/** Runs `fn` once the tab of `id` is shown: at once when it already is, else after React has rendered it. */
function inTab(id: SectionId, fn: () => void): void {
  if (getActiveSection() === id && document.getElementById(sectionDomId(id))) {
    fn();
    return;
  }
  setActiveSection(id);
  requestAnimationFrame(() => requestAnimationFrame(fn));
}

/** Opens the tab of a field, scrolls to the field and focuses its control (its group when the row is not shown). */
export function focusField(k: FieldKey): void {
  if (typeof document === 'undefined') return;
  const sec = FIELD_SECTION[k];
  inTab(sec, () => {
    const el = document.getElementById(fieldDomId(k));
    if (!el) {
      scrollToSection(sec);
      return;
    }
    el.scrollIntoView({ behavior: behaviour(), block: 'center' });
    focusTarget(el).focus({ preventScroll: true });
  });
}

/** Opens the tab of a group, brings its card under the sticky bars when it is out of view and focuses it. */
export function scrollToSection(id: SectionId): void {
  if (typeof document === 'undefined') return;
  inTab(id, () => {
    const el = document.getElementById(sectionDomId(id));
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
    if (top < margin - 4 || top > window.innerHeight * 0.6) el.scrollIntoView({ behavior: behaviour(), block: 'start' });
    el.focus({ preventScroll: true });
  });
}
