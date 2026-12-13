/**
 * Smoke renders of the 4D page's parts (not the WebGL viewport) with the hand-made fixture model and with the real
 * model builder: nothing may print NaN / undefined, the key texts are there, and none of the former Revit-like
 * vocabulary comes back. Server rendering, node environment.
 */
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../../app/store';
import { quickY } from '../../components/drawings/geom';
import { REFERENCE_INPUT } from '../../core/defaults';
import { calculate } from '../../core/engine';
import { PRESETS } from '../../core/presets';
import { buildBimModel } from '../model';
import { activityById } from '../time';
import { DEFAULT_VISIBILITY, type BimModel } from '../types';
import { ChapterCard, StrutLegend } from './ChapterCard';
import { chapterSpans } from './chapters';
import { CutPanel } from './CutPanel';
import { fixtureModel } from './fixture';
import { elementPhases, fitRowHeight, focusActivityId, introTime, isSelectable, physicalProgress, ROLE_GROUPS, roleGroups, STM_CATEGORIES } from './logic';
import { Rail } from './Rail';
import { ScheduleDrawer } from './ScheduleDrawer';
import { SelectionCard } from './SelectionCard';
import { safeBuild } from './source';
import type { BimAction } from './state';
import { TimelineBar } from './TimelineBar';
import { ViewportSkeleton } from './ViewportSkeleton';
import { ViewportToolbar } from './ViewportToolbar';

const model = fixtureModel();
const dispatch = vi.fn<(a: BimAction) => void>();
const onOpenTab = vi.fn();
const act = (m: BimModel, id: string) => activityById(m, id as never)!;

const html = (node: ReactElement) => renderToStaticMarkup(node);
const clean = (out: string) => {
  expect(out).not.toMatch(/NaN|undefined|Infinity|\[object Object\]/);
  return out;
};
/** Visible text of server markup. */
const text = (out: string) => out.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'");
/** Words of the former workspace that must not come back. */
const RETIRED = [/\bVV\b/, /Section Box/i, /X-Ray/, /Khung dây/, /Gantt/, /\bWBS\b/, /Trình duyệt dự án/, /Thuộc tính/, /\bEH\b/, /\bHI\b/, /\bHR\b/, /Hoàn thành/, /Revit/];
const noRetired = (out: string) => {
  const t = text(out);
  for (const w of RETIRED) expect(t).not.toMatch(w);
  return out;
};

/** Renders inside the app provider with the English UI (language read from a stubbed localStorage). */
function htmlEn(node: ReactElement) {
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (k === 'pilecap.v2.lang' ? 'en' : null),
    setItem: () => {},
    removeItem: () => {},
  });
  try {
    return renderToStaticMarkup(<AppProvider>{node}</AppProvider>);
  } finally {
    vi.unstubAllGlobals();
  }
}

afterEach(() => {
  dispatch.mockClear();
  onOpenTab.mockClear();
});

const railProps = (m: BimModel, t: number) => ({
  model: m,
  current: 5,
  phases: elementPhases(m, t),
  selectedId: null,
  hoveredId: null,
  source: 'current',
  sourceOptions: [
    { value: 'current', label: 'Thiết kế đang mở' },
    { value: 'REF_2PILE', label: 'Ví dụ tool 2 cọc' },
  ],
  onSource: () => {},
  onBack: () => {},
  dispatch,
});

