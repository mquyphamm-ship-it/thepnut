import { describe, expect, it } from 'vitest';
import { buildSceneModel, MM, type BarSpec } from '../components/viewer3d/model';
import { REFERENCE_INPUT } from '../core/defaults';
import { calculate } from '../core/engine';
import { fmt, NBSP } from '../core/format';
import { costOf, DEFAULT_VN_COST_RATES } from '../core/optimizer';
import { generatePiles, numberPiles } from '../core/piles';
import { PRESETS } from '../core/presets';
import { convertConcrete, convertSteel } from '../core/standards';
import type { ArrangementId, CheckStatus, DesignInput, DesignResult, StandardId } from '../core/types';
import { braceMarkup, buildBimModel, burstNeedTxt, machinesTogether, MACHINE_RADIUS_M, roundHalfDay } from './model';
import { ACTIVITY_ORDER, BIM_CATEGORIES, type BimCategory, type BimElement, type BimModel, type MachineKind } from './types';

// ═════════════════════════════════════════════════════════════════════════════
// Cases
// ═════════════════════════════════════════════════════════════════════════════

const withStandard = (s: StandardId): DesignInput => ({
  ...REFERENCE_INPUT,
  standard: s,
  concreteCap: convertConcrete(REFERENCE_INPUT.concreteCap, 'EC2', s),
  concretePile: convertConcrete(REFERENCE_INPUT.concretePile, 'EC2', s),
  steel: convertSteel(REFERENCE_INPUT.steel, 'EC2', s),
});

const withArrangement = (a: ArrangementId): DesignInput => ({
  ...REFERENCE_INPUT,
  arrangement: a,
  sx: 1900,
  sy: 1900,
  piles: generatePiles(a, 1900, 1900),
  autoSize: true,
  Nuls: 2300 * (a === 'P2' ? 2 : Number(a.slice(1)) || 4),
  Nsls: 1725 * (a === 'P2' ? 2 : Number(a.slice(1)) || 4),
});

const CUSTOM: DesignInput = {
  ...REFERENCE_INPUT,
  arrangement: 'CUSTOM',
  piles: numberPiles([
    { x: -1300, y: -900 },
    { x: 1100, y: -1000 },
    { x: 300, y: 1300 },
    { x: -900, y: 900 },
  ]),
  autoSize: true,
  Nuls: 8000,
  Nsls: 6000,
};

const CIRCULAR_BORED: DesignInput = {
  ...REFERENCE_INPUT,
  standard: 'TCVN',
  concreteCap: 35,
  concretePile: 35,
  steel: 400,
  pileShape: 'CIRCULAR',
  pileType: 'BORED',
  D: 800,
  arrangement: 'P4',
  sx: 2400,
  sy: 2400,
  piles: generatePiles('P4', 2400, 2400),
  autoSize: true,
  H: 1800,
  Nuls: 14000,
  Nsls: 10500,
  Mx: 300,
  My: 500,
};

/** P4 with a large M_y: the two piles at −x go into tension (no strut, PILE_TENSION). */
const TENSION: DesignInput = {
  ...REFERENCE_INPUT,
  arrangement: 'P4',
  piles: generatePiles('P4', 1900, 1900),
  autoSize: true,
  Nuls: 4600,
  Nsls: 3450,
  My: 6000,
  Mx: 200,
};

/** Light load on the EC2 reference: T ≤ 0.5·T_b,cr everywhere, EC2 has no nominal bursting bars. */
const NO_BURST: DesignInput = { ...REFERENCE_INPUT, Nuls: 400, Nsls: 300 };

/** Two piles on the y axis: no tie force along x (T_X = 0), the X bottom steel is the engine's 1 nominal bar. */
const NO_TIE_X: DesignInput = {
  ...REFERENCE_INPUT,
  arrangement: 'CUSTOM',
  piles: numberPiles([
    { x: 0, y: -900 },
    { x: 0, y: 900 },
  ]),
  autoSize: true,
};

const CASES: { label: string; input: DesignInput }[] = [
  { label: 'REFERENCE_INPUT', input: REFERENCE_INPUT },
  ...PRESETS.map((p) => ({ label: `preset ${p.id}`, input: p.input })),
  ...(['EC2', 'TCVN', 'AS3600', 'ACI318'] as StandardId[]).map((s) => ({ label: `standard ${s}`, input: withStandard(s) })),
  ...(['P2', 'P3', 'P4', 'P5', 'P6', 'P8', 'P9'] as ArrangementId[]).map((a) => ({ label: `arrangement ${a}`, input: withArrangement(a) })),
  { label: 'CUSTOM layout', input: CUSTOM },
  { label: 'circular bored piles', input: CIRCULAR_BORED },
  { label: 'pile in tension', input: TENSION },
  { label: 'no bursting bars', input: NO_BURST },
  { label: 'no tie force along x', input: NO_TIE_X },
];

// ═════════════════════════════════════════════════════════════════════════════
// Helpers
// ═════════════════════════════════════════════════════════════════════════════

function relClose(a: number, b: number, rel = 1e-9) {
  return Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b)) + 1e-9;
}

function build(input: DesignInput): { result: DesignResult; model: BimModel } {
  const result = calculate(input);
  expect(result.ok, JSON.stringify(result.errors)).toBe(true);
  const model = buildBimModel(result);
  expect(model).not.toBeNull();
  return { result, model: model as BimModel };
}

const ofCat = (model: BimModel, c: BimCategory) => model.elements.filter((e) => e.category === c);
const propBy = (el: BimElement, symbol: string) => el.props.find((p) => p.symbol === symbol);

/** Every number reachable from the model (except the engine result itself) must be finite. */
function nonFinitePaths(v: unknown, path: string, out: string[]) {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) out.push(path);
    return;
  }
  if (Array.isArray(v)) {
    v.forEach((x, i) => nonFinitePaths(x, `${path}[${i}]`, out));
    return;
  }
  if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      if (path === '' && k === 'result') continue;
      nonFinitePaths(x, path ? `${path}.${k}` : k, out);
    }
  }
}

