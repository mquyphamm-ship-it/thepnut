/**
 * Smoke tests of the four 2D drawings, rendered on the server (node, no DOM): every view over every preset, every pile
 * arrangement with square and round piles, the four standards, moments, tension piles and designs without bursting
 * bars. The markup must hold no NaN / undefined / Infinity and the expected labels.
 */
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, STORAGE_KEYS } from '../../app/store';
import { REFERENCE_INPUT } from '../../core/defaults';
import { calculate } from '../../core/engine';
import { NBSP } from '../../core/format';
import { generatePiles, numberPiles } from '../../core/piles';
import { PRESETS } from '../../core/presets';
import type { ArrangementId, DesignInput, DesignResult, PileShape, StandardId } from '../../core/types';
import { setCuts } from './cuts';
import { drawElevation } from './elevationSheet';
import { ElevationView, PlanView, SectionAAView, SectionBBView } from './index';
import { quickX, quickY } from './geom';
import { drawPlan } from './planSheet';
import { drawSection } from './sectionSheet';
import { STR } from './strings';
import type { DrawingViewProps } from './types';
import { rotatedBox, textBox as svgTextBox, textWidth, type Box } from './svgMath';
import { setPlanLayer } from './viewState';

const VIEWS = { plan: PlanView, elev: ElevationView, secA: SectionAAView, secB: SectionBBView } as const;
type ViewKey = keyof typeof VIEWS;

const html = (el: ReactElement) => renderToStaticMarkup(el);
/** Text content of a markup (tags removed, entities of the server renderer decoded). */
const text = (markup: string) =>
  markup
    .replace(/<style>[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'");

/** Font sizes of the drawing text classes (src/index.css, svg.tsx). */
const FONT: Record<string, number> = { 'ld-1': 14, 'ld-2': 12, frc: 13, pid: 12.5, pr: 11.5, nlab: 12, 'dm-t': 13, sub: 12.5, ttl: 19 };

interface LabelBox extends Box {
  cls: string;
  text: string;
  rotated: boolean;
}

/** Estimated boxes (svgMath.textWidth) of the <text> elements of a sheet, rotated ones included. */
function labelBoxes(markup: string): LabelBox[] {
  const out: LabelBox[] = [];
  const re = /<text([^>]*)>([\s\S]*?)<\/text>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markup)) !== null) {
    const attrs = m[1];
    const cls = /class="([^"]*)"/.exec(attrs)?.[1] ?? '';
    const t = text(m[2]);
    const key = Object.keys(FONT).find((k) => cls.split(' ').includes(k));
    const fs = Number(/font-size="([^"]*)"/.exec(attrs)?.[1]) || (key ? FONT[key] : 12);
    const anchor = (/text-anchor="([^"]*)"/.exec(attrs)?.[1] ?? 'start') as 'start' | 'middle' | 'end';
    const w = textWidth(t, fs);
    const tr = /transform="translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)\)"/.exec(attrs);
    if (tr) {
      // labels along a member: centred on the axis, raised by dy (as the sheet builders place them)
      const [tx, ty, deg] = [Number(tr[1]), Number(tr[2]), Number(tr[3])];
      const dy = Math.abs(Number(/\bdy="([^"]*)"/.exec(attrs)?.[1] ?? 0));
      if (anchor !== 'middle' || !dy) continue; // dimension texts written upwards
      const a = (deg * Math.PI) / 180;
      out.push({ ...rotatedBox(tx + (dy + 4) * Math.sin(a), ty - (dy + 4) * Math.cos(a), w, fs, deg), cls, text: t, rotated: true });
      continue;
    }
    const x = Number(/\bx="([^"]*)"/.exec(attrs)?.[1]);
    const y = Number(/\by="([^"]*)"/.exec(attrs)?.[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    out.push({ ...svgTextBox(x, y, w, fs, anchor), cls, text: t, rotated: false });
  }
  return out;
}

const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

