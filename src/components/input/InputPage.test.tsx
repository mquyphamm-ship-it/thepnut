/**
 * Smoke renders of the input page (server markup, no DOM): the whole page inside <AppProvider> for the reference
 * input, every preset and a few broken inputs, in both languages. The design is fed through a localStorage stub,
 * the way the app loads it.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, STORAGE_KEYS } from '../../app/store';
import { REFERENCE_INPUT } from '../../core/defaults';
import { calculate } from '../../core/engine';
import { PRESETS } from '../../core/presets';
import type { DesignInput, Lang } from '../../core/types';
import InputPage from '../../pages/InputPage';
import { setActiveSection } from './activeSection';
import { AnalyseBar } from './AnalyseBar';
import { SECTION_IDS } from './model';
import { PlanPreview } from './PlanPreview';
import { PresetPicker } from './PresetPicker';
import { STRINGS } from './strings';
import { ValidationPanel } from './ValidationPanel';

function stubStorage(input: DesignInput, lang: Lang = 'vi') {
  const store: Record<string, string> = { [STORAGE_KEYS.input]: JSON.stringify(input), [STORAGE_KEYS.lang]: lang };
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  });
}

/** The page shows one group at a time (tabs): the markup of every tab, one after the other. */
function renderPage(input: DesignInput, lang: Lang = 'vi', node = <InputPage />): string {
  stubStorage(input, lang);
  const out: string[] = [];
  for (const id of SECTION_IDS) {
    setActiveSection(id);
    out.push(renderToStaticMarkup(<AppProvider>{node}</AppProvider>));
  }
  setActiveSection('materials');
  return out.join('');
}

