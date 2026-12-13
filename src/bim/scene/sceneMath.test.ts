import { Group, Mesh, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { to3D } from '../../components/viewer3d/model';
import { LIGHT_PALETTE } from '../../components/viewer3d/palette';
import { strutColor } from '../../components/viewer3d/scene';
import { elementColor } from './look';
import type { DesignResult } from '../../core/types';
import { DEFAULT_VISIBILITY } from '../types';
import type { Activity, BimElement, BimModel, BimSite, Box3, SectionBox, V3 } from '../types';
import {
  BAR_DROP,
  BEACON_REST,
  EXCAVATOR,
  ISO_ANGLE,
  LOAD_ANGLE,
  STORY_BEATS,
  beaconGlow,
  followActivity,
  followFraming,
  followKey,
  loadFraming,
  plannedStm,
  storyAnchor,
  storyLabels,
  strutTagPoint,
  tagDot,
  tagParts,
  GROUND_CLEARANCE,
  PILE_RISE,
  PILE_SETUP,
  boundsOf,
  clipToSectionBox,
  concreteGhosted,
  cutFaces,
  screenShare,
  craneAim,
  dropOffset,
  elementBounds,
  focusBounds,
  focusBoundsAt,
  groundMaxPolar,
  isDrawingView,
  isElevationView,
  PILE_FOCUS_M,
  pitClearPhi,
  elementVisible,
  excavatorPose,
  excavatorTip,
  fenceLayout,
  fillPitWalls,
  focusFraming,
  frac,
  headingTo,
  insideSectionBox,
  loadFactor,
  localToWorld,
  machinePlacement,
  pickElement,
  pileDriveOffset,
  pileMotion,
  pitAt,
  pitTopRect,
  pressCycle,
  propagateGroupOrder,
  pumpBoomPose,
  quatFromY,
  rectShapePoints,
  roadDashes,
  rotY,
  sectionBox3,
  sectionPlanes,
  statusColor3,
  statusOf,
  stepIdlePhase,
  strutColor3,
  subscriptRuns,
  strutStatus,
  toStructuralMm,
  tubeBetween,
  viewFraming,
  workCursor,
  workTarget,
  wrapAngle,
} from './sceneMath';

// ─────────────────────────────────────────────────────────────────────────────
// Fixture: a 2-pile cap (2.6 × 0.7 × 1.3 m) on a small site
// ─────────────────────────────────────────────────────────────────────────────

const H = 1.3;
const box = (center: V3, size: V3): Box3 => ({ center, size });

const site: BimSite = {
  groundY: H + 0.5,
  pit: { x0: -2.2, x1: 2.2, z0: -1.2, z1: 1.2, floorY: -0.1, slope: 0.5 },
  fence: { x0: -20, x1: 20, z0: -15, z1: 15 },
  gate: { x: 5, width: 6 },
  road: { x0: -40, x1: 40, z0: 17, z1: 24 },
  office: box([-14, H + 0.5 + 1.3, -10], [6, 2.6, 2.4]),
  trees: [{ at: [-25, H + 0.5, -10], scale: 1 }],
  stations: {
    excavator: { position: [6, H + 0.5, 0], heading: Math.PI },
    dumpTruck: { position: [7, H + 0.5, 6], heading: Math.PI / 2 },
    pileRig: { position: [-10, H + 0.5, 8], heading: 0 },
    drillRig: { position: [-10, H + 0.5, 8], heading: 0 },
    crane: { position: [0, H + 0.5, 9], heading: -Math.PI / 2 },
    mixerTruck: { position: [9, H + 0.5, -7], heading: Math.PI },
    pumpTruck: { position: [9, H + 0.5, -3], heading: Math.PI },
  },
  pileLengthMm: 8000,
  cutOffMm: 500,
  leanMm: 100,
  structureBounds: boundsOf([-1.3, -1.5, -0.35], [1.3, 1.72, 0.35]),
  siteBounds: boundsOf([-20, -0.1, -15], [20, 12, 24]),
};

const el = (id: string, category: BimElement['category'], geometry: BimElement['geometry'], activityId: BimElement['activityId'], window: [number, number], extra: Partial<BimElement> = {}): BimElement => ({
  id,
  category,
  mark: id,
  name: { vi: id, en: id },
  tag: { vi: id, en: id },
  activityId,
  window,
  geometry,
  props: [],
  ...extra,
});

const elements: BimElement[] = [
  el('site', 'site', { kind: 'site' }, null, [0, 1]),
  el('pile:P1', 'pile', { kind: 'box', box: box([-0.95, -4, 0], [0.4, 8, 0.4]) }, 'piling', [0, 0.5], { pileId: 'P1' }),
  el('pileHead:P1', 'pileHead', { kind: 'box', box: box([-0.95, 0.25, 0], [0.4, 0.5, 0.4]) }, 'piling', [0, 0.5], {
    pileId: 'P1',
    removedBy: { activityId: 'pileHead', window: [0, 0.5] },
  }),
  el('pile:P2', 'pile', { kind: 'box', box: box([0.95, -4, 0], [0.4, 8, 0.4]) }, 'piling', [0.5, 1], { pileId: 'P2' }),
  el('excavation', 'excavation', { kind: 'pit' }, 'excavation', [0, 1]),
  el(
    'bottomX:R1',
    'bottomX',
    {
      kind: 'bars',
      phi: 25,
      radius: 0.0125,
      bars: [
        { center: [0, 0.088, 0.2], length: 2.5, axis: 'x' },
        { center: [0, 0.088, -0.2], length: 2.5, axis: 'x' },
      ],
    },
    'bottom',
    [0, 1],
  ),
  el('cap', 'cap', { kind: 'box', box: box([0, H / 2, 0], [2.6, H, 0.7]) }, 'pour', [0, 1]),
  el('strut:P1', 'strut', { kind: 'strut', top: [-0.2, 1.21, 0], bottom: [-0.95, 0.076, 0], mid: [-0.575, 0.643, 0], length: 1.36, quaternion: [0, 0, 0, 1], profile: { w0: 0.3, w1: 0.25, wm: 0.5, b0: 0.4, b1: 0.4, bm: 0.6 } }, 'load', [0, 1], {
    ratio: 0.9,
  }),
  el('machine:pileRig', 'machine', { kind: 'machine', machine: 'pileRig' }, null, [0, 1]),
];

const act = (id: Activity['id'], start: number, duration: number, machines: Activity['machines'], elementIds: string[]): Activity => ({
  id,
  wbs: '1',
  name: { vi: id, en: id },
  start,
  duration,
  machines,
  quantity: null,
  cost: 0,
  basis: { vi: '', en: '' },
  elementIds,
});

const activities: Activity[] = [
  act('setup', 0, 1, [], []),
  act('piling', 1, 2, ['pileRig'], ['pile:P1', 'pileHead:P1', 'pile:P2']),
  act('excavation', 3, 2, ['excavator', 'dumpTruck'], ['excavation']),
  act('pileHead', 5, 1, [], ['pileHead:P1']),
  act('bottom', 6, 1, ['crane'], ['bottomX:R1']),
  act('pour', 7, 1, ['mixerTruck', 'pumpTruck'], ['cap']),
  act('load', 8, 1, [], ['strut:P1']),
];

const model: BimModel = {
  result: {} as DesignResult,
  elements,
  byId: Object.fromEntries(elements.map((e) => [e.id, e])),
  activities,
  duration: 9,
  site,
  totals: { concreteM3: 0, steelKg: 0, cost: 0, elements: 0 },
  assumptions: [],
};

const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

// ─────────────────────────────────────────────────────────────────────────────

describe('easing of the 4D motion', () => {
  it('drops bar rows from BAR_DROP into place, monotonically', () => {
    expect(dropOffset(0)).toBeCloseTo(BAR_DROP, 9);
    expect(dropOffset(1)).toBe(0);
    let prev = Infinity;
    for (let i = 0; i <= 20; i++) {
      const v = dropOffset(i / 20);
      expect(v).toBeLessThanOrEqual(prev + 1e-12);
      prev = v;
    }
    expect(dropOffset(-1)).toBeCloseTo(BAR_DROP, 9);
    expect(dropOffset(2)).toBe(0);
  });

  it('presses a pile in strokes: never moves up, still while the jack rides back', () => {
    let prev = -1;
    for (let i = 0; i <= 500; i++) {
      const c = pressCycle(i / 500, 5, 0.8);
      expect(c.pile).toBeGreaterThanOrEqual(prev - 1e-12);
      expect(c.jack).toBeGreaterThanOrEqual(0);
      expect(c.jack).toBeLessThanOrEqual(1);
      prev = c.pile;
    }
    expect(pressCycle(0).pile).toBe(0);
    expect(pressCycle(0).jack).toBe(1);
    expect(pressCycle(1).pile).toBe(1);
    // Return phase of the first stroke (f in [0.8, 1) of 1/5): the pile holds at 1/5.
    expect(pressCycle(0.18, 5, 0.8).pile).toBeCloseTo(0.2, 9);
    expect(pressCycle(0.19, 5, 0.8).pile).toBeCloseTo(0.2, 9);
  });

  it('drives a pile from `rise` above its seat to 0, holding it during the set-up', () => {
    expect(pileDriveOffset(0, 3)).toBe(3);
    expect(pileDriveOffset(PILE_SETUP * 0.9, 3)).toBe(3);
    expect(pileDriveOffset(1, 3)).toBe(0);
    expect(pileDriveOffset(0.6, 3)).toBeGreaterThan(0);
    expect(pileDriveOffset(0.6, 3)).toBeLessThan(3);
    expect(pileDriveOffset(0.5, -1)).toBe(0);
  });

  it('settles the idle phase on a whole cycle once playback stops', () => {
    let o = 0;
    for (let i = 0; i < 10; i++) o = stepIdlePhase(o, 1 / 60, true, 0.5);
    expect(o).toBeCloseTo(10 * 0.5 / 60, 9);
    o = 2.3;
    for (let i = 0; i < 200; i++) o = stepIdlePhase(o, 1 / 60, false, 0.5);
    expect(o).toBe(2);
    expect(stepIdlePhase(1.4, NaN, true, 1)).toBe(1.4);
  });

  it('wraps angles and fractions', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI, 9);
    expect(wrapAngle(-Math.PI / 2)).toBeCloseTo(-Math.PI / 2, 9);
    expect(frac(-0.25)).toBeCloseTo(0.75, 9);
    expect(frac(2.5)).toBeCloseTo(0.5, 9);
  });
});