function expectClean(markup: string, where: string) {
  for (const bad of ['NaN', 'undefined', 'Infinity']) {
    if (markup.includes(bad)) {
      const i = markup.indexOf(bad);
      throw new Error(`${where}: "${bad}" in …${markup.slice(Math.max(0, i - 160), i + 40)}…`);
    }
  }
}

function render(view: ViewKey, props: DrawingViewProps): string {
  const View = VIEWS[view];
  return html(<View {...props} />);
}

/** Renders the four views and checks the common expectations. */
function checkAll(r: DesignResult, name: string, extra: Partial<DrawingViewProps> = {}) {
  const props: DrawingViewProps = { result: r, ...extra };
  const out = {} as Record<ViewKey, string>;
  for (const v of Object.keys(VIEWS) as ViewKey[]) {
    const m = render(v, props);
    expectClean(m, `${name} · ${v}`);
    out[v] = m;
  }
  const vi = STR.vi;
  const plan = text(out.plan);
  expect(plan).toContain(vi.planTitle);
  for (const p of r.piles) expect(out.plan).toContain(`>${p.id}<`);
  // cut marks A–A / B–B on the plan, B–B on the elevation and A–A, A–A on B–B
  expect(out.plan).toMatch(/class="cutm"[\s\S]*>A<[\s\S]*class="cutm"[\s\S]*>B</);
  expect(text(out.elev)).toContain(vi.elevTitle);
  expect(text(out.elev)).toContain(vi.nodeCCC);
  // N_{ULS}: the subscript is a tspan, so the text reads NULS
  expect(text(out.elev)).toContain('NULS = ');
  expect(text(out.secA)).toContain(vi.secATitle);
  expect(text(out.secB)).toContain(vi.secBTitle);
  expect(out.secA).toMatch(/class="cutm"[\s\S]*>B</);
  expect(out.secB).toMatch(/class="cutm"[\s\S]*>A</);
  // controls are not printed
  for (const v of Object.keys(VIEWS) as ViewKey[]) expect(out[v]).toContain('dw-tool no-print');
  return out;
}

const withArrangement = (base: DesignInput, a: ArrangementId, shape: PileShape, standard: StandardId): DesignInput => {
  const piles =
    a === 'CUSTOM'
      ? numberPiles([
          { x: -1250, y: -700 },
          { x: 1350, y: -500 },
          { x: -300, y: 1000 },
          { x: 1500, y: 1400 },
        ])
      : generatePiles(a, 1900, 1900);
  const n = piles.length;
  return {
    ...base,
    standard,
    concreteCap: 40,
    concretePile: 40,
    steel: 500,
    pileShape: shape,
    arrangement: a,
    piles,
    autoSize: true,
    Nuls: 2300 * n,
    Nsls: 1700 * n,
  };
};

afterEach(() => {
  setCuts({ x: null, y: null });
  setPlanLayer('strut', true);
  setPlanLayer('bottom', true);
  setPlanLayer('burst', false);
  vi.unstubAllGlobals();
});

