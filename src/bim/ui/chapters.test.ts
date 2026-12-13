/**
 * The six chapters of the 4D page (src/bim/ui/chapters.ts): their activities, spans, stepping, costs, and the engine
 * figures and sentences of the chapter card, checked on the reference design (calculate(REFERENCE_INPUT)) and the real
 * model builder. Display only: every value is the engine's, formatted.
 */
import { describe, expect, it } from 'vitest';
import { REFERENCE_INPUT } from '../../core/defaults';
import { calculate } from '../../core/engine';
import { NBSP } from '../../core/format';
import { costOf, DEFAULT_VN_COST_RATES } from '../../core/optimizer';
import { buildBimModel } from '../model';
import { ACTIVITY_ORDER, type BimModel } from '../types';
import { activityById, elementState } from '../time';
import {
  BEAT_FRACTION,
  BEAT_MAX_DAYS,
  chapterBeat,
  chapterBeats,
  chapterById,
  chapterCost,
  chapterIndexAt,
  chapterInfo,
  chapterLeadElement,
  chapterOf,
  chapterPhase,
  chapterPreviewId,
  chapterSentence,
  chapterSpans,
  CHAPTERS,
  loadFraction,
  loadStory,
  readyBody,
  stepBeat,
  stepChapter,
  type ChapterId,
} from './chapters';

const r = calculate(REFERENCE_INPUT);
const model = buildBimModel(r) as BimModel;
const kN = (v: string) => `${v}${NBSP}kN`;
/** Displayed text of the braced symbol markup: 'T_{L}' reads 'TL' (subscript). */
const shown = (s: string) => s.replace(/_\{([^}]*)\}/g, '$1');

