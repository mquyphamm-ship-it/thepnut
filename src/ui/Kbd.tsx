import type { ReactNode } from 'react';
import { cx } from './cx';
import { keyLabel, splitCombo } from './keys';

/** A single key cap. */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={cx('ui-kbd', className)}>{children}</kbd>;
}

/**
 * A key combination written like the hotkeys map: 'ctrl+enter', 'shift+arrowup', '?'.
 * decorative = true hides it from assistive tech (put aria-keyshortcuts on the owner instead).
 */
export function KeyCombo({ combo, className, decorative = false }: { combo: string; className?: string; decorative?: boolean }) {
  const parts = splitCombo(combo);
  const caps = parts.map((p, i) => <Kbd key={i}>{keyLabel(p)}</Kbd>);
  if (decorative) {
    return (
      <span className={cx('ui-keys', className)} aria-hidden="true">
        {caps}
      </span>
    );
  }
  return (
    <span className={cx('ui-keys', className)}>
      <span className="sr-only">{parts.map(keyLabel).join(' + ')}</span>
      <span className="contents" aria-hidden="true">
        {caps}
      </span>
    </span>
  );
}
