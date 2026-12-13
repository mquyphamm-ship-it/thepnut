/**
 * The viewport's pure helpers over real models: engine result (calculate) → BIM model (buildBimModel) for the
 * reference input and every preset, sampled over the whole 4D schedule.
 */
import { describe, expect, it } from 'vitest';
import { FOV_DEG, cameraBasis } from '../../components/viewer3d/camera';
import { LIGHT_PALETTE } from '../../components/viewer3d/palette';
import { strutColor } from '../../components/viewer3d/scene';
import { calculate } from '../../core/engine';
import { ratioStatus } from '../../core/format';
import { elementColor } from './look';
import { PRESETS } from '../../core/presets';
import { buildBimModel } from '../model';
import { activityById, activityProgress, elementState } from '../time';
import { BIM_VIEWS, type ActivityId, type BimModel, type MachineKind } from '../types';
import {
  PILE_SETUP,
  RIG_CLEAR,
  RIG_TOOL_OFFSET,
  ISO_ANGLE,
  STORY_BEATS,
  loadFactor,
  storyLabels,
  craneAim,
  elementBounds,
  fenceLayout,
  focusBoundsAt,
  focusFraming,
  followFraming,
  chapterSubject,
  fitFraming,
  SUBJECT_MARGIN,
  SUBJECT_MIN_SHARE,
  screenShare,
  type FrameRoom,
  groundMaxPolar,
  pitClearPhi,
  workBounds,
  machinePlacement,
  pileMotion,
  pilingPiles,
  pitAt,
  planXZ,
  pumpBoomPose,
  rotY,
  viewFraming,
  workTarget,
} from './sceneMath';

const fin = (v: number) => Number.isFinite(v);

const models: { id: string; model: BimModel }[] = PRESETS.map((p) => {
  const model = buildBimModel(calculate(p.input));
  return { id: p.id, model: model as BimModel };
});

