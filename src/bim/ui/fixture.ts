/**
 * Hand-made minimal BimModel for the workspace UI tests (the real builder, src/bim/model.ts, is written separately).
 * The engine result is real (calculate(REFERENCE_INPUT)); the elements, schedule and site are a small stand-in that
 * follows the contract of src/bim/types.ts. Used by tests only.
 */
import { REFERENCE_INPUT } from '../../core/defaults';
import { calculate } from '../../core/engine';
import { costOf, DEFAULT_VN_COST_RATES } from '../../core/optimizer';
import type { DesignResult } from '../../core/types';
import { ACTIVITY_ORDER } from '../types';
import type { Activity, ActivityId, BimElement, BimModel, BimSite } from '../types';

const DUR: Record<ActivityId, number> = {
  setup: 1,
  piling: 2,
  excavation: 1.5,
  pileHead: 1,
  lean: 0.5,
  bottom: 1.5,
  burst: 1.5,
  formwork: 1,
  pour: 1,
  strip: 3,
  column: 2,
  load: 2,
};

const NAME: Record<ActivityId, [string, string]> = {
  setup: ['Chuẩn bị mặt bằng, định vị tim cọc', 'Site setup, pile setting-out'],
  piling: ['Ép cọc', 'Pile driving'],
  excavation: ['Đào đất hố móng', 'Pit excavation'],
  pileHead: ['Đập đầu cọc', 'Pile head cut-off'],
  lean: ['Bê tông lót', 'Lean concrete'],
  bottom: ['Lắp thép giằng đáy', 'Bottom tie bars'],
  burst: ['Lắp thép bursting', 'Bursting bars'],
  formwork: ['Lắp ván khuôn thành đài', 'Side formwork'],
  pour: ['Đổ bê tông đài', 'Pour the cap'],
  strip: ['Bảo dưỡng, tháo ván khuôn', 'Curing, strip formwork'],
  column: ['Thi công cột đoạn chờ', 'Column stub'],
  load: ['Truyền lực qua giàn ảo (mô phỏng)', 'Load path through the truss'],
};

const box = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => ({ kind: 'box' as const, box: { center: [cx, cy, cz] as [number, number, number], size: [sx, sy, sz] as [number, number, number] } });

function el(id: string, category: BimElement['category'], mark: string, vi: string, en: string, activityId: ActivityId | null, extra: Partial<BimElement> = {}): BimElement {
  return {
    id,
    category,
    mark,
    name: { vi, en },
    tag: { vi: `${mark} · ${vi}`, en: `${mark} · ${en}` },
    activityId,
    window: [0, 1],
    geometry: box(0, 0.5, 0, 1, 1, 1),
    props: [],
    ...extra,
  };
}

