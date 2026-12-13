/**
 * Pure display helpers of the selection card (src/bim/ui/SelectionCard.tsx): symbol markup inside the model's texts,
 * prose vs number values, the key figures of an element, clause references, the ratio shown in an element's status
 * pill and a machine's presence at t.
 * Display only: nothing here changes an engineering value or a check result.
 */
import { localizeRef } from '../../components/analysis/localizeRef';
import type { Check } from '../../core/types';
import { machineWorking } from '../time';
import type { Activity, BimCategory, BimElement, BimModel, BimProp, Lang, Txt } from '../types';

// ─────────────────────────────────────────────────────────────────────────────
// Symbol markup in texts ('A_req = T/f_yd', 'T ≤ T_{b,cr}/2')
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A lone symbol letter (optionally primed) followed by an un-braced subscript: 'A_req', 'T_b,cr', 'σ_lim', "f'_c".
 * The letter must not follow another letter or digit, so identifiers such as 'PILE_TENSION' are left alone.
 */
const LOOSE_SUB = /(^|[^\p{L}\p{N}_])(\p{L}['′]?)_(?!\{)([\p{L}\p{N}]+(?:,[\p{L}\p{N}]+)*)/gu;

/** 'A_req = T/f_yd' → 'A_{req} = T/f_{yd}', 'T_b,cr/2' → 'T_{b,cr}/2'; braced markup is kept as it is. */
export function braceSubscripts(s: string): string {
  return s.replace(LOOSE_SUB, (_m, pre: string, base: string, sub: string) => `${pre}${base}_{${sub}}`);
}

/** A symbol token of the braced markup: base letter (optionally primed) + one or more _{…} / ^{…} groups. */
const TOKEN = /(\p{L}['′]?(?:[_^]\{[^}]*\})+)/u;

export interface TextRun {
  text: string;
  /** The run is symbol markup for renderSymbol (src/ui/symbol.tsx); otherwise plain text. */
  symbol: boolean;
}

/** Splits a text into plain runs and symbol tokens. Plain text is never sent to renderSymbol (it would turn ' into ′). */
export function symbolRuns(s: string): TextRun[] {
  const parts = braceSubscripts(s).split(TOKEN);
  const out: TextRun[] = [];
  parts.forEach((text, i) => {
    if (text) out.push({ text, symbol: i % 2 === 1 });
  });
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Prose vs number values
// ─────────────────────────────────────────────────────────────────────────────

/** Unit words of three letters or more that may follow a number ('18.47 MPa', '12.5 M VND'). */
const UNIT_WORDS: ReadonlySet<string> = new Set(['MPa', 'kPa', 'GPa', 'kNm', 'VND']);

/**
 * A value is prose (UI font) rather than a number with its unit (mono): it holds a word of three letters or more that
 * is not a unit. '2300.0 kN', '18.47 MPa', '6Φ16', 'B25 (M350)' → false; 'Máy thi công (minh họa)', 'Tròn' → true.
 */
export function isProse(s: string): boolean {
  for (const m of braceSubscripts(s).replace(/[_^]\{[^}]*\}/g, '').matchAll(/\p{L}{3,}/gu)) if (!UNIT_WORDS.has(m[0])) return true;
  return false;
}

// ─────────────────────────────────────────────────────────────────────────────
// Status pill ratio
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Ratio shown next to an element's status pill: the largest finite ratio among the element's own checks that carry
 * the element's (worst) status, so a FAIL pill shows the failing check's ratio, not the strut stress ratio that
 * colours the strut (model.ts keeps el.ratio = σ/σ_lim for struts; this does not change it).
 * When no check carries that status (a pile in tension is 'warn' without a warn check), the largest finite ratio of
 * its checks; without checks, el.ratio. Null when there is no finite ratio to show.
 */
export function governingRatio(
  el: Pick<BimElement, 'status' | 'ratio' | 'checkIds'>,
  checks: readonly Pick<Check, 'id' | 'ratio' | 'status'>[],
): number | null {
  return governing(el, checks).ratio;
}

/**
 * The governing ratio and the check it comes from (governingRatio), so the card can say which check it is; check is
 * null when the ratio is el.ratio (an element without checks) or when there is no finite ratio.
 */
export function governing<C extends Pick<Check, 'id' | 'ratio' | 'status'>>(el: Pick<BimElement, 'status' | 'ratio' | 'checkIds'>, checks: readonly C[]): { ratio: number | null; check: C | null } {
  const ids = el.checkIds ?? [];
  const own = ids.length ? checks.filter((c) => ids.includes(c.id)) : [];
  if (own.length) {
    const setting = el.status ? own.filter((c) => c.status === el.status) : [];
    const pool = (setting.length ? setting : own).filter((c) => Number.isFinite(c.ratio));
    if (!pool.length) return { ratio: null, check: null };
    const top = pool.reduce((a, c) => (c.ratio > a.ratio ? c : a));
    return { ratio: top.ratio, check: top };
  }
  return { ratio: el.ratio != null && Number.isFinite(el.ratio) ? el.ratio : null, check: null };
}

/** A minus sign (U+2212) instead of the hyphen-minus before a number: '-950 mm' → '−950 mm' (display only). */
export const minusSign = (s: string): string => s.replace(/(^|[\s(=×/])-(?=\d)/g, '$1−');

// ─────────────────────────────────────────────────────────────────────────────
// Machines: on site only while one of their activities runs (as drawn by the viewport)
// ─────────────────────────────────────────────────────────────────────────────

/** Null for an element that is not a machine; else the activity it works on at t (null = not on site). */
export function machinePresence(model: Pick<BimModel, 'activities'>, el: Pick<BimElement, 'geometry'>, t: number): { working: Activity | null } | null {
  if (el.geometry.kind !== 'machine') return null;
  return { working: machineWorking(model, el.geometry.machine, t) };
}

// ─────────────────────────────────────────────────────────────────────────────
// Key figures of the selection card and clause references
// ─────────────────────────────────────────────────────────────────────────────

export interface FeaturedSpec {
  /** The prop's symbol (BimProp.symbol). */
  symbol: string;
  /** Short label of the key figure (the prop label is too long for a 96 px column). */
  label: Txt;
}

/** Key figures of each kind of element, by the symbol of the prop that holds them (model.ts). */
export const FEATURED: Partial<Record<BimCategory, readonly FeaturedSpec[]>> = {
  pile: [
    { symbol: 'R', label: { vi: 'Phản lực', en: 'Reaction' } },
    { symbol: 'R_{SLS}', label: { vi: 'Phản lực', en: 'Reaction' } },
  ],
  strut: [
    { symbol: 'C', label: { vi: 'Lực nén', en: 'Force' } },
    { symbol: 'θ', label: { vi: 'Góc', en: 'Angle' } },
    { symbol: 'σ/σ_{lim}', label: { vi: 'Tỷ số ứng suất', en: 'Stress ratio' } },
  ],
  bottomX: [
    { symbol: 'n', label: { vi: 'Số thanh', en: 'Bars' } },
    { symbol: 'z', label: { vi: 'Cao độ', en: 'Level' } },
    { symbol: 'A_{s}/A_{s,prov}', label: { vi: 'Diện tích', en: 'Area' } },
  ],
  burstX: [
    { symbol: 'n', label: { vi: 'Mỗi lớp', en: 'Per layer' } },
    { symbol: 'z', label: { vi: 'Cao độ', en: 'Level' } },
    { symbol: 'A_{design}/A_{prov}', label: { vi: 'Diện tích', en: 'Area' } },
  ],
  tie: [
    { symbol: 'T_{X}', label: { vi: 'Lực giằng', en: 'Tie force' } },
    { symbol: 'T_{Y}', label: { vi: 'Lực giằng', en: 'Tie force' } },
  ],
  force: [
    { symbol: 'T_{in}', label: { vi: 'Trong mặt phẳng', en: 'In-plane' } },
    { symbol: 'T_{out}', label: { vi: 'Ngoài mặt phẳng', en: 'Out-of-plane' } },
  ],
  cap: [
    { symbol: 'V', label: { vi: 'Bê tông', en: 'Concrete' } },
    { symbol: 'z', label: { vi: 'Cánh tay đòn', en: 'Lever arm' } },
  ],
  column: [
    { symbol: 'N_{ULS}', label: { vi: 'Lực dọc', en: 'Axial force' } },
    { symbol: 'N_{SLS}', label: { vi: 'Lực dọc', en: 'Axial force' } },
  ],
};
FEATURED.bottomY = FEATURED.bottomX;
FEATURED.burstY = FEATURED.burstX;

/** The key figures of an element: its featured props that exist, in FEATURED order. */
export function featuredProps(el: Pick<BimElement, 'category' | 'props'>): { spec: FeaturedSpec; prop: BimProp }[] {
  const out: { spec: FeaturedSpec; prop: BimProp }[] = [];
  for (const spec of FEATURED[el.category] ?? []) {
    const prop = el.props.find((p) => p.symbol === spec.symbol);
    if (prop) out.push({ spec, prop });
  }
  return out;
}

/**
 * A clause reference as shown: the engine writes it once ('TCVN 5574:2018 Bảng 7', 'EN 1992-1-1 6.5.4(4)b (k = 1.0,
 * theo tool 20/11)'); in English localizeRef translates the table word, the subscript words and the tool note.
 */
export function clauseText(clause: string, lang: Lang): string {
  return localizeRef(clause, lang);
}

/** C-C-C / C-C-T node names with non-breaking hyphens (U+2011), so a line never breaks inside them. */
export const nodeNames = (s: string): string => s.replace(/\bC-C-([CT])\b/g, 'C‑C‑$1');
