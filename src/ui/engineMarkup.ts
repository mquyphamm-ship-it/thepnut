/**
 * Engine text, pure part (the components are in engineText.tsx).
 *
 * The engine and the models write symbols loosely ('a_bottom', 'f_ck', 'N_ULS', 'T_b,cr') and numbers with their
 * units ('2600 mm', '53.96°', '−12.5 kN·m', '8Φ25 a150', 'C40/50'). These helpers cut such text into runs the UI can
 * render: symbols with real subscripts (renderSymbol), numbers in the mono face, glued to their unit.
 * Display only: no value is parsed, rounded or changed.
 */

/** A letter that can carry a subscript: Latin or Greek (σ, θ, φ, Φ, τ, ρ, ε, γ, Δ …). */
const SYM_LETTER = String.raw`A-Za-zΑ-Ωα-ω`;

/** Loose symbol: one letter (not inside a word), '_', then letters/digits, optionally comma-separated ('b,cr'). */
const LOOSE_SYMBOL = new RegExp(String.raw`(?<![\p{L}\p{N}_])([${SYM_LETTER}])_([A-Za-z0-9]+(?:,[A-Za-z0-9]+)*)`, 'gu');

/**
 * Turns engine-style symbols into the report markup, so they render like the field symbols:
 * 'a_bottom' → 'a_{bottom}', 'f_ck' → 'f_{ck}', 'N_ULS' → 'N_{ULS}', 'T_b,cr' → 'T_{b,cr}'.
 * Already-braced symbols ('σ_{c}') and words with underscores ('PILE_TENSION') stay as they are.
 */
export function engineMarkup(text: string): string {
  return text.replace(LOOSE_SYMBOL, '$1_{$2}');
}

/** A number token (with its unit) or the plain text between numbers. */
export type NumToken =
  | { kind: 'text'; text: string }
  | {
      kind: 'num';
      /** The whole token as written: '2600 mm', '8Φ25 a150', 'C40/50'. */
      text: string;
      /** The number part: '2600', '−12.5', '8Φ25 a150', 'C40/50'. */
      value: string;
      /** What separated the number from its unit in the source ('' when glued, as in '53.96°'). */
      sep: string;
      /** The unit, '' when there is none. */
      unit: string;
    };

/** Units glued to a number. Word units must end the word ('4 mặt' is not '4 m'). */
const UNIT = String.raw`(?:mm²|mm|m³|m²|m|kN·m|kN|MPa|kg|tr đ|M VND)(?![\p{L}\p{N}])|°|%`;

/**
 * One number token, never starting inside a word or a symbol ('P1', 'TĐX-1', 'f_{2cd}', the '6' of '10.3.6'):
 * - a bar mark: '8Φ25', '6 Φ 16', optionally with its pitch ' a150' / ' @150';
 * - a concrete class: 'C40/50';
 * - a signed decimal, thousands grouped by a narrow no-break space ('20 346'), dotted clause numbers ('10.3.6'),
 *   hyphen-joined codes and ranges ('1992-1-1'), a standard with its year ('5574:2018', '1992-1-1:2004'), with an
 *   optional unit after '', a space or a no-break space.
 * A whole number glued to a letter that is not a unit is a name, not a number: '3D' and '4D' stay text. A decimal
 * keeps its value ('2.5D' gives '2.5') and a glued unit is still a unit ('1300mm').
 */
const NUMBER = new RegExp(
  String.raw`(?<![\p{L}\p{N}_{^.\-\u2011])(?:` +
    String.raw`(?<bar>\d+\s?[ΦφØø]\s?\d+(?:\s?[a@]\s?\d+)?)` +
    String.raw`|(?<conc>C\d{2,3}\/\d{2,3})` +
    String.raw`|(?![+\-\u2212±]?\d+(?!(?:${UNIT}))\p{L})` +
    String.raw`(?<val>[+\-\u2212±]?(?:\d{1,3}(?:\u202f\d{3})+|\d+)(?:\.\d+)*(?:[\-\u2011]\d+(?:\.\d+)*)*(?::\d{4}(?!\d))?)` +
    String.raw`(?:(?<sep>[ \u00a0\u202f]?)(?<unit>${UNIT}))?` +
    ')',
  'gu',
);

/**
 * Cuts text into text and number tokens. Bar marks, concrete classes and numbers with their glued unit are each one
 * token: '4 lớp × 6Φ16' → ['4'] [' lớp × '] ['6Φ16']; '2600 mm' → one token (value '2600', unit 'mm').
 */
export function splitNumbers(text: string): NumToken[] {
  const out: NumToken[] = [];
  let last = 0;
  for (const m of text.matchAll(NUMBER)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ kind: 'text', text: text.slice(last, at) });
    const g = m.groups ?? {};
    if (g.val !== undefined) out.push({ kind: 'num', text: m[0], value: g.val, sep: g.unit ? (g.sep ?? '') : '', unit: g.unit ?? '' });
    else out.push({ kind: 'num', text: m[0], value: m[0], sep: '', unit: '' });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
  return out;
}

