/**
 * Pure helpers of the 2D drawings: world → SVG mapping, text measurement, label collision, leader placement.
 * No React here (components live in svg.tsx).
 */

export interface Pad {
  l: number;
  r: number;
  t: number;
  b: number;
}

/** World (mm) → SVG (px) mapping of one drawing. X grows right, the second axis (z or y) grows up. */
export interface View {
  k: number; // px per mm
  W: number; // viewBox width at 100 %
  H: number; // viewBox height at 100 %
  X: (x: number) => number;
  Y: (z: number) => number;
}

/** Same as the reference tool's mkView: fit [x0, x1] × [z0, z1] in W × maxH minus the paddings, centred horizontally. */
export function mkView(x0: number, x1: number, z0: number, z1: number, W: number, maxH: number, pad: Pad): View {
  const sx = Math.max(1e-6, x1 - x0);
  const sz = Math.max(1e-6, z1 - z0);
  const k = Math.max(0.01, Math.min((W - pad.l - pad.r) / sx, (maxH - pad.t - pad.b) / sz));
  const dw = sx * k;
  const dh = sz * k;
  const ox = pad.l + (W - pad.l - pad.r - dw) / 2 - x0 * k;
  const oy = pad.t + dh + z0 * k;
  return { k, W, H: Math.round(dh + pad.t + pad.b), X: (x) => ox + x * k, Y: (z) => oy - z * k };
}

/** Round to 0.1 px (keeps the markup short and stable). */
export const nn = (v: number): number => Math.round(v * 10) / 10;

/** Finite number or a fallback. */
export const fin = (v: number, fallback = 0): number => (Number.isFinite(v) ? v : fallback);

// ── Rich text: subscripts and monospaced numbers ───────────────────────────

export interface RichPart {
  kind: 'txt' | 'num' | 'sub';
  text: string;
}

/**
 * Splits a drawing label into text, number and subscript runs.
 * `_{…}` is a subscript. A number is set in the mono face unless it follows an upper-case letter
 * (identifiers such as P1, C40 stay in the text face). "a276" (pitch) and "6Φ16" give mono numbers.
 */
export function splitRich(s: string): RichPart[] {
  const out: RichPart[] = [];
  const push = (kind: RichPart['kind'], text: string) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last && last.kind === kind && kind !== 'sub') last.text += text;
    else out.push({ kind, text });
  };
  const re = /_\{([^}]*)\}|([−-]?\d[\d ]*(?:\.\d+)?)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    if (m.index > last) push('txt', s.slice(last, m.index));
    if (m[1] !== undefined) {
      push('sub', m[1]);
    } else {
      let num = m[2];
      let prev = s[m.index - 1] ?? '';
      // a hyphen right after a letter is a dash, not a minus sign ("C-1")
      if ((num.startsWith('-') || num.startsWith('−')) && /[\p{L}\d]/u.test(prev)) {
        push('txt', num[0]);
        num = num.slice(1);
        prev = '-';
      }
      push(/[A-ZĐ]/.test(prev) ? 'txt' : 'num', num);
    }
    last = re.lastIndex;
  }
  if (last < s.length) push('txt', s.slice(last));
  return out;
}

/** Plain text of a rich label (markup removed). */
export const plainText = (s: string): string => splitRich(s).map((p) => p.text).join('');

const charW = (ch: string): number => {
  if (ch === ' ' || ch === ' ') return 0.22;
  if (/[il.,:;|!'·()  ]/.test(ch)) return 0.25;
  if (/[mwMW]/.test(ch)) return 0.72;
  if (/[A-ZĐÂÊÔƠƯ×Φθ–—]/.test(ch)) return 0.52;
  return 0.45;
};

/** Approximate rendered width (px) of a rich label: Barlow Condensed for text, JetBrains Mono (0.9 em) for numbers. */
export function textWidth(s: string, fontSize: number): number {
  let w = 0;
  for (const part of splitRich(s)) {
    const f = part.kind === 'sub' ? fontSize * 0.72 : fontSize;
    for (const ch of part.text) w += part.kind === 'num' ? 0.6 * 0.9 * f : charW(ch) * f;
  }
  return w;
}

// ── Label collision ────────────────────────────────────────────────────────

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Box of a text line: (x, y) = anchor point on the baseline. */
export function textBox(x: number, y: number, w: number, fontSize: number, anchor: 'start' | 'middle' | 'end' = 'start'): Box {
  const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
  return { x0, y0: y - fontSize * 0.82, x1: x0 + w, y1: y + fontSize * 0.24 };
}

/** Axis-aligned box of a w × h rectangle centred at (cx, cy) and rotated by deg. */
export function rotatedBox(cx: number, cy: number, w: number, h: number, deg: number): Box {
  const a = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  const hw = (w * c + h * s) / 2;
  const hh = (w * s + h * c) / 2;
  return { x0: cx - hw, y0: cy - hh, x1: cx + hw, y1: cy + hh };
}

const overlap = (a: Box, b: Box, gap: number) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;

/** Registry of the boxes already used by labels; tryAdd() refuses a box that overlaps one of them. */
export class LabelSpace {
  boxes: Box[] = [];

  hits(b: Box, gap = 1): boolean {
    return this.boxes.some((o) => overlap(o, b, gap));
  }

  add(b: Box): void {
    this.boxes.push(b);
  }

  /** As hits(), ignoring the boxes in `skip` (e.g. the label a second, parallel label belongs to). */
  hitsExcept(b: Box, skip: readonly Box[], gap = 1): boolean {
    return this.boxes.some((o) => !skip.includes(o) && overlap(o, b, gap));
  }

  tryAdd(b: Box, gap = 1): boolean {
    if (this.hits(b, gap)) return false;
    this.boxes.push(b);
    return true;
  }
}

// ── Leaders ────────────────────────────────────────────────────────────────

/**
 * 1-D placement of leader labels on one side of a drawing: sorted by their wanted y, at least `gap` apart,
 * pushed up from the bottom limit when they overflow it.
 */
export function placeLeaders<T extends { want: number }>(items: readonly T[], gap: number, yMin: number, yMax: number): (T & { y: number })[] {
  const list = [...items].sort((a, b) => a.want - b.want).map((it) => ({ ...it, y: it.want }));
  for (let i = 1; i < list.length; i++) if (list[i].y < list[i - 1].y + gap) list[i].y = list[i - 1].y + gap;
  const n = list.length;
  if (n && list[n - 1].y > yMax) {
    list[n - 1].y = yMax;
    for (let i = n - 2; i >= 0; i--) if (list[i].y > list[i + 1].y - gap) list[i].y = list[i + 1].y - gap;
  }
  if (n && list[0].y < yMin) {
    list[0].y = yMin;
    for (let i = 1; i < n; i++) if (list[i].y < list[i - 1].y + gap) list[i].y = list[i - 1].y + gap;
  }
  return list;
}

// ── Small numeric helpers ──────────────────────────────────────────────────

/** Sorted distinct values (values closer than tol merge into the first one). */
export function distinct(values: readonly number[], tol = 1): number[] {
  const s = values.filter(Number.isFinite).sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of s) if (!out.length || v - out[out.length - 1] > tol) out.push(v);
  return out;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
