import { describe, expect, it } from 'vitest';
import { REFERENCE_INPUT } from '../core/defaults';
import { calculate } from '../core/engine';
import { PRESETS } from '../core/presets';
import type { DesignInput } from '../core/types';
import { buildBimModel } from './model';
import {
  activityById,
  activityEnd,
  activityProgress,
  buildDays,
  costAt,
  currentActivity,
  defaultSectionBox,
  elementInProgress,
  elementState,
  machineWorking,
  nextView,
  progressAt,
  removeDays,
  sCurve,
  stepActivity,
  windowProgress,
} from './time';
import { BIM_VIEWS, type BimModel } from './types';

function modelOf(input: DesignInput): BimModel {
  const m = buildBimModel(calculate(input));
  if (!m) throw new Error('model');
  return m;
}

const relClose = (a: number, b: number, rel = 1e-9) => Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b)) + 1e-9;

describe('time helpers — primitives', () => {
  it('activityProgress clamps to [0, 1] and handles zero durations', () => {
    const a = { start: 2, duration: 4 };
    expect(activityProgress(a, 0)).toBe(0);
    expect(activityProgress(a, 2)).toBe(0);
    expect(activityProgress(a, 4)).toBe(0.5);
    expect(activityProgress(a, 6)).toBe(1);
    expect(activityProgress(a, 99)).toBe(1);
    expect(activityProgress(a, Number.NaN)).toBe(0);
    expect(activityProgress({ start: 1, duration: 0 }, 1)).toBe(1);
    expect(activityProgress({ start: 1, duration: 0 }, 0.9)).toBe(0);
    expect(activityEnd(a)).toBe(6);
  });

  it('windowProgress maps an activity progress into a window', () => {
    expect(windowProgress(0.25, [0.5, 1])).toBe(0);
    expect(windowProgress(0.75, [0.5, 1])).toBe(0.5);
    expect(windowProgress(1, [0.5, 1])).toBe(1);
    expect(windowProgress(0.5, [0.5, 0.5])).toBe(1);
  });

  it('nextView cycles through the ribbon order', () => {
    expect(nextView('iso', BIM_VIEWS)).toBe('top');
    expect(nextView('site', BIM_VIEWS)).toBe('iso');
  });
});

