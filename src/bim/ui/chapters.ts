/**
 * The six chapters of the 4D page "Thi công & truyền lực": the twelve activities of the schedule grouped into the
 * story an engineer tells about a pile cap (piles, pit, bottom bars, bursting bars, concrete, then the load path),
 * with the engine figures each chapter shows.
 *
 * Pure: no React. Every figure is an engine value of the result (forces, bars, sizes, quantities), formatted for
 * display only; nothing here computes or rounds an engineering value differently from the rest of the app.
 */
import { fmt, fmtInt, NBSP } from '../../core/format';
import type { BurstLayout, DesignResult, PileResult, Txt } from '../../core/types';
import { activityById, activityProgress, elementState } from '../time';
import type { ActivityId, BimCategory, BimModel } from '../types';

export type ChapterId = 'piles' | 'pit' | 'bottom' | 'burst' | 'concrete' | 'load';

/** A drawing tab of the analysis page (src/components/analysis/model.ts DRAWING_TABS). */
export type AnalysisTab = 'plan' | 'elev' | 'secA' | 'secB' | '3d';

export interface Chapter {
  id: ChapterId;
  activities: readonly ActivityId[];
  label: Txt;
  /** The analysis drawing that shows what the chapter builds. */
  analysisTab: AnalysisTab;
}

export const CHAPTERS: readonly Chapter[] = [
  { id: 'piles', activities: ['setup', 'piling'], label: { vi: 'Cọc', en: 'Piles' }, analysisTab: 'plan' },
  { id: 'pit', activities: ['excavation', 'pileHead', 'lean'], label: { vi: 'Hố móng', en: 'Pit' }, analysisTab: 'elev' },
  { id: 'bottom', activities: ['bottom'], label: { vi: 'Thép đáy', en: 'Bottom bars' }, analysisTab: 'plan' },
  { id: 'burst', activities: ['burst'], label: { vi: 'Thép bursting', en: 'Bursting bars' }, analysisTab: 'elev' },
  { id: 'concrete', activities: ['formwork', 'pour', 'strip', 'column'], label: { vi: 'Đổ bê tông', en: 'Concrete' }, analysisTab: '3d' },
  { id: 'load', activities: ['load'], label: { vi: 'Truyền lực', en: 'Load path' }, analysisTab: 'elev' },
];

const BY_ID = new Map(CHAPTERS.map((c) => [c.id, c]));

export const chapterById = (id: ChapterId): Chapter => BY_ID.get(id) as Chapter;

/** The chapter an activity belongs to. */
export function chapterOf(activityId: ActivityId): ChapterId {
  for (const c of CHAPTERS) if (c.activities.includes(activityId)) return c.id;
  return 'load';
}

export interface ChapterSpan {
  id: ChapterId;
  /** Days. */
  start: number;
  end: number;
}

/** Day span of every chapter whose activities are in the schedule, in chapter order. */
export function chapterSpans(model: Pick<BimModel, 'activities'>): ChapterSpan[] {
  const out: ChapterSpan[] = [];
  for (const c of CHAPTERS) {
    let start = Infinity;
    let end = -Infinity;
    for (const a of model.activities) {
      if (!c.activities.includes(a.id)) continue;
      start = Math.min(start, a.start);
      end = Math.max(end, a.start + a.duration);
    }
    if (Number.isFinite(start) && Number.isFinite(end)) out.push({ id: c.id, start, end });
  }
  return out;
}

/** Index of the chapter at t: the last one that starts at or before t (the first before day 0); −1 without spans. */
export function chapterIndexAt(spans: readonly ChapterSpan[], t: number): number {
  if (!spans.length) return -1;
  let found = 0;
  spans.forEach((s, i) => {
    if (t >= s.start - 1e-9) found = i;
  });
  return found;
}