describe('work cursor over element windows', () => {
  it('stays on the element whose window holds p and moves at the start of a touching window', () => {
    const w: [number, number][] = [
      [0, 0.5],
      [0.5, 1],
    ];
    expect(workCursor(w, 0.25)).toEqual({ index: 0, prev: -1, travel: 1, phase: 'work' });
    const c = workCursor(w, 0.55)!;
    expect(c.index).toBe(1);
    expect(c.prev).toBe(0);
    expect(c.travel).toBeCloseTo(0.05 / (PILE_SETUP * 0.5), 9);
    expect(workCursor(w, 1)!.travel).toBe(1);
  });

  it('moves through gaps, waits before the first window and stays on the last one', () => {
    const gap: [number, number][] = [
      [0.6, 1],
      [0, 0.4],
    ];
    expect(workCursor(gap, 0.5)).toEqual({ index: 0, prev: 1, travel: 0.5, phase: 'gap' });
    expect(workCursor([[0.2, 0.5]], 0.1)).toEqual({ index: 0, prev: -1, travel: 0.5, phase: 'before' });
    expect(workCursor([[0, 0.4]], 0.9)).toEqual({ index: 0, prev: -1, travel: 1, phase: 'after' });
    expect(workCursor([], 0.5)).toBeNull();
  });
});

describe('pile driving and machine placement', () => {
  it('lifts the pile being driven and its cut-off head by the same offset', () => {
    // t = 1.4: piling progress 0.2 → P1 built 0.4.
    const m = pileMotion(model, 1.4);
    const off = m.get('P1')!;
    expect(off).toBeDefined();
    const rise = site.groundY + PILE_RISE - 0.5; // pile head top at 0.5 m
    expect(off[1]).toBeCloseTo(pileDriveOffset(0.4, rise), 9);
    expect(off[0]).toBe(0);
    expect(m.has('P2')).toBe(false);
    // Start of P2's window: the pile rides in from P1 with the rig.
    const m2 = pileMotion(model, 2.0 + 1e-6);
    expect(m2.get('P2')![0]).toBeCloseTo(-0.95 - 0.95, 3);
    expect(pileMotion(model, 4).size).toBe(0);
  });

  it('puts the pile rig over the pile being installed and hides machines that do not work', () => {
    const a = machinePlacement(model, 'pileRig', 1.4)!;
    expect(a.position[0]).toBeCloseTo(-0.95, 9);
    expect(a.position[2]).toBeCloseTo(0, 9);
    expect(a.position[1]).toBe(site.groundY);
    const b = machinePlacement(model, 'pileRig', 2.8)!;
    expect(b.position[0]).toBeCloseTo(0.95, 9);
    expect(machinePlacement(model, 'pileRig', 3.5)).toBeNull();
    const ex = machinePlacement(model, 'excavator', 4)!;
    expect(ex.position).toEqual(site.stations.excavator.position);
    expect(ex.progress).toBeCloseTo(0.5, 9);
    expect(machinePlacement(model, 'crane', 0.5)).toBeNull();
  });

  it('finds the element an activity works on', () => {
    const w = workTarget(model, activities[4], 6.5)!;
    expect(w.el.id).toBe('bottomX:R1');
    expect(w.progress).toBeCloseTo(0.5, 9);
    const strip = workTarget(model, activities[3], 5.1)!;
    expect(strip.el.id).toBe('pileHead:P1');
    expect(strip.progress).toBeCloseTo(0.2, 9);
  });

  it('reads the load factor from the load activity', () => {
    expect(loadFactor(model, 7)).toBe(0);
    expect(loadFactor(model, 8.25)).toBeCloseTo(0.25, 9);
    expect(loadFactor(model, 20)).toBe(1);
  });
});

