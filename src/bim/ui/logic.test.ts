import { describe, expect, it } from 'vitest';
import { REFERENCE_INPUT } from '../../core/defaults';
import { calculate } from '../../core/engine';
import { costOf, DEFAULT_VN_COST_RATES } from '../../core/optimizer';
import { PRESETS } from '../../core/presets';
import { buildBimModel } from '../model';
import { costAt, defaultSectionBox } from '../time';
import { BIM_CATEGORIES } from '../types';
import { fixtureModel } from './fixture';
import {
  CATEGORY_COLOR,
  dayNum,
  GANTT_NAME_W,
  NAME_CHAR_PX,
  quickGroupRevealTime,
  sCurveLabelPos,
  clampRange,
  dayAtPx,
  dayTicks,
  elementBoundsMm,
  elementPhase,
  elementPhases,
  ellipsis,
  filterElements,
  fitSectionBox,
  foldText,
  ganttLayout,
  introTime,
  isSelectable,
  loadEndTime,
  matchesFilter,
  phaseSignature,
  plainMarkup,
  sCurveLayout,
  scrubKeyAction,
  scrubKeyTarget,
  sectionLimits,
  textOf,
  toMm,
  windowDays,
} from './logic';
import { CURRENT_SOURCE, resultForSource, safeBuild, sourceOptions } from './source';
import { S } from './strings';

const model = fixtureModel();
const act = (id: string) => model.activities.find((a) => a.id === id)!;
const noNaN = (s: string) => expect(s).not.toMatch(/NaN|undefined|Infinity/);

describe('fixture', () => {
  it('follows the contract: activities in order without gaps, Σ cost = cost model total', () => {
    let t = 0;
    for (const a of model.activities) {
      expect(a.start).toBeCloseTo(t, 9);
      t += a.duration;
    }
    expect(model.duration).toBeCloseTo(t, 9);
    const sum = model.activities.reduce((s, a) => s + a.cost, 0);
    expect(sum).toBeCloseTo(costOf(model.result, DEFAULT_VN_COST_RATES).total, 3);
    expect(model.totals.cost).toBeCloseTo(sum, 3);
  });
});

describe('colours, categories', () => {
  it('every category has a token colour (no purple literals)', () => {
    for (const c of BIM_CATEGORIES) expect(CATEGORY_COLOR[c]).toMatch(/^var\(--[a-z0-9-]+\)$/i);
  });

  it('site decor is not selectable', () => {
    expect(isSelectable(model.byId.site)).toBe(false);
    expect(isSelectable(model.byId.cap)).toBe(true);
    expect(isSelectable(undefined)).toBe(false);
  });
});

describe('filter', () => {
  it('folds Vietnamese accents and đ', () => {
    expect(foldText('Thép ĐÁY phương X')).toBe('thep day phuong x');
  });

  it('matches every word in mark, id, names or tag', () => {
    const el = model.byId['bottomX:R1'];
    expect(matchesFilter(el, '')).toBe(true);
    expect(matchesFilter(el, 'tdx')).toBe(true);
    expect(matchesFilter(el, 'thep day')).toBe(true);
    expect(matchesFilter(el, 'Bottom row')).toBe(true);
    expect(matchesFilter(el, 'bursting')).toBe(false);
    expect(filterElements(model.elements, 'P1').map((e) => e.id)).toEqual(['pile:P1', 'pileHead:P1', 'strut:P1', 'force:P1']);
    expect(filterElements(model.elements, '   ')).toHaveLength(model.elements.length);
  });

  it('ignores the symbol markup of tags (search and tooltips read plain text)', () => {
    expect(plainMarkup('GĐ · T_{X} = 1673 kN · T_{Y} = 0 kN')).toBe('GĐ · TX = 1673 kN · TY = 0 kN');
    expect(plainMarkup('F-P1 · T_{in} = 593 kN')).toBe('F-P1 · Tin = 593 kN');
    expect(plainMarkup('Cọc P1')).toBe('Cọc P1');
    const el = { id: 'tie:X', mark: 'GĐ', name: { vi: 'Giằng', en: 'Tie' }, tag: { vi: 'GĐ · T_{X} = 1673 kN', en: 'GĐ · T_{X} = 1673 kN' } };
    expect(matchesFilter(el, 'TX')).toBe(true);
    expect(matchesFilter(el, 'tx 1673')).toBe(true);
  });
});