/** The fixture model (fresh object on each call). */
export function fixtureModel(result: DesignResult = calculate(REFERENCE_INPUT)): BimModel {
  const cost = costOf(result, DEFAULT_VN_COST_RATES);
  const costBy: Partial<Record<ActivityId, number>> = {
    excavation: cost.formworkExcavation * 0.6,
    formwork: cost.formworkExcavation * 0.4,
    bottom: (result.quantities.bottomSteelKg / Math.max(1e-9, cost.steelKg)) * cost.steel,
    burst: (result.quantities.burstSteelKg / Math.max(1e-9, cost.steelKg)) * cost.steel,
    pour: cost.concrete,
  };
  let start = 0;
  const activities: Activity[] = ACTIVITY_ORDER.map((id, i) => {
    const a: Activity = {
      id,
      wbs: String(i + 1),
      name: { vi: NAME[id][0], en: NAME[id][1] },
      start,
      duration: DUR[id],
      machines: id === 'excavation' ? ['excavator', 'dumpTruck'] : id === 'pour' ? ['mixerTruck', 'pumpTruck'] : [],
      quantity: id === 'pour' ? { value: result.quantities.concreteM3, digits: 2, unit: 'm³', label: { vi: 'Bê tông đài', en: 'Cap concrete' } } : null,
      cost: costBy[id] ?? 0,
      basis: { vi: 'Giả định minh họa', en: 'Illustrative assumption' },
      elementIds: [],
    };
    start += DUR[id];
    return a;
  });
  const duration = start;

  const [p1, p2] = result.piles;
  const elements: BimElement[] = [
    el('site', 'site', 'CT', 'Công trường', 'Site', null, { geometry: { kind: 'site' } }),
    el('excavation', 'excavation', 'HM', 'Hố đào móng', 'Foundation pit', 'excavation', { geometry: { kind: 'pit' } }),
    el(`pile:${p1.id}`, 'pile', p1.id, `Cọc ${p1.id}`, `Pile ${p1.id}`, 'piling', {
      window: [0, 0.5],
      pileId: p1.id,
      geometry: { kind: 'cylinder', center: [p1.x / 1000, -2, -p1.y / 1000], radius: 0.2, height: 4 },
      props: [
        { group: 'forces', label: { vi: 'Phản lực ULS', en: 'ULS reaction' }, symbol: 'R_{ULS}', value: `${p1.R.toFixed(0)} kN` },
        { group: 'checks', label: { vi: 'Thanh chống', en: 'Strut' }, symbol: 'σ_{c}', value: '6.10 MPa', status: 'ok', clause: 'EN 1992-1-1 6.5.2' },
      ],
      status: 'ok',
      ratio: 0.53,
    }),
    el(`pile:${p2.id}`, 'pile', p2.id, `Cọc ${p2.id}`, `Pile ${p2.id}`, 'piling', { window: [0.5, 1], pileId: p2.id, status: 'warn', ratio: 0.9 }),
    el(`pileHead:${p1.id}`, 'pileHead', `ĐC-${p1.id}`, 'Đầu cọc cần đập', 'Pile cut-off', 'piling', { removedBy: { activityId: 'pileHead', window: [0, 0.5] } }),
    el('lean', 'lean', 'BTL', 'Bê tông lót', 'Lean concrete', 'lean'),
    el('bottomX:R1', 'bottomX', 'TĐX-1', 'Thép đáy X hàng 1', 'Bottom X row 1', 'bottom', {
      window: [0, 0.5],
      steelKg: result.quantities.bottomSteelKg * 0.6,
      geometry: { kind: 'bars', phi: 25, radius: 0.0125, bars: [{ center: [0, 0.1, 0], length: 3, axis: 'x' }] },
    }),
    el('bottomY:R1', 'bottomY', 'TĐY-1', 'Thép đáy Y hàng 1', 'Bottom Y row 1', 'bottom', { window: [0.5, 1], steelKg: result.quantities.bottomSteelKg * 0.4 }),
    el('burstX:L1', 'burstX', 'BX-1', 'Thép bursting X lớp 1', 'Bursting X layer 1', 'burst', { window: [0, 0.5], steelKg: result.quantities.burstSteelKg * 0.5 }),
    el('burstY:L1', 'burstY', 'BY-1', 'Thép bursting Y lớp 1', 'Bursting Y layer 1', 'burst', { window: [0.5, 1], steelKg: result.quantities.burstSteelKg * 0.5 }),
    el('formwork', 'formwork', 'VK', 'Ván khuôn thành đài', 'Cap side formwork', 'formwork', { removedBy: { activityId: 'strip', window: [0.5, 1] } }),
    el('cap', 'cap', 'Đ1', 'Đài cọc', 'Pile cap', 'pour', { concreteM3: result.quantities.concreteM3, geometry: box(0, 0.65, 0, 3.3, 1.3, 0.7) }),
    el('column', 'column', 'C1', 'Cột đoạn chờ', 'Column stub', 'column'),
    el(`strut:${p1.id}`, 'strut', `S-${p1.id}`, `Thanh chống ${p1.id}`, `Strut ${p1.id}`, 'load', {
      window: [0, 0.6],
      ratio: 0.534,
      status: 'ok',
      geometry: { kind: 'strut', top: [-0.3, 1.1, 0], bottom: [-1.05, 0.05, 0], mid: [-0.675, 0.575, 0], length: 1.3, quaternion: [0, 0, 0, 1], profile: { w0: 400, w1: 400, wm: 600, b0: 400, b1: 400, bm: 600 } },
    }),
    el('tie', 'tie', 'GĐ', 'Thanh giằng đáy', 'Bottom tie', 'load', { window: [0.2, 0.8] }),
    el('node', 'node', 'N', 'Nút giàn ảo', 'STM nodes', 'load', { window: [0, 0.4] }),
    el(`force:${p1.id}`, 'force', `F-${p1.id}`, `Lực bursting ${p1.id}`, `Bursting force ${p1.id}`, 'load', { window: [0.6, 1] }),
    el('machine:excavator', 'machine', 'MX', 'Máy đào', 'Excavator', null, { geometry: { kind: 'machine', machine: 'excavator' } }),
  ];
  for (const e of elements) if (e.activityId) activities.find((a) => a.id === e.activityId)?.elementIds.push(e.id);

  const site: BimSite = {
    groundY: 1.8,
    pit: { x0: -2.5, x1: 2.5, z0: -1.5, z1: 1.5, floorY: -0.1, slope: 0.5 },
    fence: { x0: -15, x1: 15, z0: -12, z1: 12 },
    gate: { x: 0, width: 5 },
    road: { x0: -20, x1: 20, z0: 12, z1: 18 },
    office: { center: [10, 2.8, -8], size: [6, 2.4, 2.4] },
    trees: [{ at: [-12, 1.8, -10], scale: 1 }],
    stations: {
      excavator: { position: [-4, 1.8, 3], heading: 0 },
      dumpTruck: { position: [6, 1.8, 8], heading: Math.PI },
      pileRig: { position: [-5, 1.8, -3], heading: 0 },
      drillRig: { position: [-5, 1.8, -3], heading: 0 },
      crane: { position: [7, 1.8, -5], heading: 0 },
      mixerTruck: { position: [4, 1.8, 9], heading: 0 },
      pumpTruck: { position: [-3, 1.8, 8], heading: 0 },
    },
    pileLengthMm: 8000,
    cutOffMm: 600,
    leanMm: 100,
    structureBounds: { min: [-1.7, -1.5, -0.6], max: [1.7, 2.2, 0.6], center: [0, 0.35, 0], radius: 2.5 },
    siteBounds: { min: [-20, -2, -12], max: [20, 6, 18], center: [0, 2, 3], radius: 26 },
  };

  return {
    result,
    elements,
    byId: Object.fromEntries(elements.map((e) => [e.id, e])),
    activities,
    duration,
    site,
    totals: {
      concreteM3: result.quantities.concreteM3,
      steelKg: result.quantities.bottomSteelKg + result.quantities.burstSteelKg,
      cost: cost.total,
      elements: elements.filter((e) => e.category !== 'site' && e.category !== 'machine').length,
    },
    assumptions: [
      { vi: 'Thời lượng các công tác là giả định minh họa.', en: 'Activity durations are illustrative assumptions.' },
      { vi: 'Mặt đất tự nhiên cao hơn đỉnh đài 0.5 m.', en: 'Natural ground is 0.5 m above the cap top.' },
    ],
  };
}