describe('headings and machine kinematics', () => {
  it('agrees with Object3D.rotation.y (heading 0 faces +X, π/2 faces −Z)', () => {
    const f = rotY([1, 0, 0], Math.PI / 2);
    expect(f[0]).toBeCloseTo(0, 9);
    expect(f[2]).toBeCloseTo(-1, 9);
    for (const h of [-2.5, -1, 0, 0.7, 2, 3]) {
      expect(headingTo([0, 0, 0], rotY([1, 0, 0], h))).toBeCloseTo(h, 9);
    }
    expect(localToWorld([10, 0, 5], 0, [1, 2, 3])).toEqual([11, 2, 8]);
  });

  it('digs below the ground and lifts the bucket above a truck bed, continuously', () => {
    const dig = excavatorPose(0, 1.2);
    expect(dig.swing).toBe(0);
    expect(excavatorTip(dig)[1]).toBeLessThan(-1);
    const dump = excavatorPose(0.6, 1.2);
    expect(dump.swing).toBeCloseTo(1.2, 9);
    expect(excavatorTip(dump)[1]).toBeGreaterThan(2.8);
    expect(excavatorTip(dump)[0]).toBeGreaterThan(EXCAVATOR.pivot[0] + 4);
    const a = excavatorPose(0.9999, 1.2);
    const b = excavatorPose(1, 1.2);
    for (const k of ['swing', 'boom', 'stick', 'bucket'] as const) expect(Math.abs(a[k] - b[k])).toBeLessThan(1e-3);
    // Phase boundaries are continuous.
    for (const f of [0.35, 0.55, 0.68]) {
      const p = excavatorPose(f - 1e-7, 0.8);
      const q = excavatorPose(f + 1e-7, 0.8);
      for (const k of ['swing', 'boom', 'stick', 'bucket'] as const) expect(Math.abs(p[k] - q[k])).toBeLessThan(1e-4);
    }
  });

  it('aims a crane boom over its target at a working elevation', () => {
    const pivot: V3 = [0, 3, 9];
    const target: V3 = [0.5, 0.2, 0];
    const aim = craneAim(pivot, target);
    expect(aim.tip[0]).toBeCloseTo(target[0], 6);
    expect(aim.tip[2]).toBeCloseTo(target[2], 6);
    expect(aim.tip[1]).toBeGreaterThan(target[1] + 8);
    expect(aim.luff).toBeCloseTo(0.95, 6);
    // Close to the crane: the minimum boom stands steeper (and is clamped); far away: the longest boom lies flatter.
    const close = craneAim(pivot, [1, 0, 8.5]);
    expect(close.length).toBe(9);
    expect(close.luff).toBeLessThanOrEqual(1.35);
    const far = craneAim(pivot, [0, 0, -60]);
    expect(far.length).toBe(32);
    expect(far.luff).toBe(0.25);
  });

  it('solves the pump boom so that its tip reaches the target when it can', () => {
    const pivot: V3 = [9, 4, -3];
    const target: V3 = [0, 3.5, 0];
    const pose = pumpBoomPose(pivot, target);
    expect(pose.reached).toBe(true);
    expect(near(pose.tip[0], target[0], 1e-6)).toBe(true);
    expect(near(pose.tip[1], target[1], 1e-6)).toBe(true);
    expect(near(pose.tip[2], target[2], 1e-6)).toBe(true);
    const far = pumpBoomPose(pivot, [-60, 0, 0]);
    expect(far.reached).toBe(false);
    expect(far.tip.every(Number.isFinite)).toBe(true);
  });
});

describe('pit and site layout', () => {
  it('lowers the pit floor from the ground to floorY, keeping the slope', () => {
    const top = pitTopRect(site);
    const D = site.groundY - site.pit.floorY;
    expect(top.x0).toBeCloseTo(site.pit.x0 - 0.5 * D, 9);
    const flat = pitAt(site, 0);
    expect(flat.floorY).toBe(site.groundY);
    expect(flat.floor).toEqual(top);
    const done = pitAt(site, 1);
    expect(done.floorY).toBeCloseTo(site.pit.floorY, 9);
    expect(done.floor.x0).toBeCloseTo(site.pit.x0, 9);
    expect(done.floor.z1).toBeCloseTo(site.pit.z1, 9);
    expect(pitAt(site, 0.5).depth).toBeCloseTo(D / 2, 9);
  });

  it('winds the pit walls to face the inside of the pit', () => {
    const p = pitAt(site, 1);
    const out = fillPitWalls(new Float32Array(72), p.top, p.topY, p.floor, p.floorY);
    const cx = (p.top.x0 + p.top.x1) / 2;
    const cz = (p.top.z0 + p.top.z1) / 2;
    for (let t = 0; t < 8; t++) {
      const v = (i: number): V3 => [out[(t * 3 + i) * 3], out[(t * 3 + i) * 3 + 1], out[(t * 3 + i) * 3 + 2]];
      const [a, b, c] = [v(0), v(1), v(2)];
      const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const w: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const centroid: V3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
      const toCentre: V3 = [cx - centroid[0], 0, cz - centroid[2]];
      expect(n[0] * toCentre[0] + n[2] * toCentre[2]).toBeGreaterThan(0);
      expect(n[1]).toBeGreaterThan(0); // sloped walls look up
    }
    for (let i = 0; i < 24; i++) {
      const y = out[i * 3 + 1];
      expect(near(y, p.topY, 1e-5) || near(y, p.floorY, 1e-5)).toBe(true);
    }
  });

  it('maps rectangles to shape coordinates of a ground mesh rotated −π/2 about X', () => {
    expect(rectShapePoints({ x0: 1, x1: 2, z0: 3, z1: 4 })).toEqual([
      [1, -3],
      [2, -3],
      [2, -4],
      [1, -4],
    ]);
  });

  it('leaves the gate open on the road side of the fence', () => {
    const f = fenceLayout(site, 2.5);
    expect(f.gateZ).toBe(site.fence.z1);
    const g0 = site.gate.x - site.gate.width / 2;
    const g1 = site.gate.x + site.gate.width / 2;
    expect(f.gatePosts).toHaveLength(2);
    for (const [x, z] of f.posts) if (z === f.gateZ) expect(x <= g0 - 0.3 || x >= g1 + 0.3).toBe(true);
    for (const p of f.panels) if (p.z === f.gateZ && p.along === 'x') expect(p.x - p.length / 2 >= g1 - 1e-9 || p.x + p.length / 2 <= g0 + 1e-9).toBe(true);
    const perimeter = 2 * (site.fence.x1 - site.fence.x0) + 2 * (site.fence.z1 - site.fence.z0);
    const total = f.panels.reduce((s, p) => s + p.length, 0);
    expect(total).toBeCloseTo(perimeter - site.gate.width, 6);
    // No duplicate posts at the corners.
    const keys = new Set(f.posts.map(([x, z]) => `${x.toFixed(3)},${z.toFixed(3)}`));
    expect(keys.size).toBe(f.posts.length);
  });

  it('spaces road dashes along the long side of the road', () => {
    const d = roadDashes(site.road, 3, 3);
    expect(d.length).toBe(Math.floor(80 / 6));
    for (const s of d) {
      expect(s.along).toBe('x');
      expect(s.z).toBeCloseTo(20.5, 9);
      expect(s.x - s.length / 2).toBeGreaterThanOrEqual(site.road.x0);
      expect(s.x + s.length / 2).toBeLessThanOrEqual(site.road.x1);
    }
  });
});

