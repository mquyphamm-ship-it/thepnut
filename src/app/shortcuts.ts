/**
 * Every keyboard shortcut of the app, as listed by the "?" dialog (src/app/ShortcutsDialog.tsx).
 * Spec §14 (phím tắt) plus the 4D page (DESIGN_DIRECTION §4.5). Single-key shortcuts are ignored while typing.
 * Combos use the hotkeys syntax of src/app/hotkeys.ts: 'ctrl+enter', 'shift+arrowup', '?'.
 */
import type { Txt } from '../core/types';

export interface ShortcutRow {
  keys: readonly string[];
  /** Joiner between several combos: '/' = either one, '…' = a range. */
  join?: '/' | '…';
  label: Txt;
  /** A second, quieter line (what a range of keys picks, in order). */
  detail?: Txt;
}

export interface ShortcutGroup {
  id: 'general' | 'analysis' | 'number' | 'bim';
  title: Txt;
  rows: readonly ShortcutRow[];
}

export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    id: 'general',
    title: { vi: 'Chung', en: 'General' },
    rows: [
      { keys: ['ctrl+enter'], label: { vi: 'Phân tích (khi số liệu hợp lệ)', en: 'Analyse (when the input is valid)' } },
      { keys: ['e'], label: { vi: 'Sửa số liệu', en: 'Edit the input' } },
      { keys: ['?'], label: { vi: 'Mở / đóng bảng phím tắt', en: 'Open / close this list' } },
    ],
  },
  {
    id: 'analysis',
    title: { vi: 'Trang phân tích', en: 'Analysis page' },
    rows: [
      {
        keys: ['1', '5'],
        join: '…',
        label: { vi: 'Chọn bản vẽ', en: 'Pick a drawing' },
        detail: { vi: 'Mặt bằng · Mặt đứng · A–A · B–B · 3D', en: 'Plan · Elevation · A–A · B–B · 3D' },
      },
      { keys: ['x'], label: { vi: 'Bê tông trong suốt (3D)', en: 'Transparent concrete (3D)' } },
      { keys: ['b'], label: { vi: 'Thanh chống dạng chai (3D)', en: 'Bottle-shaped struts (3D)' } },
      { keys: ['r'], label: { vi: 'Cốt thép (3D)', en: 'Reinforcement (3D)' } },
      { keys: ['[', ']'], join: '/', label: { vi: 'Giảm / tăng φ thép bursting', en: 'Smaller / larger bursting bar φ' } },
      { keys: ['shift+arrowup', 'shift+arrowdown'], join: '/', label: { vi: 'Chiều cao đài H\u00a0±\u00a050 mm', en: 'Cap depth H\u00a0±\u00a050 mm' } },
      { keys: ['a'], label: { vi: 'Auto-fix & tối ưu chi phí', en: 'Auto-fix & cost optimiser' } },
    ],
  },
  {
    id: 'number',
    title: { vi: 'Trong ô nhập số', en: 'In a number field' },
    rows: [
      { keys: ['arrowup', 'arrowdown'], join: '/', label: { vi: 'Tăng / giảm một bước', en: 'Step up / down' } },
      { keys: ['shift+arrowup'], label: { vi: 'Bước × 10 (Alt: × 0.1)', en: 'Step × 10 (Alt: × 0.1)' } },
      { keys: ['enter'], label: { vi: 'Ghi nhận giá trị', en: 'Commit the value' } },
      { keys: ['escape'], label: { vi: 'Hoàn tác giá trị đang gõ', en: 'Undo the edit in progress' } },
    ],
  },
  {
    id: 'bim',
    title: { vi: 'Trang mô phỏng 4D', en: '4D simulation page' },
    rows: [
      { keys: ['space'], label: { vi: 'Phát / tạm dừng', en: 'Play / pause' } },
      { keys: ['arrowleft', 'arrowright'], join: '/', label: { vi: 'Bước trước / bước sau', en: 'Previous / next step' } },
      { keys: ['home', 'end'], join: '/', label: { vi: 'Về đầu / đến cuối', en: 'Go to the start / end' } },
      {
        keys: ['1', '5'],
        join: '…',
        label: { vi: 'Góc nhìn', en: 'View' },
        detail: { vi: '3D · Đứng · Cạnh · Bằng · Công trường', en: '3D · Front · Side · Top · Site' },
      },
      { keys: ['x'], label: { vi: 'Bê tông trong suốt', en: 'Transparent concrete' } },
      { keys: ['b'], label: { vi: 'Giàn ảo', en: 'Strut-and-tie model' } },
      { keys: ['r'], label: { vi: 'Cốt thép', en: 'Reinforcement' } },
      { keys: ['s'], label: { vi: 'Cắt đài', en: 'Cut the cap' } },
      { keys: ['g'], label: { vi: 'Tiến độ & chi phí', en: 'Schedule & cost' } },
      { keys: ['f'], label: { vi: 'Phóng tới cấu kiện đang chọn', en: 'Zoom to the selected element' } },
      { keys: ['h'], label: { vi: 'Ẩn cấu kiện đang chọn', en: 'Hide the selected element' } },
      { keys: ['i'], label: { vi: 'Chỉ xem cấu kiện này', en: 'Show only this element' } },
      { keys: ['escape'], label: { vi: 'Bỏ chọn', en: 'Clear the selection' } },
    ],
  },
];

/** Every combo of a group, ranges expanded ('1' … '5' → 1, 2, 3, 4, 5). */
export function groupCombos(g: ShortcutGroup): string[] {
  const out: string[] = [];
  for (const r of g.rows) {
    if (r.join === '…' && r.keys.length === 2 && /^\d$/.test(r.keys[0]) && /^\d$/.test(r.keys[1])) {
      for (let k = Number(r.keys[0]); k <= Number(r.keys[1]); k++) out.push(String(k));
    } else out.push(...r.keys);
  }
  return out;
}
