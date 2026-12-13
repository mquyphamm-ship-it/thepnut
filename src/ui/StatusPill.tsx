import { AlertTriangle, Check, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from './cx';

export type Status = 'ok' | 'warn' | 'fail';

const ICON: Record<Status, typeof Check> = { ok: Check, warn: AlertTriangle, fail: X };

/**
 * Overall / per-check status: tinted pill with an icon, so the state never relies on colour alone. Sentence-case
 * text ('Đạt', 'Không đạt · 2 mục'). Show it only where the status is news.
 */
export function StatusPill({ status, children, size = 'md', className, title }: { status: Status; children: ReactNode; size?: 'sm' | 'md'; className?: string; title?: string }) {
  const Icon = ICON[status];
  return (
    <span className={cx('ui-pill', className)} data-status={status} data-size={size} title={title}>
      <Icon size={size === 'sm' ? 12 : 14} strokeWidth={2} aria-hidden="true" />
      {children}
    </span>
  );
}

export type BadgeTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'fail' | 'outline';

/** Small chip for counts and tags (prefer plain --ink-3 mono text for counts in rows). */
export function Badge({ children, tone = 'neutral', className, title }: { children: ReactNode; tone?: BadgeTone; className?: string; title?: string }) {
  return (
    <span className={cx('ui-badge', className)} data-tone={tone} title={title}>
      {children}
    </span>
  );
}
