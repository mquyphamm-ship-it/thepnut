import { Euler, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { REFERENCE_INPUT } from '../../core/defaults';
import { calculate } from '../../core/engine';
import { NBSP } from '../../core/format';
import { PRESETS } from '../../core/presets';
import type { DesignResult } from '../../core/types';
import { cameraBasis, screenOf, VIEW_ANGLES } from './camera';
import { buildSceneModel, type BarSpec, type SceneModel } from './model';
import { DEFAULT_LAYERS_3D, LAYERS_3D, type Layer3D, type Layers3D } from './options';
import { LIGHT_PALETTE } from './palette';
import {
  barMatrices,
  barRotation,
  blendPose,
  canUseWebGL,
  clipPlaneSpecs,
  clipRange,
  diffScene,
  distanceLimits,
  fitPose,
  ghostChanges,
  isDarkPalette,
  layerHotkeys,
  maxStrutRatio,
  overflowCount,
  overflowLayers,
  pickLayersChanged,
  pileChips,
  pointMatrices,
  poseFrom,
  posePosition,
  shouldRefit,
  strutColor,
  strutEmphasis,
  strutLabel,
  strutLook,
  tweenProgress,
  viewPose,
  type CamPose,
} from './scene';
import { S3D } from './strings';

const REF = calculate(REFERENCE_INPUT);
const model = (r = REF): SceneModel => {
  const m = buildSceneModel(r);
  if (!m) throw new Error('model');
  return m;
};

describe('strut colour and emphasis', () => {
  it('colours by ratio status: strut blue · amber · red', () => {
    expect(strutColor('ok', LIGHT_PALETTE)).toBe(LIGHT_PALETTE.strut);
    expect(strutColor('warn', LIGHT_PALETTE)).toBe(LIGHT_PALETTE.warn);
    expect(strutColor('fail', LIGHT_PALETTE)).toBe(LIGHT_PALETTE.bad);
  });

  it('emphasises the marked pile, dims the others, shows hover', () => {
    expect(strutEmphasis('P1', null, null)).toBe('normal');
    expect(strutEmphasis('P1', null, 'P1')).toBe('hover');
    expect(strutEmphasis('P1', 'P1', null)).toBe('focus');
    expect(strutEmphasis('P2', 'P1', null)).toBe('dim');
    expect(strutEmphasis('P2', 'P1', 'P2')).toBe('hover');
    expect(strutEmphasis('P1', 'P1', 'P1')).toBe('focus');
  });

  it('focus is the most opaque, dim the least; a failing strut stands out at rest', () => {
    const ok = { id: 'P1', status: 'ok' as const };
    const focus = strutLook(ok, 'P1', null, LIGHT_PALETTE);
    const dim = strutLook({ id: 'P2', status: 'ok' }, 'P1', null, LIGHT_PALETTE);
    const normal = strutLook(ok, null, null, LIGHT_PALETTE);
    const fail = strutLook({ id: 'P1', status: 'fail' }, null, null, LIGHT_PALETTE);
    expect(focus.opacity).toBeGreaterThan(normal.opacity);
    expect(dim.opacity).toBeLessThan(normal.opacity);
    expect(fail.opacity).toBeGreaterThan(normal.opacity);
    expect(fail.color).toBe(LIGHT_PALETTE.bad);
    expect(focus.emissive).toBeGreaterThan(normal.emissive);
  });
});

describe('instances', () => {
  it('bar matrices translate to the bar centre and stretch the unit cylinder along the bar', () => {
    const bars: BarSpec[] = [
      { center: [1, 2, 3], length: 2.5, axis: 'x' },
      { center: [-1, 0.5, -2], length: 0.6, axis: 'y' },
    ];
    const m = barMatrices(bars);
    expect(m).toHaveLength(32);
    const a = new Matrix4().fromArray(m, 0);
    const b = new Matrix4().fromArray(m, 16);
    // unit cylinder turned onto X: its ends (±0.5, 0, 0) land on the bar ends
    const close = (v: Vector3, w: [number, number, number]) => v.toArray().forEach((c, i) => expect(c).toBeCloseTo(w[i], 6));
    close(new Vector3(0.5, 0, 0).applyMatrix4(a), [1 + 1.25, 2, 3]);
    close(new Vector3(0, 0, -0.5).applyMatrix4(b), [-1, 0.5, -2 - 0.3]);
    // the radius (across the bar) is not scaled
    expect(new Vector3(0, 0.01, 0).applyMatrix4(a).y - 2).toBeCloseTo(0.01, 6);
  });

  it('bar rotation turns the cylinder axis (+Y) onto three X for x bars and three Z for y bars', () => {
    const onto = (axis: 'x' | 'y') => new Vector3(0, 1, 0).applyEuler(new Euler(...barRotation(axis)));
    const x = onto('x');
    const y = onto('y');
    expect(Math.abs(x.x)).toBeCloseTo(1, 12);
    expect(Math.abs(x.y) + Math.abs(x.z)).toBeCloseTo(0, 12);
    expect(Math.abs(y.z)).toBeCloseTo(1, 12);
    expect(Math.abs(y.x) + Math.abs(y.y)).toBeCloseTo(0, 12);
  });

  it('point matrices are pure translations', () => {
    const m = pointMatrices([[0.1, 0.2, 0.3]]);
    expect(Array.from(m)).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, Math.fround(0.1), Math.fround(0.2), Math.fround(0.3), 1]);
  });

  it('bar groups of the reference result give one finite matrix per bar', () => {
    const m = model();
    for (const g of [m.bottomX, m.bottomY, m.burstX, m.burstY]) {
      const arr = barMatrices(g.bars);
      expect(arr.length).toBe(g.bars.length * 16);
      expect(Array.from(arr).every(Number.isFinite)).toBe(true);
    }
  });
});