describe('chapters', () => {
  it('splits the twelve activities into six chapters, in schedule order', () => {
    expect(CHAPTERS.map((c) => c.id)).toEqual(['piles', 'pit', 'bottom', 'burst', 'concrete', 'load']);
    expect(CHAPTERS.flatMap((c) => c.activities)).toEqual([...ACTIVITY_ORDER]);
    for (const id of ACTIVITY_ORDER) expect(chapterById(chapterOf(id)).activities).toContain(id);
    expect(CHAPTERS.map((c) => c.label.vi)).toEqual(['Cọc', 'Hố móng', 'Thép đáy', 'Thép bursting', 'Đổ bê tông', 'Truyền lực']);
    expect(CHAPTERS.map((c) => c.label.en)).toEqual(['Piles', 'Pit', 'Bottom bars', 'Bursting bars', 'Concrete', 'Load path']);
    expect(CHAPTERS.map((c) => c.analysisTab)).toEqual(['plan', 'elev', 'plan', 'elev', '3d', 'elev']);
  });

  it('spans the schedule without gaps, from day 0 to the end', () => {
    expect(model).toBeTruthy();
    const spans = chapterSpans(model);
    expect(spans.map((s) => s.id)).toEqual(CHAPTERS.map((c) => c.id));
    expect(spans[0].start).toBe(0);
    expect(spans[spans.length - 1].end).toBeCloseTo(model.duration, 9);
    for (let i = 1; i < spans.length; i++) expect(spans[i].start).toBeCloseTo(spans[i - 1].end, 9);
    const load = activityById(model, 'load');
    expect(spans[5].start).toBe(load?.start);
  });

  it('finds the chapter at a day and steps between chapter starts', () => {
    const spans = chapterSpans(model);
    expect(chapterIndexAt(spans, -1)).toBe(0);
    expect(chapterIndexAt(spans, 0)).toBe(0);
    expect(chapterIndexAt(spans, spans[2].start)).toBe(2);
    expect(chapterIndexAt(spans, (spans[3].start + spans[3].end) / 2)).toBe(3);
    expect(chapterIndexAt(spans, model.duration)).toBe(5);
    expect(chapterIndexAt([], 3)).toBe(-1);

    expect(stepChapter(spans, 0, 1)).toBe(spans[1].start);
    expect(stepChapter(spans, spans[1].start, 1)).toBe(spans[2].start);
    expect(stepChapter(spans, spans[5].start, 1)).toBeCloseTo(model.duration, 9);
    expect(stepChapter(spans, spans[2].start + 0.1, -1)).toBe(spans[2].start);
    expect(stepChapter(spans, spans[2].start, -1)).toBe(spans[1].start);
    expect(stepChapter(spans, 0, -1)).toBe(0);
    expect(stepChapter([], 3, 1)).toBe(0);

    expect([0, 1, 2].map((i) => chapterPhase(i, 1))).toEqual(['done', 'current', 'upcoming']);
  });

  it('sums the chapter costs to the §13 total', () => {
    const sum = CHAPTERS.reduce((s, c) => s + chapterCost(model, c.id), 0);
    expect(sum).toBeCloseTo(model.totals.cost, 6);
    expect(sum).toBeCloseTo(costOf(r, DEFAULT_VN_COST_RATES).total, 6);
  });

  it('points every chapter at an element of the model (hover from the rail)', () => {
    for (const c of CHAPTERS) {
      const id = chapterLeadElement(model, c.id);
      expect(id, c.id).toBeTruthy();
      expect(model.byId[id as string], c.id).toBeTruthy();
    }
  });

  it('shows the engine figures of each chapter', () => {
    const piles = chapterInfo(r, 'piles');
    expect(piles.line.vi).toBe(`R = ${kN('2300')}`);
    expect(piles.figures[0].value.vi).toBe(`R = ${kN('2300')}`);
    expect(piles.note?.vi).toBe('2 cọc vuông D400');

    const pit = chapterInfo(r, 'pit');
    expect(pit.figures[0].value.vi).toBe(`2600 × 700 × 1300${NBSP}mm`);

    const bottom = chapterInfo(r, 'bottom');
    expect(bottom.figures.map((f) => f.value.vi)).toEqual(['8Φ25 · 2 hàng', `T = ${kN('1673')}`]);
    expect(bottom.figures[0].value.en).toBe('8Φ25 · 2 rows');
    expect(bottom.line.vi).toBe(`8Φ25 · T = ${kN('1673')}`);

    const burst = chapterInfo(r, 'burst');
    expect(burst.figures.map((f) => [f.label.vi, f.value.vi])).toEqual([
      ['Phương L', '4 lớp × 6Φ16'],
      ['Phương B', '4 lớp × 10Φ16'],
    ]);
    expect(burst.figures[0].value.en).toBe('4 layers × 6Φ16');
    expect(burst.note?.vi).toBe(`Vùng rải 473–1040${NBSP}mm`);

    const concrete = chapterInfo(r, 'concrete');
    expect(concrete.figures[0].value.vi).toBe(`${r.materials.capLabel} · 2.37${NBSP}m³`);
    expect(concrete.figures[0].value.vi).toContain('C40/50');

    const load = chapterInfo(r, 'load');
    expect(load.figures.map((f) => f.value.vi)).toEqual([`N = ${kN('4600')}`, 'θ = 53.96°']);
  });

  it('tells each construction chapter in one sentence under 70 characters', () => {
    for (const c of CHAPTERS) {
      if (c.id === 'load') continue;
      const s = chapterSentence(r, c.id as Exclude<ChapterId, 'load'>);
      for (const t of [s.vi, s.en]) {
        expect(t.length, t).toBeLessThanOrEqual(70);
        expect(t).toMatch(/\.$/);
      }
    }
  });

  it('follows the load through the truss with the engine values, never "Hoàn thành"', () => {
    const at = (p: number) => loadStory(r, p);
    expect(at(0).vi).toBe(`Cột truyền N = ${kN('4600')} vào nút C‑C‑C.`);
    expect(at(0.1).en).toBe(`The column delivers N = ${kN('4600')} to the C‑C‑C node.`);
    expect(at(0.35).vi).toBe(`Thanh chống dạng chai mang C = ${kN('2844')} xuống cọc, θ = 53.96°.`);
    expect(at(0.35).en).toBe(`Bottle struts carry C = ${kN('2844')} to the piles at θ = 53.96°.`);
    expect(at(0.6).vi).toBe(`Thép đáy giằng hai đầu cọc: T = ${kN('1673')}.`);
    expect(at(0.8).vi).toBe(`Thép bursting 4 lớp × 6Φ16 giữ lực tách T_{L} = ${kN('593')}.`);
    expect(at(0.8).en).toBe(`Bursting bars 4 layers × 6Φ16 hold the splitting force T_{L} = ${kN('593')}.`);
    expect(at(1).vi).toBe(`Tải đi qua giàn ảo xuống 2 cọc: R = ${kN('2300')} mỗi cọc.`);
    expect(at(1).en).toBe(`The load travels through the truss into the 2 piles: R = ${kN('2300')} each.`);
    for (const p of [0, 0.2, 0.5, 0.7, 0.99, 1]) {
      for (const t of [at(p).vi, at(p).en]) {
        expect(t).not.toMatch(/Hoàn thành|Complete/);
        expect(shown(t).length, t).toBeLessThanOrEqual(70);
      }
    }
  });

  it('reads the load fraction from the load activity', () => {
    const load = activityById(model, 'load');
    expect(load).toBeTruthy();
    if (!load) return;
    expect(loadFraction(model, load.start - 1)).toBe(0);
    expect(loadFraction(model, load.start)).toBe(0);
    expect(loadFraction(model, load.start + load.duration / 2)).toBeCloseTo(0.5, 9);
    expect(loadFraction(model, model.duration)).toBe(1);
  });

  it('opens on the built cap: replay the construction steps, then watch the load', () => {
    const b = readyBody(r);
    expect(b.vi).toBe(`Xem lại 5 bước thi công, rồi xem tải N = ${kN('4600')} đi qua giàn ảo xuống 2 cọc.`);
    expect(b.en).toBe(`Replay the 5 construction steps, then watch N = ${kN('4600')} travel through the truss into the 2 piles.`);
  });
});