describe('phases', () => {
  it('a pile head is built by the piling, then cut off', () => {
    const el = model.byId['pileHead:P1'];
    expect(elementPhase(model, el, 0)).toBe('planned');
    expect(elementPhase(model, el, act('piling').start + 1)).toBe('building');
    expect(elementPhase(model, el, act('excavation').start)).toBe('built');
    expect(elementPhase(model, el, act('pileHead').start + 0.25)).toBe('removing');
    expect(elementPhase(model, el, act('pileHead').start + 0.9)).toBe('removed');
  });

  it('elements without an activity exist from day 0', () => {
    expect(elementPhase(model, model.byId['machine:excavator'], 0)).toBe('existing');
  });

  it('the signature changes only when a phase changes', () => {
    const a = phaseSignature(elementPhases(model, act('lean').start + 0.1));
    const b = phaseSignature(elementPhases(model, act('lean').start + 0.2));
    const c = phaseSignature(elementPhases(model, act('lean').start + act('lean').duration));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('day windows of an element', () => {
    const p2 = model.byId['pile:P2'];
    const w = windowDays(model, 'piling', p2.window)!;
    expect(w[0]).toBeCloseTo(act('piling').start + 1, 9);
    expect(w[1]).toBeCloseTo(act('piling').start + 2, 9);
    expect(windowDays({ activities: [] }, 'piling', [0, 1])).toBeNull();
  });
});

describe('time helpers', () => {
  it('intro and load times', () => {
    expect(introTime(model)).toBeCloseTo(act('column').start + act('column').duration, 9);
    expect(loadEndTime(model)).toBeCloseTo(model.duration, 9);
    expect(introTime({ activities: [], duration: 7 })).toBe(7);
  });

  it('day ticks are round and cover the duration', () => {
    expect(dayTicks(18, 6)).toEqual([0, 5, 10, 15]);
    expect(dayTicks(18, 20)).toEqual(Array.from({ length: 19 }, (_, i) => i));
    expect(dayTicks(0, 5)).toEqual([0]);
  });

  it('scrubber keys', () => {
    expect(scrubKeyTarget(model, 2.5, 'ArrowRight')).toBe(3);
    expect(scrubKeyTarget(model, 2.5, 'ArrowUp', true)).toBe(7.5);
    expect(scrubKeyTarget(model, 2.5, 'ArrowLeft', true)).toBe(0);
    expect(scrubKeyTarget(model, 2.5, 'PageUp')).toBe(act('excavation').start);
    expect(scrubKeyTarget(model, 2.5, 'PageDown')).toBe(act('piling').start);
    expect(scrubKeyTarget(model, 2.5, 'Home')).toBe(0);
    expect(scrubKeyTarget(model, 2.5, 'End')).toBe(model.duration);
    expect(scrubKeyTarget(model, 2.5, 'a')).toBeNull();
  });

  it('scrubber key actions: Space plays / pauses there too, the slider keys seek', () => {
    expect(scrubKeyAction(model, 2.5, { key: ' ' })).toEqual({ type: 'togglePlay' });
    expect(scrubKeyAction(model, 2.5, { key: ' ', repeat: true })).toBeNull();
    expect(scrubKeyAction(model, 2.5, { key: ' ', ctrlKey: true })).toBeNull();
    expect(scrubKeyAction(model, 2.5, { key: 'ArrowRight' })).toEqual({ type: 'seek', t: 3 });
    expect(scrubKeyAction(model, 2.5, { key: 'ArrowRight', shiftKey: true })).toEqual({ type: 'seek', t: 7.5 });
    expect(scrubKeyAction(model, 2.5, { key: 'End' })).toEqual({ type: 'seek', t: model.duration });
    expect(scrubKeyAction(model, 2.5, { key: 'x' })).toBeNull();
  });

  it('schedule days: one decimal on half days, two otherwise (the model rule; windows never collapse)', () => {
    expect(dayNum(4.5)).toBe('4.5');
    expect(dayNum(10)).toBe('10.0');
    expect(dayNum(4.5625)).toBe('4.56');
    expect(dayNum(4.625)).toBe('4.63');
    expect(dayNum(4 + 1 / 6)).toBe('4.17');
    expect(dayNum(7.2)).toBe('7.20');
    expect(dayNum(4.5625)).not.toBe(dayNum(4.625));
  });
});

describe('section box geometry', () => {
  it('maps three metres back to structural mm', () => {
    expect(toMm([1, 2, -3])).toEqual([1000, 3000, 2000]);
  });

  it('element bounds per geometry kind', () => {
    expect(elementBoundsMm(model.byId.cap)).toEqual({ x: [-1650, 1650], y: [-350, 350], z: [0, 1300] });
    const bar = elementBoundsMm(model.byId['bottomX:R1'])!;
    expect(bar.x[0]).toBeCloseTo(-1512.5, 6);
    expect(bar.x[1]).toBeCloseTo(1512.5, 6);
    expect(bar.z[0]).toBeCloseTo(87.5, 6);
    const pile = elementBoundsMm(model.byId['pile:P1'])!;
    expect(pile.z[1] - pile.z[0]).toBeCloseTo(4000, 6);
    expect(elementBoundsMm(model.byId['strut:P1'])).not.toBeNull();
    expect(elementBoundsMm(model.byId.excavation)).toBeNull();
    expect(elementBoundsMm(model.byId['machine:excavator'])).toBeNull();
    expect(elementBoundsMm(model.byId.site)).toBeNull();
  });

  it('fit, limits and clamped ranges', () => {
    expect(fitSectionBox({ x: [0, 100], y: [-10, 10], z: [10, 20] }, 100)).toEqual({ enabled: true, x: [-100, 200], y: [-110, 110], z: [-90, 120] });
    const base = defaultSectionBox(model);
    const lim = sectionLimits(model, base);
    for (const ax of ['x', 'y', 'z'] as const) {
      expect(lim[ax][0]).toBeLessThanOrEqual(base[ax][0]);
      expect(lim[ax][1]).toBeGreaterThanOrEqual(base[ax][1]);
      expect(Math.abs(lim[ax][0] % 50)).toBe(0);
      expect(Math.abs(lim[ax][1] % 50)).toBe(0);
    }
    expect(clampRange([300, 200], [0, 1000], 0)).toEqual([150, 200]);
    expect(clampRange([300, 200], [0, 1000], 1)).toEqual([300, 350]);
    expect(clampRange([-50, 2000], [0, 1000], 0)).toEqual([0, 1000]);
    expect(clampRange([0, 10], [0, 1000], 0)).toEqual([0, 50]);
  });
});

describe('isolating a group', () => {
  /** Ids of the elements of some categories (what the page isolates for a rail group). */
  const idsOf = (...cats: string[]) => new Set(model.elements.filter((e) => cats.includes(e.category)).map((e) => e.id));

  it('a group not on site yet is revealed at the end of its construction', () => {
    const stm = idsOf('strut', 'tie', 'node', 'force');
    expect(quickGroupRevealTime(model, stm, introTime(model))).toBeCloseTo(loadEndTime(model), 9);
    expect(quickGroupRevealTime(model, stm, model.duration)).toBeNull();
    expect(quickGroupRevealTime(model, idsOf('pile', 'pileHead'), introTime(model))).toBeNull();
    expect(quickGroupRevealTime(model, idsOf('cap'), 0)).toBeCloseTo(act('pour').start + act('pour').duration, 9);
    // part of the group on site (the first pile being driven): stay
    expect(quickGroupRevealTime(model, idsOf('pile', 'pileHead'), act('piling').start + 0.1)).toBeNull();
    expect(quickGroupRevealTime(model, new Set(['nope']), 0)).toBeNull();
  });
});

describe('charts', () => {
  it('Gantt layout: one row per activity, bars inside the plot', () => {
    const g = ganttLayout(model.activities, model.duration, 900);
    expect(g.rows).toHaveLength(12);
    expect(g.x(0)).toBe(g.x0);
    expect(g.x(model.duration)).toBeCloseTo(g.x0 + g.plotW, 9);
    expect(g.x0 + g.plotW).toBeLessThanOrEqual(g.width);
    for (const r of g.rows) {
      expect(Number.isFinite(r.x) && Number.isFinite(r.w) && Number.isFinite(r.y)).toBe(true);
      expect(r.x + r.w).toBeLessThanOrEqual(g.x0 + g.plotW + 1e-6);
    }
    expect(g.col.costEnd).toBeLessThan(g.x0);
    // a very narrow drawer keeps the minimum layout (columns + a 120 px bar area) and scrolls
    const narrow = ganttLayout(model.activities, model.duration, 100);
    expect(narrow.width).toBe(ganttLayout(model.activities, model.duration, 520).width);
    expect(narrow.plotW).toBe(120);
    expect(narrow.x0 + narrow.plotW).toBeLessThanOrEqual(narrow.width);
  });

  it('schedule columns: a clear gap after the # column and before the first day tick; names fit their column', () => {
    for (const w of [100, 520, 640, 760, 900, 1400]) {
      const g = ganttLayout(model.activities, model.duration, w);
      // the '#' column is 24 px wide from x = 8, then the name heading
      expect(g.col.name - (g.col.wbs + 24)).toBeGreaterThanOrEqual(8);
      // the cost column ends well before the '0' day tick centred on x0
      expect(g.x0 - g.col.costEnd).toBeGreaterThanOrEqual(16);
      expect(g.x0 + g.plotW).toBeLessThanOrEqual(g.width);
      // the longest name shown (nameChars of 12 px text) ends before the widest duration text ('12.0 ngày', ≈ 60 px)
      expect(g.col.name + g.nameChars * NAME_CHAR_PX).toBeLessThanOrEqual(g.col.durEnd - 60);
    }
    expect(ganttLayout(model.activities, model.duration, 520).nameChars).toBe(Math.floor(GANTT_NAME_W.min / NAME_CHAR_PX));
    // a drawer of usual width shows the longest activity names in full (EN: 44 characters)
    expect(ganttLayout(model.activities, model.duration, 780).nameChars).toBeGreaterThanOrEqual(44);
  });

  it('schedule rows are 24 px: the twelve tasks fit the drawer (clamp(300px, 46%, 420px) less its 44 px head)', () => {
    const g = ganttLayout(model.activities, model.duration, 760);
    expect(g.rowH).toBe(24);
    expect(g.top).toBe(24);
    expect(g.height).toBeLessThanOrEqual(420 - 44 - 50);
  });

  it('cost curve margins: the axis title above the plot, the tick labels and the centred day title under it', () => {
    const g = sCurveLayout(model, 0, 420, 232);
    expect(g.m.t).toBeGreaterThanOrEqual(24);
    expect(g.m.b).toBeGreaterThanOrEqual(40);
    expect(g.m.l).toBeGreaterThanOrEqual(40);
  });

  it('S-curve value label stays inside the chart and off the curve, at every day', () => {
    for (const [w, h] of [
      [300, 180],
      [420, 232],
      [640, 300],
    ]) {
      for (let t = 0; t <= model.duration + 1e-9; t += model.duration / 90) {
        const g = sCurveLayout(model, t, w, h);
        const labelW = 9 * 6.6;
        const p = sCurveLabelPos(model, g, t, labelW);
        const x1 = p.anchor === 'start' ? p.x : p.x - labelW;
        const x2 = x1 + labelW;
        expect(x1).toBeGreaterThanOrEqual(g.m.l);
        expect(x2).toBeLessThanOrEqual(g.width);
        expect(p.y - 9).toBeGreaterThanOrEqual(0);
        expect(p.y + 3).toBeLessThanOrEqual(g.m.t + g.plotH);
        // the curve between x1 and x2 never enters the label box
        for (let k = 0; k <= 20; k++) {
          const px = x1 + ((x2 - x1) * k) / 20;
          const day = dayAtPx(px, g.m.l, g.plotW, model.duration);
          const yc = g.y(costAt(model, day));
          expect(yc > p.y + 3 || yc < p.y - 9).toBe(true);
        }
      }
    }
  });

  it('S-curve layout: finite path, area grows with t, total = cost model', () => {
    const a0 = sCurveLayout(model, 0, 400);
    const a1 = sCurveLayout(model, act('pour').start + 0.5, 400);
    noNaN(a0.path);
    noNaN(a1.area);
    expect(a0.area).toBe('');
    expect(a1.area.length).toBeGreaterThan(0);
    expect(a0.total).toBeCloseTo(model.totals.cost, 3);
    expect(a0.yTicks[a0.yTicks.length - 1].v).toBeGreaterThanOrEqual(a0.total);
    expect(a1.y(costAt(model, 0))).toBeCloseTo(a1.m.t + a1.plotH, 9);
    expect(dayAtPx(a1.m.l + a1.plotW / 2, a1.m.l, a1.plotW, model.duration)).toBeCloseTo(model.duration / 2, 9);
    expect(dayAtPx(-100, a1.m.l, a1.plotW, model.duration)).toBe(0);
  });

  it('labels are shortened with an ellipsis', () => {
    expect(ellipsis('Chuẩn bị mặt bằng', 50)).toBe('Chuẩn bị mặt bằng');
    expect(ellipsis('Pile cap formwork', 9)).toBe('Pile cap…');
  });

  it('text of a Txt or a string', () => {
    expect(textOf('x', 'en')).toBe('x');
    expect(textOf({ vi: 'a', en: 'b' }, 'en')).toBe('b');
    expect(textOf(undefined, 'vi')).toBe('');
  });
});

describe('model source', () => {
  const current = calculate(REFERENCE_INPUT);

  it('the open design or a preset computed locally', () => {
    expect(resultForSource(CURRENT_SOURCE, current)).toBe(current);
    expect(resultForSource('nope', current)).toBe(current);
    const p = PRESETS[1];
    const r = resultForSource(p.id, current);
    expect(r).not.toBe(current);
    expect(r.input.name).toBe(calculate(p.input).input.name);
  });

  it('safeBuild never throws', () => {
    expect(safeBuild({ ...current, ok: false }, () => model)).toEqual({ model: null, error: 'invalid' });
    expect(safeBuild(current, () => model)).toEqual({ model, error: null });
    expect(safeBuild(current, () => null)).toEqual({ model: null, error: 'failed' });
    expect(
      safeBuild(current, () => {
        throw new Error('boom');
      }),
    ).toEqual({ model: null, error: 'failed', message: 'boom' });
    // the real builder (written separately) either builds or reports a failure, never crashes the page
    const real = safeBuild(current, buildBimModel);
    expect(real.error === null ? real.model !== null : real.model === null).toBe(true);
  });

  it('source options: open design first, then every preset', () => {
    const o = sourceOptions('vi', { current: 'A', currentInvalid: 'B' }, true);
    expect(o).toHaveLength(PRESETS.length + 1);
    expect(o[0]).toEqual({ value: CURRENT_SOURCE, label: 'A' });
    expect(sourceOptions('en', { current: 'A', currentInvalid: 'B' }, false)[0].label).toBe('B');
  });
});

describe('strings', () => {
  it('English mirrors every Vietnamese key', () => {
    const keys = (o: object): string[] =>
      Object.entries(o)
        .flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v).map((s) => `${k}.${s}`) : [k]))
        .sort();
    expect(keys(S.en)).toEqual(keys(S.vi));
  });
});