describe('clipping of the bottles', () => {
  it('keeps exactly the points between the cap soffit and the cap top', () => {
    const planes = clipPlaneSpecs({ min: 0, max: 1.3 });
    const kept = (y: number) => planes.every((p) => p.normal[1] * y + p.constant >= 0);
    expect(kept(0)).toBe(true);
    expect(kept(0.65)).toBe(true);
    expect(kept(1.3)).toBe(true);
    expect(kept(-0.01)).toBe(false);
    expect(kept(1.31)).toBe(false);
  });
});

describe('camera poses', () => {
  const m = model();

  it('pose ↔ position round trip', () => {
    const p: CamPose = { target: [0.1, 0.4, -0.2], r: 7, theta: -0.62, phi: 1.12 };
    const back = poseFrom(posePosition(p), p.target);
    expect(back.r).toBeCloseTo(7, 9);
    expect(back.theta).toBeCloseTo(-0.62, 9);
    expect(back.phi).toBeCloseTo(1.12, 9);
  });

  it('every preset view looks at the model centre from its angles and frames all corners', () => {
    for (const v of ['3d', 'front', 'side', 'top'] as const) {
      const pose = viewPose(m.bounds, v, 16 / 9);
      expect(pose.target).toEqual(m.bounds.center);
      expect(pose.theta).toBeCloseTo(VIEW_ANGLES[v].theta, 9);
      expect(pose.r).toBeGreaterThan(m.bounds.radius);
      expect(Number.isFinite(pose.r)).toBe(true);
    }
  });

  it('front looks along +y (x to the right), side along −x, top from above', () => {
    const front = cameraBasis(VIEW_ANGLES.front.theta, VIEW_ANGLES.front.phi);
    expect(front.right[0]).toBeCloseTo(1, 9); // three X = structural x
    expect(front.back[2]).toBeCloseTo(1, 9); // camera on +Z3 = −y structural
    const top = posePosition(viewPose(m.bounds, 'top', 1));
    expect(top[1]).toBeGreaterThan(m.bounds.center[1] + m.bounds.radius);
  });

  it('a wider canvas needs no more distance than a narrow one', () => {
    const wide = fitPose(m.bounds, -0.62, 1.12, 2.4).r;
    const narrow = fitPose(m.bounds, -0.62, 1.12, 0.6).r;
    expect(wide).toBeLessThanOrEqual(narrow);
  });

  it('blends along the shorter arc, geometric in distance, exact at the ends', () => {
    const a: CamPose = { target: [0, 0, 0], r: 2, theta: 3, phi: 1 };
    const b: CamPose = { target: [1, 1, 1], r: 8, theta: -3, phi: 2 };
    expect(blendPose(a, b, 0)).toEqual(a);
    expect(blendPose(a, b, 1)).toEqual(b);
    const mid = blendPose(a, b, 0.5);
    expect(mid.r).toBeCloseTo(4, 9);
    expect(mid.target).toEqual([0.5, 0.5, 0.5]);
    // 3 → −3 rad crosses ±π (the short way), not through 0
    expect(Math.abs(mid.theta)).toBeGreaterThan(3);
    expect(mid.phi).toBeCloseTo(1.5, 9);
  });

  it('tween progress eases out and jumps when the duration is 0 (reduced motion)', () => {
    expect(tweenProgress(0, 400)).toBe(0);
    expect(tweenProgress(200, 400)).toBeGreaterThan(0.5);
    expect(tweenProgress(400, 400)).toBe(1);
    expect(tweenProgress(900, 400)).toBe(1);
    expect(tweenProgress(0, 0)).toBe(1);
  });

  it('zoom and clip ranges scale with the model', () => {
    const lim = distanceLimits(2);
    expect(lim.min).toBeLessThan(2);
    expect(lim.max).toBeGreaterThan(20);
    const c = clipRange(2);
    expect(c.near).toBeGreaterThan(0);
    expect(c.far / c.near).toBeGreaterThan(1000);
    expect(distanceLimits(NaN).min).toBeGreaterThan(0);
  });

  it('re-frames only on a noticeable change of the model', () => {
    const small = model(calculate({ ...REFERENCE_INPUT, H: REFERENCE_INPUT.H + 50 }));
    const big = model(calculate({ ...REFERENCE_INPUT, arrangement: 'P9', sx: 1600, sy: 1600, Nuls: 12000, Nsls: 9000 }));
    expect(shouldRefit(null, m.bounds)).toBe(false);
    expect(shouldRefit(m.bounds, m.bounds)).toBe(false);
    expect(shouldRefit(m.bounds, small.bounds)).toBe(false);
    expect(shouldRefit(m.bounds, big.bounds)).toBe(true);
  });
});

