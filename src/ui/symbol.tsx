import type { ReactNode } from 'react';

/**
 * Renders the symbol markup used by the engine (MaterialRow.symbol, Check titles…):
 *   'f_{ck}' → f<sub>ck</sub>, "f'_{c}" → f′<sub>c</sub>, 'a_c' → a<sub>c</sub>, 'x^{2}' → x<sup>2</sup>.
 * Only `_` and `^` are special; braces group several characters.
 */
export function renderSymbol(src: string): ReactNode[] {
  const out: ReactNode[] = [];
  let text = '';
  let i = 0;
  let key = 0;
  const flush = () => {
    if (text) out.push(text.replace(/'/g, '′'));
    text = '';
  };
  while (i < src.length) {
    const ch = src[i];
    if ((ch === '_' || ch === '^') && i + 1 < src.length) {
      let body: string;
      if (src[i + 1] === '{') {
        const end = src.indexOf('}', i + 2);
        body = end < 0 ? src.slice(i + 2) : src.slice(i + 2, end);
        i = end < 0 ? src.length : end + 1;
      } else {
        body = src[i + 1];
        i += 2;
      }
      flush();
      const nested = renderSymbol(body);
      out.push(ch === '_' ? <sub key={key++}>{nested}</sub> : <sup key={key++}>{nested}</sup>);
      continue;
    }
    text += ch;
    i += 1;
  }
  flush();
  return out;
}

/** Plain-text form of the markup: 'f_{ck}' → 'f_ck', "f'_{c}" → "f'_c" (for copy-to-clipboard). */
export function symbolText(src: string): string {
  return src.replace(/([_^])\{([^}]*)\}/g, '$1$2');
}