for (const [label, input] of [
  ['REFERENCE_INPUT', REFERENCE_INPUT],
  ...PRESETS.slice(1).map((p) => [p.id, p.input] as const),
] as const) {
  describe(`time helpers — ${label}`, () => {
    const model = modelOf(input);
    const end = model.duration;

    it('has nothing built at t = 0', () => {
      const p = progressAt(model, 0);
      expect(p.built).toBe(0);
      expect(p.total).toBe(model.totals.elements);
      expect(p.steelKg).toBe(0);
      expect(p.concreteM3).toBe(0);
      expect(p.cost).toBe(0);
      expect(p.load).toBe(0);
      for (const el of model.elements) {
        const s = elementState(model, el, 0);
        if (el.activityId === null) expect(s.present).toBe(true);
        else expect(s.built).toBe(0);
      }
    });

    it('has everything built at the end, with the engine totals', () => {
      const p = progressAt(model, end);
      expect(p.built).toBe(p.total);
      expect(relClose(p.steelKg, model.totals.steelKg)).toBe(true);
      expect(relClose(p.concreteM3, model.totals.concreteM3)).toBe(true);
      expect(relClose(p.cost, model.totals.cost)).toBe(true);
      expect(p.load).toBe(1);
    });

    it('has a monotone S-curve ending at the total cost', () => {
      const s = sCurve(model);
      expect(s[0]).toEqual({ t: 0, cost: 0 });
      for (let i = 1; i < s.length; i++) {
        expect(s[i].t).toBeGreaterThan(s[i - 1].t);
        expect(s[i].cost).toBeGreaterThanOrEqual(s[i - 1].cost);
      }
      expect(s[s.length - 1].t).toBe(end);
      expect(relClose(s[s.length - 1].cost, model.totals.cost)).toBe(true);
      // piecewise linear: the middle of an activity holds half of its cost
      const pour = activityById(model, 'pour');
      if (!pour) throw new Error('pour');
      expect(relClose(costAt(model, pour.start + pour.duration / 2) - costAt(model, pour.start), pour.cost / 2)).toBe(true);
    });

    it('finds the current activity at each start, none outside the schedule', () => {
      for (const a of model.activities) {
        expect(currentActivity(model, a.start)?.id).toBe(a.id);
        expect(currentActivity(model, a.start + a.duration / 2)?.id).toBe(a.id);
      }
      expect(currentActivity(model, -0.1)).toBeNull();
      expect(currentActivity(model, end)).toBeNull();
      expect(currentActivity(model, Number.NaN)).toBeNull();
    });

    it('steps through the activity starts forwards and backwards', () => {
      const marks = [...model.activities.map((a) => a.start), end];
      let t = 0;
      const forward: number[] = [];
      for (let i = 0; i < marks.length + 2; i++) {
        t = stepActivity(model, t, 1);
        forward.push(t);
      }
      expect(forward.slice(0, marks.length - 1)).toEqual(marks.slice(1));
      expect(forward[forward.length - 1]).toBe(end);
      const backward: number[] = [];
      for (let i = 0; i < marks.length + 2; i++) {
        t = stepActivity(model, t, -1);
        backward.push(t);
      }
      expect(backward.slice(0, marks.length - 1)).toEqual([...marks].reverse().slice(1));
      expect(backward[backward.length - 1]).toBe(0);
      // from inside an activity, ‹ goes back to its start
      const a = model.activities[3];
      expect(stepActivity(model, a.start + a.duration / 2, -1)).toBe(a.start);
      expect(stepActivity(model, a.start + a.duration / 2, 1)).toBe(a.start + a.duration);
    });

    it('builds the formwork before the pour and strips it at the end', () => {
      const fw = model.byId.formwork;
      const pour = activityById(model, 'pour');
      const strip = activityById(model, 'strip');
      if (!pour || !strip) throw new Error('activities');
      const during = elementState(model, fw, pour.start + pour.duration / 2);
      expect(during.present).toBe(true);
      expect(during.built).toBe(1);
      expect(during.removed).toBe(0);
      const stripping = elementState(model, fw, strip.start + 0.8 * strip.duration);
      expect(stripping.animating).toBe(true);
      expect(stripping.removed).toBeGreaterThan(0);
      expect(stripping.removed).toBeLessThan(1);
      // still fully in place for the first 60 % of the strip activity (curing)
      expect(elementState(model, fw, strip.start + 0.5 * strip.duration).removed).toBe(0);
      const atEnd = elementState(model, fw, end);
      expect(atEnd.removed).toBe(1);
      expect(atEnd.present).toBe(false);
      expect(removeDays(model, fw)).toEqual([strip.start + 0.6 * strip.duration, strip.start + strip.duration]);
    });

    it('cuts the pile heads after the excavation', () => {
      const ex = activityById(model, 'excavation');
      const ph = activityById(model, 'pileHead');
      if (!ex || !ph) throw new Error('activities');
      for (const el of model.elements.filter((e) => e.category === 'pileHead')) {
        expect(elementState(model, el, ex.start + ex.duration / 2).present).toBe(true);
        expect(elementState(model, el, ph.start + ph.duration).present).toBe(false);
      }
      expect(elementState(model, model.byId['pile:P1'], end).present).toBe(true);
    });

    it('reports the pile being installed and the machines at work', () => {
      const piling = activityById(model, 'piling');
      const bottom = activityById(model, 'bottom');
      if (!piling || !bottom) throw new Error('activities');
      const n = model.elements.filter((e) => e.category === 'pile').length;
      for (let i = 0; i < n; i++) {
        const t = piling.start + ((i + 0.5) / n) * piling.duration;
        expect(elementInProgress(model, 'pile', t)?.id).toBe(`pile:P${i + 1}`);
      }
      expect(elementInProgress(model, 'pile', piling.start + piling.duration + 0.1)).toBeNull();
      expect(machineWorking(model, 'crane', bottom.start + 0.1)?.id).toBe('bottom');
      expect(machineWorking(model, 'excavator', bottom.start + 0.1)).toBeNull();
      const rig = model.result.input.pileType === 'BORED' ? 'drillRig' : 'pileRig';
      expect(machineWorking(model, rig, piling.start + 0.1)?.id).toBe('piling');
    });

    it('gives the build and removal days of an element', () => {
      const p1 = model.byId['pile:P1'];
      const piling = activityById(model, 'piling');
      if (!piling) throw new Error('piling');
      const d = buildDays(model, p1);
      expect(d?.[0]).toBe(piling.start);
      expect(d?.[1]).toBeCloseTo(piling.start + p1.window[1] * piling.duration, 12);
      expect(buildDays(model, model.byId.site)).toBeNull();
      expect(removeDays(model, p1)).toBeNull();
      expect(removeDays(model, model.byId['pileHead:P1'])?.[0]).toBe(activityById(model, 'pileHead')?.start);
    });

    it('shows struts, ties, nodes and forces only under load', () => {
      const load = activityById(model, 'load');
      if (!load) throw new Error('load');
      const stm = model.elements.filter((e) => ['strut', 'tie', 'node', 'force'].includes(e.category));
      expect(stm.length).toBeGreaterThan(0);
      for (const el of stm) {
        expect(elementState(model, el, load.start).built).toBe(0);
        expect(elementState(model, el, load.start + load.duration / 2).built).toBeCloseTo(0.5, 12);
        expect(elementState(model, el, end).built).toBe(1);
      }
      expect(progressAt(model, load.start + load.duration / 2).load).toBeCloseTo(0.5, 12);
    });

    it('frames a finite default section box around the cap', () => {
      const box = defaultSectionBox(model);
      expect(box.enabled).toBe(false);
      for (const r of [box.x, box.y, box.z]) {
        expect(Number.isFinite(r[0]) && Number.isFinite(r[1])).toBe(true);
        expect(r[1]).toBeGreaterThan(r[0]);
        // on the 10-mm step of the section box sliders (the header and the thumbs show the same value)
        for (const v of r) expect(Math.abs(v % 10)).toBe(0);
      }
    });
  });
}
