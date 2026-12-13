/**
 * DOM side of the input page: bring a field or a section into view and focus it.
 * (The ids come from model.ts: fieldDomId, sectionDomId.)
 */
import { prefersReducedMotion } from '../../ui';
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

/** Scrolls to a field and focuses its control. Falls back to the field's section when the row is not shown. */
export function focusField(k: FieldKey): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(fieldDomId(k));
  if (!el) {
    scrollToSection(FIELD_SECTION[k]);
    return;
  }
  el.scrollIntoView({ behavior: behaviour(), block: 'center' });
  focusTarget(el).focus({ preventScroll: true });
}

/** Scrolls a section card to the top of the form (its scroll margin clears the sticky bars) and focuses it. */
export function scrollToSection(id: SectionId): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(sectionDomId(id));
  if (!el) return;
  el.scrollIntoView({ behavior: behaviour(), block: 'start' });
  el.focus({ preventScroll: true });
}
