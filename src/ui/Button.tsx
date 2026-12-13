import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from './cx';
import { KeyCombo } from './Kbd';
import { ariaKeyShortcut } from './keys';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Icon before the label (e.g. a lucide icon at 14–16 px). */
  icon?: ReactNode;
  /** Icon after the label (e.g. an arrow). */
  iconRight?: ReactNode;
  /** Keyboard hint shown inside the button, e.g. 'ctrl+enter'. */
  kbd?: string;
  ref?: Ref<HTMLButtonElement>;
}

const variantClass: Record<ButtonVariant, string> = {
  primary: 'ui-btn--primary',
  secondary: '',
  ghost: 'ui-btn--ghost',
  danger: 'ui-btn--danger',
};

/** One button system: primary (the one filled action of a view), secondary, ghost, danger. */
export function Button({ variant = 'secondary', size = 'md', icon, iconRight, kbd, className, children, type = 'button', ref, ...rest }: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      aria-keyshortcuts={kbd ? ariaKeyShortcut(kbd) : undefined}
      className={cx('ui-btn', variantClass[variant], size === 'sm' && 'ui-btn--sm', className)}
      {...rest}
    >
      {icon}
      {children}
      {iconRight}
      {kbd && <KeyCombo combo={kbd} decorative />}
    </button>
  );
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** Accessible name; also the native tooltip unless `title` is given. */
  label: string;
  icon: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Toggle state (aria-pressed). */
  pressed?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

/** Square icon-only button with an accessible label. */
export function IconButton({ label, icon, variant = 'secondary', size = 'md', pressed, className, title, type = 'button', ref, ...rest }: IconButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={title ?? label}
      aria-pressed={pressed}
      className={cx('ui-btn ui-iconbtn', variantClass[variant], size === 'sm' && 'ui-btn--sm', className)}
      {...rest}
    >
      {icon}
    </button>
  );
}