describe('rail', () => {
  it('head, six steps with their figures, the element list by role, the note and the assumptions', () => {
    const out = noRetired(clean(html(<Rail {...railProps(model, introTime(model))} />)));
    const t = text(out);
    expect(t).toContain('Về phân tích');
    expect(t).toContain('Thi công & truyền lực');
    expect(t).toContain('Mô hình');
    expect(t).toContain('Các bước');
    expect((out.match(/class="bim-step"/g) ?? []).length).toBe(6);
    expect((out.match(/aria-current="step"/g) ?? []).length).toBe(1);
    for (const c of ['Cọc', 'Hố móng', 'Thép đáy', 'Thép bursting', 'Đổ bê tông', 'Truyền lực']) expect(t).toContain(c);
    expect(t).toContain('đang xem');
    // the element list: engineering roles only, no site, pit, lean concrete, formwork or machines
    expect(t).toMatch(/Cấu kiện \(\d+\)/u);
    for (const g of ['Giàn ảo', 'Đài & cột']) expect(t).toContain(g);
    for (const id of ['site', 'excavation', 'lean', 'formwork', 'machine:excavator']) expect(out).not.toContain(`data-el-id="${id}"`);
    expect(out).toContain('data-el-id="strut:P1"');
    expect(t).toContain('chưa gia tải');
    expect(out).not.toContain('type="checkbox"'); // no eye buttons
    expect(t).toContain('Tiến độ, máy thi công và công trường là minh họa.');
    expect(t).toContain('Xem giả định');
    expect(t).toContain(model.assumptions[0].vi);
  });

  it('bar rows and layers read short under their group head; the full name stays in the tooltip', () => {
    const m = realModels[0];
    const out = clean(html(<Rail {...railProps(m, introTime(m))} />));
    const row = m.elements.find((e) => e.category === 'bottomX')!;
    expect(row.listName).toBeTruthy();
    const btn = out.match(new RegExp(`<button[^>]*data-el-id="${row.id}"[^>]*>(.*?)</button>`, 's'));
    expect(btn).toBeTruthy();
    expect(text(btn![1])).toContain(row.listName!.vi);
    expect(btn![0]).toContain(`title="${row.name.vi}`);
    expect(text(out)).toMatch(/Hàng 1 · phương X/u);
    // the list head counts what is listed
    const groups = roleGroups(m);
    const n = ROLE_GROUPS.reduce((k, g) => k + groups[g].length, 0);
    expect(text(out)).toContain(`Cấu kiện (${n})`);
    const en = text(clean(htmlEn(<Rail {...railProps(m, introTime(m))} />)));
    expect(en).toMatch(/Row 1 · X/u);
  });

  it('in English', () => {
    const t = text(clean(htmlEn(<Rail {...railProps(model, 0)} />)));
    for (const w of ['Back to analysis', 'Construction & load path', 'Steps', 'Piles', 'Load path', 'Show assumptions']) expect(t).toContain(w);
  });
});

describe('viewport toolbar', () => {
  it('layer toggles X / B / R / site, the views in the new order and "Cắt đài"', () => {
    const out = noRetired(clean(html(<ViewportToolbar style="shaded" visibility={DEFAULT_VISIBILITY} view="iso" modified={false} railOpen cutOpen={false} dispatch={dispatch} />)));
    const t = text(out);
    expect((out.match(/ui-swt/g) ?? []).length).toBe(4);
    for (const k of ['X', 'B', 'R', 'S']) expect(out).toContain(`aria-keyshortcuts="${k}"`);
    for (const w of ['Bê tông trong suốt', 'Giàn ảo', 'Cốt thép', 'Công trường', 'Cắt đài']) expect(t).toContain(w);
    const views = [...out.matchAll(/role="radio"[^>]*>([^<]*(?:<[^>]+>[^<]*)*?)<\/button>/g)].map((m) => text(m[1]).trim());
    expect(views).toEqual(['3D', 'Đứng', 'Cạnh', 'Bằng', 'Công trường']);
    expect(t).not.toContain('Hiện lại tất cả');
    const modified = text(clean(html(<ViewportToolbar style="xray" visibility={{ ...DEFAULT_VISIBILITY, strut: false }} view="top" modified railOpen={false} cutOpen dispatch={dispatch} />)));
    expect(modified).toContain('Hiện lại tất cả');
  });
});