/** A symbol in markup form ('a_{bottom}', "f'_{c}", 'A_{s}^{2}'), never inside a word ('PILE_TENSION'). */
const SYMBOL = new RegExp(String.raw`(?<![\p{L}\p{N}_])[${SYM_LETTER}]['′]?(?:[_^](?:\{[^{}]*\}|[A-Za-z0-9]))+`, 'gu');

/** A run of engine text: a symbol (markup for renderSymbol), a number token or plain text. */
export type EngineRun = { kind: 'sym'; text: string } | NumToken;

/**
 * Engine text → runs: engineMarkup first, then symbols, then numbers in the text between symbols.
 * 'a_bottom ≥ 40 mm' → [sym 'a_{bottom}'] [' ≥ '] [num '40 mm'].
 */
export function engineRuns(text: string): EngineRun[] {
  const src = engineMarkup(text);
  const out: EngineRun[] = [];
  let last = 0;
  for (const m of src.matchAll(SYMBOL)) {
    const at = m.index ?? 0;
    if (at > last) out.push(...splitNumbers(src.slice(last, at)));
    out.push({ kind: 'sym', text: m[0] });
    last = at + m[0].length;
  }
  if (last < src.length) out.push(...splitNumbers(src.slice(last)));
  return out;
}

/** An equation kept on one line: rendered as one no-wrap span (span.ui-eq), its runs unchanged. */
export interface EquationRun<T> {
  kind: 'eq';
  runs: T[];
}

/** Relation characters that bind a symbol to its value. */
const REL = '[=≤≥≈<>]';
/** End of a text run: an optional left operand written in the text ('θ', '(T'), a space, a relation, a space. */
const REL_TAIL = new RegExp(String.raw`\S*[ \u00a0]${REL}[ \u00a0]$`, 'u');
/** Start of a text run: a space and a relation right after the previous run (a symbol), then a space or the end. */
const REL_HEAD = new RegExp(String.raw`^[ \u00a0]${REL}(?=[ \u00a0]|$)`, 'u');

/**
 * Keeps each equation on one line, so a symbol never wraps away from its value ('θ' / '= 53.96°', 'R =' / '2300 kN',
 * 'T_L' / '= 593 kN'). The runs are grouped, never rewritten: every character, the plain spaces included, is passed
 * through as it is (display only; the text content stays 'C = 2844 kN').
 * - A text run that ends with a relation (' = ', ' ≤ ', ' ≥ ', ' ≈ ', ' < ', ' > ') right before a number or a symbol
 *   is cut before its left operand; that operand, the relation and the next run become one group:
 *   'at θ = ' + '53.96°' → 'at ' + [eq 'θ = ' '53.96°'].
 * - When the relation directly follows a symbol run, the symbol joins the group: [eq 'T_{L}' ' = ' '593 kN'].
 * - A relation that opens a text run right after a symbol stays with that symbol even when words follow:
 *   'T_{L}' + ' = lực tách' → [eq 'T_{L}' ' ='] + ' lực tách'.
 * Groups do not chain across a number ('14.2 MPa' / '≤ f_{cd}' may still wrap), so no group grows past one equation.
 */
export function glueRelations<T extends { kind: string; text: string }>(runs: readonly T[]): Array<T | EquationRun<T>> {
  const pieces: { run: T; joinPrev: boolean }[] = [];
  const piece = (from: T, text: string, joinPrev: boolean) => {
    if (text) pieces.push({ run: text === from.text ? from : { ...from, text }, joinPrev });
  };
  let joinNext = false;
  runs.forEach((r, i) => {
    if (r.kind !== 'text') {
      pieces.push({ run: r, joinPrev: joinNext });
      joinNext = false;
      return;
    }
    const afterSym = runs[i - 1]?.kind === 'sym';
    const beforeValue = runs[i + 1]?.kind === 'num' || runs[i + 1]?.kind === 'sym';
    const tail = beforeValue ? REL_TAIL.exec(r.text) : null;
    let head = tail ? r.text.slice(0, tail.index) : r.text;
    const opening = afterSym ? REL_HEAD.exec(head) : null;
    if (opening) {
      piece(r, opening[0], true);
      head = head.slice(opening[0].length);
    }
    if (!tail) {
      piece(r, head, false);
      return;
    }
    piece(r, head, false);
    // the relation follows the symbol run directly (' = ' is the whole run, or what is left of it)
    piece(r, tail[0], afterSym && !opening && head === '' && /^[ \u00a0]/u.test(tail[0]));
    joinNext = true;
  });
  const out: Array<T | EquationRun<T>> = [];
  let group: T[] | null = null;
  for (const { run, joinPrev } of pieces) {
    if (joinPrev && group) group.push(run);
    else {
      if (group) out.push(group.length > 1 ? { kind: 'eq', runs: group } : group[0]);
      group = [run];
    }
  }
  if (group) out.push(group.length > 1 ? { kind: 'eq', runs: group } : group[0]);
  return out;
}