describe('Auto-fix ghost', () => {
  const base = model();

  it('the same design differs in nothing', () => {
    const d = diffScene(base, model(calculate(REFERENCE_INPUT)));
    expect(d.any).toBe(false);
    expect(ghostChanges(REF, calculate(REFERENCE_INPUT), S3D.vi)).toEqual([]);
  });

  it('a deeper cap changes the concrete, the struts and the bursting layout', () => {
    const g = calculate({ ...REFERENCE_INPUT, H: 1500 });
    const d = diffScene(base, model(g));
    expect(d.any).toBe(true);
    expect(d.cap).toBe(true);
    expect(d.struts).toBe(true);
    const ch = ghostChanges(REF, g, S3D.vi);
    const h = ch.find((c) => c.key === 'H');
    expect(h).toEqual({ key: 'H', from: `1300${NBSP}mm`, to: `1500${NBSP}mm` });
    expect(ch.find((c) => c.key === 'strutRatio')).toBeDefined();
  });

  it('another bursting Φ changes only the bars', () => {
    const g = calculate({ ...REFERENCE_INPUT, phiBurst: 20 });
    const d = diffScene(base, model(g));
    expect(d.cap).toBe(false);
    expect(d.struts).toBe(false);
    expect(d.burstX || d.burstY).toBe(true);
    const ch = ghostChanges(REF, g, S3D.en);
    const x = ch.find((c) => c.key === 'burstX');
    expect(x?.from).toBe(S3D.en.burstBars(REF.burst.X.layers, REF.burst.X.perLayer, REF.burst.X.phi));
    expect(x?.to).toContain('Φ20');
  });

  it('nominal bursting bars of the standard are listed as bars, not as "not needed"', () => {
    // a preset where the engine lays bars in a direction the force does not need (TCVN thick cap: nominal bars)
    const preset = PRESETS.map((p) => calculate(p.input)).find((r) => (['X', 'Y'] as const).some((d) => !r.burst[d].required && r.burst[d].perLayer > 0));
    expect(preset, 'no preset with nominal bursting bars').toBeDefined();
    const base = preset as DesignResult;
    const dir = (['X', 'Y'] as const).find((d) => !base.burst[d].required && base.burst[d].perLayer > 0) as 'X' | 'Y';
    const key = dir === 'X' ? 'burstX' : 'burstY';
    const phi = base.burst[dir].phi === 20 ? 16 : 20;
    const ghost = calculate({ ...base.input, phiBurst: phi });
    expect(ghost.burst[dir].required).toBe(false);
    expect(ghost.burst[dir].perLayer).toBeGreaterThan(0);
    // the scene draws those bars ...
    expect(model(base)[key].bars.length).toBe(base.burst[dir].layers * base.burst[dir].perLayer);
    // ... and the change list names them, marked as nominal
    for (const s of [S3D.vi, S3D.en]) {
      const c = ghostChanges(base, ghost, s).find((x) => x.key === key);
      expect(c).toBeDefined();
      expect(c?.from).toBe(`${s.burstBars(base.burst[dir].layers, base.burst[dir].perLayer, base.burst[dir].phi)} (${s.nominal})`);
      expect(c?.to).toContain(`Φ${phi}`);
      expect(c?.from).not.toContain(s.notNeeded);
    }
  });

  it('a direction without any bars reads "not needed"', () => {
    const ec2 = calculate({ ...REFERENCE_INPUT, Nuls: 1200, Nsls: 900 });
    expect(ec2.burst.X.required || ec2.burst.X.perLayer > 0).toBe(false);
    const ch = ghostChanges(REF, ec2, S3D.vi).find((c) => c.key === 'burstX');
    expect(ch?.to).toBe(S3D.vi.notNeeded);
  });

  it('an invalid result gives no change list', () => {
    const bad = calculate({ ...REFERENCE_INPUT, H: -5 });
    expect(bad.ok).toBe(false);
    expect(ghostChanges(REF, bad, S3D.vi)).toEqual([]);
  });

  it('max strut ratio is the largest engine ratio of the struts', () => {
    const r = maxStrutRatio(REF);
    expect(r).toBe(Math.max(...REF.piles.filter((p) => p.active).map((p) => p.strut.ratio)));
  });
});

