import { describe, expect, it } from 'vitest';
import { normalizeCombo } from './hotkeys';
import { groupCombos, SHORTCUT_GROUPS } from './shortcuts';

const group = (id: string) => SHORTCUT_GROUPS.find((g) => g.id === id)!;

describe('shortcuts list (? dialog)', () => {
  it('lists every hotkey of spec §14', () => {
    const all = new Set(SHORTCUT_GROUPS.flatMap(groupCombos));
    for (const k of ['ctrl+enter', 'e', '?', '1', '2', '3', '4', '5', 'x', 'b', 'r', '[', ']', 'shift+arrowup', 'shift+arrowdown', 'a']) expect(all.has(k), k).toBe(true);
    expect(groupCombos(group('analysis'))).toEqual(['1', '2', '3', '4', '5', 'x', 'b', 'r', '[', ']', 'shift+arrowup', 'shift+arrowdown', 'a']);
  });

  it('has the 4D page group with its exact keys, in order', () => {
    const bim = group('bim');
    expect(bim.title).toEqual({ vi: 'Trang mô phỏng 4D', en: '4D simulation page' });
    expect(groupCombos(bim)).toEqual(['space', 'arrowleft', 'arrowright', 'home', 'end', '1', '2', '3', '4', '5', 'x', 'b', 'r', 's', 'g', 'f', 'h', 'i', 'escape']);
    // views in the 4D toolbar order (keys 1–5)
    expect(bim.rows.find((r) => r.keys[0] === '1')?.detail).toEqual({ vi: '3D · Đứng · Cạnh · Bằng · Công trường', en: '3D · Front · Side · Top · Site' });
    // removed from the 4D page: W (wireframe), V (visibility), T (tags)
    for (const gone of ['w', 'v', 't']) expect(groupCombos(bim)).not.toContain(gone);
  });

  it('writes combos the way the hotkeys hook reads them', () => {
    for (const g of SHORTCUT_GROUPS)
      for (const r of g.rows)
        for (const k of r.keys) expect(normalizeCombo(k), k).toBe(k);
  });

  it('has sentence-case titles and labels in both languages, with no duplicate rows', () => {
    for (const g of SHORTCUT_GROUPS) {
      for (const t of [g.title.vi, g.title.en]) {
        expect(t.length).toBeGreaterThan(0);
        expect(t).not.toBe(t.toUpperCase());
      }
      const seen = new Set<string>();
      for (const r of g.rows) {
        expect(r.label.vi.trim()).toBe(r.label.vi);
        expect(r.label.en.trim()).toBe(r.label.en);
        expect(r.label.vi).not.toBe(r.label.vi.toUpperCase());
        const key = r.keys.join('+');
        expect(seen.has(key), `${g.id}: ${key}`).toBe(false);
        seen.add(key);
      }
    }
  });
});
