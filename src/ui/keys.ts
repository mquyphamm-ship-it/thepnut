/** Key-combo helpers shared by <KeyCombo>, <Button kbd> and the shortcuts dialog. Combos use the hotkeys syntax: 'ctrl+enter', 'shift+arrowup', '?'. */

const KEY_LABEL: Record<string, string> = {
  ctrl: 'Ctrl',
  control: 'Ctrl',
  meta: 'Ctrl',
  cmd: '⌘',
  alt: 'Alt',
  shift: 'Shift',
  enter: 'Enter',
  escape: 'Esc',
  esc: 'Esc',
  space: 'Space',
  tab: 'Tab',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
  pageup: 'PgUp',
  pagedown: 'PgDn',
  backspace: '⌫',
  delete: 'Del',
};

const ARIA_KEY: Record<string, string> = {
  ctrl: 'Control',
  control: 'Control',
  meta: 'Meta',
  cmd: 'Meta',
  alt: 'Alt',
  shift: 'Shift',
  esc: 'Escape',
  space: 'Space',
};

/** 'ctrl+enter' → ['ctrl', 'enter']; '+' alone (or a trailing '++') is the plus key itself. */
export function splitCombo(combo: string): string[] {
  if (combo === '+') return ['+'];
  if (combo.endsWith('++')) return [...combo.slice(0, -2).split('+'), '+'];
  return combo.split('+');
}

/** Display label of one key name: 'arrowup' → '↑', 'e' → 'E'. */
export function keyLabel(k: string): string {
  const low = k.toLowerCase();
  return KEY_LABEL[low] ?? (k.length === 1 ? k.toUpperCase() : k.charAt(0).toUpperCase() + k.slice(1));
}

/** aria-keyshortcuts value of a combo: 'ctrl+enter' → 'Control+Enter', 'shift+arrowup' → 'Shift+ArrowUp'. */
export function ariaKeyShortcut(combo: string): string {
  return splitCombo(combo)
    .map((k) => {
      const low = k.toLowerCase();
      if (ARIA_KEY[low]) return ARIA_KEY[low];
      if (low.startsWith('arrow') && low.length > 5) return 'Arrow' + low.charAt(5).toUpperCase() + low.slice(6);
      return k.length === 1 ? k : k.charAt(0).toUpperCase() + k.slice(1);
    })
    .join('+');
}
