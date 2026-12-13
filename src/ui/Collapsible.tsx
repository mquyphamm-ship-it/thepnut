import { ChevronRight } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { cx } from './cx';

export interface CollapsibleProps {
  title: ReactNode;
  defaultOpen?: boolean;
  /** Controlled mode (optional). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Small element at the right of the header (a count, a status pill). Not part of the toggle button. */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}

/**
 * Disclosure section (header button + region): a 600 14 px ink row with a chevron, groups divided by --rule-2
 * hairlines. The head is a list row: it tints (--sheet-2, 8 px past the text) on hover and presses at .985, it never
 * lifts. Closed content stays mounted (hidden), so inputs keep their state; nothing animates height.
 */
export function Collapsible({ title, defaultOpen = true, open, onOpenChange, actions, children, className, bodyClassName, id }: CollapsibleProps) {
  const autoId = useId();
  const base = id ?? `c${autoId.replace(/:/g, '')}`;
  const [inner, setInner] = useState(defaultOpen);
  const isOpen = open ?? inner;
  const toggle = () => {
    const next = !isOpen;
    if (open === undefined) setInner(next);
    onOpenChange?.(next);
  };
  return (
    <section className={cx('ui-coll', className)}>
      <div className="ui-coll-hd">
        <button type="button" id={`${base}-btn`} className="ui-coll-btn" aria-expanded={isOpen} aria-controls={`${base}-body`} onClick={toggle}>
          <ChevronRight size={14} className="ui-coll-chev" aria-hidden="true" />
          <span className="min-w-0 flex-1">{title}</span>
        </button>
        {actions != null && <div className="flex flex-none items-center gap-2">{actions}</div>}
      </div>
      <div id={`${base}-body`} role="region" aria-labelledby={`${base}-btn`} hidden={!isOpen} className={cx('ui-coll-bd', bodyClassName)}>
        {children}
      </div>
    </section>
  );
}
