import { describe, expect, it } from 'vitest';
import { eventCombo, normalizeCombo } from './hotkeys';

const ev = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe('hotkeys combos', () => {
  it('normalises the way callers write combos', () => {
    expect(normalizeCombo('ctrl+enter')).toBe('ctrl+enter');
    expect(normalizeCombo('Ctrl+Enter')).toBe('ctrl+enter');
    expect(normalizeCombo('cmd+enter')).toBe('ctrl+enter');
    expect(normalizeCombo('Shift+ArrowUp')).toBe('shift+arrowup');
    expect(normalizeCombo('shift+up')).toBe('shift+arrowup');
    expect(normalizeCombo('?')).toBe('?');
    expect(normalizeCombo('shift+?')).toBe('?');
    expect(normalizeCombo('[')).toBe('[');
    expect(normalizeCombo('E')).toBe('e');
    expect(normalizeCombo('1')).toBe('1');
    expect(normalizeCombo('esc')).toBe('escape');
    expect(normalizeCombo('+')).toBe('+');
  });

  it('builds the same string from keyboard events', () => {
    expect(eventCombo(ev('Enter', { ctrlKey: true }))).toBe('ctrl+enter');
    expect(eventCombo(ev('Enter', { metaKey: true }))).toBe('ctrl+enter');
    expect(eventCombo(ev('ArrowUp', { shiftKey: true }))).toBe('shift+arrowup');
    expect(eventCombo(ev('?', { shiftKey: true }))).toBe('?');
    expect(eventCombo(ev(']'))).toBe(']');
    expect(eventCombo(ev('e'))).toBe('e');
    expect(eventCombo(ev('E', { shiftKey: true }))).toBe('shift+e');
    expect(eventCombo(ev('1'))).toBe('1');
    expect(eventCombo(ev('Shift', { shiftKey: true }))).toBe('');
    expect(eventCombo(ev('Process'))).toBe('');
  });

  it('does not let Shift+E or Ctrl+1 trigger single-key shortcuts', () => {
    expect(eventCombo(ev('E', { shiftKey: true }))).not.toBe(normalizeCombo('e'));
    expect(eventCombo(ev('1', { ctrlKey: true }))).not.toBe(normalizeCombo('1'));
  });
});