describe('labels and chips', () => {
  it('strut label: id, θ with two decimals as the tables, C and the lateral bursting forces in kN, the utilisation in percent, glued with no-break spaces', () => {
    const t = strutLabel({ id: 'P1', thetaDeg: 53.96, C: 2844.3, Tin: 593.1, Tout: 203.2, ratio: 0.534 });
    expect(t).toEqual({
      id: 'P1',
      theta: 'θ = 53.96°',
      force: `C = 2844${NBSP}kN`,
      burstIn: `T_{in} = 593${NBSP}kN`,
      burstOut: `T_{out} = 203${NBSP}kN`,
      ratio: `53${NBSP}%`,
    });
  });

  it('chips follow the piles; a pile in tension has no ratio', () => {
    const m = model();
    const chips = pileChips(m);
    expect(chips.map((c) => c.id)).toEqual(m.piles.map((p) => p.id));
    expect(chips.every((c) => c.ratio !== null && c.status !== 'tension')).toBe(true);
    // "P1 · 53 %": the engine ratio in percent, as the checks write it (display only)
    for (const c of chips) expect(c.text).toBe(`${Math.round((c.ratio ?? 0) * 100)}${NBSP}%`);
    const t = pileChips({ piles: [{ ...m.piles[0], tension: true }], struts: [] });
    expect(t[0]).toMatchObject({ status: 'tension', ratio: null });
  });
});