describe('coordinates and section box', () => {
  it('inverts to3D', () => {
    for (const [x, y, z] of [
      [0, 0, 0],
      [-950, 350, 1300],
      [1234.5, -678.9, -1500],
    ]) {
      const p = toStructuralMm(to3D(x, y, z));
      expect(p.x).toBeCloseTo(x, 6);
      expect(p.y).toBeCloseTo(y, 6);
      expect(p.z).toBeCloseTo(z, 6);
    }
    expect(Object.is(toStructuralMm([0, 0, 0]).y, -0)).toBe(false);
  });

  it('builds six inward planes from a section box in structural mm', () => {
    const sb: SectionBox = { enabled: true, x: [-1500, 1500], y: [-400, 200], z: [-1500, 2000] };
    const b = sectionBox3(sb);
    expect(b.center[0]).toBeCloseTo(0, 9);
    expect(b.center[1]).toBeCloseTo(0.25, 9);
    expect(b.center[2]).toBeCloseTo(0.1, 9); // y ∈ [−400, 200] → Z ∈ [−0.2, 0.4]
    expect(b.size).toEqual([3, 3.5, expect.closeTo(0.6, 9)]);
    expect(sectionPlanes(sb)).toHaveLength(6);
    expect(insideSectionBox(to3D(0, 0, 0), sb)).toBe(true);
    expect(insideSectionBox(to3D(1400, 150, 1900), sb)).toBe(true);
    expect(insideSectionBox(to3D(1600, 0, 0), sb)).toBe(false);
    expect(insideSectionBox(to3D(0, 300, 0), sb)).toBe(false);
    expect(insideSectionBox(to3D(0, -500, 0), sb)).toBe(false);
    expect(insideSectionBox(to3D(0, 0, 2100), sb)).toBe(false);
  });

  it('draws only the cut planes that pass through the cap, over the cap plus 300 mm', () => {
    // cap 2600 × 700 × 1300 mm: x ∈ [−1.3, 1.3], y ∈ [0, 1.3], z ∈ [−0.35, 0.35] m
    const cap = { min: [-1.3, 0, -0.35] as V3, max: [1.3, 1.3, 0.35] as V3 };
    // A–A at the cap middle: the box keeps structural y ≥ 0 (three Z ≤ 0); its far limits cut nothing
    const a: SectionBox = { enabled: true, x: [-5000, 5000], y: [0, 4000], z: [-3000, 3000] };
    const fa = cutFaces(a, cap);
    expect(fa).toHaveLength(1);
    expect(fa[0].axis).toBe(2);
    expect(fa[0].center[2]).toBeCloseTo(0, 9);
    expect(fa[0].size[0]).toBeCloseTo(2.6 + 0.6, 9);
    expect(fa[0].size[1]).toBeCloseTo(1.3 + 0.6, 9);
    expect(fa[0].size[2]).toBe(0);
    // B–B at a pile axis (x = −950 mm): a face across the cap's width, X normal
    const b: SectionBox = { enabled: true, x: [-950, 5000], y: [-4000, 4000], z: [-3000, 3000] };
    const fb = cutFaces(b, cap);
    expect(fb.map((f) => f.axis)).toEqual([0]);
    expect(fb[0].center[0]).toBeCloseTo(-0.95, 9);
    expect(fb[0].size[2]).toBeCloseTo(0.7 + 0.6, 9);
    // within the box: a face never runs past the box's own limits
    const c: SectionBox = { enabled: true, x: [-950, 1000], y: [-4000, 4000], z: [-3000, 3000] };
    expect(cutFaces(c, cap).map((f) => f.size[2])).toEqual([expect.closeTo(1.3, 9), expect.closeTo(1.3, 9)]);
    expect(cutFaces({ ...a, enabled: false }, cap)).toEqual([]);
    expect(cutFaces({ enabled: true, x: [-5000, 5000], y: [-4000, 4000], z: [-3000, 3000] }, cap)).toEqual([]);
  });

  it('measures the share of the picture’s shorter side a box spans on screen', () => {
    // a 1 m cube seen head-on from 10 m along +z: its near face, 9.5 m away, spans 1 / (9.5 · 2 tan 15°) of the height
    const cube = boundsOf([-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]);
    const f = { target: [0, 0, 0] as V3, theta: 0, phi: Math.PI / 2, distance: 10 };
    const t15 = Math.tan((15 * Math.PI) / 180);
    expect(screenShare(cube, f, 2)).toBeCloseTo(1 / (9.5 * 2 * t15), 9);
    // a portrait canvas measures across its width, the shorter side
    expect(screenShare(cube, f, 0.5)).toBeCloseTo(1 / (9.5 * 2 * t15 * 0.5), 9);
    // twice as far (from the near face), half the share
    expect(screenShare(cube, { ...f, distance: 19.5 }, 2)).toBeCloseTo(screenShare(cube, f, 2) / 2, 9);
    // a box reaching behind the eye spans it all
    expect(screenShare(cube, { ...f, distance: 0.2 }, 2)).toBe(1);
  });
});