describe('chapter card', () => {
  const spans = chapterSpans(model);

  it('the ready state: top-left card with "Phát từ ngày 0" and "Xem truyền lực", no meter', () => {
    const out = noRetired(clean(html(<ChapterCard model={model} t={introTime(model)} playing={false} ready dispatch={dispatch} onOpenTab={onOpenTab} />)));
    const t = text(out);
    expect(t).toContain('Đài Đ1 đã thi công xong');
    expect(t).toContain('Phát từ ngày 0');
    expect(t).toContain('Xem truyền lực');
    expect(t).toMatch(/xuống 2 cọc/u);
    expect(out).not.toContain('bim-meter');
  });

  it('each chapter: step line, title, sentence, figures and the drawing link', () => {
    const expected: [string, string, string][] = [
      ['piles', 'Cọc', 'Xem trên mặt bằng'],
      ['pit', 'Hố móng', 'Xem trên mặt đứng'],
      ['bottom', 'Thép đáy', 'Xem trên mặt bằng'],
      ['burst', 'Thép bursting', 'Xem trên mặt đứng'],
      ['concrete', 'Đổ bê tông', 'Xem mô hình 3D'],
      ['load', 'Truyền lực', 'Xem trên mặt đứng'],
    ];
    spans.forEach((sp, i) => {
      const out = noRetired(clean(html(<ChapterCard model={model} t={sp.start + 0.01} playing ready={false} dispatch={dispatch} onOpenTab={onOpenTab} />)));
      const t = text(out);
      expect(sp.id).toBe(expected[i][0]);
      expect(t).toContain(`Bước ${i + 1}/6`);
      expect(t).toContain(expected[i][1]);
      expect(t).toContain(expected[i][2]);
      expect(out).toContain('class="ui-kf"');
    });
  });

  it('the load path: the story at 35 % with a static meter, the end with the reactions and no "Hoàn thành"', () => {
    const load = act(model, 'load');
    const mid = clean(html(<ChapterCard model={model} t={load.start + 0.35 * load.duration} playing ready={false} dispatch={dispatch} onOpenTab={onOpenTab} />));
    expect(mid).toContain('role="progressbar"');
    expect(mid).toContain('aria-valuenow="35"');
    expect(text(mid)).toMatch(/Thanh chống dạng chai mang C = \d+\u00a0kN xuống cọc/u);
    const end = noRetired(clean(html(<ChapterCard model={model} t={model.duration} playing={false} ready={false} dispatch={dispatch} onOpenTab={onOpenTab} />)));
    expect(text(end)).toMatch(/Tải đi qua giàn ảo xuống 2 cọc: R = \d+\u00a0kN mỗi cọc\./u);
    // paused at the very start of the load (a step): nothing has moved yet, no meter
    const at0 = clean(html(<ChapterCard model={model} t={load.start} playing={false} ready={false} dispatch={dispatch} onOpenTab={onOpenTab} />));
    expect(at0).not.toContain('role="progressbar"');
  });

  it('the strut legend', () => {
    const t = text(clean(html(<StrutLegend />)));
    expect(t).toContain('Thanh chống');
    expect(t).toMatch(/85–100\u00a0?%/u);
  });

  it('in English', () => {
    const t = text(clean(htmlEn(<ChapterCard model={model} t={introTime(model)} playing={false} ready dispatch={dispatch} onOpenTab={onOpenTab} />)));
    expect(t).toContain('Cap Đ1 is built');
    expect(t).toContain('Play from day 0');
    expect(t).toContain('Watch the load path');
  });
});

describe('cut panel', () => {
  it('A–A: quick positions of the analysis cuts, the position, the section link', () => {
    const out = noRetired(clean(html(<CutPanel model={model} cut={{ kind: 'A', pos: quickY(model.result).mid }} dispatch={dispatch} onOpenTab={onOpenTab} />)));
    const t = text(out);
    for (const w of ['Không cắt', 'A–A (dọc L)', 'B–B (dọc B)', 'Giữa đài', 'Thanh biên', 'Ngoài cột', 'Xem mặt cắt A–A']) expect(t).toContain(w);
    expect(t).toMatch(/Mặt cắt tại y = [-−]?\d+[\s]mm/u);
    expect((out.match(/aria-pressed="true"/g) ?? []).length).toBe(1);
  });

  it('B–B and no cut', () => {
    const b = text(clean(html(<CutPanel model={model} cut={{ kind: 'B', pos: model.result.piles[0].x }} pileId="P1" dispatch={dispatch} onOpenTab={onOpenTab} />)));
    for (const w of ['Tim cọc', 'Giữa thanh chống', 'Tim cột', 'Xem mặt cắt B–B']) expect(b).toContain(w);
    expect(b).toMatch(/x = [-−]?\d+[\s]mm/u);
    const none = text(clean(html(<CutPanel model={model} cut={{ kind: 'none', pos: 0 }} dispatch={dispatch} onOpenTab={onOpenTab} />)));
    expect(none).toContain('Chọn A–A hoặc B–B');
  });

  it('compact beside a selection card: the cut buttons and quick positions only, a true minus sign', () => {
    const pos = -Math.abs(model.result.piles[0].x) || -600;
    const out = clean(html(<CutPanel model={model} cut={{ kind: 'B', pos }} compact dispatch={dispatch} onOpenTab={onOpenTab} />));
    const t = text(out);
    expect(out).toContain('data-compact');
    for (const w of ['A–A (dọc L)', 'B–B (dọc B)']) expect(t).toContain(w);
    expect(t).not.toContain('Mặt cắt tại');
    expect(t).not.toContain('Xem mặt cắt B–B');
    const full = text(clean(html(<CutPanel model={model} cut={{ kind: 'B', pos }} dispatch={dispatch} onOpenTab={onOpenTab} />)));
    expect(full).toMatch(/x = −\d+/u);
    expect(full).not.toMatch(/x = -\d/u);
  });
});

