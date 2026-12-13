import type { ButtonHTMLAttributes, CSSProperties, ReactNode, Ref } from 'react';
import { cx } from './cx';
import { ariaKeyShortcut, keyLabel, splitCombo } from './keys';

/** Legend mark: a line, a dashed line (struts), a tinted box (zones, materials), a dot, or a hatched box. */
export type SwatchKind = 'line' | 'dash' | 'box' | 'dot' | 'hatch';

/** The legend mark shared by Legend and SwatchToggle (16 × 12 px, decorative). */
export function Swatch({ color, kind = 'line', className }: { color: string; kind?: SwatchKind; className?: string }) {
  return <span className={cx('ui-sw', className)} data-kind={kind} style={{ '--c': color } as CSSProperties} aria-hidden="true" />;
}

export interface SwatchToggleProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  label: ReactNode;
  /** Token colour of the layer: 'var(--strut)', 'var(--s-bot)' … */
  color: string;
  kind?: SwatchKind;
  pressed: boolean;
  /** Shortcut of the toggle ('x', 'b'): written to aria-keyshortcuts and to the native tooltip, not drawn as a chip. */
  kbd?: string;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * A layer toggle that doubles as its legend: a ghost sm button with the layer's swatch. On: ink text on --sheet-2.
 * Off: ink-3 text with the swatch at 40 % (boxes hollow). Never accent-filled.
 */
export function SwatchToggle({ label, color, kind = 'line', pressed, kbd, title, className, type = 'button', ref, ...rest }: SwatchToggleProps) {
  const keyHint = kbd ? splitCombo(kbd).map(keyLabel).join(' + ') : undefined;
  const tip = title ?? (keyHint && typeof label === 'string' ? `${label} · ${keyHint}` : undefined);
  return (
    <button
      ref={ref}
      type={type}
      aria-pressed={pressed}
      aria-keyshortcuts={kbd ? ariaKeyShortcut(kbd) : undefined}
      title={tip}
      className={cx('ui-btn ui-btn--ghost ui-btn--sm ui-swt', className)}
      {...rest}
    >
      <Swatch color={color} kind={kind} />
      {label}
    </button>
  );
}
