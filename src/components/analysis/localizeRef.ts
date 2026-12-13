/**
 * English display of the single-language reference text the engine writes into report rows and checks (display
 * layer only: the core strings and every value stay untouched).
 *
 *   'TCVN 5574:2018 Bảng 7'  → 'TCVN 5574:2018 Table 7'
 *   'f_{2cd,đầu cọc}'        → 'f_{2cd,head}'     (pile head)
 *   'R_{b,nút}'              → 'R_{b,node}'
 *   'R_{b,chống}'            → 'R_{b,strut}'
 *   'theo tool 20/11'        → 'per the tool 20/11'  (EC2 C-C-T clause; the 4D page's wording)
 *
 * Vietnamese text is returned as is. Also usable on the plain copy text of the note (reportToText: 'f_2cd,đầu cọc').
 */
import type { Lang } from '../../core/types';

/** Vietnamese subscript words of the engine's symbols and their English names. */
const SUBSCRIPTS: Record<string, string> = {
  'đầu cọc': 'head',
  nút: 'node',
  chống: 'strut',
};

// 'Bảng 19', 'Bảng 2.2.4' (any space before the number; \s also matches a no-break space)
const TABLE_RE = /Bảng(?=\s*\d)/g;
// a Vietnamese subscript word after a comma: 'f_{2cd,đầu cọc}', and in the plain copy text 'f_2cd,đầu cọc' (only these
// words, as whole words)
const SUB_RE = /,(đầu cọc|nút|chống)(?![\p{L}\p{M}])/gu;
// the note on a clause the approved tool sets ('EN 1992-1-1 6.5.4(4)b (k = 1.0, theo tool 20/11)'), as a whole phrase
const TOOL_RE = /(?<![\p{L}\p{M}])theo\s+tool(?![\p{L}\p{M}])/gu;

export function localizeRef(text: string, lang: Lang): string;
export function localizeRef(text: string | undefined, lang: Lang): string | undefined;
export function localizeRef(text: string | undefined, lang: Lang): string | undefined {
  if (!text || lang !== 'en') return text;
  return text
    .normalize('NFC')
    .replace(TABLE_RE, 'Table')
    .replace(SUB_RE, (_m, w: string) => `,${SUBSCRIPTS[w]}`)
    .replace(TOOL_RE, 'per the tool');
}
