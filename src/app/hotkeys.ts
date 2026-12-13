/**
 * Global keyboard shortcuts.
 *
 *   useHotkeys({
 *     'ctrl+enter': () => go('analysis'),
 *     'shift+arrowup': () => update((i) => ({ ...i, H: i.H + 50 })),
 *     '[': prevPhi, ']': nextPhi, e: () => go('input'), '1': () => setView('plan'), '?': openHelp,
 *   });
 *
 * Combos are lower case, modifiers first ('ctrl', 'alt', 'shift'; 'meta'/'cmd' count as ctrl, so Ctrl+Enter is
 * also ⌘+Enter on a Mac). Punctuation keys ignore Shift ('?' matches Shift+/ on any layout).
 * Events from an input, textarea, select or contenteditable are ignored — except ctrl+enter — and so are IME
 * compositions (Vietnamese Telex/VNI typing), keys already handled (defaultPrevented) and every key but '?'
 * while a modal dialog or drawer is open.
 */
import { useEffect, useRef } from 'react';

export type HotkeyHandler = (e: KeyboardEvent) => void;

const KEY_ALIASES: Record<string, string> = {
  esc: 'escape',
  del: 'delete',
  return: 'enter',
  up: 'arrowup',
  down: 'arrowdown',
  left: 'arrowleft',
  right: 'arrowright',
  ' ': 'space',
  spacebar: 'space',
  plus: '+',
};

const MOD_ALIASES: Record<string, 'ctrl' | 'alt' | 'shift'> = {
  ctrl: 'ctrl',
  control: 'ctrl',
  meta: 'ctrl',
  cmd: 'ctrl',
  mod: 'ctrl',
  alt: 'alt',
  option: 'alt',
  shift: 'shift',
};

/** True for a single printable non-letter, non-digit key ('?', '[', ']', '-', '='), whose Shift state is layout-dependent. */
const isPunct = (key: string) => key.length === 1 && !/[a-z0-9]/i.test(key);

function canonical(mods: { ctrl: boolean; alt: boolean; shift: boolean }, key: string): string {
  const k = KEY_ALIASES[key] ?? key;
  const parts: string[] = [];
  if (mods.ctrl) parts.push('ctrl');
  if (mods.alt) parts.push('alt');
  if (mods.shift && !isPunct(k)) parts.push('shift');
  parts.push(k);
  return parts.join('+');
}

/** Normalises a combo written by a caller: 'Shift+ArrowUp' → 'shift+arrowup', 'cmd+Enter' → 'ctrl+enter', 'shift+?' → '?'. */
export function normalizeCombo(combo: string): string {
  const raw = combo.trim().toLowerCase();
  const parts = raw === '+' ? ['+'] : raw.endsWith('++') ? [...raw.slice(0, -2).split('+'), '+'] : raw.split('+');
  const mods = { ctrl: false, alt: false, shift: false };
  let key = '';
  for (const p of parts) {
    const m = MOD_ALIASES[p];
    if (m && parts.length > 1) mods[m] = true;
    else key = p;
  }
  return canonical(mods, key);
}

/** The combo string of a keyboard event, in the same canonical form as normalizeCombo. */
export function eventCombo(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): string {
  let key = (e.key ?? '').toLowerCase();
  if (key === 'control' || key === 'shift' || key === 'alt' || key === 'meta') return '';
  if (key === 'dead' || key === 'unidentified' || key === 'process') return '';
  if (key === ' ') key = 'space';
  return canonical({ ctrl: e.ctrlKey || e.metaKey, alt: e.altKey, shift: e.shiftKey }, key);
}

/** True when the event comes from a text-entry element (where single-key shortcuts must not fire). */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || !(target as Element).closest) return false;
  const el = target as HTMLElement;
  if (el.isContentEditable) return true;
  const field = el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
  if (!field) return false;
  if (field instanceof HTMLInputElement) {
    // checkboxes, radios, buttons and ranges do not take text
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(field.type);
  }
  return true;
}

/**
 * Registers keyboard shortcuts on window while the component is mounted. The latest `map` is always used, so
 * handlers may close over fresh state without listing deps; `deps` is accepted for API symmetry and ignored.
 */
export function useHotkeys(map: Record<string, HotkeyHandler>, deps?: unknown[]): void {
  void deps;
  const mapRef = useRef<Map<string, HotkeyHandler>>(new Map());

  useEffect(() => {
    const m = new Map<string, HotkeyHandler>();
    for (const [combo, fn] of Object.entries(map)) m.set(normalizeCombo(combo), fn);
    mapRef.current = m;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
      const combo = eventCombo(e);
      if (!combo) return;
      const fn = mapRef.current.get(combo);
      if (!fn) return;
      if (combo !== 'ctrl+enter' && isTypingTarget(e.target)) return;
      // While a modal dialog or drawer is open the page behind it takes no shortcuts ('?' still toggles the help).
      if (combo !== '?' && document.querySelector('dialog[open]')) return;
      e.preventDefault();
      fn(e);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