describe('status, visibility, picking', () => {
  it('takes the status from the engine element', () => {
    expect(statusOf({ status: 'fail', ratio: 0.2 })).toBe('fail');
    expect(statusOf({ ratio: 0.5 })).toBe('ok');
    expect(statusOf({ ratio: 0.9 })).toBe('warn');
    expect(statusOf({ ratio: 1.2 })).toBe('fail');
    expect(statusOf({})).toBe('ok');
    expect(statusColor3('warn', LIGHT_PALETTE)).toBe(LIGHT_PALETTE.warn);
    expect(statusColor3('fail', LIGHT_PALETTE)).toBe(LIGHT_PALETTE.bad);
  });

  it('colours struts by the engine utilisation ratio, blue when ok (as the analysis viewer)', () => {
    // A lightly used strut whose OTHER checks (θ, nodes) fail stays blue: the colour reads σ/σ_lim only.
    expect(strutStatus({ status: 'fail', ratio: 0.5 })).toBe('ok');
    expect(strutStatus({ status: 'ok', ratio: 0.9 })).toBe('warn');
    expect(strutStatus({ ratio: 1.2 })).toBe('fail');
    expect(strutStatus({ ratio: Number.NaN })).toBe('fail');
    expect(strutStatus({ status: 'warn' })).toBe('warn');
    expect(strutStatus({})).toBe('ok');
    for (const s of ['ok', 'warn', 'fail'] as const) expect(strutColor3(s, LIGHT_PALETTE)).toBe(strutColor(s, LIGHT_PALETTE));
    expect(strutColor3('ok', LIGHT_PALETTE)).toBe(LIGHT_PALETTE.strut);
    expect(elementColor({ category: 'strut', status: 'fail', ratio: 0.4 }, LIGHT_PALETTE)).toBe(LIGHT_PALETTE.strut);
    expect(elementColor({ category: 'strut', status: 'ok', ratio: 1.05 }, LIGHT_PALETTE)).toBe(LIGHT_PALETTE.bad);
    expect(elementColor({ category: 'burstY' }, LIGHT_PALETTE)).toBe(LIGHT_PALETTE.burstB);
  });

  it('keeps an element group X-ray order on the groups nested inside it', () => {
    const root = new Group();
    root.renderOrder = 3;
    const inner = new Group();
    const deep = new Group();
    const mesh = new Mesh();
    inner.add(deep);
    deep.add(mesh);
    root.add(inner);
    propagateGroupOrder(root, root.renderOrder);
    expect(inner.renderOrder).toBe(3);
    expect(deep.renderOrder).toBe(3);
    expect(mesh.renderOrder).toBe(0); // meshes keep their own order (the second sort key)
    propagateGroupOrder(root, 0);
    expect(deep.renderOrder).toBe(0);
  });

  it('applies category visibility, hide and isolate', () => {
    const pile = model.byId['pile:P1'];
    const vis = { ...DEFAULT_VISIBILITY };
    expect(elementVisible(pile, vis, new Set(), null)).toBe(true);
    expect(elementVisible(pile, { ...vis, pile: false }, new Set(), null)).toBe(false);
    expect(elementVisible(pile, vis, new Set(['pile:P1']), null)).toBe(false);
    expect(elementVisible(pile, vis, new Set(), new Set(['cap']))).toBe(false);
    expect(elementVisible(pile, vis, new Set(), new Set(['pile:P1']))).toBe(true);
  });

  it('picks through see-through surfaces but not through the opaque ground', () => {
    const ground = { id: 'site', selectable: false, seeThrough: false };
    const glassGround = { id: 'site', selectable: false, seeThrough: true };
    const cap = { id: 'cap', selectable: true, seeThrough: true };
    const strut = { id: 'strut:P1', selectable: true, seeThrough: false };
    const pile = { id: 'pile:P1', selectable: true, seeThrough: false };
    expect(pickElement([strut, cap])).toBe('strut:P1');
    expect(pickElement([cap, strut])).toBe('strut:P1');
    expect(pickElement([cap, ground, strut])).toBe('cap');
    expect(pickElement([ground, pile])).toBeNull();
    expect(pickElement([glassGround, pile])).toBe('pile:P1');
    expect(pickElement([{ id: null, selectable: false, seeThrough: false }, pile])).toBeNull();
    expect(pickElement([])).toBeNull();
  });
});

describe('bounds and framing', () => {
  it('measures element geometries', () => {
    const b = elementBounds(model.byId['cap'], site)!;
    expect(b.min).toEqual([-1.3, 0, -0.35]);
    expect(b.max[1]).toBeCloseTo(H, 9);
    const bars = elementBounds(model.byId['bottomX:R1'], site)!;
    expect(bars.min[0]).toBeCloseTo(-1.25 - 0.0125, 9);
    expect(bars.max[2]).toBeCloseTo(0.2125, 9);
    const strut = elementBounds(model.byId['strut:P1'], site)!;
    expect(strut.min[0]).toBeLessThan(-0.95);
    const pit = elementBounds(model.byId['excavation'], site)!;
    expect(pit.min[1]).toBe(site.pit.floorY);
    expect(pit.max[1]).toBe(site.groundY);
    const rig = elementBounds(model.byId['machine:pileRig'], site, { position: [1, 1.8, 2], heading: 0 })!;
    expect(rig.center[0]).toBeCloseTo(1, 9);
    expect(rig.min[1]).toBe(1.8);
    expect(elementBounds(model.byId['site'], site)).toBe(site.siteBounds);
  });

  it('frames the structure for iso/top/front/side and the site for site', () => {
    const front = viewFraming('front', site, 1.6);
    expect(front.theta).toBe(0);
    expect(front.phi).toBeCloseTo(Math.PI / 2, 9);
    expect(front.target).toEqual(site.structureBounds.center);
    const side = viewFraming('side', site, 1.6);
    expect(side.theta).toBeCloseTo(Math.PI / 2, 9);
    const iso = viewFraming('iso', site, 1.6);
    const whole = viewFraming('site', site, 1.6);
    expect(whole.target).toEqual(site.siteBounds.center);
    expect(whole.distance).toBeGreaterThan(iso.distance * 3);
    for (const f of [front, side, iso, whole, viewFraming('top', site, 1.6)]) expect(f.distance).toBeGreaterThan(0);
    // the iso camera looks down into the pit from above the natural ground (not from inside the pit walls)
    expect(iso.target[1] + iso.distance * Math.cos(iso.phi)).toBeGreaterThan(site.groundY + 1);
    const focus = focusFraming(elementBounds(model.byId['bottomX:R1'], site)!, iso.theta, iso.phi, 1.6);
    expect(focus.distance).toBeGreaterThanOrEqual(2.5);
  });
});

