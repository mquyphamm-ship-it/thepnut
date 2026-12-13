/**
 * Building blocks of the input page: the group card, the field grid, inline notices with undo, status lines and text
 * with symbol markup and numbers.
 */
import { AlertTriangle, Check, Undo2, X } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { Button, Card, EngineText, IconButton, Notice, cx } from '../../ui';
import { sectionDomId, type SectionId } from './model';

/**
 * Text with the engine's symbol markup and numbers: 'z = H − a/2 − a_{bottom} = 1134 mm' → a<sub>bottom</sub>, the
 * numbers in the mono face and each glued to its unit. Loose engine symbols ('a_bottom') get their subscript too.
 */
export function Rich({ text }: { text: string }) {
  return <EngineText text={text} />;
}

export interface FormSectionProps {
  id: SectionId;
  no: number;
  title: string;
  subtitle: string;
  /** Position in the first-paint reveal (staggered), or null for no animation. */
  revealIndex: number | null;
  children: ReactNode;
}

/**
 * One numbered group of the form ("1 Tiêu chuẩn & vật liệu"), as a card. The number is plain mono text in ink-3 before
 * the title: it ties the card to the table of contents and to the groups of the spec, without a badge or a circle.
 * The error count lives in the table of contents only.
 */
export function FormSection({ id, no, title, subtitle, revealIndex, children }: FormSectionProps) {
  const style: CSSProperties = {};
  if (revealIndex !== null) {
    style.animationDelay = `${revealIndex * 45}ms`;
    style.animationFillMode = 'both';
  }
  return (
    <Card
      id={sectionDomId(id)}
      tabIndex={-1}
      className={cx('ip-sec', revealIndex !== null && 'animate-page-in')}
      style={style}
      title={
        <>
          <span className="ip-sec-no" aria-hidden="true">
            {no}
          </span>
          {title}
        </>
      }
      subtitle={subtitle}
    >
      {children}
    </Card>
  );
}

/**
 * Fields in one column, two when the form column is wide enough (container query on the form column). The columns stop
 * at 28rem, so a label never drifts far from its control on a wide screen.
 */
export function FieldGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('grid grid-cols-1 gap-x-12 @min-[680px]:grid-cols-[repeat(2,minmax(0,28rem))]', className)}>{children}</div>;
}

/** A full-width row inside a FieldGrid. */
export function Wide({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('min-w-0 @min-[680px]:col-span-2', className)}>{children}</div>;
}

export interface InlineNoticeProps {
  children: ReactNode;
  onUndo?: () => void;
  undoLabel: string;
  onClose: () => void;
  closeLabel: string;
  className?: string;
}

/** Short confirmation of an automatic change (standard conversion, preset loaded…) with "Hoàn tác". */
export function InlineNotice({ children, onUndo, undoLabel, onClose, closeLabel, className }: InlineNoticeProps) {
  return (
    <Notice
      tone="accent"
      className={cx('ip-notice animate-fade-in', className)}
      action={
        <>
          {onUndo && (
            <Button size="sm" variant="ghost" icon={<Undo2 size={14} strokeWidth={2} aria-hidden="true" />} onClick={onUndo}>
              {undoLabel}
            </Button>
          )}
          <IconButton size="sm" variant="ghost" label={closeLabel} icon={<X size={14} strokeWidth={2} aria-hidden="true" />} onClick={onClose} />
        </>
      }
    >
      {children}
    </Notice>
  );
}

const RULE_ICON = { ok: Check, warn: AlertTriangle, fail: X } as const;

/**
 * One status line (icon + sentence), e.g. the pile-spacing rule under the spacing fields. Inside the form it starts at
 * the label column, like the field hints.
 */
export function RuleLine({ status, children, className }: { status: 'ok' | 'warn' | 'fail'; children: ReactNode; className?: string }) {
  const Icon = RULE_ICON[status];
  return (
    <p className={cx('ip-rule', className)} data-status={status}>
      <Icon size={14} strokeWidth={2.4} className="ip-rule-ic" aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}
