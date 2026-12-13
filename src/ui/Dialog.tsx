import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode, type SyntheticEvent } from 'react';
import { useUi } from '../app/store';
import { cx, prefersReducedMotion } from './cx';

type Phase = 'closed' | 'open' | 'closing';

const CLOSE_LABEL = { vi: 'Đóng', en: 'Close' } as const;

let scrollLocks = 0;
/** Locks the page scroll while a modal is open, keeping the layout where it was (scrollbar width compensated). */
function lockScroll() {
  const root = document.documentElement;
  scrollLocks += 1;
  if (scrollLocks === 1) {
    const bar = window.innerWidth - root.clientWidth;
    root.style.overflow = 'hidden';
    if (bar > 0) root.style.paddingRight = `${bar}px`;
  }
  return () => {
    scrollLocks -= 1;
    if (scrollLocks === 0) {
      root.style.overflow = '';
      root.style.paddingRight = '';
    }
  };
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex], [contenteditable="true"]';

/**
 * Initial focus of an opened modal: an element marked [data-autofocus], else the first control of the body, else the
 * panel itself (tabIndex -1, no ring). Never the close X, so a pointer-open does not ring it.
 */
function focusInitial(d: HTMLDialogElement) {
  const panel = d.querySelector<HTMLElement>('.ui-modal-panel');
  if (!panel) return;
  const usable = (el: HTMLElement) => el.tabIndex >= 0 && el.getClientRects().length > 0;
  const marked = panel.querySelector<HTMLElement>('[data-autofocus]');
  const body = panel.querySelector('.ui-modal-bd');
  const first = marked ?? Array.from(body?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).find(usable);
  (first ?? panel).focus({ preventScroll: true });
}

/**
 * Drives a native <dialog> with showModal(): focus is trapped and the page is inert while open; Esc and a click on
 * the backdrop call onClose; the exit animation plays before the element closes; focus starts on the first content
 * control (focusInitial) and returns to the opener.
 */
function useModal(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const [phase, setPhase] = useState<Phase>(open ? 'open' : 'closed');
  const opener = useRef<HTMLElement | null>(null);
  const downOnBackdrop = useRef(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Derived state: follow `open`, passing through 'closing' so the exit animation can run.
  if (open && phase !== 'open') setPhase('open');
  if (!open && phase === 'open') setPhase('closing');
  const phaseRef = useRef(phase);
  useEffect(() => {
    phaseRef.current = phase;
  });

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (phase === 'open') {
      d.removeAttribute('data-closing');
      if (!d.open) {
        opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        d.showModal();
        focusInitial(d);
      }
      return lockScroll();
    }
    if (phase === 'closing') {
      const finish = () => {
        d.removeAttribute('data-closing');
        if (d.open) d.close();
        setPhase('closed');
        const back = opener.current;
        opener.current = null;
        if (back && back.isConnected) back.focus({ preventScroll: true });
      };
      if (!d.open || prefersReducedMotion()) {
        finish();
        return undefined;
      }
      d.setAttribute('data-closing', '');
      const t = window.setTimeout(finish, 220);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [phase]);

  // Close the native dialog if the component unmounts while open.
  useEffect(() => {
    const d = ref.current;
    return () => {
      if (d?.open) d.close();
    };
  }, []);

  const handlers = {
    onCancel: (e: SyntheticEvent<HTMLDialogElement>) => {
      e.preventDefault(); // Esc: let the owner close it (and play the exit)
      onCloseRef.current();
    },
    onPointerDown: (e: PointerEvent<HTMLDialogElement>) => {
      downOnBackdrop.current = e.target === e.currentTarget;
    },
    onClick: (e: MouseEvent<HTMLDialogElement>) => {
      if (e.target === e.currentTarget && downOnBackdrop.current) onCloseRef.current();
      downOnBackdrop.current = false;
    },
    // The browser may close a modal on Esc without a cancel event (no user activation yet): follow it.
    onClose: () => {
      if (phaseRef.current === 'open') onCloseRef.current();
    },
  };

  return { ref, phase, handlers };
}

interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** One line under the title. */
  description?: ReactNode;
  children: ReactNode;
  /** Buttons at the bottom (right-aligned). */
  footer?: ReactNode;
  /** Extra controls in the header, left of the close button. */
  actions?: ReactNode;
  className?: string;
}

function ModalPanel({ titleId, descId, title, description, children, footer, actions, onClose }: Omit<ModalShellProps, 'open' | 'className'> & { titleId: string; descId: string }) {
  const { lang } = useUi();
  return (
    <div className="ui-modal-panel" tabIndex={-1}>
      <header className="ui-modal-hd">
        <div className="min-w-0">
          <h2 id={titleId} className="ui-modal-title">
            {title}
          </h2>
          {description != null && (
            <p id={descId} className="ui-modal-desc">
              {description}
            </p>
          )}
        </div>
        <div className="ui-modal-hd-act">
          {actions}
          <button type="button" className="ui-btn ui-btn--ghost ui-iconbtn ui-btn--sm" aria-label={CLOSE_LABEL[lang]} title={CLOSE_LABEL[lang]} onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </header>
      <div className="ui-modal-bd">{children}</div>
      {footer != null && <footer className="ui-modal-ft">{footer}</footer>}
    </div>
  );
}

export interface DialogProps extends ModalShellProps {
  /** Max width: sm 420 px, md 560 px (default), lg 760 px (its body gets a 24 px inset). */
  size?: 'sm' | 'md' | 'lg';
}

const DIALOG_W = { sm: '420px', md: '560px', lg: '760px' } as const;

/** Centered modal dialog. */
export function Dialog({ open, onClose, title, description, children, footer, actions, size = 'md', className }: DialogProps) {
  const { ref, phase, handlers } = useModal(open, onClose);
  const id = useId();
  const titleId = `${id}-title`;
  const descId = `${id}-desc`;
  return (
    <dialog
      ref={ref}
      className={cx('ui-dialog', className)}
      data-size={size}
      aria-labelledby={titleId}
      aria-describedby={description != null ? descId : undefined}
      style={{ '--dialog-w': DIALOG_W[size] } as CSSProperties}
      {...handlers}
    >
      {phase !== 'closed' && (
        <ModalPanel titleId={titleId} descId={descId} title={title} description={description} footer={footer} actions={actions} onClose={onClose}>
          {children}
        </ModalPanel>
      )}
    </dialog>
  );
}

export interface DrawerProps extends ModalShellProps {
  side?: 'right' | 'left';
  /** Width in px (default 440, capped at the viewport). */
  width?: number;
}

/** Side sheet (modal), slides in from the right. */
export function Drawer({ open, onClose, title, description, children, footer, actions, side = 'right', width, className }: DrawerProps) {
  const { ref, phase, handlers } = useModal(open, onClose);
  const id = useId();
  const titleId = `${id}-title`;
  const descId = `${id}-desc`;
  return (
    <dialog
      ref={ref}
      className={cx('ui-drawer', className)}
      data-side={side}
      aria-labelledby={titleId}
      aria-describedby={description != null ? descId : undefined}
      style={width ? ({ '--drawer-w': `${width}px` } as CSSProperties) : undefined}
      {...handlers}
    >
      {phase !== 'closed' && (
        <ModalPanel titleId={titleId} descId={descId} title={title} description={description} footer={footer} actions={actions} onClose={onClose}>
          {children}
        </ModalPanel>
      )}
    </dialog>
  );
}