describe('timeline', () => {
  it('Play, ⟨ ⟩, six chapter segments with names, the day, the speed, counters and the schedule toggle', () => {
    const out = noRetired(clean(html(<TimelineBar model={model} t={0} playing={false} speed={1} scheduleOpen={false} dispatch={dispatch} />)));
    const t = text(out);
    expect(out).toContain('role="slider"');
    expect((out.match(/class="bim-seg"/g) ?? []).length).toBe(6);
    for (const c of ['Cọc', 'Hố móng', 'Thép đáy', 'Thép bursting', 'Đổ bê tông', 'Truyền lực']) expect(t).toContain(c);
    // every Play label stacked in one cell (constant width), the current one marked
    expect(out).toMatch(/class="bim-play-lbl"[^>]*><span data-on="">Phát<\/span><span>Tạm dừng<\/span><span>Phát lại<\/span>/);
    expect(out).toMatch(/aria-label="Bước trước"[^>]*aria-disabled="true"|aria-disabled="true"[^>]*aria-label="Bước trước"/);
    expect(t).toMatch(/Ngày 0\.0 \/ \d+/u);
    expect(t).toContain('1×');
    expect(t).toContain('m³');
    expect(t).toContain('kg');
    expect(t).toContain('tr đ');
    expect(t).toContain('Tiến độ & chi phí');
    expect(out).toContain('aria-pressed="false"');
    expect(out).not.toContain('<select');
    const end = clean(html(<TimelineBar model={model} t={model.duration} playing={false} speed={2} scheduleOpen dispatch={dispatch} />));
    expect(end).toMatch(/<span data-on="">Phát lại<\/span>/);
    expect(end).toMatch(/aria-label="Bước sau"[^>]*aria-disabled="true"|aria-disabled="true"[^>]*aria-label="Bước sau"/);
    expect(text(end)).toContain('2×');
    const playing = clean(html(<TimelineBar model={model} t={1} playing speed={1} scheduleOpen={false} dispatch={dispatch} />));
    expect(playing).toMatch(/<span data-on="">Tạm dừng<\/span>/);
  });
});

describe('element counter', () => {
  it('counts what the rail lists, without the strut-and-tie model', () => {
    for (const m of realModels) {
      const groups = roleGroups(m);
      const listed = ROLE_GROUPS.reduce((k, g) => k + groups[g].length, 0);
      const stm = ROLE_GROUPS.reduce((k, g) => k + groups[g].filter((e) => STM_CATEGORIES.has(e.category)).length, 0);
      expect(physicalProgress(m, m.duration).total).toBe(listed - stm);
      expect(physicalProgress(m, m.duration).built).toBe(listed - stm);
      expect(physicalProgress(m, 0).built).toBe(0);
    }
  });
});