describe('reference 2-pile cap (tool of 20/11)', () => {
  const r = calculate(REFERENCE_INPUT);

  it('renders the four views with the values of the tool', () => {
    const out = checkAll(r, 'REF');
    const elev = text(out.elev);
    expect(elev).toContain(`C = 2844${NBSP}kN`);
    expect(elev).toContain(`T = 1673${NBSP}kN`);
    expect(elev).toContain('θ = 53.96°');
    expect(elev).toContain(`R = 2300${NBSP}kN`);
    expect(elev).toContain('4 lớp × 6Φ16');
    expect(elev).toContain('Bursting phương L · đã quy đổi ngang');
    expect(elev).toContain('2 hàng × 4Φ25');
    expect(elev).toContain('Thép dọc đáy đài');
    expect(elev).toContain('Nút C-C-T');
    expect(elev).toContain(`ULS = 4600${NBSP}kN`);
    // dimensions (L − s)/2, s, L, H, zone
    for (const d of ['350', '1900', '2600', '1300', '567 vùng rải']) expect(elev).toContain(d);
    // bursting X as lines, Y as dots on the elevation
    expect(out.elev).toContain('class="rb-L"');
    expect(out.elev).toContain('class="rb-B"');
    expect(out.elev).toContain('class="bottle"');
    expect(out.elev).toContain('class="stm-t"');
    // plan: sub-nodes, strut bands, edge 150, B 700
    expect(out.plan).toContain('class="node"');
    expect(out.plan).toContain('class="sband"');
    expect(text(out.plan)).toContain('150');
    expect(text(out.plan)).toContain('700');
    // sections: default A–A at the cap middle, B–B at the left pile
    expect(text(out.secA)).toContain(`y = 0${NBSP}mm`);
    expect(text(out.secB)).toContain(`x = −950${NBSP}mm`);
    expect(out.secA).toContain('type="range"');
    for (const q of [STR.vi.quickMid, STR.vi.quickEdge, STR.vi.quickOut]) expect(text(out.secA)).toContain(q);
    for (const q of [STR.vi.quickPile, STR.vi.quickStrut, STR.vi.quickCol]) expect(text(out.secB)).toContain(q);
    for (const q of [STR.vi.layerStrut, STR.vi.layerBottom, STR.vi.layerBurst]) expect(text(out.plan)).toContain(q);
    // B–B through the pile: hatched pile, bottle section, bottom bars as dots
    expect(out.secB).toContain('class="rb-botd"');
    expect(out.secB).toContain('class="bottle"');
  });

  it('marks a pile, makes the piles buttons and overlays an Auto-fix candidate', () => {
    const ghost = calculate({ ...REFERENCE_INPUT, H: 1500 });
    const onPileClick = vi.fn();
    const out = checkAll(r, 'REF marked', { ghost, highlightPileId: 'P2', onPileClick });
    for (const v of Object.keys(VIEWS) as ViewKey[]) {
      expect(out[v]).toContain('class="ghost"');
      expect(text(out[v])).toContain(STR.vi.ghostTag);
      expect(out[v]).toContain('role="button"');
      expect(out[v]).toContain('aria-pressed="true"');
    }
    expect(out.plan).toContain('class="pile hl-e hl-f"');
    expect(out.plan).toContain('sband hl-s');
    expect(out.elev).toContain('stm-c hl-s');
    expect(out.elev).toContain('bottle hl-s');
  });

  it('prints without buttons when no click handler is given', () => {
    const out = render('plan', { result: r });
    expect(out).not.toContain('role="button"');
  });

  it('follows the shared cut positions and the quick positions', () => {
    const qy = quickY(r);
    setCuts({ y: qy.out });
    const a = render('secA', { result: r });
    expectClean(a, 'A–A outside the column');
    // outside the column and the piles: both are drawn dashed (beyond the cut)
    expect(a).toContain('class="bey-e"');
    setCuts({ y: qy.edge });
    expectClean(render('secA', { result: r }), 'A–A at the edge bar');
    const qx = quickX(r, 'P2');
    setCuts({ x: qx.strut });
    const b = render('secB', { result: r });
    expectClean(b, 'B–B at the strut middle');
    expect(text(b)).toContain(`x = ${Math.round(qx.strut)}`.replace('-', '−'));
    setCuts({ x: qx.col });
    expectClean(render('secB', { result: r }), 'B–B at the column');
    // cut on the cap face: no bar across the view is drawn
    setCuts({ x: r.geometry.capX[1] });
    const edge = render('secB', { result: r });
    expectClean(edge, 'B–B at the cap face');
    expect(edge).not.toContain('class="rb-botd"');
    const plan = render('plan', { result: r });
    expectClean(plan, 'plan with moved cuts');
  });

  it('draws every plan layer', () => {
    setPlanLayer('burst', true);
    const m = render('plan', { result: r });
    expectClean(m, 'plan with bursting');
    expect(m).toContain('class="rbp rbp-L"');
    expect(m).toContain('class="rbp rbp-B"');
    setPlanLayer('strut', false);
    setPlanLayer('bottom', false);
    const bare = render('plan', { result: r });
    expectClean(bare, 'bare plan');
    expect(bare).not.toContain('class="sband"');
    expect(bare).not.toContain('class="rbp rbp-bot"');
  });

  it('renders in English', () => {
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => (k === STORAGE_KEYS.lang ? 'en' : null),
      setItem: () => {},
      removeItem: () => {},
    });
    const m = html(
      <AppProvider>
        <ElevationView result={r} />
        <SectionAAView result={r} />
      </AppProvider>,
    );
    expectClean(m, 'English');
    expect(text(m)).toContain(STR.en.elevTitle);
    expect(text(m)).toContain(STR.en.secATitle);
    expect(text(m)).toContain('Bursting along L · horizontal equivalent');
  });
});

