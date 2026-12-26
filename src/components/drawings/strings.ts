/**
 * Local string table of the 2D drawings (vi default, en). Markup in drawing texts:
 *   `_{…}` = subscript; numbers are set in JetBrains Mono automatically (see splitRich in svgMath.ts).
 */
import type { Lang } from '../../core/types';

export interface DrawingStrings {
  planTitle: string;
  planSub: string;
  elevTitle: string;
  elevSub: string;
  secATitle: string;
  secASub: (y: string) => string;
  secBTitle: string;
  secBSub: (x: string) => string;
  /** One-line caption of each view, on the left of its toolbar (what the drawing shows). */
  captions: { plan: string; elev: string; secA: string; secB: string };
  zoomOut: string;
  zoomIn: string;
  fit: string;
  zoomLevel: string;
  stageHint: string;
  dragHint: string;
  ghostTag: string;
  empty: string;
  emptyPlan: string;
  nodeCCC: string;
  nodeCCT: string;
  layers: (layers: number, per: number, phi: number) => string;
  layersPitch: (layers: number, per: number, phi: number, pitch: string) => string;
  burstX2: string;
  burstY2: string;
  /** Y bars spread by zones over the strut projections (26/12/2026). */
  burstY2Zones: string;
  /** Bar pitch mark: "a413" / "@413". */
  pitchMark: (pitch: string) => string;
  bottomRows: (rows: number, n: number, phi: number) => string;
  bottomRowsMixed: (rows: number, ns: number[], phi: number) => string;
  bottomBars: (n: number, phi: number, pitch: string) => string;
  bottomX2: string;
  bottomY2: string;
  bottomY2Nominal: string;
  zone: string;
  note: string;
  trueAngle: string;
  tension: string;
  quickMid: string;
  quickEdge: string;
  quickOut: string;
  quickRow: string;
  quickPile: string;
  quickStrut: string;
  quickCol: string;
  cutY: string;
  cutX: string;
  quickGroup: string;
  /** Tooltip of a quick position that cycles: pressed again, it moves to the next pile axis / pile row. */
  quickNextPile: string;
  quickNextRow: string;
  layerGroup: string;
  layerBottom: string;
  layerBurst: string;
  layerStrut: string;
  pileButton: (ids: string, r: string) => string;
  drawingLabel: (title: string) => string;
  centroid: string;
  /** Text inside the bursting zone when no bursting bar is needed. */
  noBurst: string;
  /** Note under the plan. */
  planNote: string;
  /** Note under the plan when some piles carry tension. */
  tensionNote: string;
  /** Accessible name of the strut band of a pile on the plan. */
  strutOf: (id: string, c: string) => string;
  legend: {
    bottom: string;
    burstL: string;
    burstB: string;
    strut: string;
    strutPlan: string;
    tie: string;
    zone: string;
    tensionPile: string;
    cut: string;
  };
}