/** Every string reachable from the model (except the engine result itself). */
function stringsOf(v: unknown, out: string[]) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => stringsOf(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'result') stringsOf(x, out);
}
/** A number followed by a unit with an ordinary (breakable) space — spec §14 wants a no-break space there. */
const LOOSE_UNIT = /\d (?:mm|m|m²|m³|kg|kN|MPa|ngày|days?)(?![\p{L}\d])/u;
/**
 * Markup renderSymbol would show wrongly: a bare '_' / '^' (only the next character is subscripted, "A_req" → A_r eq)
 * or a possessive "'s" (renderSymbol turns ASCII apostrophes into primes).
 */
const BAD_MARKUP = /[_^](?!\{)|'s(?![\p{L}\d])/u;
/** Vietnamese-only letters: a symbol is shown in both languages, so it must not use them. */
const VI_LETTER = /[đăâêôơưàáạảãầấậẩẫằắặẳẵèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/iu;

const barKey = (b: BarSpec) => `${b.axis}|${b.center.map((c) => c.toFixed(9)).join(',')}|${b.length.toFixed(9)}`;
const RANK: Record<CheckStatus, number> = { ok: 0, warn: 1, fail: 2 };

// ═════════════════════════════════════════════════════════════════════════════
// Invariants over every case
// ═════════════════════════════════════════════════════════════════════════════

describe('buildBimModel — invariants', () => {
  it('returns null for an invalid result', () => {
    const bad = calculate({ ...REFERENCE_INPUT, H: -1 });
    expect(bad.ok).toBe(false);
    expect(buildBimModel(bad)).toBeNull();
  });

  for (const { label, input } of CASES) {
    describe(label, () => {
      const { result, model } = build(input);
      const scene = buildSceneModel(result);
      if (!scene) throw new Error('scene');
      const active = result.piles.filter((p) => p.active);

      it('has unique ids, a complete byId and category order', () => {
        const ids = model.elements.map((e) => e.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(Object.keys(model.byId).length).toBe(ids.length);
        for (const el of model.elements) expect(model.byId[el.id]).toBe(el);
        const ranks = model.elements.map((e) => BIM_CATEGORIES.indexOf(e.category));
        for (let i = 1; i < ranks.length; i++) expect(ranks[i]).toBeGreaterThanOrEqual(ranks[i - 1]);
      });

      it('has the expected element count per category', () => {
        const nPiles = result.piles.length;
        expect(ofCat(model, 'site').length).toBe(1);
        expect(ofCat(model, 'excavation').length).toBe(1);
        expect(ofCat(model, 'pile').length).toBe(nPiles);
        expect(ofCat(model, 'pileHead').length).toBe(nPiles);
        expect(ofCat(model, 'lean').length).toBe(1);
        expect(ofCat(model, 'bottomX').length).toBe(result.bottom.X.rows.filter((r) => r.n > 0).length);
        expect(ofCat(model, 'bottomY').length).toBe(result.bottom.Y.rows.filter((r) => r.n > 0).length);
        const bx = result.burst.X;
        const by = result.burst.Y;
        expect(ofCat(model, 'burstX').length).toBe(bx.perLayer > 0 ? bx.layers : 0);
        expect(ofCat(model, 'burstY').length).toBe(by.perLayer > 0 ? by.layers : 0);
        expect(ofCat(model, 'formwork').length).toBe(1);
        expect(ofCat(model, 'cap').length).toBe(1);
        expect(ofCat(model, 'column').length).toBe(1);
        expect(ofCat(model, 'strut').length).toBe(active.length);
        expect(ofCat(model, 'force').length).toBe(active.length);
        expect(ofCat(model, 'tie').length).toBe(1);
        expect(ofCat(model, 'node').length).toBe(scene.stm.topLinks.length > 0 ? 2 : 1);
        const kinds = new Set<MachineKind>(model.activities.flatMap((a) => a.machines));
        expect(ofCat(model, 'machine').map((e) => (e.geometry.kind === 'machine' ? e.geometry.machine : null)).sort()).toEqual([...kinds].sort());
        expect(model.totals.elements).toBe(model.elements.filter((e) => e.category !== 'site' && e.category !== 'machine').length);
        // marks follow the contract
        expect(model.byId['pile:P1'].mark).toBe('P1');
        if (ofCat(model, 'bottomX').length) expect(model.byId['bottomX:R1'].mark).toBe('TĐX-1');
        if (ofCat(model, 'burstX').length) expect(model.byId['burstX:L1'].mark).toBe('BX-1');
        if (ofCat(model, 'burstY').length) expect(model.byId['burstY:L1'].mark).toBe('BY-1');
      });

      it('keeps every number finite', () => {
        const bad: string[] = [];
        nonFinitePaths(model, '', bad);
        expect(bad).toEqual([]);
      });

      it('keeps windows inside [0, 1]', () => {
        for (const el of model.elements) {
          const ws = [el.window, ...(el.removedBy ? [el.removedBy.window] : [])];
          for (const [a, b] of ws) {
            expect(a).toBeGreaterThanOrEqual(0);
            expect(b).toBeLessThanOrEqual(1);
            expect(b).toBeGreaterThanOrEqual(a);
          }
        }
        expect(model.byId.formwork.removedBy).toEqual({ activityId: 'strip', window: [0.6, 1] });
        expect(model.byId['pileHead:P1'].removedBy?.activityId).toBe('pileHead');
        expect(model.byId['pileHead:P1'].activityId).toBe('piling');
        expect(model.byId['pileHead:P1'].window).toEqual(model.byId['pile:P1'].window);
        expect(model.byId.site.activityId).toBeNull();
      });

      it('has a contiguous schedule in ACTIVITY_ORDER with half-day durations', () => {
        expect(model.activities.map((a) => a.id)).toEqual([...ACTIVITY_ORDER]);
        let t = 0;
        model.activities.forEach((a, i) => {
          expect(a.wbs).toBe(String(i + 1));
          expect(a.start).toBe(t);
          expect(a.duration).toBeGreaterThanOrEqual(0.5);
          expect(Number.isInteger(a.duration * 2)).toBe(true);
          t += a.duration;
          for (const id of a.elementIds) {
            const el = model.byId[id];
            expect(el, id).toBeDefined();
            expect(el.activityId === a.id || el.removedBy?.activityId === a.id).toBe(true);
          }
        });
        expect(model.duration).toBe(t);
        // every element with an activity is listed by it
        for (const el of model.elements) {
          if (el.activityId) expect(model.activities.find((a) => a.id === el.activityId)?.elementIds).toContain(el.id);
        }
      });

      it('splits the §13 cost exactly over the activities', () => {
        const total = costOf(result, DEFAULT_VN_COST_RATES).total;
        const sum = model.activities.reduce((s, a) => s + a.cost, 0);
        expect(relClose(sum, total)).toBe(true);
        expect(model.totals.cost).toBe(total);
        for (const a of model.activities) {
          if (!['excavation', 'formwork', 'bottom', 'burst', 'pour'].includes(a.id)) expect(a.cost).toBe(0);
        }
      });

      it('takes steel and concrete from the engine', () => {
        const q = result.quantities;
        const steel = model.elements.reduce((s, e) => s + (e.steelKg ?? 0), 0);
        expect(relClose(steel, q.bottomSteelKg + q.burstSteelKg)).toBe(true);
        const bottom = [...ofCat(model, 'bottomX'), ...ofCat(model, 'bottomY')].reduce((s, e) => s + (e.steelKg ?? 0), 0);
        expect(relClose(bottom, q.bottomSteelKg)).toBe(true);
        expect(model.byId.cap.concreteM3).toBe(q.concreteM3);
        expect(model.totals.concreteM3).toBe(q.concreteM3);
        expect(model.totals.steelKg).toBe(q.bottomSteelKg + q.burstSteelKg);
      });

      it('lays out the bars exactly as the analysis 3D view', () => {
        const bars = (c: BimCategory) => ofCat(model, c).flatMap((e) => (e.geometry.kind === 'bars' ? e.geometry.bars : []));
        expect(bars('bottomX')).toEqual(scene.bottomX.bars);
        expect(bars('bottomY')).toEqual(scene.bottomY.bars);
        expect(bars('burstX').map(barKey).sort()).toEqual(scene.burstX.bars.map(barKey).sort());
        expect(bars('burstY').map(barKey).sort()).toEqual(scene.burstY.bars.map(barKey).sort());
        // one element per row with row.n bars, rows bottom-up
        const rowsX = result.bottom.X.rows.filter((r) => r.n > 0);
        ofCat(model, 'bottomX').forEach((el, k) => {
          if (el.geometry.kind !== 'bars') throw new Error('bars');
          expect(el.geometry.bars.length).toBe(rowsX[k].n);
          expect(el.geometry.radius).toBe(scene.bottomX.radius);
        });
        for (const c of ['burstX', 'burstY'] as const) {
          const zs = ofCat(model, c).map((e) => (e.geometry.kind === 'bars' ? e.geometry.bars[0]?.center[1] ?? 0 : 0));
          for (let i = 1; i < zs.length; i++) expect(zs[i]).toBeGreaterThan(zs[i - 1]);
        }
      });

      it('reproduces the engine numbers of the struts', () => {
        for (const p of active) {
          const el = model.byId[`strut:${p.id}`];
          expect(el).toBeDefined();
          expect(el.ratio).toBe(p.strut.ratio);
          expect(el.pileId).toBe(p.id);
          expect(propBy(el, 'θ')?.value).toBe(`${fmt((p.theta * 180) / Math.PI, 2)}°`);
          expect(propBy(el, 'C')?.value).toBe(`${fmt(p.C, 1)}${NBSP}kN`);
          expect(propBy(el, 'σ')?.value).toBe(`${fmt(p.strut.sigma, 2)}${NBSP}MPa`);
          expect(propBy(el, 'σ_{lim}')?.value).toBe(`${fmt(p.strut.limit, 2)}${NBSP}MPa`);
          const ratio = propBy(el, 'σ/σ_{lim}');
          const check = result.checks.find((c) => c.id === `strut.${p.id}`);
          expect(ratio?.value).toBe(fmt(p.strut.ratio, 3));
          expect(ratio?.status).toBe(check?.status);
          expect(ratio?.clause).toBe(check?.clause);
          const s = scene.struts.find((x) => x.id === p.id);
          if (el.geometry.kind !== 'strut' || !s) throw new Error('strut');
          expect(el.geometry.quaternion).toEqual(s.quaternion);
          expect(el.geometry.profile).toEqual(s.profile);
          expect(el.geometry.mid).toEqual(s.mid);
        }
      });

      it('takes statuses from the engine checks', () => {
        const byId = new Map(result.checks.map((c) => [c.id, c]));
        for (const el of model.elements) {
          for (const id of el.checkIds ?? []) expect(byId.has(id), id).toBe(true);
          if (!el.checkIds?.length) continue;
          let worst: CheckStatus = 'ok';
          for (const id of el.checkIds) {
            const s = (byId.get(id) as { status: CheckStatus }).status;
            if (RANK[s] > RANK[worst]) worst = s;
          }
          const tension = el.category === 'pile' && !result.piles.find((p) => p.id === el.pileId)?.active;
          expect(el.status).toBe(tension && worst === 'ok' ? 'warn' : worst);
        }
        for (const p of result.piles.filter((x) => !x.active)) {
          const el = model.byId[`pile:${p.id}`];
          expect(el.status === 'warn' || el.status === 'fail').toBe(true);
          expect(el.props.some((r) => r.clause === 'TCVN 10304:2025 8.8' && r.status === 'warn')).toBe(true);
          expect(model.byId[`strut:${p.id}`]).toBeUndefined();
        }
      });

      it('draws bursting arrows proportional to T, largest ≈ 0.35·H', () => {
        const H = result.input.H * MM;
        let longest = 0;
        let tMax = 0;
        for (const p of active) {
          tMax = Math.max(tMax, p.burst.inPlane.T, p.burst.outPlane.T);
          const el = model.byId[`force:${p.id}`];
          const strut = model.byId[`strut:${p.id}`];
          if (el.geometry.kind !== 'arrows' || strut.geometry.kind !== 'strut') throw new Error('arrows');
          const g = strut.geometry;
          const dir = [g.bottom[0] - g.top[0], g.bottom[1] - g.top[1], g.bottom[2] - g.top[2]];
          const dl = Math.hypot(dir[0], dir[1], dir[2]);
          const expected = (p.burst.inPlane.T > 0 ? 2 : 0) + (p.burst.outPlane.T > 0 ? 2 : 0);
          expect(el.geometry.arrows.length).toBe(expected);
          for (const a of el.geometry.arrows) {
            expect(Math.hypot(...a.dir)).toBeCloseTo(1, 9);
            // perpendicular to the strut
            expect((a.dir[0] * dir[0] + a.dir[1] * dir[1] + a.dir[2] * dir[2]) / dl).toBeCloseTo(0, 9);
            expect(a.origin).toEqual(g.mid);
            expect(a.force).toBe(a.plane === 'in' ? p.burst.inPlane.T : p.burst.outPlane.T);
            if (a.plane === 'out') expect(a.dir[1]).toBeCloseTo(0, 12);
            longest = Math.max(longest, a.length);
          }
        }
        if (tMax > 0) expect(longest).toBeCloseTo(0.35 * H, 9);
      });

      it('lays out an illustrative site without overlaps', () => {
        const site = model.site;
        expect(site.groundY).toBeCloseTo((result.input.H + 500) * MM, 12);
        expect(site.pit.floorY).toBeCloseTo(-0.1, 12);
        expect(site.pit.slope).toBe(0.5);
        const depth = site.groundY - site.pit.floorY;
        const top = { x0: site.pit.x0 - 0.5 * depth, x1: site.pit.x1 + 0.5 * depth, z0: site.pit.z0 - 0.5 * depth, z1: site.pit.z1 + 0.5 * depth };
        expect(site.fence.x0).toBeCloseTo(top.x0 - 9, 9);
        expect(site.fence.z1).toBeCloseTo(top.z1 + 9, 9);
        expect(site.road.z1).toBeLessThanOrEqual(site.fence.z0);
        expect(site.road.z1 - site.road.z0).toBeCloseTo(7, 9);
        expect(site.trees.length).toBeGreaterThanOrEqual(14);
        expect(site.trees.length).toBeLessThanOrEqual(20);
        for (const t of site.trees) {
          expect(t.scale).toBeGreaterThanOrEqual(0.8);
          expect(t.scale).toBeLessThanOrEqual(1.3);
          const inside = t.at[0] > site.fence.x0 && t.at[0] < site.fence.x1 && t.at[2] > site.fence.z0 && t.at[2] < site.fence.z1;
          expect(inside).toBe(false);
          const onRoad = t.at[2] > site.road.z0 && t.at[2] < site.road.z1;
          expect(onRoad).toBe(false);
        }
        const dist = (x: number, z: number, r: { x0: number; x1: number; z0: number; z1: number }) =>
          Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
        const office = {
          x0: site.office.center[0] - site.office.size[0] / 2,
          x1: site.office.center[0] + site.office.size[0] / 2,
          z0: site.office.center[2] - site.office.size[2] / 2,
          z1: site.office.center[2] + site.office.size[2] / 2,
        };
        expect(office.x0).toBeGreaterThan(site.fence.x0);
        expect(office.x1).toBeLessThan(site.fence.x1);
        expect(office.z0).toBeGreaterThan(site.fence.z0);
        const slots: MachineKind[] = ['pileRig', 'crane', 'pumpTruck', 'mixerTruck', 'excavator', 'dumpTruck'];
        expect(site.stations.drillRig.position).toEqual(site.stations.pileRig.position);
        for (const k of slots) {
          const s = site.stations[k];
          const r = MACHINE_RADIUS_M[k];
          expect(s.position[1]).toBe(site.groundY);
          expect(dist(s.position[0], s.position[2], top)).toBeGreaterThanOrEqual(r + 0.5 - 1e-9);
          expect(dist(s.position[0], s.position[2], office)).toBeGreaterThanOrEqual(r + 0.5 - 1e-9);
          for (const o of slots) {
            if (o === k || !machinesTogether(k, o)) continue;
            const so = site.stations[o];
            expect(Math.hypot(s.position[0] - so.position[0], s.position[2] - so.position[2])).toBeGreaterThanOrEqual(r + MACHINE_RADIUS_M[o] + 0.5 - 1e-9);
          }
          // faces the cap: heading direction (cos h, −sin h) points towards the cap centre
          const cx = ((scene.capX[0] + scene.capX[1]) / 2) * MM;
          const cz = (-(scene.capY[0] + scene.capY[1]) / 2) * MM;
          const fx = Math.cos(s.heading);
          const fz = -Math.sin(s.heading);
          const dx = cx - s.position[0];
          const dz = cz - s.position[2];
          expect((fx * dx + fz * dz) / Math.hypot(dx, dz)).toBeCloseTo(1, 9);
        }
        const sb = site.structureBounds;
        expect(sb.min[1]).toBeCloseTo(-1.5, 9);
        expect(sb.max[1]).toBeCloseTo(scene.column.center[1] + scene.column.size[1] / 2, 9);
        expect(site.siteBounds.max[1]).toBeCloseTo(site.groundY + 14, 9);
        expect(site.siteBounds.radius).toBeGreaterThan(sb.radius);
      });

      it('labels the bursting need from the engine flag (never "T > T_b,cr/2" when T ≤ T_b,cr/2)', () => {
        for (const p of active) {
          const comps = [p.burst.inPlane, p.burst.outPlane];
          const strut = model.byId[`strut:${p.id}`];
          const rows = strut.props.filter((r) => r.label.en === 'In-plane bursting steel' || r.label.en === 'Out-of-plane bursting steel');
          expect(rows.map((r) => r.value)).toEqual(comps.map(burstNeedTxt));
          const force = model.byId[`force:${p.id}`];
          const fRows = force.props.filter((r) => r.label.en === 'In-plane steel' || r.label.en === 'Out-of-plane steel');
          expect(fRows.map((r) => r.value)).toEqual(comps.map(burstNeedTxt));
          comps.forEach((c, i) => {
            const v = rows[i].value as { vi: string; en: string };
            if (c.T <= c.half) expect(v.en).not.toContain('T > ');
            // a component not required alone never reads as a flat "not needed": the direction is decided on the side sum
            expect(v.en.startsWith('This component alone needs no steel')).toBe(!c.required);
            expect(v.vi.startsWith('Riêng thành phần này chưa cần thép')).toBe(!c.required);
            expect(v.en).not.toMatch(/^Not needed/);
          });
        }
      });

      it('shows each 4D schedule once: only machines carry schedule props, one row per activity', () => {
        for (const el of model.elements) {
          const rows = el.props.filter((p) => p.group === 'schedule');
          if (el.category !== 'machine') {
            expect(rows, el.id).toEqual([]);
            continue;
          }
          const kind = el.geometry.kind === 'machine' ? el.geometry.machine : null;
          const uses = model.activities.filter((a) => kind && a.machines.includes(kind));
          expect(rows.map((r) => r.label)).toEqual(uses.map((a) => a.name));
        }
      });

      it('writes symbols in labels, values and tags with the braced markup of renderSymbol', () => {
        const bad: string[] = [];
        for (const el of model.elements) {
          for (const lang of ['vi', 'en'] as const) {
            const texts = [el.tag[lang], el.name[lang]];
            for (const p of el.props) texts.push(p.label[lang], typeof p.value === 'string' ? p.value : p.value[lang]);
            for (const s of texts) if (BAD_MARKUP.test(s)) bad.push(`${el.id}: ${s}`);
          }
          for (const p of el.props) if (p.symbol && (BAD_MARKUP.test(p.symbol) || VI_LETTER.test(p.symbol))) bad.push(`${el.id} symbol: ${p.symbol}`);
        }
        // plain-text places (Gantt tooltip, assumptions list): plain words, no markup at all
        for (const a of model.activities) {
          for (const t of [a.name, a.basis, ...(a.quantity ? [a.quantity.label] : [])]) {
            for (const s of [t.vi, t.en]) if (/[_^{}]|'s(?![\p{L}\d])/u.test(s)) bad.push(`activity ${a.id}: ${s}`);
          }
        }
        for (const t of model.assumptions) {
          for (const s of [t.vi, t.en]) if (/[_^{}]|'s(?![\p{L}\d])|calculate\(\)/u.test(s)) bad.push(`assumption: ${s}`);
        }
        expect(bad).toEqual([]);
      });

      it('lists the area demand first: design / provided for bottom rows, force demand then design / provided for bursting', () => {
        for (const dir of ['X', 'Y'] as const) {
          const b = result.bottom[dir];
          for (const el of ofCat(model, dir === 'X' ? 'bottomX' : 'bottomY')) {
            expect(propBy(el, 'A_{s}/A_{s,prov}')?.value).toBe(`${fmt(b.Adesign, 0)} / ${fmt(b.prov, 0)}${NBSP}mm²`);
          }
          const bl = result.burst[dir];
          for (const el of ofCat(model, dir === 'X' ? 'burstX' : 'burstY')) {
            const force = propBy(el, 'A_{force}');
            const design = propBy(el, 'A_{design}/A_{prov}');
            expect(force?.value).toBe(`${fmt(bl.Aforce, 0)}${NBSP}mm²`);
            expect(design?.value).toBe(`${fmt(bl.Adesign, 0)} / ${fmt(bl.prov, 0)}${NBSP}mm²`);
            expect(el.props[el.props.findIndex((p) => p.symbol === 'A_{force}') + 1]?.symbol).toBe('A_{design}/A_{prov}');
            expect(`${design?.label.vi} ${design?.label.en}`).not.toMatch(/quy đổi ngang|horizontal equivalent/);
          }
        }
      });

      it('tags the pit with its drawn depth and floor, not the §13 cost volume', () => {
        const pit = model.site.pit;
        const depth = `${fmt(model.site.groundY - pit.floorY, 2)}${NBSP}m`;
        const floor = `${fmt(pit.x1 - pit.x0, 2)} × ${fmt(pit.z1 - pit.z0, 2)}${NBSP}m`;
        const tag = model.byId.excavation.tag;
        expect(tag.vi).toBe(`HM · sâu ${depth} · đáy ${floor}`);
        expect(tag.en).toBe(`HM · depth ${depth} · floor ${floor}`);
        expect(`${tag.vi} ${tag.en}`).not.toContain('m³');
      });

      it('writes the selection-card copy once: no mark row, no label + symbol repeat, no display-only row', () => {
        for (const el of model.elements) {
          // the mark is in the card head only
          expect(el.props.some((p) => p.group === 'identity' && p.label.vi === 'Ký hiệu')).toBe(false);
          for (const p of el.props) {
            // a label that already holds its symbol letter does not repeat it after the label
            if (p.symbol === 'x' || p.symbol === 'y') expect(p.label.vi).not.toMatch(/Tọa độ/u);
            expect(p.symbol).not.toBe('L×B×H');
            expect(`${p.label.vi} ${p.label.en}`).not.toMatch(/Tỷ lệ mũi tên|Arrow scale|chỉ để hiển thị|display only/u);
          }
        }
        const exc = model.byId.excavation.props.find((p) => p.symbol === 'V');
        expect(exc?.label).toEqual({ vi: 'Khối lượng đào (tính tiền)', en: 'Excavation volume (costed)' });
        expect(exc?.clause).toBe('1.25·V_{c} · §13');
        const steel = model.byId.cap.props.find((p) => p.label.en === 'Reinforcement')?.value as string;
        expect(steel).not.toMatch(/\bfyk\b/u);
        if (/fyk/u.test(result.materials.steelLabel)) expect(steel).toMatch(/f_\{yk\}/u);
        // display precision of the calculation note: V_c with 2 decimals, the zone as an en-dash range
        expect(propBy(model.byId.cap, 'V')?.value).toBe(`${fmt(result.quantities.concreteM3, 2)}${NBSP}m³`);
        const zone = result.geometry.zone;
        expect(model.byId.cap.props.find((p) => p.label.en === 'Bursting zone')?.value).toBe(`${fmt(zone.zBot, 1)}–${fmt(zone.zTop, 1)}${NBSP}mm`);
      });

      it('gives bar rows and layers short list names that lead with what tells them apart', () => {
        for (const dir of ['X', 'Y'] as const) {
          ofCat(model, dir === 'X' ? 'bottomX' : 'bottomY').forEach((el, k) => {
            expect(el.listName).toEqual({ vi: `Hàng ${k + 1} · phương ${dir}`, en: `Row ${k + 1} · ${dir}` });
            expect(el.name.vi).toBe(`Thép đáy ${dir} · hàng ${k + 1}`);
          });
          ofCat(model, dir === 'X' ? 'burstX' : 'burstY').forEach((el, k) => {
            expect(el.listName).toEqual({ vi: `Lớp ${k + 1} · phương ${dir}`, en: `Layer ${k + 1} · ${dir}` });
          });
        }
        expect(model.byId.tie.listName).toEqual({ vi: 'Thanh giằng đáy', en: 'Bottom ties' });
        for (const el of model.elements) if (el.listName) expect(el.listName.vi.length).toBeLessThanOrEqual(el.name.vi.length);
      });

      it('keeps the English activity names within the Gantt name column (34 characters)', () => {
        for (const a of model.activities) expect(a.name.en.length, a.name.en).toBeLessThanOrEqual(34);
      });

      it('glues every number to its unit with a no-break space (engine texts aside)', () => {
        // texts written by the engine (warnings, check titles, layout notes, material labels) are shown verbatim
        const engine: string[] = [result.materials.capLabel, result.materials.pileLabel, result.materials.steelLabel];
        for (const w of result.warnings) engine.push(w.text.vi, w.text.en);
        for (const c of result.checks) engine.push(c.title.vi, c.title.en);
        for (const n of [...result.burst.X.notes, ...result.burst.Y.notes]) engine.push(n.vi, n.en);
        engine.push(...engine.map(braceMarkup)); // the model braces the engine's symbol markup before display
        const all: string[] = [];
        stringsOf(model, all);
        const loose = [...new Set(all)].filter((s) => LOOSE_UNIT.test(s));
        const own = loose.map((s) => engine.reduce((rest, e) => (e ? rest.split(e).join('') : rest), s));
        expect(own.filter((s) => LOOSE_UNIT.test(s))).toEqual([]);
      });

      it('lists bilingual assumptions and texts', () => {
        expect(model.assumptions.length).toBeGreaterThanOrEqual(8);
        for (const a of model.assumptions) {
          expect(a.vi.length).toBeGreaterThan(0);
          expect(a.en.length).toBeGreaterThan(0);
        }
        for (const el of model.elements) {
          expect(el.name.vi && el.name.en && el.tag.vi && el.tag.en).toBeTruthy();
          for (const p of el.props) {
            expect(p.label.vi && p.label.en).toBeTruthy();
            if (typeof p.value !== 'string') expect(p.value.vi && p.value.en).toBeTruthy();
          }
        }
        for (const a of model.activities) expect(a.name.vi && a.name.en && a.basis.vi && a.basis.en).toBeTruthy();
      });
    });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// Specific cases
// ═════════════════════════════════════════════════════════════════════════════

describe('buildBimModel — specific cases', () => {
  it('reference 2-pile cap: 2 piles, 2 struts, PA3 bottom rows, 4 × 6Φ16 X layers', () => {
    const { result, model } = build(REFERENCE_INPUT);
    expect(ofCat(model, 'pile').length).toBe(2);
    expect(ofCat(model, 'strut').length).toBe(2);
    expect(ofCat(model, 'bottomX').length).toBe(2); // 8Φ25 in 2 rows (spec §15.1)
    expect(result.burst.X.layers).toBe(4);
    expect(ofCat(model, 'burstX').length).toBe(4);
    const l1 = model.byId['burstX:L1'];
    if (l1.geometry.kind !== 'bars') throw new Error('bars');
    expect(l1.geometry.bars.length).toBe(6);
    expect(l1.tag.vi).toContain('BX-1 · 6Φ16');
    // BX-1 is the lowest layer
    expect(l1.geometry.bars[0].center[1]).toBeCloseTo(Math.min(...result.burst.X.z) * MM, 12);
    // square precast piles: boxes from −12 m to 0
    const pile = model.byId['pile:P1'];
    if (pile.geometry.kind !== 'box') throw new Error('box');
    expect(pile.geometry.box.size[1]).toBeCloseTo(12, 12);
    expect(pile.geometry.box.center[1]).toBeCloseTo(-6, 12);
    expect(model.site.cutOffMm).toBe(300);
    // piling: 2 × 0.5 day, piles staggered
    const piling = model.activities.find((a) => a.id === 'piling');
    expect(piling?.duration).toBe(1);
    expect(model.byId['pile:P1'].window).toEqual([0, 0.5]);
    expect(model.byId['pile:P2'].window).toEqual([0.5, 1]);
    expect(piling?.machines).toEqual(['pileRig', 'crane']);
    expect(model.byId['machine:drillRig']).toBeUndefined();
  });

  it('circular bored piles: cylinders, 22 m long, 0.8 m cut-off, drilling rig, 1.5 day per pile', () => {
    const { model } = build(CIRCULAR_BORED);
    const pile = model.byId['pile:P1'];
    if (pile.geometry.kind !== 'cylinder') throw new Error('cylinder');
    expect(pile.geometry.radius).toBeCloseTo(0.4, 12);
    expect(pile.geometry.height).toBeCloseTo(22, 12);
    const head = model.byId['pileHead:P1'];
    if (head.geometry.kind !== 'cylinder') throw new Error('cylinder');
    expect(head.geometry.height).toBeCloseTo(0.8, 12);
    expect(head.geometry.center[1]).toBeCloseTo(0.4, 12);
    const piling = model.activities.find((a) => a.id === 'piling');
    expect(piling?.duration).toBe(6);
    expect(piling?.machines).toEqual(['drillRig', 'crane']);
    expect(model.byId['machine:drillRig']).toBeDefined();
    expect(model.byId['machine:pileRig']).toBeUndefined();
  });

  it('pile in tension: still a pile element, no strut, warning from the engine', () => {
    const { result, model } = build(TENSION);
    const tension = result.piles.filter((p) => !p.active);
    expect(tension.length).toBeGreaterThan(0);
    for (const p of tension) {
      const el = model.byId[`pile:${p.id}`];
      expect(el.status === 'warn' || el.status === 'fail').toBe(true);
      const row = el.props.find((r) => r.clause === 'TCVN 10304:2025 8.8');
      const warning = result.warnings.find((w) => w.code === 'PILE_TENSION' && w.text.en.includes(`Pile ${p.id} `));
      expect(row?.value).toEqual(warning?.text);
      expect(model.byId[`strut:${p.id}`]).toBeUndefined();
      expect(model.byId[`force:${p.id}`]).toBeUndefined();
    }
  });

  it('no bursting bars: no burst elements, burst activity still 0.5 day with no cost', () => {
    const { result, model } = build(NO_BURST);
    expect(result.burst.X.perLayer).toBe(0);
    expect(result.burst.Y.perLayer).toBe(0);
    expect(ofCat(model, 'burstX').length + ofCat(model, 'burstY').length).toBe(0);
    const burst = model.activities.find((a) => a.id === 'burst');
    expect(burst?.duration).toBe(0.5);
    expect(burst?.cost).toBe(0);
    expect(burst?.elementIds).toEqual([]);
  });

  it('bursting layers X and Y are built in increasing elevation', () => {
    const { model } = build(PRESETS[3].input);
    const burst = model.activities.find((a) => a.id === 'burst');
    if (!burst) throw new Error('burst');
    const z = burst.elementIds.map((id) => {
      const g = model.byId[id].geometry;
      return g.kind === 'bars' ? g.bars[0].center[1] : NaN;
    });
    for (let i = 1; i < z.length; i++) expect(z[i]).toBeGreaterThan(z[i - 1]);
    const w = burst.elementIds.map((id) => model.byId[id].window);
    w.forEach(([a, b], i) => {
      expect(a).toBeCloseTo(i / w.length, 12);
      expect(b).toBeCloseTo((i + 1) / w.length, 12);
    });
  });

  it('bottom rows: X bottom-up, then Y, staggered over the activity', () => {
    const { model } = build(PRESETS[2].input);
    const bottom = model.activities.find((a) => a.id === 'bottom');
    if (!bottom) throw new Error('bottom');
    const cats = bottom.elementIds.map((id) => model.byId[id].category);
    const firstY = cats.indexOf('bottomY');
    expect(cats.slice(0, firstY).every((c) => c === 'bottomX')).toBe(true);
    expect(cats.slice(firstY).every((c) => c === 'bottomY')).toBe(true);
    expect(model.byId[bottom.elementIds[bottom.elementIds.length - 1]].window[1]).toBe(1);
  });

  it('durations follow the illustrative productivity rates', () => {
    expect(roundHalfDay(0.01)).toBe(0.5);
    expect(roundHalfDay(0.5)).toBe(0.5);
    expect(roundHalfDay(0.51)).toBe(1);
    expect(roundHalfDay(2)).toBe(2);
    expect(roundHalfDay(Number.NaN)).toBe(0.5);
    const { result, model } = build(PRESETS[5].input);
    const d = Object.fromEntries(model.activities.map((a) => [a.id, a.duration]));
    const q = result.quantities;
    expect(d.setup).toBe(1);
    expect(d.excavation).toBe(roundHalfDay(Math.max(1, (1.25 * q.concreteM3) / 150)));
    expect(d.bottom).toBe(roundHalfDay(Math.max(0.5, q.bottomSteelKg / 1000)));
    expect(d.burst).toBe(roundHalfDay(Math.max(0.5, q.burstSteelKg / 800)));
    expect(d.formwork).toBe(roundHalfDay(Math.max(0.5, q.formworkM2 / 40)));
    expect(d.pour).toBe(roundHalfDay(Math.max(0.5, q.concreteM3 / 200)));
    expect(d.pileHead).toBe(roundHalfDay(Math.max(0.5, 0.25 * result.piles.length)));
    expect([d.lean, d.strip, d.column, d.load]).toEqual([0.5, 2, 2, 1]);
  });

  it('ACI 318: a bursting component required by the standard with T ≤ T_b,cr/2 says so', () => {
    expect(burstNeedTxt({ T: 10, half: 5, required: true }).en).toBe('Steel needed (T > T_{b,cr}/2)');
    expect(burstNeedTxt({ T: 4, half: 5, required: false })).toEqual({
      vi: 'Riêng thành phần này chưa cần thép (T ≤ T_{b,cr}/2) — xem tổng hợp theo phía',
      en: 'This component alone needs no steel (T ≤ T_{b,cr}/2) — see the totals per side',
    });
    expect(burstNeedTxt({ T: 4, half: 5, required: true }).en).toBe('Steel needed: always required by the standard (T ≤ T_{b,cr}/2)');
    const { result, model } = build(withStandard('ACI318'));
    const p = result.piles.find((x) => x.active && x.burst.outPlane.required && x.burst.outPlane.T <= x.burst.outPlane.half);
    expect(p, 'reference cap under ACI: T_out ≤ T_b,cr/2 but required (23.5)').toBeDefined();
    if (!p) return;
    const row = model.byId[`strut:${p.id}`].props.find((r) => r.label.en === 'Out-of-plane bursting steel');
    expect(row).toBeDefined();
    expect((row?.value as { en: string } | undefined)?.en).toContain('always required');
  });

  it('reference cap: the out-of-plane component alone needs no steel, yet direction Y gets bursting bars (side sum)', () => {
    const { result, model } = build(REFERENCE_INPUT);
    expect(result.burst.Y.required).toBe(true);
    expect(ofCat(model, 'burstY').length).toBeGreaterThan(0);
    for (const p of result.piles.filter((x) => x.active)) {
      expect(p.burst.outPlane.required).toBe(false);
      for (const [id, label] of [[`strut:${p.id}`, 'Out-of-plane bursting steel'], [`force:${p.id}`, 'Out-of-plane steel']]) {
        const v = model.byId[id].props.find((r) => r.label.en === label)?.value as { vi: string; en: string } | undefined;
        expect(v?.en).toContain('see the totals per side');
        expect(v?.vi).toContain('xem tổng hợp theo phía');
      }
    }
    // BY-1: the force demand (the analysis page's "A cần") is shown next to the design target and the provided area
    const by1 = model.byId['burstY:L1'];
    expect(propBy(by1, 'A_{force}')?.value).toBe(`${fmt(result.burst.Y.Aforce, 0)}${NBSP}mm²`);
    // only the required steel is placed (26/12/2026): the target is the force demand, the provided area covers it
    expect(result.burst.Y.Adesign).toBe(result.burst.Y.Aforce);
    expect(result.burst.Y.Aforce).toBeLessThan(result.burst.Y.prov);
  });

  it('braces bare engine markup and keeps everything else', () => {
    expect(braceMarkup('Bars per layer governed by the minimum ratio ρ_min = 0.382 % (ACI 318-19 23.5.3).')).toBe(
      'Bars per layer governed by the minimum ratio ρ_{min} = 0.382 % (ACI 318-19 23.5.3).',
    );
    expect(braceMarkup('Cap concrete ≥ B15 (converted B ≈ f_ck/0.8)')).toBe('Cap concrete ≥ B15 (converted B ≈ f_{ck}/0.8)');
    expect(braceMarkup('T ≤ 0.5·T_b,cr: nominal bars')).toBe('T ≤ 0.5·T_{b,cr}: nominal bars');
    expect(braceMarkup('pitch s_max,h and x_1, y_1')).toBe('pitch s_{max,h} and x_{1}, y_{1}');
    expect(braceMarkup("Bars per layer governed by the user's maximum pitch: 250 mm.")).toBe('Bars per layer governed by the user’s maximum pitch: 250 mm.');
    for (const same of ['σ_{1} = 18.40 MPa', "f'c = 40 MPa", "f'_{c}", 'C-C-T PA3', 'a_{c} × b_{c}', '']) expect(braceMarkup(same)).toBe(same);
  });

  it('no tie force along x: the X bottom row is labelled as the 1 nominal bar, Y as the maximum spacing', () => {
    const { result, model } = build(NO_TIE_X);
    expect(result.bottom.X.T).toBe(0);
    expect(result.bottom.X.n).toBe(1);
    const rule = (m: BimModel, id: string) => (m.byId[id].props.find((r) => r.label.en === 'Rule governing the bar count')?.value as { en: string } | undefined)?.en;
    expect(rule(model, 'bottomX:R1')).toBe('Nominal minimum bars (no tie force)');
    const { result: ref, model: refModel } = build(REFERENCE_INPUT); // P2 along x: T_Y = 0
    expect(ref.bottom.Y.T).toBe(0);
    expect(rule(refModel, 'bottomY:R1')).toBe('Nominal bars at the maximum spacing (no tie force)');
  });

  it('places the machines quickly and validly on an oversized site (km-long cap typed by mistake)', () => {
    const { model } = build({ ...REFERENCE_INPUT, autoSize: false, L: 2_000_000, B: 2_000_000 });
    const site = model.site;
    const depth = site.groundY - site.pit.floorY;
    const g = site.pit.slope * depth;
    const top = { x0: site.pit.x0 - g, x1: site.pit.x1 + g, z0: site.pit.z0 - g, z1: site.pit.z1 + g };
    const dist = (x: number, z: number, r: typeof top) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
    const slots: MachineKind[] = ['pileRig', 'crane', 'pumpTruck', 'mixerTruck', 'excavator', 'dumpTruck'];
    for (const k of slots) {
      const s = site.stations[k].position;
      expect(dist(s[0], s[2], top)).toBeGreaterThanOrEqual(MACHINE_RADIUS_M[k] + 0.5 - 1e-9);
      expect(s[0] > site.fence.x0 && s[0] < site.fence.x1 && s[2] > site.fence.z0 && s[2] < site.fence.z1).toBe(true);
      for (const o of slots) {
        if (o === k || !machinesTogether(k, o)) continue;
        const so = site.stations[o].position;
        expect(Math.hypot(s[0] - so[0], s[2] - so[2])).toBeGreaterThanOrEqual(MACHINE_RADIUS_M[k] + MACHINE_RADIUS_M[o] + 0.5 - 1e-9);
      }
    }
  }, 3000);

  it('is deterministic', () => {
    const r = calculate(PRESETS[1].input);
    const a = buildBimModel(r);
    const b = buildBimModel(r);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('machines on site together', () => {
  it('pairs the machines of one activity only', () => {
    expect(machinesTogether('pileRig', 'crane')).toBe(true);
    expect(machinesTogether('drillRig', 'crane')).toBe(true);
    expect(machinesTogether('excavator', 'dumpTruck')).toBe(true);
    expect(machinesTogether('mixerTruck', 'pumpTruck')).toBe(true);
    expect(machinesTogether('crane', 'crane')).toBe(true);
    expect(machinesTogether('pileRig', 'mixerTruck')).toBe(false);
    expect(machinesTogether('excavator', 'pumpTruck')).toBe(false);
    expect(machinesTogether('excavator', 'crane')).toBe(false);
  });

  it('keeps the machines out of the front of the default camera (−X, +Z): none stands beyond the pit on +Z', () => {
    for (const p of PRESETS) {
      const m = buildBimModel(calculate(p.input));
      if (!m) continue;
      const top = m.site.pit.z1 + m.site.pit.slope * (m.site.groundY - m.site.pit.floorY);
      for (const k of ['crane', 'pumpTruck', 'mixerTruck', 'excavator', 'dumpTruck'] as const) {
        expect(m.site.stations[k].position[2], `${p.id} ${k}`).toBeLessThan(top);
      }
    }
  });
});