describe('tube frames', () => {
  it('matches Quaternion.setFromUnitVectors((0, 1, 0), d)', () => {
    const dirs: V3[] = [
      [1, 0, 0],
      [0, 0, 1],
      [0.3, -0.8, 0.52],
      [-2, 1, 0.5],
      [0, 1, 0],
      [0, -1, 0],
      [1e-9, -1, 0],
    ];
    for (const d of dirs) {
      const q = quatFromY(d);
      const v = new Vector3(0, 1, 0).applyQuaternion(new Quaternion(q[0], q[1], q[2], q[3]));
      const n = new Vector3(...d).normalize();
      expect(v.x).toBeCloseTo(n.x, 6);
      expect(v.y).toBeCloseTo(n.y, 6);
      expect(v.z).toBeCloseTo(n.z, 6);
      expect(Math.hypot(...q)).toBeCloseTo(1, 9);
    }
    expect(quatFromY([0, 0, 0])).toEqual([0, 0, 0, 1]);
  });

  it('spans a tube between two points', () => {
    const t = tubeBetween([0, 0, 0], [0, 3, 4]);
    expect(t.length).toBeCloseTo(5, 9);
    expect(t.mid).toEqual([0, 1.5, 2]);
  });
});

describe('fly-to bounds', () => {
  it('frames only the head of a pile, the other elements whole', () => {
    const pile = model.byId['pile:P1'];
    const whole = elementBounds(pile, site)!;
    const head = focusBounds(pile, site)!;
    expect(head.max[1]).toBeCloseTo(Math.min(whole.max[1], site.groundY), 9);
    expect(head.max[1] - head.min[1]).toBeLessThanOrEqual(PILE_FOCUS_M + 1e-9);
    expect(head.min[1]).toBeGreaterThan(whole.min[1]);
    expect([head.min[0], head.max[0], head.min[2], head.max[2]]).toEqual([whole.min[0], whole.max[0], whole.min[2], whole.max[2]]);
    const cap = model.byId['cap'];
    expect(focusBounds(cap, site)).toEqual(elementBounds(cap, site));
    // a camera looking down at the pile head stays above the natural ground
    const f = focusFraming(head, -0.62, 0.95, 1.6, undefined, site.groundY + 1);
    expect(f.target[1] + f.distance * Math.cos(f.phi)).toBeGreaterThanOrEqual(site.groundY + 1 - 1e-9);
    expect(focusFraming(head, -0.62, 0.95, 1.6).distance).toBeLessThan(f.distance);
    // in the pit the view steepens until its line of sight clears the pit edge; above the ground it is kept
    const phi = pitClearPhi(head.center, -0.62, 0.95, site);
    expect(phi).toBeLessThan(0.95);
    expect(phi).toBeGreaterThan(0);
    const depth = site.groundY - head.center[1];
    const reach = depth * Math.tan(phi);
    const top = pitTopRect(site);
    const at = [head.center[0] + Math.sin(-0.62) * reach, head.center[2] + Math.cos(-0.62) * reach];
    expect(at[0] >= top.x0 && at[0] <= top.x1 && at[1] >= top.z0 && at[1] <= top.z1).toBe(true);
    expect(pitClearPhi([head.center[0], site.groundY + 2, head.center[2]], -0.62, 0.95, site)).toBe(0.95);
    expect(pitClearPhi([top.x1 + 5, head.center[1], 0], -0.62, 0.95, site)).toBe(0.95);
  });
});

describe('what the viewport shows of a selection', () => {
  it('flies only to what is in the scene at t', () => {
    const rig = model.byId['machine:pileRig'];
    // the rig is drawn only while it works (piling, days 1 … 3): no flight to its empty parking station
    expect(focusBoundsAt(model, rig, 0.5)).toBeNull();
    expect(focusBoundsAt(model, rig, 3.5)).toBeNull();
    const at = machinePlacement(model, 'pileRig', 1.5)!;
    const b = focusBoundsAt(model, rig, 1.5)!;
    expect(b.center[0]).toBeCloseTo(at.position[0], 9);
    expect(b.center[2]).toBeCloseTo(at.position[2], 9);
    // not built yet, standing, removed
    expect(focusBoundsAt(model, model.byId['cap'], 2)).toBeNull();
    expect(focusBoundsAt(model, model.byId['cap'], 8.5)).toEqual(focusBounds(model.byId['cap'], site));
    expect(focusBoundsAt(model, model.byId['pileHead:P1'], 2.5)).not.toBeNull();
    expect(focusBoundsAt(model, model.byId['pileHead:P1'], 6)).toBeNull();
    // a pile keeps the head framing of focusBounds
    expect(focusBoundsAt(model, model.byId['pile:P1'], 4)).toEqual(focusBounds(model.byId['pile:P1'], site));
    expect(focusBoundsAt(model, model.byId['site'], 0)).toBe(site.siteBounds);
  });

  it('ghosts the concrete while the load runs, or while an embedded element is selected inside it', () => {
    expect(concreteGhosted(model, 8.5, null)).toBe(true);
    expect(concreteGhosted(model, 7.9, null)).toBe(false);
    // bars and piles inside the poured cap
    expect(concreteGhosted(model, 7.9, model.byId['bottomX:R1'])).toBe(true);
    expect(concreteGhosted(model, 7.9, model.byId['pile:P1'])).toBe(true);
    // no concrete around them yet (before the pour; this fixture has no lean concrete)
    expect(concreteGhosted(model, 6.9, model.byId['bottomX:R1'])).toBe(false);
    // a strut selected before the load is drawn as a planned ghost inside the cap (BIM-08), so the cap is ghosted for
    // it too (this used to be false: the strut was not drawn before the load)
    expect(concreteGhosted(model, 7.9, model.byId['strut:P1'])).toBe(true);
    // the selection is not inside the concrete (the cap itself)
    expect(concreteGhosted(model, 7.9, model.byId['cap'])).toBe(false);
    expect(concreteGhosted(model, 7.9, undefined)).toBe(false);
  });

  it('hides the tag of an element the section box clips away, and keeps the part left of a clipped one', () => {
    // x −1 … 1 m, y (three −Z) −0.5 … 0.5 m, z (three Y) 0 … 0.6 m
    const box: SectionBox = { enabled: true, x: [-1000, 1000], y: [-500, 500], z: [0, 600] };
    const column = boundsOf([-0.25, 1.3, -0.25], [0.25, 2, 0.25]);
    expect(clipToSectionBox(column, box)).toBeNull();
    expect(clipToSectionBox(boundsOf([1.2, 0, 0], [1.5, 0.5, 0.2]), box)).toBeNull();
    const cap = clipToSectionBox(elementBounds(model.byId['cap'], site)!, box)!;
    expect(cap.min).toEqual([-1, 0, -0.35]);
    expect(cap.max[0]).toBe(1);
    expect(cap.max[1]).toBeCloseTo(0.6, 9);
    expect(cap.max[2]).toBe(0.35);
    // an element inside the box is kept whole
    const inner = boundsOf([-0.1, 0.1, -0.1], [0.1, 0.2, 0.1]);
    expect(clipToSectionBox(inner, box)).toEqual(inner);
  });
});