const BAD = /NaN|undefined|Infinity|\[object Object\]/;
/** Text as the server markup escapes it. */
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** The visible text of server markup (numbers are wrapped in mono spans). */
const text = (html: string) => html.replace(/<[^>]+>/g, '');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('InputPage (smoke)', () => {
  it('renders the reference example with every group, the plan and the quick result', () => {
    const html = renderPage(REFERENCE_INPUT);
    expect(html).not.toMatch(BAD);
    const s = STRINGS.vi;
    for (const title of Object.values(s.section)) expect(html).toContain(esc(title));
    expect(html).toContain('ip-s-materials');
    expect(html).toContain('ip-s-burst');
    expect(html).toContain('class="pv"');
    expect(html).toContain('>P1<');
    expect(html).toContain('>P2<');
    expect(html).toContain('53.96°');
    expect(html).toContain(s.analyseReady);
    expect(html).toContain('aria-keyshortcuts="Control+Enter"');
    // the reference example is the first preset: its name in the preset row
    expect(html).toContain(`title="${esc(PRESETS[0].title.vi)}"`);
    expect(html).not.toContain('aria-invalid="true"');
  });

  it.each(PRESETS.map((p) => [p.id, p.input] as const))('renders preset %s without broken numbers', (_id, input) => {
    for (const lang of ['vi', 'en'] as const) {
      const html = renderPage(input, lang);
      expect(html).not.toMatch(BAD);
      const preset = PRESETS.find((p) => p.input === input)!;
      expect(html).toContain(`title="${esc(preset.title[lang])}"`);
      for (const p of calculate(input).input.piles) expect(html).toContain(`>${p.id}<`);
    }
  });

  it('shows the blocking errors, marks the fields and locks the analysis', () => {
    // stored designs go through JSON (NaN would come back as the reference value): use values JSON keeps
    const broken: DesignInput = { ...REFERENCE_INPUT, D: 0, H: 100 };
    const html = renderPage(broken);
    expect(html).not.toMatch(BAD);
    const s = STRINGS.vi;
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain(s.blocking);
    // the field buttons of the input check; "go to the first error" lives only in the quick result ("Sửa n lỗi")
    expect(html).toContain(esc(s.fieldsToFix));
    expect(html).toContain('aria-disabled="true"');
    const n = calculate(broken).errors.length;
    // "Chưa có kết quả: còn n lỗi ở nhóm …" and "Sửa n lỗi"
    expect(text(html)).toContain(esc(s.analyseLocked(n, null).slice(0, -1)));
    expect(text(html)).toContain(esc(s.fixErrors(n)));
    expect(text(html)).toContain(esc(s.thetaPending));
  });

  it('renders overlapping custom piles and a column outside a manual cap', () => {
    const custom: DesignInput = {
      ...REFERENCE_INPUT,
      arrangement: 'CUSTOM',
      piles: [
        { id: 'P1', x: -950, y: 0 },
        { id: 'P2', x: 950, y: 0 },
        { id: 'P3', x: 1000, y: 100 },
      ],
    };
    const html = renderPage(custom, 'en');
    expect(html).not.toMatch(BAD);
    expect(html).toContain('is-bad');
    expect(html).toContain(STRINGS.en.addPile);
    const outside = renderPage({ ...REFERENCE_INPUT, autoSize: false, L: 2600, B: 400 });
    expect(outside).not.toMatch(BAD);
    expect(outside).toContain('pv-col is-bad');
  });

  it('renders TCVN, AS 3600 and ACI inputs with moments, R_d and a pitch override', () => {
    const cases: DesignInput[] = [
      { ...REFERENCE_INPUT, standard: 'TCVN', concreteCap: 30, concretePile: 30, steel: 400, pileType: 'BORED', boredPileReduction: true, Mx: 200, My: 300, pileCapacity: 2600, includeSelfWeight: true },
      { ...REFERENCE_INPUT, standard: 'AS3600', concreteCap: 40, concretePile: 40, steel: 500, pileShape: 'CIRCULAR', arrangement: 'P5', sMaxOverride: 150 },
      { ...REFERENCE_INPUT, standard: 'ACI318', concreteCap: 35, concretePile: 35, steel: 420, arrangement: 'P9', sx: 1200, sy: 1200, cover: 40 },
    ];
    for (const input of cases) {
      const html = renderPage(input);
      expect(html).not.toMatch(BAD);
    }
  });

  it('lists the 2.5D pile-spacing advice in the input check instead of "no warnings"', () => {
    const s = STRINGS.vi;
    const tight: DesignInput = { ...REFERENCE_INPUT, sx: 900 };
    const html = renderPage(tight, 'vi', <ValidationPanel />);
    expect(html).not.toMatch(BAD);
    expect(html).not.toContain(esc(s.allGood));
    // the count in mono, glued to its word: "1 cảnh báo" (no-break space)
    expect(text(html)).toContain(esc(s.statusWarnings(1)));
    expect(s.statusWarnings(1).startsWith('1 ')).toBe(false);
    expect(text(html)).toContain('2.5D');
    const ok = renderPage(REFERENCE_INPUT, 'vi', <ValidationPanel />);
    expect(ok).toContain(esc(s.allGood));
  });

  it('labels the quick result in sentence case and explains the plan numbers', () => {
    const html = renderPage(REFERENCE_INPUT, 'vi');
    const s = STRINGS.vi;
    expect(html).toContain(`>${esc(s.thetaMin)}<`);
    const checks = calculate(REFERENCE_INPUT).checks;
    expect(text(html)).toContain(esc(s.summaryChecks(checks.filter((c) => c.status !== 'fail').length, checks.length)));
    expect(html).toContain(esc(s.legendR));
  });

  it('says that the bursting pitch override applies to the Y bars only (engine: layoutY)', () => {
    for (const lang of ['vi', 'en'] as const) {
      const html = renderPage(REFERENCE_INPUT, lang);
      // the text up to the standard's value: "Chỉ áp dụng cho thanh Y (phương B). Để trống = theo EC2"
      const lead = STRINGS[lang].sMaxHintY('EC2', 'V', 'C').split(':')[0];
      expect(html).toContain(esc(lead));
    }
  });

  it('sets every number of the quick result and the pile table in mono, with a true minus sign', () => {
    for (const lang of ['vi', 'en'] as const) {
      const html = renderPage(REFERENCE_INPUT, lang);
      // words of a key figure (.w) never carry its digits: "8Φ25 · 2 hàng" keeps the 2 in the mono face
      expect(html).not.toMatch(/class="w">[^<]*\d/);
      // generated coordinates: '−950' (U+2212), not the ASCII hyphen
      expect(html).toContain('>−950<');
      expect(html).not.toContain('>-950<');
      // the arrangement tiles show the pile count only; the layout code is in the tooltip and the accessible name
      expect(html).toContain(`aria-label="${esc(lang === 'vi' ? '2 cọc (P2)' : '2 piles (P2)')}"`);
    }
  });

  it('renders the right-column parts on their own', () => {
    for (const node of [<AnalyseBar key="a" />, <PlanPreview key="p" hover="P1" onHover={() => {}} />, <ValidationPanel key="v" />, <PresetPicker key="r" />]) {
      const html = renderPage(REFERENCE_INPUT, 'en', node);
      expect(html).not.toMatch(BAD);
      expect(html.length).toBeGreaterThan(100);
    }
  });

  it('shows one group at a time: the tab of the group is selected and controls the panel', () => {
    stubStorage(REFERENCE_INPUT);
    for (const id of SECTION_IDS) {
      setActiveSection(id);
      const html = renderToStaticMarkup(<AppProvider><InputPage /></AppProvider>);
      expect(html).toContain(`id="ip-s-${id}"`);
      for (const other of SECTION_IDS.filter((o) => o !== id)) expect(html).not.toContain(`id="ip-s-${other}"`);
      expect(html).toMatch(new RegExp(`id="ip-tab-${id}"[^>]*aria-selected="true"|aria-selected="true"[^>]*id="ip-tab-${id}"`));
      expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
      expect(html).toContain('role="tabpanel"');
    }
    setActiveSection('materials');
  });
});
