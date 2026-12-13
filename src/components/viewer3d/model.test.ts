/**
 * The scene model must build (and never throw) for every preset, arrangement, pile shape, tension piles and ghost
 * on / off, with finite numbers everywhere a WebGL buffer is filled from it.
 */
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { REFERENCE_INPUT } from '../../core/defaults';
import { calculate } from '../../core/engine';
import { PRESETS } from '../../core/presets';
import type { ArrangementId, DesignInput, DesignResult } from '../../core/types';
import { createBottleGeometry } from './bottleGeometry';
import { buildSceneModel, segmentPositions, to3D, wireframeSegments, type SceneModel, type V3 } from './model';
import { barMatrices, diffScene, ghostChanges, pileChips, viewPose } from './scene';
import { S3D } from './strings';

const finiteV3 = (v: V3) => v.every(Number.isFinite);

function checkModel(m: SceneModel, r: DesignResult) {
  expect(m.piles).toHaveLength(r.piles.length);
  expect(m.struts).toHaveLength(r.piles.filter((p) => p.active).length);
  for (const b of [m.cap, m.column, ...m.piles.map((p) => p.box)]) {
    expect(finiteV3(b.center) && finiteV3(b.size)).toBe(true);
    expect(b.size.every((x) => x > 0)).toBe(true);
  }
  for (const s of m.struts) {
    expect(finiteV3(s.top) && finiteV3(s.bottom) && finiteV3(s.mid)).toBe(true);
    expect(s.length).toBeGreaterThan(0);
    // the strut quaternion turns the bottle axis (+Y) onto top → pile head
    const q = new Quaternion(...s.quaternion);
    const axis = new Vector3(0, 1, 0).applyQuaternion(q);
    const dir = new Vector3(s.bottom[0] - s.top[0], s.bottom[1] - s.top[1], s.bottom[2] - s.top[2]).normalize();
    expect(axis.distanceTo(dir)).toBeLessThan(1e-6);
    const g = createBottleGeometry(s.profile, s.length);
    expect(Array.from(g.getAttribute('position').array as ArrayLike<number>).every(Number.isFinite)).toBe(true);
    g.dispose();
  }
  for (const g of [m.bottomX, m.bottomY, m.burstX, m.burstY]) {
    expect(Array.from(barMatrices(g.bars)).every(Number.isFinite)).toBe(true);
    expect(g.radius).toBeGreaterThan(0);
  }
  expect(m.stm.nodes.every(finiteV3)).toBe(true);
  expect(Array.from(segmentPositions(wireframeSegments(m))).every(Number.isFinite)).toBe(true);
  expect(finiteV3(m.cuts.aa.center) && finiteV3(m.cuts.bb.center)).toBe(true);
  for (const v of ['3d', 'front', 'side', 'top'] as const) {
    const p = viewPose(m.bounds, v, 1.6);
    expect(Number.isFinite(p.r) && p.r > 0).toBe(true);
  }
  expect(pileChips(m)).toHaveLength(m.piles.length);
}

function build(input: DesignInput): { r: DesignResult; m: SceneModel } {
  const r = calculate(input);
  expect(r.ok, JSON.stringify(r.errors)).toBe(true);
  const m = buildSceneModel(r);
  expect(m).not.toBeNull();
  return { r, m: m as SceneModel };
}

describe('to3D', () => {
  it('maps structural (x, y, z) mm to three [x, z, −y] m', () => {
    expect(to3D(1000, 2000, 300)).toEqual([1, 0.3, -2]);
  });
});

describe('scene model', () => {
  it.each(PRESETS.map((p) => [p.id, p.input] as const))('preset %s', (_id, input) => {
    const { r, m } = build(input);
    checkModel(m, r);
  });

  const ARR: ArrangementId[] = ['P2', 'P3', 'P4', 'P5', 'P6', 'P8', 'P9'];
  it.each(ARR)('arrangement %s, square and circular piles', (arrangement) => {
    for (const pileShape of ['SQUARE', 'CIRCULAR'] as const) {
      const { r, m } = build({ ...REFERENCE_INPUT, arrangement, pileShape, sx: 1600, sy: 1600, Nuls: 9000, Nsls: 6750 });
      expect(m.circular).toBe(pileShape === 'CIRCULAR');
      checkModel(m, r);
    }
  });

  it('custom coordinates (irregular 3 piles)', () => {
    const { r, m } = build({
      ...REFERENCE_INPUT,
      arrangement: 'CUSTOM',
      autoSize: true,
      piles: [
        { id: 'P1', x: -1000, y: -600 },
        { id: 'P2', x: 1150, y: -450 },
        { id: 'P3', x: 300, y: 1050 },
      ],
    });
    checkModel(m, r);
  });

  it('tension piles form no strut and are flagged', () => {
    const { r, m } = build({ ...REFERENCE_INPUT, arrangement: 'P4', sy: 1900, Nuls: 2000, Nsls: 1500, My: 3000 });
    const inactive = r.piles.filter((p) => !p.active);
    expect(inactive.length).toBeGreaterThan(0);
    checkModel(m, r);
    for (const p of inactive) {
      expect(m.piles.find((q) => q.id === p.id)?.tension).toBe(true);
      expect(m.struts.some((s) => s.id === p.id)).toBe(false);
    }
    expect(pileChips(m).filter((c) => c.status === 'tension')).toHaveLength(inactive.length);
  });

  it('section planes follow the shared cut positions, clamped to the cap', () => {
    const r = calculate(REFERENCE_INPUT);
    const m = buildSceneModel(r, { y: 100, x: -300 }) as SceneModel;
    expect(m.cuts.aa.at).toBe(100);
    expect(m.cuts.bb.at).toBe(-300);
    const far = buildSceneModel(r, { y: 1e6, x: -1e6 }) as SceneModel;
    expect(far.cuts.aa.at).toBe(r.geometry.capY[1]);
    expect(far.cuts.bb.at).toBe(r.geometry.capX[0]);
  });

  it('an invalid result has no model', () => {
    expect(buildSceneModel(calculate({ ...REFERENCE_INPUT, H: 0 }))).toBeNull();
  });

  it('ghost on every preset against the reference: diff and change list never throw', () => {
    const base = calculate(REFERENCE_INPUT);
    const bm = buildSceneModel(base) as SceneModel;
    for (const p of PRESETS) {
      const g = calculate(p.input);
      const gm = buildSceneModel(g) as SceneModel;
      expect(() => diffScene(bm, gm)).not.toThrow();
      const changes = ghostChanges(base, g, S3D.vi);
      for (const c of changes) expect(c.from).not.toBe(c.to);
    }
  });
});
