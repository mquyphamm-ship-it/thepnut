import { AlertTriangle, CircleCheck, Info } from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

export type NoticeTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'bad';

export interface NoticeProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  tone?: NoticeTone;
  /** Leading icon (lucide, 16 px). Default by tone: info, check or warning triangle. Pass null for none. */
  icon?: ReactNode;
  /** One ghost action at the end ('Đến ô lỗi', 'Thử lại'): <Button variant="ghost" size="sm">. */
  action?: ReactNode;
  /** One sentence. */
  children: ReactNode;
  className?: string;
}

const ICON = { neutral: Info, accent: Info, ok: CircleCheck, warn: AlertTriangle, bad: AlertTriangle } as const;

/**
 * Tinted band with an icon, one sentence and an optional action, for page and inline notices. The state never relies
 * on colour alone (the icon). Extra attributes (role, aria-live, data-closing) go to the band.
 */
export function Notice({ tone = 'neutral', icon, action, children, className, ...rest }: NoticeProps) {
  const Icon = ICON[tone];
  return (
    <div className={cx('ui-notice', className)} data-tone={tone} {...rest}>
      {icon === undefined ? <Icon size={16} strokeWidth={2} aria-hidden="true" /> : icon}
      <div className="ui-notice-tx">{children}</div>
      {action != null && <div className="ui-notice-act">{action}</div>}
    </div>
  );
}