describe('chapter beats (where a step lands)', () => {
  const spans = chapterSpans(model);
  const beats = chapterBeats(model);

  it('one beat per chapter, inside it, increasing, a little into the activity that builds it', () => {
    expect(beats).toHaveLength(spans.length);
    spans.forEach((sp, i) => {
      expect(beats[i]).toBeGreaterThan(sp.start);
      expect(beats[i]).toBeLessThan(sp.end);
      if (i > 0) expect(beats[i]).toBeGreaterThan(beats[i - 1]);
      expect(chapterBeat(model, sp)).toBe(beats[i]);
    });
    const piling = activityById(model, 'piling')!;
    expect(beats[0]).toBeCloseTo(piling.start + Math.min(BEAT_FRACTION * piling.duration, BEAT_MAX_DAYS), 12);
  });

  it('something of the chapter is on site at its beat (day 0 has no pile; the beat has one)', () => {
    const present = (id: string, t: number) => elementState(model, model.byId[id], t).present;
    const firstPile = model.elements.find((e) => e.category === 'pile')!;
    expect(present(firstPile.id, 0)).toBe(false);
    expect(present(firstPile.id, beats[0])).toBe(true);
    const lead = chapterLeadElement(model, 'load')!;
    expect(elementState(model, model.byId[lead], beats[5]).built).toBeGreaterThan(0);
  });

  it('steps from beat to beat, to the end after the last and to day 0 before the first', () => {
    const end = model.duration;
    expect(stepBeat(beats, end, 0, 1)).toBe(beats[0]);
    expect(stepBeat(beats, end, beats[0], 1)).toBe(beats[1]);
    expect(stepBeat(beats, end, spans[2].start, 1)).toBe(beats[2]);
    expect(stepBeat(beats, end, beats[5], 1)).toBe(end);
    expect(stepBeat(beats, end, end, 1)).toBe(end);
    expect(stepBeat(beats, end, end, -1)).toBe(beats[5]);
    expect(stepBeat(beats, end, beats[1], -1)).toBe(beats[0]);
    expect(stepBeat(beats, end, beats[0], -1)).toBe(0);
    expect(stepBeat(beats, end, 0, -1)).toBe(0);
  });

  it('a chapter preview names its lead element only where it can be seen', () => {
    const atLoad = activityById(model, 'load')!.start;
    expect(chapterPreviewId(model, 'bottom', atLoad, false)).toBeNull(); // inside the poured cap
    expect(chapterPreviewId(model, 'bottom', atLoad, true)).toBe(chapterLeadElement(model, 'bottom'));
    expect(chapterPreviewId(model, 'concrete', atLoad, false)).toBe(chapterLeadElement(model, 'concrete'));
    expect(chapterPreviewId(model, 'concrete', 0, false)).toBeNull(); // not poured yet
  });
});
