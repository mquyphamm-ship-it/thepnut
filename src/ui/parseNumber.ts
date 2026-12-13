/**
 * Text ⇄ number for <NumberInput>.
 * Accepts "," or "." as the decimal mark, spaces as thousands separators, the "−" sign, and simple
 * arithmetic (+ − × ÷ * / and parentheses), so "1,5", "1 900", "2*950" and "(2600-400)/2" all work.
 */

const PLAIN = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const EXPR_CHARS = /^[\d.+\-*/()e]+$/i;

function normalise(text: string): string {
  return text
    .trim()
    .replace(/[\s  ]/g, '')
    .replace(/,/g, '.')
    .replace(/[−–]/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/');
}

/** Parses what the user typed. Returns null for empty or unreadable text and for non-finite results. */
export function parseNumberInput(text: string): number | null {
  const s = normalise(text);
  if (s === '') return null;
  if (PLAIN.test(s)) {
    const v = Number(s);
    return Number.isFinite(v) ? v : null;
  }
  if (!EXPR_CHARS.test(s)) return null;
  const v = evaluate(s);
  return v !== null && Number.isFinite(v) ? v : null;
}

/** Display text of a value: no float noise (0.1 + 0.2 → "0.3"), "." decimal mark, "" for null. */
export function formatNumberInput(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  const r = +v.toPrecision(12);
  return String(Object.is(r, -0) ? 0 : r);
}

/** v + delta without float noise. */
export function stepValue(v: number, delta: number): number {
  return +(v + delta).toPrecision(12);
}

/** Recursive-descent evaluator for + − * / and parentheses. Returns null on any syntax error. */
function evaluate(src: string): number | null {
  let i = 0;
  const peek = () => src[i];

  const number = (): number | null => {
    const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i));
    if (!m) return null;
    i += m[0].length;
    return Number(m[0]);
  };
  const factor = (): number | null => {
    const c = peek();
    if (c === '+' || c === '-') {
      i += 1;
      const f = factor();
      return f === null ? null : c === '-' ? -f : f;
    }
    if (c === '(') {
      i += 1;
      const e = expr();
      if (e === null || peek() !== ')') return null;
      i += 1;
      return e;
    }
    return number();
  };
  const term = (): number | null => {
    let left = factor();
    while (left !== null && (peek() === '*' || peek() === '/')) {
      const op = src[i++];
      const right = factor();
      if (right === null) return null;
      left = op === '*' ? left * right : left / right;
    }
    return left;
  };
  const expr = (): number | null => {
    let left = term();
    while (left !== null && (peek() === '+' || peek() === '-')) {
      const op = src[i++];
      const right = term();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const v = expr();
  return i === src.length ? v : null;
}
