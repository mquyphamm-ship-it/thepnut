import { cloneElement, isValidElement, useCallback, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { cx } from './cx';

export interface TooltipProps {
  content: ReactNode;
  /** One focusable element (a button, a link, an element with tabIndex). */
  children: ReactElement;
  side?: 'top' | 'bottom';
  /** Hover delay before showing, ms (focus shows at once). */
  delay?: number;
  className?: string;
}

const GAP = 6;
const MARGIN = 8;
const SUPPORTS_POPOVER = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;

/**
 * Small label on hover (after a delay) and on keyboard focus; Esc hides it. Rendered as a manual popover in the
 * top layer, so it shows above dialogs and outside clipped containers. The trigger gets aria-describedby.
 * Tip: give a disabled trigger aria-disabled instead of disabled so it can still be hovered and focused.
 */
export function Tooltip({ content, children, side = 'top', delay = 350, className }: TooltipProps) {
  const id = useId();
  const tipId = `tip${id.replace(/:/g, '')}`;
  const wrapRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [open, setOpen] = useState(false);

  const place = useCallback(() => {
    const wrap = wrapRef.current;
    const tip = tipRef.current;
    if (!wrap || !tip) return;
    const anchor = (wrap.firstElementChild as HTMLElement | null) ?? wrap;
    const r = anchor.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    let top = side === 'top' ? r.top - t.height - GAP : r.bottom + GAP;
    if (side === 'top' && top < MARGIN) top = r.bottom + GAP;
    if (side === 'bottom' && top + t.height > vh - MARGIN) top = r.top - t.height - GAP;
    let left = r.left + r.width / 2 - t.width / 2;
    left = Math.max(MARGIN, Math.min(left, vw - t.width - MARGIN));
    tip.style.top = `${Math.round(top)}px`;
    tip.style.left = `${Math.round(left)}px`;
  }, [side]);

  useEffect(() => {
    const tip = tipRef.current;
    if (!tip) return;
    const canPop = SUPPORTS_POPOVER;
    if (open) {
      if (canPop && !tip.matches(':popover-open')) tip.showPopover();
      place();
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setOpen(false);
      };
      const onScroll = () => setOpen(false);
      window.addEventListener('keydown', onKey, true);
      window.addEventListener('scroll', onScroll, true);
      return () => {
        window.removeEventListener('keydown', onKey, true);
        window.removeEventListener('scroll', onScroll, true);
      };
    }
    if (canPop && tip.matches(':popover-open')) tip.hidePopover();
    return undefined;
  }, [open, place]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const show = (now: boolean) => {
    window.clearTimeout(timer.current);
    if (now) setOpen(true);
    else timer.current = window.setTimeout(() => setOpen(true), delay);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setOpen(false);
  };

  const trigger = isValidElement<{ 'aria-describedby'?: string }>(children)
    ? cloneElement(children, { 'aria-describedby': cx(children.props['aria-describedby'], content ? tipId : undefined) || undefined })
    : children;

  if (content == null || content === '') return children;

  return (
    <span
      ref={wrapRef}
      className="contents"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') show(false);
      }}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(e) => {
        if ((e.target as HTMLElement).matches?.(':focus-visible')) show(true);
      }}
      onBlur={hide}
    >
      {trigger}
      <span ref={tipRef} id={tipId} role="tooltip" popover="manual" className={cx('ui-tooltip', className)} hidden={!SUPPORTS_POPOVER && !open}>
        {content}
      </span>
    </span>
  );
}
