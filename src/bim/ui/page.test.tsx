/**
 * Smoke render of the whole 4D page "Thi công & truyền lực" (src/pages/BimPage.tsx) inside the app provider,
 * server-side (node, no WebGL): the lazily loaded viewport shows its static skeleton, everything around it must render
 * with the real model builder — the rail, the toolbar, the ready card and the timeline — without NaN / undefined, in
 * correct Vietnamese and English, and without the vocabulary of the former Revit-like workspace.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../../app/store';
import BimPage from '../../pages/BimPage';
import { fixtureModel } from './fixture';
import { Rail } from './Rail';

const clean = (out: string) => {
  expect(out).not.toMatch(/NaN|undefined|Infinity|\[object Object\]/);
  return out;
};

function stubStorage(lang: 'vi' | 'en') {
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (k === 'pilecap.v2.lang' ? lang : null),
    setItem: () => {},
    removeItem: () => {},
  });
}

function render(lang: 'vi' | 'en' = 'vi') {
  stubStorage(lang);
  return clean(
    renderToStaticMarkup(
      <AppProvider>
        <BimPage />
      </AppProvider>,
    ),
  );
}

/** Visible text of server markup (tags dropped, the few entities React writes decoded). */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

/** Words of the former workspace that must not come back (acceptance of the 4D page). */
const RETIRED = [/\bVV\b/, /Section Box/i, /X-Ray/, /Khung dây/, /Gantt/, /\bWBS\b/, /Trình duyệt dự án/, /Thuộc tính/, /\bEH\b/, /\bHI\b/, /\bHR\b/, /Hoàn thành/, /Revit/, /BIM 4D/];

afterEach(() => vi.unstubAllGlobals());

describe('BimPage', () => {
  it('renders the page around the (lazy) viewport with the open design', () => {
    const out = render();
    const t = text(out);
    expect(out).toContain('aria-label="Mô phỏng thi công và truyền lực"');
    expect(t).toContain('Thi công & truyền lực');
    expect(t).toContain('Về phân tích');
    // the rail: six steps with their figures, the element list, the illustrative note
    expect(t).toContain('Các bước');
    for (const c of ['Cọc', 'Hố móng', 'Thép đáy', 'Thép bursting', 'Đổ bê tông', 'Truyền lực']) expect(t).toContain(c);
    expect(t).toMatch(/R = 2300 kN/u);
    expect(t).toMatch(/Cấu kiện \(\d+\)/u);
    expect(t).toContain('Cột C1 (đoạn chờ)');
    expect(t).toContain('Tiến độ, máy thi công và công trường là minh họa.');
    expect(t).toContain('Xem giả định');
    // the toolbar: layers, views, the cut
    for (const w of ['Bê tông trong suốt', 'Giàn ảo', 'Cốt thép', 'Công trường', '3D', 'Đứng', 'Cạnh', 'Bằng', 'Cắt đài']) expect(t).toContain(w);
    // the ready card (top-left), never a centred intro or a load chip
    expect(t).toContain('Đài Đ1 đã thi công xong');
    expect(t).toContain('Phát từ ngày 0');
    expect(t).toContain('Xem truyền lực');
    expect(t).toMatch(/N = 4600 kN/u);
    // the static skeleton of the lazy viewport
    expect(t).toContain('Đang dựng mô hình 3D của đài Đ1…');
    // the timeline
    expect(out).toContain('role="slider"');
    expect(t).toContain('Tiến độ & chi phí');
    expect(t).toMatch(/Ngày \d+(\.\d+)? \/ \d+/u);
    // never the fallback of a failed build
    expect(t).not.toContain('Chưa dựng được mô hình 3D');
    expect(t).not.toContain('Thiết kế đang mở có lỗi số liệu');
    for (const w of RETIRED) expect(t).not.toMatch(w);
  });

  it('renders in English', () => {
    const out = render('en');
    const t = text(out);
    expect(out).toContain('aria-label="Construction and load path simulation"');
    expect(t).toContain('Construction & load path');
    expect(t).toContain('Back to analysis');
    expect(t).toContain('Cap Đ1 is built');
    expect(t).toContain('Play from day 0');
    expect(t).toContain('Watch the load path');
    expect(t).toContain('Schedule & cost');
    for (const w of ['Transparent concrete', 'Front', 'Side', 'Top', 'Cut the cap']) expect(t).toContain(w);
    for (const w of RETIRED) expect(t).not.toMatch(w);
  });

  it('keeps Vietnamese diacritics intact in the rail and the element list (fixture row "Cọc · Cạnh · Lực · Cột")', () => {
    stubStorage('vi');
    const model = fixtureModel();
    const row = 'Cọc · Cạnh · Lực · Cột';
    model.byId['pile:P1'] = { ...model.byId['pile:P1'], name: { vi: row, en: 'Pile · Side · Force · Column' } };
    model.elements = model.elements.map((e) => model.byId[e.id] ?? e);
    const out = clean(
      renderToStaticMarkup(
        <AppProvider>
          <Rail model={model} current={1} phases={{}} selectedId={null} hoveredId={null} source="current" sourceOptions={[{ value: 'current', label: 'Thiết kế đang mở' }]} onSource={() => {}} onBack={() => {}} dispatch={() => {}} />
        </AppProvider>,
      ),
    );
    const t = text(out);
    expect(t).toContain(row);
    expect(t.normalize('NFC')).toContain(row.normalize('NFC'));
    // the precomposed letters are kept (no decomposed marks, no stripped accents)
    for (const w of ['Cọc', 'Cạnh', 'Lực', 'Cột']) expect(t).toContain(w.normalize('NFC'));
    expect(t).not.toMatch(/̣|́|̀/u);
    expect(t).toContain('Đài & cột');
    expect(t).toContain('Cột đoạn chờ');
  });
});