export const STR: Record<Lang, DrawingStrings> = {
  vi: {
    planTitle: 'MẶT BẰNG',
    planSub: 'Đài · cọc · hình chiếu thanh chống · cốt thép · đơn vị mm',
    elevTitle: 'MẶT ĐỨNG',
    elevSub: 'Sơ đồ STM · thép bố trí · vùng rải bursting',
    secATitle: 'MẶT CẮT A–A',
    secASub: (y) => `Cắt theo phương L tại y = ${y} mm`,
    secBTitle: 'MẶT CẮT B–B',
    secBSub: (x) => `Cắt theo phương B tại x = ${x} mm`,
    captions: {
      plan: 'Đài, cột, cọc, hình chiếu thanh chống, thép đáy và vết cắt. Nhấn vào cọc để đánh dấu.',
      elev: 'Mặt đứng theo phương L: lực truyền từ cột qua thanh chống xuống cọc, thép đáy là thanh giằng.',
      secA: 'Cắt theo phương L tại cao độ y đã chọn.',
      secB: 'Cắt theo phương B tại vị trí x đã chọn.',
    },
    zoomOut: 'Thu nhỏ',
    zoomIn: 'Phóng to',
    fit: 'Vừa khung',
    zoomLevel: 'Mức phóng',
    stageHint: 'Bản vẽ. Phím + và − để thu phóng, phím mũi tên để dời hình, phím 0 để vừa khung.',
    dragHint: 'Kéo để dời hình · Ctrl + cuộn để thu phóng',
    ghostTag: 'Đang xem trước phương án',
    empty: 'Sửa các ô đang báo lỗi để xem bản vẽ.',
    emptyPlan: 'Chưa vẽ được mặt bằng: kiểm tra kích thước đài, cột và cọc.',
    nodeCCC: 'Nút C-C-C',
    nodeCCT: 'Nút C-C-T',
    layers: (l, n, p) => `${l} lớp × ${n}Φ${p}`,
    layersPitch: (l, n, p, a) => `${l} lớp × ${n}Φ${p} a${a}`,
    burstX2: 'Bursting phương L · đã quy đổi ngang',
    burstY2: 'Bursting phương B · rải suốt chiều dài L',
    burstY2Zones: 'Bursting phương B · rải đều trên thanh chống',
    pitchMark: (a) => `a${a}`,
    bottomRows: (r, n, p) => `${r} hàng × ${n}Φ${p}`,
    bottomRowsMixed: (r, ns, p) => `${r} hàng (${ns.join(' + ')})Φ${p}`,
    bottomBars: (n, p, a) => `${n}Φ${p} a${a}`,
    bottomX2: 'Thép dọc đáy đài',
    bottomY2: 'Thép đáy phương B',
    bottomY2Nominal: 'Thép đáy phương B · cấu tạo',
    zone: 'vùng rải',
    note: 'Thép bursting thể hiện dạng thanh ngang: bursting đã quy đổi ngang (phương L: A_{ngang} = A_{s} / sinθ).',
    trueAngle: 'thực',
    tension: 'kéo',
    quickMid: 'Giữa đài',
    quickEdge: 'Thanh biên',
    quickOut: 'Ngoài cột',
    quickRow: 'Hàng cọc',
    quickPile: 'Tim cọc',
    quickStrut: 'Giữa thanh chống',
    quickCol: 'Tim cột',
    cutY: 'Vị trí mặt cắt A–A theo y',
    cutX: 'Vị trí mặt cắt B–B theo x',
    quickGroup: 'Vị trí nhanh',
    quickNextPile: 'Bấm lại để chuyển sang tim cọc kế tiếp',
    quickNextRow: 'Bấm lại để chuyển sang hàng cọc kế tiếp',
    layerGroup: 'Lớp hiển thị',
    layerBottom: 'Thép đáy',
    layerBurst: 'Bursting',
    layerStrut: 'Thanh chống',
    pileButton: (ids, r) => `Cọc ${ids}, R = ${r} kN`,
    drawingLabel: (t) => `Bản vẽ ${t.toLowerCase()}`,
    centroid: 'Trọng tâm nhóm cọc',
    noBurst: 'Không cần thép bursting: T ≤ 0.5·T_{b,cr}',
    planNote: 'Thanh chống vẽ theo hình chiếu bằng, bề rộng dải tỉ lệ với lực C · đơn vị mm.',
    tensionNote: 'Cọc viền đỏ nét đứt chịu kéo (R ≤ 0): không tạo thanh chống, cần liên kết cứng với đài.',
    strutOf: (id, c) => `Thanh chống cọc ${id}, C = ${c}`,
    legend: {
      bottom: 'Thép đáy',
      burstL: 'Bursting phương L (đã quy đổi ngang)',
      burstB: 'Bursting phương B',
      strut: 'Thanh chống (dạng chai)',
      strutPlan: 'Thanh chống (bề rộng theo C)',
      tie: 'Thanh giằng',
      zone: 'Vùng rải bursting',
      tensionPile: 'Cọc chịu kéo',
      cut: 'Vết cắt',
    },
  },
  en: {
    planTitle: 'PLAN',
    planSub: 'Cap · piles · strut projections · reinforcement · mm',
    elevTitle: 'ELEVATION',
    elevSub: 'Strut-and-tie model · detailed bars · bursting zone',
    secATitle: 'SECTION A–A',
    secASub: (y) => `Cut along L at y = ${y} mm`,
    secBTitle: 'SECTION B–B',
    secBSub: (x) => `Cut along B at x = ${x} mm`,
    captions: {
      plan: 'Cap, column, piles, strut projections, bottom bars and cut lines. Click a pile to mark it.',
      elev: 'Elevation along L: the load runs from the column through the struts into the piles; the bottom bars are the tie.',
      secA: 'Cut along L at the chosen y.',
      secB: 'Cut along B at the chosen x.',
    },
    zoomOut: 'Zoom out',
    zoomIn: 'Zoom in',
    fit: 'Fit to frame',
    zoomLevel: 'Zoom level',
    stageHint: 'Drawing. Press + and − to zoom, arrow keys to pan, 0 to fit.',
    dragHint: 'Drag to pan · Ctrl + scroll to zoom',
    ghostTag: 'Previewing an option',
    empty: 'Fix the fields with errors to see the drawing.',
    emptyPlan: 'The plan cannot be drawn: check the cap, column and pile sizes.',
    nodeCCC: 'C-C-C node',
    nodeCCT: 'C-C-T node',
    layers: (l, n, p) => `${l} layers × ${n}Φ${p}`,
    layersPitch: (l, n, p, a) => `${l} layers × ${n}Φ${p} @${a}`,
    burstX2: 'Bursting along L · horizontal equivalent',
    burstY2: 'Bursting along B · spread over the length L',
    burstY2Zones: 'Bursting along B · evenly over the struts',
    pitchMark: (a) => `@${a}`,
    bottomRows: (r, n, p) => `${r} rows × ${n}Φ${p}`,
    bottomRowsMixed: (r, ns, p) => `${r} rows (${ns.join(' + ')})Φ${p}`,
    bottomBars: (n, p, a) => `${n}Φ${p} @${a}`,
    bottomX2: 'Bottom tie bars',
    bottomY2: 'Bottom bars along B',
    bottomY2Nominal: 'Bottom bars along B · nominal',
    zone: 'zone',
    note: 'Bursting bars are drawn as horizontal bars: horizontal equivalent (along L: A_{h} = A_{s} / sinθ).',
    trueAngle: 'true',
    tension: 'tension',
    quickMid: 'Cap middle',
    quickEdge: 'Edge bar',
    quickOut: 'Outside column',
    quickRow: 'Pile row',
    quickPile: 'Pile centre',
    quickStrut: 'Strut middle',
    quickCol: 'Column centre',
    cutY: 'Position of section A–A along y',
    cutX: 'Position of section B–B along x',
    quickGroup: 'Quick positions',
    quickNextPile: 'Press again for the next pile axis',
    quickNextRow: 'Press again for the next pile row',
    layerGroup: 'Layers',
    layerBottom: 'Bottom bars',
    layerBurst: 'Bursting',
    layerStrut: 'Struts',
    pileButton: (ids, r) => `Pile ${ids}, R = ${r} kN`,
    drawingLabel: (t) => `Drawing: ${t.toLowerCase()}`,
    centroid: 'Pile group centroid',
    noBurst: 'No bursting bars needed: T ≤ 0.5·T_{b,cr}',
    planNote: 'Struts drawn as plan projections, band width proportional to the force C · mm.',
    tensionNote: 'Piles with a dashed red outline carry tension (R ≤ 0): no strut, a rigid pile-to-cap connection is needed.',
    strutOf: (id, c) => `Strut of pile ${id}, C = ${c}`,
    legend: {
      bottom: 'Bottom bars',
      burstL: 'Bursting along L (horizontal equivalent)',
      burstB: 'Bursting along B',
      strut: 'Strut (bottle-shaped)',
      strutPlan: 'Strut (width follows C)',
      tie: 'Tie',
      zone: 'Bursting zone',
      tensionPile: 'Pile in tension',
      cut: 'Cut line',
    },
  },
};