describe('presets', () => {
  for (const p of PRESETS) {
    it(`${p.id}`, () => {
      const r = calculate(p.input);
      expect(r.ok).toBe(true);
      checkAll(r, p.id, { highlightPileId: r.piles[0].id, onPileClick: () => {} });
    });
  }
});

describe('arrangements × pile shapes × standards', () => {
  const arrangements: ArrangementId[] = ['P2', 'P3', 'P4', 'P5', 'P6', 'P8', 'P9', 'CUSTOM'];
  const shapes: PileShape[] = ['SQUARE', 'CIRCULAR'];
  const standards: StandardId[] = ['EC2', 'TCVN', 'AS3600', 'ACI318'];
  for (const a of arrangements) {
    for (const shape of shapes) {
      it(`${a} · ${shape}`, () => {
        for (const std of standards) {
          const r = calculate(withArrangement(REFERENCE_INPUT, a, shape, std));
          expect(r.ok, `${a} ${shape} ${std}: ${r.errors.map((e) => e.vi).join(' ')}`).toBe(true);
          const out = checkAll(r, `${a} ${shape} ${std}`);
          if (shape === 'CIRCULAR') expect(out.plan).toContain('<circle class="pile');
        }
      });
    }
  }
});

describe('loads', () => {
  it('moments M_x and M_y (unequal reactions)', () => {
    const base = withArrangement(REFERENCE_INPUT, 'P4', 'SQUARE', 'EC2');
    const r = calculate({ ...base, Mx: 900, My: -700 });
    expect(r.ok).toBe(true);
    const out = checkAll(r, 'moments', { highlightPileId: 'P3', onPileClick: () => {} });
    expect(text(out.elev)).toContain(`My = −700${NBSP}kN·m`);
    // the centroid of the pile group is the column centre here: no marker
    expect(out.plan).not.toContain('class="cen-mk"');
  });

  it('piles in tension form no strut', () => {
    const base = withArrangement(REFERENCE_INPUT, 'P4', 'CIRCULAR', 'TCVN');
    // M_y lifts the two piles at x < 0: they coincide on the elevation
    const r = calculate({ ...base, Nuls: 1000, Nsls: 800, Mx: 400, My: 2500 });
    expect(r.piles.filter((p) => p.x < 0).every((p) => !p.active)).toBe(true);
    expect(r.ok).toBe(true);
    expect(r.piles.some((p) => !p.active)).toBe(true);
    const tensionId = r.piles.find((p) => !p.active)!.id;
    const out = checkAll(r, 'tension', { highlightPileId: tensionId, onPileClick: () => {} });
    expect(out.plan).toContain('class="pile-t');
    expect(text(out.plan)).toContain(STR.vi.tensionNote);
    expect(text(out.plan)).toContain(STR.vi.tension);
    expect(out.elev).toMatch(/class="c-e tens-e/);
    expect(text(out.elev)).toContain(STR.vi.tension);
    // A–A outside the piles shows them beyond the cut, still marked as tension piles
    setCuts({ y: r.geometry.capY[1] - 10 });
    const a = render('secA', { result: r });
    expectClean(a, 'tension A–A');
    expect(a).toMatch(/class="bey-e tens-e/);
    expect(out.elev).toContain('class="arw tens-a"');
    // only the compression piles carry a strut band on the plan
    expect((out.plan.match(/class="sband/g) ?? []).length).toBe(r.piles.filter((p) => p.active).length);
  });

  it('designs without bursting bars', () => {
    const r = calculate({ ...REFERENCE_INPUT, Nuls: 600, Nsls: 450 });
    expect(r.ok).toBe(true);
    const out = checkAll(r, 'no bursting');
    for (const v of ['elev', 'secA', 'secB'] as const) {
      expect(out[v]).not.toContain('class="rb-L"');
      expect(text(out[v])).toContain('Không cần thép bursting:');
      expect(text(out[v])).toContain('T ≤ 0.5·T');
    }
    // one line where the cap is wide enough, two lines on the narrow B–B section of the 2-pile cap (700 mm)
    expect(text(out.elev)).toContain('Không cần thép bursting: T ≤ 0.5·T');
    expect(text(out.secB)).toContain('Không cần thép bursting:T ≤ 0.5·T');
    // on the elevation the text keeps clear of the strut force labels (2 piles; 4 piles with a long range label)
    const p4 = calculate({ ...withArrangement(REFERENCE_INPUT, 'P4', 'CIRCULAR', 'EC2'), Nuls: 1000, Nsls: 800, Mx: 400, My: 2500 });
    for (const d of [r, p4]) {
      for (const lang of ['vi', 'en'] as const) {
        for (const W of [760, 1000]) {
          const sheet = drawElevation(d, { s: STR[lang], uid: 't', W, cutX: null, cutY: null })!;
          const boxes = labelBoxes(html(<svg>{sheet.body}</svg>));
          const nb = boxes.find((b) => b.text.startsWith(STR[lang].noBurst.slice(0, 8)))!;
          expect(nb, `${lang} W${W}`).toBeDefined();
          for (const b of boxes.filter((q) => q.cls.includes('frc'))) expect(overlaps(nb, b), `${lang} W${W} ${b.text}`).toBe(false);
        }
      }
    }
  });

  it('pile group off the column centre shows its centroid', () => {
    const r = calculate(PRESETS.find((p) => p.id === 'VN_PRESET_06')!.input);
    const m = render('plan', { result: r });
    expectClean(m, 'VN06 plan');
    expect(m).toContain('class="cen-mk"');
  });
});

describe('labels stay on the sheet and apart', () => {
  const tension = calculate({ ...withArrangement(REFERENCE_INPUT, 'P4', 'CIRCULAR', 'TCVN'), Nuls: 1000, Nsls: 800, Mx: 400, My: 2500 });
  const cases: [string, DesignResult][] = [
    ['REF', calculate(REFERENCE_INPUT)],
    ['tension', tension],
    ['P8', calculate(withArrangement(REFERENCE_INPUT, 'P8', 'SQUARE', 'EC2'))],
    ...PRESETS.filter((p) => p.id.startsWith('VN')).map((p): [string, DesignResult] => [p.id, calculate(p.input)]),
  ];
  const sheets = (r: DesignResult, lang: 'vi' | 'en', W: number) => {
    const o = { s: STR[lang], uid: 't', W, cutX: null, cutY: null };
    return {
      plan: drawPlan(r, { ...o, layers: { strut: true, bottom: true, burst: true } })!,
      elev: drawElevation(r, o)!,
      secA: drawSection(r, 'A', o)!,
      secB: drawSection(r, 'B', o)!,
    };
  };

  it('keeps leaders, forces, reactions and dimensions inside the sheet (narrowest stage, both languages)', () => {
    for (const [name, r] of cases) {
      for (const lang of ['vi', 'en'] as const) {
        for (const [k, sh] of Object.entries(sheets(r, lang, 760))) {
          for (const b of labelBoxes(html(<svg>{sh.body}</svg>))) {
            const where = `${name} ${lang} ${k}: "${b.text}" [${b.x0.toFixed(0)}, ${b.x1.toFixed(0)}] / W ${sh.W}`;
            expect(b.x0 >= 0 && b.x1 <= sh.W, where).toBe(true);
          }
        }
      }
    }
  });

  it('never stacks two reaction labels or two dimension labels', () => {
    for (const [name, r] of cases) {
      for (const lang of ['vi', 'en'] as const) {
        for (const W of [760, 1000]) {
          const sh = sheets(r, lang, W);
          const elev = labelBoxes(html(<svg>{sh.elev.body}</svg>)).filter((b) => b.text.startsWith('R = '));
          const dims = labelBoxes(html(<svg>{sh.plan.body}</svg>)).filter((b) => b.cls.includes('dm-t'));
          for (const list of [elev, dims]) {
            for (let i = 0; i < list.length; i++) {
              for (let j = i + 1; j < list.length; j++) {
                expect(overlaps(list[i], list[j]), `${name} ${lang} W${W}: "${list[i].text}" × "${list[j].text}"`).toBe(false);
              }
            }
          }
        }
      }
    }
  });

  it('writes a short edge dimension beside its line, not on the chain below', () => {
    const sh = drawPlan(calculate(REFERENCE_INPUT), { s: STR.vi, uid: 't', W: 760, cutX: null, cutY: null, layers: { strut: true, bottom: true, burst: false } })!;
    const m = html(<svg>{sh.body}</svg>);
    const edges = labelBoxes(m).filter((b) => b.cls.includes('dm-t') && b.text === '150' && !b.rotated);
    expect(edges).toHaveLength(2);
    // left edge: right-aligned before the line; right edge: after it; both on the level of the edge row
    expect(m).toMatch(/class="dm-t" x="[\d.]+" y="[\d.]+" text-anchor="end"><tspan class="mn">150</);
    expect(m).toMatch(/class="dm-t" x="[\d.]+" y="[\d.]+" text-anchor="start"><tspan class="mn">150</);
    expect(edges[0].y1).toBeCloseTo(edges[1].y1, 5);
    const chain = labelBoxes(m).filter((b) => b.cls.includes('dm-t') && b.text === '350' && !b.rotated);
    for (const e of edges) for (const c of chain) expect(overlaps(e, c)).toBe(false);
    // the cut marks come after the dimensions: their filled circles cover the extension lines
    expect(m.lastIndexOf('class="cutm"')).toBeGreaterThan(m.lastIndexOf('class="dm-l"'));
  });

  it('keeps the reactions, the pile ids and θ of the reference cap off the lines that cross them', () => {
    const r = calculate(REFERENCE_INPUT);
    /** Straight horizontal and vertical <line> elements of a markup. */
    const lines = (m: string) =>
      [...m.matchAll(/<line([^>]*)\/?>/g)]
        .map((x) => ['x1', 'y1', 'x2', 'y2'].map((k) => Number(new RegExp(`\\b${k}="([^"]*)"`).exec(x[1])?.[1])))
        .filter((v) => v.every(Number.isFinite) && (v[0] === v[2] || v[1] === v[3]));
    const crossed = (b: Box, l: number[]) =>
      l[0] === l[2]
        ? l[0] > b.x0 && l[0] < b.x1 && Math.min(l[1], l[3]) < b.y1 && Math.max(l[1], l[3]) > b.y0
        : l[1] > b.y0 && l[1] < b.y1 && Math.min(l[0], l[2]) < b.x1 && Math.max(l[0], l[2]) > b.x0;
    for (const W of [760, 1000, 1600]) {
      const o = { s: STR.vi, uid: 't', W, cutX: null, cutY: null };
      const elev = html(<svg>{drawElevation(r, o)!.body}</svg>);
      const plan = html(<svg>{drawPlan(r, { ...o, layers: { strut: true, bottom: true, burst: false } })!.body}</svg>);
      type Check = [string, string, (b: LabelBox) => boolean];
      const checks: Check[] = [['elev', elev, (b) => b.text.startsWith('R = ') || b.text.startsWith('θ = ')]];
      // on the narrowest stage the pile is too small to hold its id between the bars and the cut lines
      if (W > 760) checks.push(['plan', plan, (b) => /^P\d+$/.test(b.text) || b.text.startsWith('R = ')]);
      for (const [k, m, pick] of checks) {
        const ls = lines(m);
        const boxes = labelBoxes(m).filter(pick);
        expect(boxes.length, `${k} W${W}`).toBeGreaterThanOrEqual(2);
        for (const b of boxes) for (const l of ls) expect(crossed(b, l), `${k} W${W}: "${b.text}" × line ${l.join(',')}`).toBe(false);
      }
    }
  });

  it('places the reactions of a tension group on the sheet', () => {
    const sh = drawElevation(tension, { s: STR.en, uid: 't', W: 760, cutX: null, cutY: null })!;
    const r = labelBoxes(html(<svg>{sh.body}</svg>)).filter((b) => b.text.startsWith('R = '));
    expect(r.map((b) => b.text)).toEqual(expect.arrayContaining([expect.stringContaining('tension')]));
    for (const b of r) expect(b.x0 >= 4 && b.x1 <= sh.W - 4, b.text).toBe(true);
  });
});

describe('designs that cannot be drawn', () => {
  it('shows the empty message for sections of an invalid design, the plan when it can', () => {
    const r = calculate({ ...REFERENCE_INPUT, H: 100 });
    expect(r.ok).toBe(false);
    for (const v of ['elev', 'secA', 'secB'] as const) {
      const m = render(v, { result: r });
      expectClean(m, `invalid ${v}`);
      expect(m).toContain(STR.vi.empty);
      expect(m).not.toContain('type="range"');
    }
    const plan = render('plan', { result: r });
    expectClean(plan, 'invalid plan');
    expect(plan).toContain('>P1<');
    expect(plan).not.toContain('R = ');
  });

  it('sheet builders return null when nothing can be drawn', () => {
    const r = calculate({ ...REFERENCE_INPUT, D: -1 });
    const o = { s: STR.vi, uid: 't', W: 1000, cutX: null, cutY: null };
    expect(drawElevation(r, o)).toBeNull();
    expect(drawSection(r, 'A', o)).toBeNull();
    expect(drawSection(r, 'B', o)).toBeNull();
    expect(drawPlan(r, { ...o, layers: { strut: true, bottom: true, burst: true } })).toBeNull();
  });

  it('lays out the sheet for any stage width', () => {
    const r = calculate(REFERENCE_INPUT);
    for (const W of [760, 1000, 1600]) {
      const o = { s: STR.vi, uid: 't', W, cutX: null, cutY: null };
      const e = drawElevation(r, o)!;
      expect(e.W).toBe(W);
      expect(Number.isFinite(e.H) && e.H > 200).toBe(true);
      expect(drawPlan(r, { ...o, layers: { strut: true, bottom: true, burst: true } })!.W).toBe(W);
    }
  });
});

describe('lateral bursting forces beside the strut force (26/12/2026)', () => {
  it('the plan and the elevation show T_in and T_out of the strut next to C', () => {
    const r = calculate(REFERENCE_INPUT);
    for (const draw of ['plan', 'elev'] as const) {
      const sheet = draw === 'plan'
        ? drawPlan(r, { s: STR.vi, uid: 't', W: 1000, cutX: null, cutY: null, layers: { strut: true, bottom: true, burst: false } })
        : drawElevation(r, { s: STR.vi, uid: 't', W: 1000, cutX: null, cutY: null })!;
      const out = html(<svg>{sheet!.body}</svg>);
      expect(out, draw).toContain('frc-b');
      expect(out, draw).toMatch(/593/);
      expect(out, draw).toMatch(/203/);
    }
  });
});