describe('schedule drawer', () => {
  it('twelve task rows with #, task, duration and cost; the cost curve with its axis titles', () => {
    const out = noRetired(clean(html(<ScheduleDrawer model={model} t={act(model, 'pour').start + 0.5} dispatch={dispatch} />)));
    const t = text(out);
    expect((out.match(/class="bim-grow"/g) ?? []).length).toBe(12);
    for (const w of ['Tiến độ & chi phí', 'Thời lượng là giả định minh họa', '#', 'Công việc', 'Thời lượng', 'Chi phí', 'Chi phí lũy kế, triệu đ', 'Ngày']) expect(t).toContain(w);
    expect(out).toContain('data-current=""');
    expect(out).toContain('bim-ch-line');
  });

  it('fits its twelve rows into the body (20–24 px) and keeps the current task in view', () => {
    expect(fitRowHeight(0, 12, 28)).toBe(24);
    expect(fitRowHeight(600, 12, 28)).toBe(24);
    expect(fitRowHeight(300, 12, 28)).toBe(22);
    expect(fitRowHeight(200, 12, 28)).toBe(20);
    expect(fitRowHeight(300, 0, 28)).toBe(24);
    const pour = act(model, 'pour');
    expect(focusActivityId(model, pour.start + 0.01)).toBe('pour');
    expect(focusActivityId(model, model.duration)).toBe(model.activities[model.activities.length - 1].id);
    const out = clean(html(<ScheduleDrawer model={model} t={pour.start + 0.5} dispatch={dispatch} />));
    expect((out.match(/data-act="/g) ?? []).length).toBeGreaterThanOrEqual(12);
  });

  it('in English', () => {
    const t = text(clean(htmlEn(<ScheduleDrawer model={model} t={0} dispatch={dispatch} />)));
    for (const w of ['Schedule & cost', 'Task', 'Duration', 'Cost', 'Cumulative cost, M VND', 'Day']) expect(t).toContain(w);
  });
});

describe('selection card', () => {
  it('the fixture pile: name, mark, pill with the governing ratio, values with clause lines, actions', () => {
    const el = model.byId['pile:P1'];
    const out = noRetired(clean(html(<SelectionCard model={model} el={el} t={introTime(model)} dispatch={dispatch} onOpenTab={onOpenTab} />)));
    const t = text(out);
    expect(t).toContain('Cọc P1');
    expect(out).toContain('class="bim-sel-mark"');
    // the pill names the status; the governing ratio is a labelled mono figure beside it (one figure, one name)
    expect(out).toMatch(/class="[^"]*ui-pill[^"]*"[^>]*>(?:(?!<\/span>).)*Đạt/su);
    expect(t).not.toMatch(/Đạt · 0\.53/u);
    expect(t).toMatch(/Tỷ số lớn nhất[\s\u00a0]0\.53/u);
    expect(out).toContain('bim-sel-gov');
    expect(out).toContain('bim-prop-clause');
    expect(t).toContain('EN 1992-1-1 6.5.2');
    for (const w of ['Phóng tới', 'Ẩn', 'Chỉ xem cấu kiện này', 'Xem trên bản vẽ']) expect(t).toContain(w);
    for (const k of ['F', 'H', 'I']) expect(out).toContain(`aria-keyshortcuts="${k}"`);
    expect(t).toContain('Tiến độ 4D (minh họa)');
    expect(t).toContain('Đã thi công xong');
  });

  it('a truss element before the load says when it appears and links to the load path', () => {
    const out = clean(html(<SelectionCard model={model} el={model.byId['strut:P1']} t={introTime(model)} dispatch={dispatch} onOpenTab={onOpenTab} />));
    const t = text(out);
    expect(t).toContain('Thanh chống xuất hiện khi gia tải');
    expect(t).toContain('Xem truyền lực');
    expect(t).toContain('Chưa gia tải');
    const after = text(clean(html(<SelectionCard model={model} el={model.byId['strut:P1']} t={model.duration} dispatch={dispatch} onOpenTab={onOpenTab} />)));
    expect(after).not.toContain('xuất hiện khi gia tải');
    expect(after).toContain('Đã gia tải');
  });

  it('in English', () => {
    const t = text(clean(htmlEn(<SelectionCard model={model} el={model.byId['pile:P1']} t={0} dispatch={dispatch} onOpenTab={onOpenTab} />)));
    for (const w of ['Pile P1', 'Zoom to', 'Hide', 'Show only this', 'See it on the drawing']) expect(t).toContain(w);
  });
});

describe('viewport skeleton', () => {
  it('a static outline and one caption', () => {
    const out = clean(html(<ViewportSkeleton mark="Đ1" />));
    expect(out).toContain('role="status"');
    expect(text(out)).toContain('Đang dựng mô hình 3D của đài Đ1…');
    expect((out.match(/<rect/g) ?? []).length).toBe(4);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// With the real model builder (src/bim/model.ts): every part, every element, several times
// ─────────────────────────────────────────────────────────────────────────────

const realModels = [REFERENCE_INPUT, PRESETS[5].input]
  .map((inp) => safeBuild(calculate(inp), buildBimModel).model)
  .filter((m): m is NonNullable<typeof m> => m !== null);

function renderAll(m: BimModel, times: number[], selectionTimes: number[]) {
  for (const t of times) {
    noRetired(clean(html(<Rail {...railProps(m, t)} />)));
    clean(html(<TimelineBar model={m} t={t} playing={false} speed={1} scheduleOpen={false} dispatch={dispatch} />));
    clean(html(<ScheduleDrawer model={m} t={t} dispatch={dispatch} />));
    noRetired(clean(html(<ChapterCard model={m} t={t} playing ready={false} dispatch={dispatch} onOpenTab={onOpenTab} />)));
  }
  noRetired(clean(html(<ChapterCard model={m} t={introTime(m)} playing={false} ready dispatch={dispatch} onOpenTab={onOpenTab} />)));
  for (const kind of ['A', 'B'] as const) clean(html(<CutPanel model={m} cut={{ kind, pos: 0 }} dispatch={dispatch} onOpenTab={onOpenTab} />));
  for (const el of m.elements.filter(isSelectable)) {
    for (const t of selectionTimes) noRetired(clean(html(<SelectionCard model={m} el={el} t={t} dispatch={dispatch} onOpenTab={onOpenTab} />)));
  }
}

describe.runIf(realModels.length > 0)('with the real model builder', () => {
  it('renders every part for every element and time without NaN / undefined', () => {
    for (const m of realModels) {
      const load = act(m, 'load');
      renderAll(m, [0, introTime(m), m.duration / 2, load.start + 0.35 * load.duration, m.duration], [0, introTime(m), m.duration]);
    }
  }, 60_000);

  it('every design preset: the parts at the start, on the opening view and at the end; every element', () => {
    for (const p of PRESETS) {
      const built = safeBuild(calculate(p.input), buildBimModel);
      expect(built.error, `${p.id}: ${built.message ?? ''}`).toBeNull();
      const m = built.model!;
      renderAll(m, [0, introTime(m), m.duration], [introTime(m)]);
    }
  }, 60_000);

  it('the selection card of a real strut: key figures C, θ and σ/σ_lim, the hint before the load, in both languages', () => {
    const m = realModels[0];
    const el = m.byId['strut:P1'];
    const t = text(clean(html(<SelectionCard model={m} el={el} t={introTime(m)} dispatch={dispatch} onOpenTab={onOpenTab} />)));
    expect(t).toContain('Thanh chống P1');
    expect(t).toContain('S-P1');
    expect(t).toMatch(/Lực nén C2844\.3[\s]kN/u);
    expect(t).toMatch(/Tỷ số ứng suất σ\/σlim0\.534/u);
    expect(t).not.toMatch(/σ\/σlim σ\/σlim/u);
    expect(t).toContain('53.96°');
    expect(t).toContain('Thanh chống xuất hiện khi gia tải');
    const en = text(clean(htmlEn(<SelectionCard model={m} el={el} t={introTime(m)} dispatch={dispatch} onOpenTab={onOpenTab} />)));
    expect(en).toContain('Strut P1');
    expect(en).toContain('Show only this');
  });

  it('the finished cap and column are the opening view: formwork stripped, before the loading', () => {
    const m = realModels[0];
    const phases = elementPhases(m, introTime(m));
    expect(phases.cap).toBe('built');
    expect(phases.column).toBe('built');
    expect(phases.formwork).toBe('removed');
    expect(phases['strut:P1'] ?? 'planned').toBe('planned');
  });
});