describe('toolbar overflow', () => {
  const W: Record<Layer3D, number> = { concrete: 86, strut: 119, stm: 104, bottom: 96, burstL: 101, burstB: 101, zone: 89, labels: 69, cuts: 87 };
  const all = LAYERS_3D.reduce((t, k) => t + W[k], 0) + 4 * (LAYERS_3D.length - 1);

  it('keeps every layer in the row when it fits', () => {
    expect(overflowCount(W, 90, all)).toBe(0);
    expect(overflowLayers(0)).toEqual([]);
  });

  it('moves the least used layers first and the rebar trio of R together', () => {
    const n = overflowCount(W, 60, all - 1);
    expect(n).toBe(1);
    expect(overflowLayers(n)).toEqual(['cuts']);
    // a wider menu button needs one more group out
    expect(overflowLayers(overflowCount(W, 90, all - 1))).toEqual(['labels', 'cuts']);
    // room for concrete, strut, bottom, burstL, burstB and the menu only
    const keep = W.concrete + W.strut + W.bottom + W.burstL + W.burstB + 4 * 5 + 90;
    expect(overflowLayers(overflowCount(W, 90, keep))).toEqual(['stm', 'zone', 'labels', 'cuts']);
    // one px less: the three rebar layers leave together
    expect(overflowLayers(overflowCount(W, 90, keep - 1))).toEqual(['stm', 'bottom', 'burstL', 'burstB', 'zone', 'labels', 'cuts']);
  });

  it('puts every layer in the menu when nothing fits', () => {
    expect(overflowLayers(overflowCount(W, 90, 40))).toEqual([...LAYERS_3D]);
  });
});

describe('lighting rig', () => {
  it('tells the dark palette from the light one by its paper colour', () => {
    expect(isDarkPalette({ sheet: '#ffffff' })).toBe(false);
    expect(isDarkPalette({ sheet: '#141c25' })).toBe(true);
    expect(isDarkPalette({ sheet: '#fff' })).toBe(false);
    expect(isDarkPalette({ sheet: 'rgb(20, 28, 37)' })).toBe(true);
    expect(isDarkPalette({ sheet: 'not a colour' })).toBe(false);
  });
});

describe('hotkeys', () => {
  it('X concrete · B struts · R all rebar layers', () => {
    let layers: Layers3D = { ...DEFAULT_LAYERS_3D };
    const keys = layerHotkeys((fn) => {
      layers = fn(layers);
    });
    keys.x();
    expect(layers.concrete).toBe(false);
    keys.b();
    expect(layers.strut).toBe(false);
    keys.r();
    expect([layers.bottom, layers.burstL, layers.burstB]).toEqual([false, false, false]);
    keys.r();
    expect([layers.bottom, layers.burstL, layers.burstB]).toEqual([true, true, true]);
    keys.x();
    expect(layers.concrete).toBe(true);
  });

  it('only concrete and strut changes touch the pickable objects (hover is dropped)', () => {
    const l: Layers3D = { ...DEFAULT_LAYERS_3D };
    expect(pickLayersChanged(l, { ...l, concrete: false })).toBe(true);
    expect(pickLayersChanged(l, { ...l, strut: false })).toBe(true);
    expect(pickLayersChanged(l, { ...l, bottom: false, burstL: false, burstB: false })).toBe(false);
    expect(pickLayersChanged(l, { ...l, labels: false, cuts: true })).toBe(false);
  });
});

describe('number + unit text', () => {
  it('glues counts to their units with a no-break space', () => {
    for (const s of [S3D.vi, S3D.en]) {
      expect(s.burstBars(4, 6, 16)).toMatch(new RegExp(`^4${NBSP}\\S`));
      expect(s.model('3600', '1500', '1300', 2, '0.53')).toContain(`1300${NBSP}mm`);
    }
  });
});

describe('WebGL probe', () => {
  it('lets <Canvas> decide without a DOM', () => {
    expect(canUseWebGL()).toBe(true);
  });
});

describe('screen position of a 3D label', () => {
  it('maps normalised device coordinates to pixels from the top-left', () => {
    expect(screenOf({ x: 0, y: 0, z: 0 }, 800, 600)).toEqual({ x: 400, y: 300, visible: true, depth: 0.5 });
    const tl = screenOf({ x: -1, y: 1, z: -1 }, 800, 600);
    expect([tl.x, tl.y, tl.depth]).toEqual([0, 0, 0]);
    const br = screenOf({ x: 1, y: -1, z: 1 }, 800, 600);
    expect([br.x, br.y, br.depth, br.visible]).toEqual([800, 600, 1, true]);
  });

  it('hides points behind the camera or beyond the far plane', () => {
    expect(screenOf({ x: 0, y: 0, z: 1.2 }, 800, 600).visible).toBe(false);
    expect(screenOf({ x: 0, y: 0, z: -1.01 }, 800, 600).visible).toBe(false);
    expect(screenOf({ x: Number.NaN, y: 0, z: 0 }, 800, 600).visible).toBe(false);
  });
});