/** Start of the next / previous chapter from t (the ⟨ ⟩ buttons and ←/→); the end of the schedule after the last. */
export function stepChapter(spans: readonly ChapterSpan[], t: number, dir: 1 | -1): number {
  if (!spans.length) return 0;
  const end = spans[spans.length - 1].end;
  const marks = [...spans.map((s) => s.start), end];
  if (dir > 0) return marks.find((m) => m > t + 1e-9) ?? end;
  return [...marks].reverse().find((m) => m < t - 1e-9) ?? 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// Beats: where a step lands
// ─────────────────────────────────────────────────────────────────────────────

/** The activity whose work shows what a chapter is about: the piles being driven, the pit dug, the formwork set… */
const BEAT_ACTIVITY: Record<ChapterId, ActivityId> = { piles: 'piling', pit: 'excavation', bottom: 'bottom', burst: 'burst', concrete: 'formwork', load: 'load' };
/** A beat lies this fraction into its activity… */
export const BEAT_FRACTION = 0.15;
/** …but never more than this many days in. */
export const BEAT_MAX_DAYS = 0.3;

/**
 * The first beat of a chapter, where a step (⟨ ⟩, ←/→), a rail row, a segment click and Home land. At the chapter's
 * very start nothing of it is drawn yet (day 0 has no pile and no rig, the load path no strut), so the beat sits a
 * little into the activity that builds the chapter's subject: its start + min(15 % of it, 0.3 day), inside the
 * chapter. The chapter itself (Bước n/6, its day span) does not change.
 */
export function chapterBeat(model: Pick<BimModel, 'activities'>, span: ChapterSpan): number {
  const a = activityById(model, BEAT_ACTIVITY[span.id]);
  if (!a || !(a.duration > 0)) return span.start;
  const t = a.start + Math.min(BEAT_FRACTION * a.duration, BEAT_MAX_DAYS);
  return Math.min(Math.max(t, span.start), span.end);
}

/** The beat of every chapter, in chapter order (chapterSpans). */
export function chapterBeats(model: Pick<BimModel, 'activities'>): number[] {
  return chapterSpans(model).map((sp) => chapterBeat(model, sp));
}

/** The next / previous beat from t: the end of the schedule after the last beat, day 0 before the first. */
export function stepBeat(beats: readonly number[], end: number, t: number, dir: 1 | -1): number {
  const marks = [...beats, end];
  if (dir > 0) return marks.find((m) => m > t + 1e-9) ?? end;
  return [...marks].reverse().find((m) => m < t - 1e-9) ?? 0;
}

export type ChapterPhase = 'done' | 'current' | 'upcoming';

/** State dot of a chapter row: done before the current one, the current one, upcoming after it. */
export function chapterPhase(index: number, current: number): ChapterPhase {
  return index < current ? 'done' : index === current ? 'current' : 'upcoming';
}

/** Cost of a chapter (Σ of its activities, VND: the spec §13 cost model split by the model builder). */
export function chapterCost(model: Pick<BimModel, 'activities'>, id: ChapterId): number {
  const acts = chapterById(id).activities;
  return model.activities.filter((a) => acts.includes(a.id)).reduce((s, a) => s + a.cost, 0);
}

/** Element highlighted in 3D while the pointer is on a chapter row: the first element its activities build. */
export function chapterLeadElement(model: Pick<BimModel, 'activities' | 'byId'>, id: ChapterId): string | null {
  const acts = chapterById(id).activities;
  // the lead activity of each chapter (piling, not the empty set-up; excavation for the pit; the pour for concrete)
  const lead: Record<ChapterId, ActivityId> = { piles: 'piling', pit: 'excavation', bottom: 'bottom', burst: 'burst', concrete: 'pour', load: 'load' };
  const order = [lead[id], ...acts.filter((a) => a !== lead[id])];
  for (const aid of order) {
    const a = model.activities.find((x) => x.id === aid);
    const first = a?.elementIds.find((e) => model.byId[e]);
    if (first) return first;
  }
  return null;
}

/** Elements that the poured cap closes in (seen only through transparent concrete). */
const ENCLOSED: ReadonlySet<BimCategory> = new Set<BimCategory>(['pile', 'pileHead', 'bottomX', 'bottomY', 'burstX', 'burstY']);

/**
 * The element a chapter row previews in 3D while the pointer is on it (chapterLeadElement), or null when it cannot be
 * seen at t: not on site yet or already removed, or closed inside the poured cap while the concrete is opaque. Its
 * hover tag would otherwise float over a blank face, naming something nobody can see.
 */
export function chapterPreviewId(model: Pick<BimModel, 'activities' | 'byId'>, id: ChapterId, t: number, xray: boolean): string | null {
  const lead = chapterLeadElement(model, id);
  const el = lead ? model.byId[lead] : undefined;
  if (!lead || !el || !elementState(model, el, t).present) return null;
  if (!xray && ENCLOSED.has(el.category)) {
    const cap = model.byId.cap;
    if (cap && elementState(model, cap, t).present) return null;
  }
  return lead;
}

// ─────────────────────────────────────────────────────────────────────────────
// Figures (engine values, display text)
// ─────────────────────────────────────────────────────────────────────────────

const same = (vi: string, en = vi): Txt => ({ vi, en });
const kN = (v: number) => `${fmtInt(v)}${NBSP}kN`;
const deg = (rad: number) => (rad * 180) / Math.PI;

/** "a" or "a–b" when the formatted extremes differ. */
function range(values: readonly number[], f: (v: number) => string): string {
  const fin = values.filter(Number.isFinite);
  if (!fin.length) return '–';
  const lo = f(Math.min(...fin));
  const hi = f(Math.max(...fin));
  return lo === hi ? lo : `${lo}–${hi}`;
}

/** Piles that carry the load into the truss (compression, a strut); every pile when none does. */
function loadedPiles(r: DesignResult): PileResult[] {
  const act = r.piles.filter((p) => p.active);
  return act.length ? act : r.piles;
}

/** R of the loaded piles: "2300 kN", or a range. */
const reactionTxt = (r: DesignResult) => `${range(loadedPiles(r).map((p) => p.R), fmtInt)}${NBSP}kN`;
const thetaTxt = (r: DesignResult) => `${range(loadedPiles(r).map((p) => deg(p.theta)), (v) => fmt(v, 2))}°`;
const strutForceTxt = (r: DesignResult) => `${range(loadedPiles(r).map((p) => p.C), fmtInt)}${NBSP}kN`;

/** "8Φ25 · 2 hàng" of a bottom direction. */
function bottomBarsTxt(r: DesignResult, dir: 'X' | 'Y'): Txt {
  const b = r.bottom[dir];
  const rows = b.rows.filter((w) => w.n > 0).length;
  const bars = `${b.n}Φ${fmt(b.phi, 0)}`;
  return { vi: `${bars} · ${rows} hàng`, en: `${bars} · ${rows} row${rows === 1 ? '' : 's'}` };
}

const hasBars = (l: BurstLayout) => l.layers > 0 && l.perLayer > 0;

/** "4 lớp × 6Φ16" of a bursting layout. */
function burstTxt(l: BurstLayout): Txt {
  const bars = `${l.perLayer}Φ${fmt(l.phi, 0)}`;
  return { vi: `${l.layers} lớp × ${bars}`, en: `${l.layers} layer${l.layers === 1 ? '' : 's'} × ${bars}` };
}

/** Bottom directions that carry a tie force (X alone when neither does: its nominal bars). */
function loadedBottomDirs(r: DesignResult): ('X' | 'Y')[] {
  const dirs = (['X', 'Y'] as const).filter((d) => r.bottom[d].T > 0 && r.bottom[d].n > 0);
  return dirs.length ? dirs : ['X'];
}

/** Bursting layouts that have bars. */
const burstDirs = (r: DesignResult): ('X' | 'Y')[] => (['X', 'Y'] as const).filter((d) => hasBars(r.burst[d]));

/** "L" (X bars) / "B" (Y bars): the direction letter of the drawings. */
const SIDE: Record<'X' | 'Y', 'L' | 'B'> = { X: 'L', Y: 'B' };

function pilesTxt(r: DesignResult): Txt {
  const n = r.piles.length;
  const D = fmtInt(r.input.D);
  const circular = r.input.pileShape === 'CIRCULAR';
  return {
    vi: `${n} cọc ${circular ? 'tròn' : 'vuông'} D${D}`,
    en: `${n} ${circular ? 'circular' : 'square'} pile${n === 1 ? '' : 's'} D${D}`,
  };
}

export interface ChapterFigure {
  label: Txt;
  /** The figure: numbers with their unit, bar marks, short words ("4 lớp × 6Φ16"). */
  value: Txt;
  /** Drawing-legend colour of the figure (the bar colours of the drawings). */
  swatch?: { color: string; kind?: 'line' | 'dash' };
}

export interface ChapterInfo {
  /** One line of figures under the chapter name in the rail. */
  line: Txt;
  /** 1–3 key figures of the chapter card. */
  figures: ChapterFigure[];
  /** A plain line under the figures ("2 cọc vuông D400", "Vùng rải 473–1040 mm"). */
  note?: Txt;
}

/** Figures of a chapter, from the engine result. */
export function chapterInfo(r: DesignResult, id: ChapterId): ChapterInfo {
  const inp = r.input;
  switch (id) {
    case 'piles':
      return {
        line: same(`R = ${reactionTxt(r)}`),
        figures: [{ label: { vi: 'Phản lực mỗi cọc', en: 'Reaction per pile' }, value: same(`R = ${reactionTxt(r)}`) }],
        note: pilesTxt(r),
      };
    case 'pit': {
      const dims = `${fmtInt(inp.L)} × ${fmtInt(inp.B)} × ${fmtInt(inp.H)}${NBSP}mm`;
      return { line: same(dims), figures: [{ label: { vi: 'Đài L × B × H', en: 'Cap L × B × H' }, value: same(dims) }] };
    }
    case 'bottom': {
      const dirs = loadedBottomDirs(r);
      const bars = dirs.map((d) => ({
        label: { vi: `Thép đáy ${d}`, en: `Bottom bars ${d}` },
        value: bottomBarsTxt(r, d),
        swatch: { color: 'var(--s-bot)', kind: 'line' as const },
      }));
      const T = dirs.map((d) => r.bottom[d].T);
      const force: ChapterFigure =
        dirs.length === 1
          ? { label: { vi: 'Lực giằng', en: 'Tie force' }, value: same(`T = ${kN(T[0])}`) }
          : { label: { vi: 'Lực giằng X · Y', en: 'Tie force X · Y' }, value: same(`${fmtInt(T[0])} · ${kN(T[1])}`) };
      const line: Txt =
        dirs.length === 1
          ? { vi: `${r.bottom[dirs[0]].n}Φ${fmt(r.bottom[dirs[0]].phi, 0)} · T = ${kN(T[0])}`, en: `${r.bottom[dirs[0]].n}Φ${fmt(r.bottom[dirs[0]].phi, 0)} · T = ${kN(T[0])}` }
          : same(dirs.map((d) => `${r.bottom[d].n}Φ${fmt(r.bottom[d].phi, 0)}`).join(' · '));
      return { line, figures: [...bars, force] };
    }
    case 'burst': {
      const dirs = burstDirs(r);
      const zone = { vi: `Vùng rải ${fmtInt(r.geometry.zone.zBot)}–${fmtInt(r.geometry.zone.zTop)}${NBSP}mm`, en: `Spread zone ${fmtInt(r.geometry.zone.zBot)}–${fmtInt(r.geometry.zone.zTop)}${NBSP}mm` };
      if (!dirs.length) {
        return { line: { vi: 'không cần thép', en: 'none needed' }, figures: [], note: zone };
      }
      const figures = dirs.map((d) => ({
        label: { vi: `Phương ${SIDE[d]}`, en: `Along ${SIDE[d]}` },
        value: burstTxt(r.burst[d]),
        swatch: { color: d === 'X' ? 'var(--s-L)' : 'var(--s-B)', kind: 'line' as const },
      }));
      const compact = (d: 'X' | 'Y') => `${r.burst[d].layers}×${r.burst[d].perLayer}Φ${fmt(r.burst[d].phi, 0)}`;
      const line: Txt = dirs.length === 1 ? burstTxt(r.burst[dirs[0]]) : same(dirs.map((d) => `${SIDE[d]} ${compact(d)}`).join(' · '));
      return { line, figures, note: zone };
    }
    case 'concrete': {
      const v = `${r.materials.capLabel} · ${fmt(r.quantities.concreteM3, 2)}${NBSP}m³`;
      return { line: same(v), figures: [{ label: { vi: 'Bê tông đài', en: 'Cap concrete' }, value: same(v) }] };
    }
    case 'load':
      return {
        line: same(`N = ${kN(inp.Nuls)}`),
        figures: [
          { label: { vi: 'Lực dọc cột', en: 'Column load' }, value: same(`N = ${kN(inp.Nuls)}`) },
          { label: { vi: 'Góc thanh chống', en: 'Strut angle' }, value: same(`θ = ${thetaTxt(r)}`), swatch: { color: 'var(--strut)', kind: 'dash' } },
        ],
      };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Sentences
// ─────────────────────────────────────────────────────────────────────────────

/** Number of piles the load reaches (the struts' piles). */
export const loadedPileCount = (r: DesignResult): number => loadedPiles(r).length;

/** The one sentence of a construction chapter (the load chapter tells its story with loadStory). */
export function chapterSentence(r: DesignResult, id: Exclude<ChapterId, 'load'>): Txt {
  const n = r.piles.length;
  switch (id) {
    case 'piles':
      return n === 1
        ? { vi: '1 cọc được thi công tại tim thiết kế.', en: '1 pile is installed at its design position.' }
        : { vi: `${n} cọc được thi công tại tim thiết kế.`, en: `${n} piles are installed at their design positions.` };
    case 'pit':
      return { vi: 'Đào hố, đập đầu cọc và đổ bê tông lót dưới đáy đài.', en: 'Dig the pit, cut the pile heads and cast the blinding.' };
    case 'bottom':
      return { vi: 'Thép đáy là thanh giằng của giàn ảo, nối các đầu cọc.', en: 'The bottom bars are the truss tie between the pile heads.' };
    case 'burst':
      return burstDirs(r).length
        ? { vi: 'Thép bursting giữ lực tách ngang trong thanh chống dạng chai.', en: 'Bursting bars hold the splitting force in the bottle struts.' }
        : { vi: 'Kết quả tính không cần thép bursting cho đài này.', en: 'The calculation needs no bursting bars for this cap.' };
    case 'concrete':
      return { vi: 'Lắp ván khuôn, đổ bê tông đài, bảo dưỡng rồi thi công cột.', en: 'Formwork, pour, curing, then the column stub.' };
  }
}

/** Load fraction at t: progress of the load activity (0 before it, 1 after it). */
export function loadFraction(model: Pick<BimModel, 'activities'>, t: number): number {
  const load = activityById(model, 'load');
  return load ? activityProgress(load, t) : 0;
}

/** Load fractions at which the story of the load chapter moves on. */
export const STORY_STEPS = [0.2, 0.5, 0.7] as const;

/**
 * The story of the load chapter at load fraction p (activityProgress of the 'load' activity, src/bim/time.ts):
 * the column load enters the C‑C‑C node, the bottle struts carry it down, the bottom bars tie the pile heads, the
 * bursting bars hold the splitting force; at the end the load is in the piles. Symbols use the braced markup.
 */
export function loadStory(r: DesignResult, p: number): Txt {
  const n = loadedPileCount(r);
  const N = kN(r.input.Nuls);
  if (p >= 1 - 1e-9) {
    const R = reactionTxt(r);
    return {
      vi: `Tải đi qua giàn ảo xuống ${n} cọc: R = ${R} mỗi cọc.`,
      en: `The load travels through the truss into the ${n} pile${n === 1 ? '' : 's'}: R = ${R} each.`,
    };
  }
  if (p < STORY_STEPS[0]) return { vi: `Cột truyền N = ${N} vào nút C‑C‑C.`, en: `The column delivers N = ${N} to the C‑C‑C node.` };
  if (p < STORY_STEPS[1]) {
    const C = strutForceTxt(r);
    const th = thetaTxt(r);
    return { vi: `Thanh chống dạng chai mang C = ${C} xuống cọc, θ = ${th}.`, en: `Bottle struts carry C = ${C} to the piles at θ = ${th}.` };
  }
  if (p < STORY_STEPS[2]) {
    const dirs = loadedBottomDirs(r);
    const heads = n === 2 ? { vi: 'hai đầu cọc', en: 'two pile heads' } : { vi: 'các đầu cọc', en: 'pile heads' };
    if (dirs.length === 1) {
      const T = kN(r.bottom[dirs[0]].T);
      return { vi: `Thép đáy giằng ${heads.vi}: T = ${T}.`, en: `The bottom bars tie the ${heads.en}: T = ${T}.` };
    }
    const Tx = kN(r.bottom.X.T);
    const Ty = kN(r.bottom.Y.T);
    return { vi: `Thép đáy giằng ${heads.vi}: T_{X} = ${Tx}, T_{Y} = ${Ty}.`, en: `The bottom bars tie the ${heads.en}: T_{X} = ${Tx}, T_{Y} = ${Ty}.` };
  }
  return burstStory(r);
}

/**
 * The bursting line of the story. Struts all along L (a 2-pile cap along x) split across their plane, which the
 * L bars (X layout) hold; all along B, the B bars; otherwise (diagonal struts) the in-plane force without a layout.
 */
function burstStory(r: DesignResult): Txt {
  const piles = loadedPiles(r);
  const T = kN(Math.max(0, ...piles.map((p) => p.burst.inPlane.T).filter(Number.isFinite)));
  const alongX = piles.every((p) => Math.abs(p.uy) < 1e-6);
  const alongY = !alongX && piles.every((p) => Math.abs(p.ux) < 1e-6);
  if (!alongX && !alongY) {
    return { vi: `Thép bursting giữ lực tách trong thanh chống: T_{in} = ${T}.`, en: `Bursting bars hold the splitting force in the struts: T_{in} = ${T}.` };
  }
  const dir = alongX ? 'X' : 'Y';
  const side = SIDE[dir];
  const layout = r.burst[dir];
  if (!hasBars(layout)) {
    return { vi: `Lực tách T_{${side}} = ${T} chưa cần thép bursting.`, en: `The splitting force T_{${side}} = ${T} needs no bursting bars.` };
  }
  const bars = burstTxt(layout);
  return { vi: `Thép bursting ${bars.vi} giữ lực tách T_{${side}} = ${T}.`, en: `Bursting bars ${bars.en} hold the splitting force T_{${side}} = ${T}.` };
}

/** The ready card's sentence: the cap is built; replay the construction, then watch the load. */
export function readyBody(r: DesignResult): Txt {
  const n = loadedPileCount(r);
  const steps = CHAPTERS.length - 1;
  const N = kN(r.input.Nuls);
  return {
    vi: `Xem lại ${steps} bước thi công, rồi xem tải N = ${N} đi qua giàn ảo xuống ${n} cọc.`,
    en: `Replay the ${steps} construction steps, then watch N = ${N} travel through the truss into the ${n} pile${n === 1 ? '' : 's'}.`,
  };
}