describe('drawing views and the orbit limit', () => {
  it('treats the plan and the elevations as drawing views', () => {
    expect(['top', 'front', 'side'].every((v) => isDrawingView(v as 'top'))).toBe(true);
    expect(isDrawingView('iso')).toBe(false);
    expect(isDrawingView('site')).toBe(false);
    // only the horizontal elevations leave out the ground (the plan looks down on it)
    expect(isElevationView('front') && isElevationView('side')).toBe(true);
    expect(isElevationView('top') || isElevationView('iso') || isElevationView('site')).toBe(false);
  });

  it('keeps the orbiting camera above the natural ground, at most horizontal', () => {
    const g = site.groundY;
    expect(groundMaxPolar(g + 5, 10, g)).toBeCloseTo(Math.PI / 2, 9);
    for (const [ty, d] of [
      [g - 1.5, 8],
      [g - 0.4, 20],
      [g, 5],
    ]) {
      const phi = groundMaxPolar(ty, d, g);
      expect(phi).toBeLessThan(Math.PI / 2);
      // at the limit the camera stands GROUND_CLEARANCE above the ground
      expect(ty + d * Math.cos(phi)).toBeCloseTo(g + GROUND_CLEARANCE, 9);
    }
    // too close to a deep target to clear the ground: a steep view from above, never straight down
    const steep = groundMaxPolar(g - 5, 1, g);
    expect(steep).toBeGreaterThan(0);
    expect(steep).toBeLessThan(0.5);
    expect(groundMaxPolar(Number.NaN, 1, g)).toBe(Math.PI / 2);
    expect(groundMaxPolar(g, 0, g)).toBe(Math.PI / 2);
  });
});

describe('hover tag text', () => {
  const runs = (s: string) => subscriptRuns(s).map((r) => (r.sub ? `<${r.text}>` : r.text)).join('');

  it('turns the symbol markup into subscript runs, never raw underscores or braces', () => {
    expect(subscriptRuns('GĐ · T_{X} = 1673 kN · T_{Y} = 0 kN')).toEqual([
      { text: 'GĐ · T', sub: false },
      { text: 'X', sub: true },
      { text: ' = 1673 kN · T', sub: false },
      { text: 'Y', sub: true },
      { text: ' = 0 kN', sub: false },
    ]);
    // without braces: the run of letters and digits (commas only between them)
    expect(runs('F-P1 · T_in = 593 kN · T_out = 203 kN')).toBe('F-P1 · T<in> = 593 kN · T<out> = 203 kN');
    expect(runs('Cần thép (T > T_b,cr/2)')).toBe('Cần thép (T > T<b,cr>/2)');
    expect(runs('A_s, bố trí')).toBe('A<s>, bố trí');
    expect(runs('A_req = T/f_yd')).toBe('A<req> = T/f<yd>');
    expect(runs('f_{cd,đầu cọc}')).toBe('f<cd,đầu cọc>');
  });

  it('leaves plain text and stray underscores as they are', () => {
    expect(subscriptRuns('P1 · R = 2300 kN')).toEqual([{ text: 'P1 · R = 2300 kN', sub: false }]);
    expect(runs('a_ b_')).toBe('a_ b_');
    expect(runs('x_{}')).toBe('x_{}');
    expect(subscriptRuns('')).toEqual([]);
  });
});

describe('3D label text (S9)', () => {
  const plain = (t: ReturnType<typeof tagParts>) => t.body.map((r) => (r.sub ? `<${r.text}>` : r.text)).join('');

  it('puts the mark in bold on the first line and the values, with subscripts, on the second', () => {
    const s = tagParts('S-P1 · θ = 53.96° · C = 2844 kN');
    expect(s.head).toBe('S-P1');
    expect(plain(s)).toBe('θ = 53.96° · C = 2844 kN');
    const g = tagParts('GĐ · T_{X} = 1673 kN');
    expect(g.head).toBe('GĐ');
    expect(plain(g)).toBe('T<X> = 1673 kN');
    expect(tagParts('C‑C‑C · σ = 18.40 ≤ 19.04 MPa').head).toBe('C‑C‑C');
    expect(tagParts('P1').head).toBe('P1');
    expect(tagParts('P1').body).toEqual([]);
  });

  it('has no mark when the text starts with a value (a value is never split from its unit)', () => {
    for (const t of ['T = 1673 kN · 8Φ25', 'T_L = 593 kN · 4 lớp × 6Φ16', '1300 mm · bê tông lót', '2.4 m³']) {
      const p = tagParts(t);
      expect(p.head, t).toBeNull();
      expect(p.body.map((r) => r.text).join(''), t).toBe(t.replace(/_\{?([^}\s=]+)\}?/u, '$1'));
    }
  });

  it('shows the status as a dot: the strut colour of its ratio, the engine status of the rest', () => {
    expect(tagDot({ category: 'strut', ratio: 0.6 })).toBe('strut');
    expect(tagDot({ category: 'strut', ratio: 0.97 })).toBe('warn');
    expect(tagDot({ category: 'strut', ratio: 1.05 })).toBe('fail');
    expect(tagDot({ category: 'pile', status: 'ok' })).toBe('ok');
    expect(tagDot({ category: 'cap' })).toBeNull();
  });

  it('pins a strut label to its mid-point inside the cap', () => {
    expect(strutTagPoint([-0.5, 0.6, 0], [0, 1.3])).toEqual([-0.5, 0.6, 0]);
    expect(strutTagPoint([-0.5, -0.2, 0], [0, 1.3])).toEqual([-0.5, 0, 0]);
    expect(strutTagPoint([-0.5, 1.9, 0], [0, 1.3])).toEqual([-0.5, 1.3, 0]);
    expect(strutTagPoint([-0.5, 1.9, 0], null)).toEqual([-0.5, 1.9, 0]);
  });
});

