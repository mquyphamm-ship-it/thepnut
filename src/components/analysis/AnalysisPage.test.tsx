/**
 * Smoke renders of the analysis page (server markup, no DOM): the whole page inside <AppProvider> for the reference
 * input and every preset, in both languages, plus an invalid input. The design is fed through a localStorage stub,
 * the way the app loads it.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, STORAGE_KEYS } from '../../app/store';
import { REFERENCE_INPUT } from '../../core/defaults';
import { PRESETS } from '../../core/presets';
import type { DesignInput, Lang } from '../../core/types';
import AnalysisPage from '../../pages/AnalysisPage';
import { S } from './strings';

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

function renderPage(input: DesignInput, lang: Lang = 'vi'): string {
  stubStorage(input, lang);
  return renderToStaticMarkup(
    <AppProvider>
      <AnalysisPage />
    </AppProvider>,
  );
}

const BAD = /NaN|undefined|Infinity|\[object Object\]/;
/** Text as the server markup escapes it. */
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const count = (html: string, needle: string) => html.split(needle).length - 1;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AnalysisPage (smoke)', () => {
  it('opens on the design name with one verdict pill, the key figures, the checks nearest the limit and a closed note', () => {
    const html = renderPage(REFERENCE_INPUT);
    const s = S.vi;
    expect(html).not.toMatch(BAD);
    // header: the design name is the page title, one pill, no BIM button
    expect(html).toContain('an-head-title');
    expect(html).toContain(esc(REFERENCE_INPUT.name ?? ''));
    expect(count(html, 'an-head-pill')).toBe(1);
    expect(html).toContain(`>${s.statusOk}</span>`);
    expect(html).not.toContain('Mô phỏng BIM 4D');
    expect(html).toContain(esc(s.autoFix));
    expect(html).toContain(esc(s.print));
    // one key-figure sheet with four figures
    expect(count(html, 'class="ui-kf"')).toBe(4);
    expect(html).toContain('53.96');
    // the side column: checks (nearest the limit first) and the vibrator gap
    expect(html).toContain('an-side');
    expect(html).toContain(esc(s.nearTitle));
    expect(html).toContain('an-vib');
    // the note: seven sections, all closed on screen, the notes and the ten assumptions last
    expect(count(html, 'class="an-rs')).toBeGreaterThanOrEqual(7);
    expect(html).not.toMatch(/class="[^"]*an-rs[^"]*"[^>]*>[\s\S]{0,200}aria-expanded="true"/);
    const report = html.slice(html.indexOf('an-rep-body'));
    expect(count(report.slice(0, report.indexOf('an-notes')), 'aria-expanded="false"')).toBe(7);
    expect(html).toContain('an-notes');
    expect(count(html.slice(html.indexOf('an-num-list')), '<li>')).toBeGreaterThanOrEqual(10);
    // the old notes card is gone (merged into the note)
    expect(html).not.toContain('an-notes-card');
  });

  it('renders in English with the same structure', () => {
    const html = renderPage(REFERENCE_INPUT, 'en');
    const s = S.en;
    expect(html).not.toMatch(BAD);
    expect(html).toContain(esc(s.nearTitle));
    expect(html).toContain(esc(s.print));
    expect(html).toContain(esc(s.report));
    expect(html).not.toContain(esc(S.vi.nearTitle));
  });

  it('renders every preset in both languages without NaN or undefined', () => {
    for (const p of PRESETS) {
      for (const lang of ['vi', 'en'] as const) {
        const html = renderPage(p.input, lang);
        expect(html, `${p.id} ${lang}`).not.toMatch(BAD);
        expect(html, `${p.id} ${lang}`).toContain('an-head-title');
      }
    }
  }, 60_000);

  it('shows the invalid-input card with the way back when the engine rejects the input', () => {
    const html = renderPage({ ...REFERENCE_INPUT, H: -1 });
    const s = S.vi;
    expect(html).toContain('an-invalid');
    expect(html).toContain(esc(s.invalidTitle));
    expect(html).toContain(esc(s.invalidBack));
    expect(html).not.toContain('an-board');
  });
});