describe.each(models)('scene helpers on preset $id', ({ model }) => {
  it('builds a model', () => {
    expect(model).toBeTruthy();
  });

  it('follows the schedule with the camera: the chapter subject, the machines as a second weight, the load close-up', () => {
    const at = (id: string, room?: FrameRoom) => {
      const a = model.activities.find((x) => x.id === id)!;
      return followFraming(model, a.start + a.duration / 2, 1.7, undefined, room)!;
    };
    // The chapter camera frames the chapter's engineering subject, not the whole site (the piles were 10–15 px specks
    // at setup) nor the machines (the rig and crane filled the view): the work area while the piles are set out …
    const setup = at('setup');
    expect(setup.target).toEqual(workBounds(model.site).center);
    expect(setup.target).toEqual(chapterSubject(model.site, 'setup').center);
    const load = at('load');
    expect(load.target).toEqual(model.site.structureBounds.center);
    // … and the structure over the pit floor for the works in it
    const work = at('column');
    expect(work.target).toEqual(chapterSubject(model.site, 'column').center);
    const site = viewFraming('site', model.site, 1.7);
    // the close-up of the load is the nearest framing, the whole-site view farther than any
    for (const a of model.activities) {
      const f = followFraming(model, a.start + a.duration / 2, 1.7)!;
      expect([...f.target, f.theta, f.phi, f.distance].every(fin), a.id).toBe(true);
      expect(f.distance, a.id).toBeGreaterThanOrEqual(load.distance - 1e-9);
      expect(f.distance, a.id).toBeLessThanOrEqual(site.distance + 1e-9);
      if (a.id === 'load') continue;
      // the subject keeps at least SUBJECT_MIN_SHARE of the picture's height (or stays at its near framing, if smaller
      // there): the machines never push the camera farther
      const subject = chapterSubject(model.site, a.id);
      const near = fitFraming(subject, f.theta, f.phi, 1.7, FOV_DEG, SUBJECT_MARGIN);
      const share = screenShare(subject, f, 1.7);
      expect(share >= SUBJECT_MIN_SHARE - 1e-6 || f.distance === near.distance, `${a.id} ${share}`).toBe(true);
      expect(share, a.id).toBeLessThan(1);
    }
    // the machines of piling, excavation and pour stay in frame as far as they can: their framing is wider
    for (const id of ['piling', 'excavation', 'pour']) expect(at(id).distance, id).toBeGreaterThan(work.distance);
    expect(followFraming(model, -1, 1.7)).toBeNull();
    expect(followFraming(model, model.duration + 1, 1.7)).toBeNull();
    // End (and the end of playback) keeps the load close-up in view
    expect(followFraming(model, model.duration, 1.7)).toEqual(load);
    // the chapter card's room: the subject's centre moves right and down by the shift, at the same depth
    const room: FrameRoom = { width: 1360, height: 795, shift: [98, 55] };
    for (const id of ['setup', 'bottom', 'load']) {
      const f = at(id, room);
      const c = id === 'load' ? model.site.structureBounds.center : chapterSubject(model.site, id as ActivityId).center;
      const { right, up, back } = cameraBasis(f.theta, f.phi);
      const d = [c[0] - f.target[0], c[1] - f.target[1], c[2] - f.target[2]];
      const dot = (v: number[]) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
      const px = (2 * f.distance * Math.tan((FOV_DEG * Math.PI) / 360)) / room.height;
      expect(dot(right) / px, id).toBeCloseTo(98, 6);
      expect(-dot(up) / px, id).toBeCloseTo(55, 6);
      expect(dot(back), id).toBeCloseTo(0, 9);
      // fitted in the canvas less the room: farther than the centred framing
      expect(f.distance, id).toBeGreaterThan(at(id).distance);
    }
  });

  const samples = (n = 120) => Array.from({ length: n + 1 }, (_, i) => (model.duration * i) / n);

  it('measures every element and frames every view', () => {
    for (const el of model.elements) {
      const b = elementBounds(el, model.site);
      expect(b, el.id).not.toBeNull();
      expect([...b!.min, ...b!.max, b!.radius].every(fin), el.id).toBe(true);
    }
    for (const v of BIM_VIEWS) {
      const f = viewFraming(v, model.site, 1.7);
      expect(f.distance).toBeGreaterThan(0);
      expect([...f.target, f.theta, f.phi, f.distance].every(fin)).toBe(true);
    }
  });

  it('frames every schedule, view and fly-to camera above the ground, inside the orbit limit', () => {
    const g = model.site.groundY;
    const within = (f: { target: number[]; phi: number; distance: number }, what: string) =>
      expect(f.phi, what).toBeLessThanOrEqual(groundMaxPolar(f.target[1], f.distance, g) + 1e-9);
    for (const a of model.activities) {
      for (const k of [0, 0.5, 0.99]) within(followFraming(model, a.start + a.duration * k, 1.7)!, `${a.id} at ${k}`);
    }
    within(followFraming(model, model.duration, 1.7)!, 'end');
    within(viewFraming('iso', model.site, 1.7), 'iso');
    within(viewFraming('site', model.site, 1.7), 'site');
    for (const el of model.elements) {
      const b = focusBoundsAt(model, el, model.duration);
      if (!b) continue;
      const phi = pitClearPhi(b.center, ISO_ANGLE.theta, ISO_ANGLE.phi, model.site);
      within(focusFraming(b, ISO_ANGLE.theta, phi, 1.7, undefined, g + 1), el.id);
    }
  });

  it('flies only to elements in the scene: machines at work, the others while they stand', () => {
    for (const t of samples(60)) {
      for (const el of model.elements) {
        const b = focusBoundsAt(model, el, t);
        const g = el.geometry;
        const there = g.kind === 'machine' ? !!machinePlacement(model, g.machine, t) : el.category === 'site' || elementState(model, el, t).present;
        expect(!!b, `${el.id} at t=${t}`).toBe(there);
      }
    }
  });

  it('drives piles from above the ground into place, one at a time, with the rig over them', () => {
    const piles = pilingPiles(model);
    expect(piles.length).toBeGreaterThan(0);
    const rig: MachineKind = model.activities.some((a) => a.machines.includes('drillRig')) ? 'drillRig' : 'pileRig';
    for (const t of samples(240)) {
      const m = pileMotion(model, t);
      expect(m.size).toBeLessThanOrEqual(1);
      for (const off of m.values()) {
        expect(off.every(fin)).toBe(true);
        expect(off[1]).toBeGreaterThanOrEqual(0);
      }
      const at = machinePlacement(model, rig, t);
      for (const p of piles) {
        const s = elementState(model, p, t);
        if (!(s.built > PILE_SETUP + 0.01 && s.built < 1)) continue;
        expect(at, `rig at t=${t}`).not.toBeNull();
        const tool = rotY([RIG_TOOL_OFFSET[rig as 'pileRig' | 'drillRig'], 0, 0], at!.heading);
        const xz = planXZ(p)!;
        expect(at!.position[0] + tool[0]).toBeCloseTo(xz[0], 6);
        expect(at!.position[2] + tool[2]).toBeCloseTo(xz[1], 6);
      }
    }
    const piling = activityById(model, 'piling')!;
    expect(pileMotion(model, piling.start + piling.duration).size).toBe(0);
  });

  it('places working machines on the ground and only while they work', () => {
    const kinds = new Set<MachineKind>();
    for (const a of model.activities) for (const k of a.machines) kinds.add(k);
    for (const t of samples()) {
      for (const k of kinds) {
        const p = machinePlacement(model, k, t);
        const working = model.activities.some((a) => a.machines.includes(k) && t >= a.start && t < a.start + a.duration);
        expect(!!p, `${k} at t=${t}`).toBe(working);
        if (p) {
          expect([...p.position, p.heading, p.progress].every(fin)).toBe(true);
          expect(p.position[1]).toBeCloseTo(model.site.groundY, 9);
        }
      }
    }
  });

  it('finds the element each activity works on', () => {
    for (const a of model.activities) {
      if (!a.elementIds.length) continue;
      for (const k of [0.01, 0.5, 0.99]) {
        const w = workTarget(model, a, a.start + a.duration * k);
        expect(w, `${a.id} at ${k}`).not.toBeNull();
        expect(a.elementIds).toContain(w!.el.id);
      }
    }
  });

  it('lowers the pit floor monotonically during the excavation', () => {
    const pit = model.byId['excavation'];
    expect(pit).toBeTruthy();
    let prev = Infinity;
    for (const t of samples()) {
      const y = pitAt(model.site, elementState(model, pit, t).built).floorY;
      expect(y).toBeLessThanOrEqual(prev + 1e-12);
      prev = y;
    }
    expect(prev).toBeCloseTo(model.site.pit.floorY, 9);
    const exc = activityById(model, 'excavation')!;
    expect(activityProgress(exc, model.duration)).toBe(1);
  });

  it('colours every strut as the analysis viewer does (engine σ/σ_lim → ratioStatus → strutColor)', () => {
    const struts = model.elements.filter((e) => e.category === 'strut');
    expect(struts.length).toBe(model.result.piles.filter((p) => p.active).length);
    for (const el of struts) {
      const pile = model.result.piles.find((p) => p.id === el.pileId)!;
      const ratio = Number.isFinite(pile.strut.ratio) ? pile.strut.ratio : Infinity;
      expect(elementColor(el, LIGHT_PALETTE), el.id).toBe(strutColor(ratioStatus(ratio), LIGHT_PALETTE));
    }
  });

  it('aims the crane and the pump at the cap, and fences the site with a gate', () => {
    const cap = elementBounds(model.byId['cap'], model.site)!;
    const target: [number, number, number] = [cap.center[0], cap.max[1], cap.center[2]];
    const crane = model.site.stations.crane;
    const aim = craneAim([crane.position[0], crane.position[1] + 3.1, crane.position[2]], target);
    expect(aim.tip[1]).toBeGreaterThan(target[1] + 5);
    expect([...aim.tip, aim.luff, aim.length].every(fin)).toBe(true);
    const pump = model.site.stations.pumpTruck;
    const boom = pumpBoomPose([pump.position[0], pump.position[1] + 2.8, pump.position[2]], [target[0], target[1] + 3.2, target[2]]);
    expect(boom.tip.every(fin)).toBe(true);
    const f = fenceLayout(model.site);
    expect(f.gatePosts).toHaveLength(2);
    expect(f.panels.length).toBeGreaterThan(8);
  });

  it('frames a pile with the piling rig working next to it from outside the rig (never a camera inside the rig)', () => {
    const rigKinds = ['pileRig', 'drillRig'] as const;
    const g = model.site.groundY;
    let checked = 0;
    for (const t of samples(240)) {
      const m = pileMotion(model, t);
      for (const kind of rigKinds) {
        const at = machinePlacement(model, kind, t);
        const rb = at ? elementBounds(model.byId[`machine:${kind}`], model.site, at) : null;
        if (!rb) continue;
        for (const el of model.elements) {
          if (el.category !== 'pile' || !el.pileId || !elementState(model, el, t).present) continue;
          const own = elementBounds(el, model.site)!;
          const off = m.get(el.pileId) ?? [0, 0, 0];
          const apart = Math.max(rb.min[0] - own.max[0] - off[0], own.min[0] + off[0] - rb.max[0], rb.min[2] - own.max[2] - off[2], own.min[2] + off[2] - rb.max[2]);
          if (apart > RIG_CLEAR) continue;
          const b = focusBoundsAt(model, el, t)!;
          for (let i = 0; i < 3; i++) {
            expect(b.min[i], `${el.id} at ${t}`).toBeLessThanOrEqual(rb.min[i] + 1e-9);
            expect(b.max[i], `${el.id} at ${t}`).toBeGreaterThanOrEqual(rb.max[i] - 1e-9);
          }
          // the fly-to camera (any azimuth, steepened over the pit rim, above the ground) stands outside the rig
          for (const theta of [-0.62, 0.8, 2.4, -2.2]) {
            const phi = pitClearPhi(b.center, theta, ISO_ANGLE.phi, model.site);
            const f = focusFraming(b, theta, phi, 1.7, undefined, g + 1);
            const eye = [f.target[0] + f.distance * Math.sin(f.phi) * Math.sin(f.theta), f.target[1] + f.distance * Math.cos(f.phi), f.target[2] + f.distance * Math.sin(f.phi) * Math.cos(f.theta)];
            expect(eye.every((v, i) => v >= rb.min[i] && v <= rb.max[i]), `${el.id} at ${t}, θ ${theta}`).toBe(false);
          }
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('tells the load path with story labels, beat by beat, with the engine values of the tags', () => {
    const cap = model.byId['cap'].geometry;
    const capY: [number, number] | null = cap.kind === 'box' ? [cap.box.center[1] - cap.box.size[1] / 2, cap.box.center[1] + cap.box.size[1] / 2] : null;
    const load = activityById(model, 'load')!;
    const at = (p: number) => load.start + load.duration * p;
    expect(storyLabels(model, load.start - 1e-6, capY)).toEqual([]);
    let seen = 0;
    for (const p of [0.02, 0.1, 0.3, 0.6, 0.8, 1]) {
      const labels = storyLabels(model, at(p), capY);
      const cats = new Set(labels.map((l) => model.byId[l.id].category));
      expect(loadFactor(model, at(p))).toBeCloseTo(p, 9);
      for (const b of STORY_BEATS) expect(cats.has(b.category), `${b.category} at ${p}`).toBe(p >= b.at);
      expect(labels.length).toBeGreaterThanOrEqual(seen);
      seen = labels.length;
      for (const l of labels) {
        expect(l.at.every(fin), l.id).toBe(true);
        if (model.byId[l.id].category === 'strut' && capY) {
          expect(l.at[1]).toBeGreaterThanOrEqual(capY[0] - 1e-9);
          expect(l.at[1]).toBeLessThanOrEqual(capY[1] + 1e-9);
        }
        // the latest beat is the current one
        const beat = STORY_BEATS.findIndex((b) => b.category === model.byId[l.id].category);
        const last = Math.max(...STORY_BEATS.map((b, i) => (p >= b.at ? i : -1)));
        expect(l.current, l.id).toBe(beat === last);
      }
    }
    // every strut, the tie, the node and every force group are told by the end; the node links are not
    const end = new Set(storyLabels(model, model.duration, capY).map((l) => l.id));
    for (const el of model.elements) {
      if (el.category === 'strut' || el.category === 'tie' || el.category === 'force') expect(end.has(el.id), el.id).toBe(true);
      if (el.category === 'node') expect(end.has(el.id), el.id).toBe(el.geometry.kind === 'spheres');
    }
  });
});

describe('the reference 2-pile cap', () => {
  it('tells its struts with the engine values θ = 53.96° and C = 2844 kN', () => {
    const ref = models.find((m) => m.id === 'REF_2PILE');
    expect(ref).toBeTruthy();
    const { model } = ref!;
    const ids = storyLabels(model, model.duration, null).map((l) => l.id);
    for (const id of ['strut:P1', 'strut:P2']) {
      expect(ids).toContain(id);
      // the value is glued to its unit (a no-break space)
      expect(model.byId[id].tag.vi).toMatch(/θ\s=\s53\.96°/u);
      expect(model.byId[id].tag.vi).toMatch(/C\s=\s2844\u00a0kN/u);
    }
  });
});