describe('load-path story (BIM-02)', () => {
  const node = el('node:CCC', 'node', { kind: 'spheres', radius: 0.05, centers: [[-0.95, 0.07, 0], [0, 1.21, 0], [0.95, 0.07, 0]] }, 'load', [0, 0.3]);
  const tie = el('tie', 'tie', { kind: 'segments', radius: 0.02, segments: [{ a: [-0.95, 0.07, 0], b: [0.95, 0.07, 0] }, { a: [0.95, 0.07, 0], b: [0.95, 0.07, 0.1] }] }, 'load', [0.4, 0.7]);
  const force = el(
    'force:P1',
    'force',
    {
      kind: 'arrows',
      arrows: [
        { origin: [-0.6, 0.6, 0], dir: [-1, 0, 0], length: 0.3, force: 593, plane: 'in' },
        { origin: [-0.6, 0.3, 0], dir: [1, 0, 0], length: 0.3, force: 593, plane: 'in' },
        { origin: [-0.6, 0.1, 0], dir: [0, 0, 1], length: 0.3, force: 203, plane: 'out' },
      ],
    },
    'load',
    [0.6, 1],
  );
  const story: BimModel = { ...model, elements: [...model.elements, node, tie, force], byId: { ...model.byId, [node.id]: node, [tie.id]: tie, [force.id]: force } };
  const capY: [number, number] = [0, H];
  const load = activities.find((a) => a.id === 'load')!;
  const at = (p: number) => load.start + load.duration * p;
  const ids = (p: number) => storyLabels(story, at(p), capY).map((l) => `${l.id}${l.current ? '*' : ''}`);

  it('tells the beats in order: node, struts, tie, forces', () => {
    expect(STORY_BEATS.map((b) => b.category)).toEqual(['node', 'strut', 'tie', 'force']);
    expect(STORY_BEATS.map((b) => b.at)).toEqual([0.05, 0.2, 0.5, 0.7]);
    expect(storyLabels(story, load.start - 0.5, capY)).toEqual([]);
    expect(ids(0.02)).toEqual([]);
    expect(ids(0.1)).toEqual(['node:CCC*']);
    expect(ids(0.3)).toEqual(['strut:P1*', 'node:CCC']);
    expect(ids(0.6)).toEqual(['strut:P1', 'node:CCC', 'tie*']);
    expect(ids(0.8)).toEqual(['strut:P1', 'node:CCC', 'tie', 'force:P1*']);
    expect(ids(1)).toEqual(['strut:P1', 'node:CCC', 'tie', 'force:P1*']);
  });

  it('anchors each label on its element: the top node, the strut mid-point in the cap, the long tie, the high arrow tip', () => {
    const n = storyAnchor(node, capY)!;
    expect([n[0], n[2]]).toEqual([0, 0]);
    expect(n[1]).toBeCloseTo(1.26, 9);
    expect(storyAnchor(model.byId['strut:P1'], capY)).toEqual([-0.575, 0.643, 0]);
    expect(storyAnchor(tie, capY)![0]).toBeCloseTo(0, 9);
    expect(storyAnchor(tie, capY)![1]).toBeCloseTo(0.09, 9);
    const f = storyAnchor(force, capY)!;
    expect(f[0]).toBeCloseTo(-0.9, 9);
    expect(f[1]).toBeCloseTo(0.6, 9);
    expect(storyAnchor(model.byId['cap'], capY)).toBeNull();
  });

  it('keeps a selected strut-and-tie element in view (as a ghost) until the load reaches it', () => {
    const planned = { built: 0, removed: 0, present: false };
    expect(plannedStm({ category: 'strut' }, planned)).toBe(true);
    expect(plannedStm({ category: 'force' }, planned)).toBe(true);
    expect(plannedStm({ category: 'strut' }, { built: 1, removed: 0, present: true })).toBe(false);
    expect(plannedStm({ category: 'cap' }, planned)).toBe(false);
    expect(plannedStm({ category: 'pileHead' }, { built: 1, removed: 1, present: false })).toBe(false);
  });
});

describe('the chapter camera', () => {
  it('frames the load close-up while the load runs and at the very end, turned to the front over the pit rim', () => {
    const load = activities.find((a) => a.id === 'load')!;
    const end = load.start + load.duration;
    expect(followActivity(model, end)?.id).toBe('load');
    expect(followActivity(model, end + 1)).toBeNull();
    expect(followKey(model, load.start + 0.5)).toBe('load');
    expect(followKey(model, end)).toBe('load:end');
    expect(followKey(model, 1.5)).toBe('piling');
    expect(followKey(model, -1)).toBeNull();
    const f = loadFraming(site, 1.6);
    expect(followFraming(model, end, 1.6)).toEqual(f);
    expect(followFraming(model, load.start + 0.5, 1.6)).toEqual(f);
    expect(f.theta).toBe(LOAD_ANGLE.theta);
    expect(LOAD_ANGLE.theta).toBe(-0.45);
    expect(f.phi).toBeLessThanOrEqual(ISO_ANGLE.phi);
    expect(f.phi).toBe(pitClearPhi(site.structureBounds.center, LOAD_ANGLE.theta, LOAD_ANGLE.phi, site));
    expect(f.target).toEqual(site.structureBounds.center);
  });

  it('frames a pile being driven together with its rig, from outside the rig', () => {
    const pile = model.byId['pile:P1'];
    const t = 1.5;
    const off = pileMotion(model, t).get('P1');
    expect(off).toBeTruthy();
    const b = focusBoundsAt(model, pile, t)!;
    const at = machinePlacement(model, 'pileRig', t)!;
    const rig = elementBounds(model.byId['machine:pileRig'], site, at)!;
    for (let i = 0; i < 3; i++) {
      expect(b.min[i]).toBeLessThanOrEqual(rig.min[i] + 1e-9);
      expect(b.max[i]).toBeGreaterThanOrEqual(rig.max[i] - 1e-9);
    }
    // the camera of that framing stands outside the rig's bounds
    const f = focusFraming(b, -0.62, 0.95, 1.6);
    const eye = [f.target[0] + f.distance * Math.sin(f.phi) * Math.sin(f.theta), f.target[1] + f.distance * Math.cos(f.phi), f.target[2] + f.distance * Math.sin(f.phi) * Math.cos(f.theta)];
    const inside = eye.every((v, i) => v >= rig.min[i] && v <= rig.max[i]);
    expect(inside).toBe(false);
    // a pile at rest is framed alone
    expect(focusBoundsAt(model, model.byId['pile:P1'], 3.5)).toEqual(focusBounds(pile, site));
  });
});

describe('beacon and overlays', () => {
  it('glows softly at rest and pulses 0.3 … 0.7 while playing', () => {
    expect(BEACON_REST).toBe(0.35);
    expect(beaconGlow(0)).toBeCloseTo(0.3, 9);
    expect(beaconGlow(Math.PI / 8)).toBeCloseTo(0.7, 9);
    for (let s = 0; s < 4; s += 0.05) {
      expect(beaconGlow(s)).toBeGreaterThanOrEqual(0.3 - 1e-9);
      expect(beaconGlow(s)).toBeLessThanOrEqual(0.7 + 1e-9);
    }
  });

  it('lets an overlay group keep its own render order inside an element group', () => {
    const root = new Group();
    const overlay = new Group();
    overlay.renderOrder = 20;
    overlay.userData.ownOrder = true;
    const inner = new Group();
    overlay.add(inner);
    root.add(overlay);
    propagateGroupOrder(root, 3);
    expect(overlay.renderOrder).toBe(20);
    expect(inner.renderOrder).toBe(20);
  });
});
