/**
 * Number formatting shared by the engine report and the UI.
 * Decimal separator is always "." (as the reference tool); numbers and units are glued with a no-break space.
 */

export type RatioStatus = 'ok' | 'warn' | 'fail';

/** No-break space: put it between a number and its unit. */
export const NBSP = ' ';
/** Narrow no-break space: thousands separator of fmtInt. */
export const NNBSP = ' ';

/** Fixed decimals; "–" for non-finite values; never prints "-0.0". */
export const fmt = (v: number, digits = 1): string => {
  if (!Number.isFinite(v)) return '–';
  const s = v.toFixed(digits);
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
};

/**
 * Rounded integer. Groups thousands with a narrow no-break space from 10 000 up (SI style:
 * 4-digit numbers stay ungrouped, so 1900 mm and 4600 kN read like the drawings).
 */
export const fmtInt = (v: number): string => {
  if (!Number.isFinite(v)) return '–';
  const r = Math.round(v);
  const n = Object.is(r, -0) ? 0 : r;
  const abs = Math.abs(n);
  if (abs < 10000) return String(n);
  const grouped = String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, NNBSP);
  return n < 0 ? `−${grouped}` : grouped;
};

/** Number + unit glued by a no-break space: withUnit(1900, 0, 'mm') → "1900 mm". */
export const withUnit = (v: number, digits: number, unit?: string): string =>
  unit ? `${fmt(v, digits)}${NBSP}${unit}` : fmt(v, digits);

/** Money in millions: "12.3 tr đ" / "12.3 M VND"; sign = true prefixes "+" on positive values. */
export const money = (v: number, lang: 'vi' | 'en', sign = false) =>
  `${sign && v > 0 ? '+' : ''}${fmt(v / 1e6, 1)}${NBSP}${lang === 'vi' ? 'tr đ' : 'M VND'}`;

/** Utilisation ratio → status. fail > 1 (with a 1e-9 tolerance), warn ≥ 0.85, else ok. */
export const ratioStatus = (ratio: number): RatioStatus => {
  if (!Number.isFinite(ratio) || ratio > 1 + 1e-9) return 'fail';
  if (ratio >= 0.85) return 'warn';
  return 'ok';
};

const STATUS_VAR: Record<RatioStatus, string> = {
  ok: 'var(--ok)',
  warn: 'var(--warn)',
  fail: 'var(--bad)',
};

/** CSS colour (a variable of src/index.css) for a status. */
export const statusColor = (status: RatioStatus): string => STATUS_VAR[status];

/** CSS background colour for a status (soft tint). */
export const statusBg = (status: RatioStatus): string =>
  status === 'ok' ? 'var(--ok-bg)' : status === 'warn' ? 'var(--warn-bg)' : 'var(--bad-bg)';

/** Utilisation ratio → CSS colour (kept for older callers): red > 1, amber > 0.85, green otherwise. */
export const urColor = (ur: number) => (ur > 1 ? 'var(--bad)' : ur > 0.85 ? 'var(--warn)' : 'var(--ok)');

/** Percentage of a ratio: pct(0.9712) → "97.1 %". */
export const pct = (ratio: number, digits = 1): string => withUnit(ratio * 100, digits, '%');
