/** Local string table of the 3D view (vi default, en). */
import type { Lang } from '../../core/types';
import type { Layer3D, View3D } from './options';
import type { GhostChangeKey } from './scene';

export interface Strings3D {
  region: string;
  model: (L: string, B: string, H: string, n: number, ratio: string) => string;
  layersGroup: string;
  /** Menu button when no layer fits the toolbar row. */
  layersButton: string;
  /** Menu button of the layers that do not fit the row: "Thêm 2 lớp". */
  moreLayers: (n: number) => string;
  /** Accessible name of that menu. */
  layersMore: string;
  layers: Record<Layer3D, string>;
  layerHints: Record<Layer3D, string>;
  viewGroup: string;
  views: Record<View3D, string>;
  viewHints: Record<View3D, string>;
  fit: string;
  fitHint: string;
  hint: string;
  shortcut: (key: string) => string;
  noWebgl: string;
  invalid: string;
  legendStrut: string;
  legendStrutHint: string;
  legendGhost: string;
  tension: string;
  // ── added with the R3F scene (PileCapScene3D) ──
  /** Toggle that gives the 3D view the whole row of the analysis board. */
  expand: string;
  expandHint: string;
  fullscreen: string;
  exitFullscreen: string;
  /** Group of pile chips (strut ratio per pile). */
  pilesGroup: string;
  chipHint: (id: string, ratio: string) => string;
  chipTension: (id: string) => string;
  ratio: string;
  status: Record<'ok' | 'warn' | 'fail', string>;
  changesTitle: string;
  changeLabels: Record<GhostChangeKey, string>;
  /** "4 lớp × 6Φ16" */
  burstBars: (layers: number, n: number, phi: number) => string;
  notNeeded: string;
  /** Marks bursting bars the standard asks for although the force does not (engine burst.required = false). */
  nominal: string;
  /** Screen-reader text of a highlighted pile. */
  marked: (id: string) => string;
}

export const S3D: Record<Lang, Strings3D> = {
  vi: {
    region: 'Mô hình 3D đài cọc',
    model: (L, B, H, n, ratio) => `Mô hình 3D: đài ${L} × ${B} × ${H} mm, ${n} cọc, tỷ số thanh chống lớn nhất ${ratio}.`,
    layersGroup: 'Lớp hiển thị',
    layersButton: 'Lớp',
    moreLayers: (n) => `Thêm ${n} lớp`,
    layersMore: 'Các lớp khác',
    layers: {
      concrete: 'Bê tông',
      strut: 'Thanh chống',
      stm: 'Sơ đồ STM',
      bottom: 'Thép đáy',
      burstL: 'Bursting L',
      burstB: 'Bursting B',
      zone: 'Vùng rải',
      labels: 'Nhãn',
      cuts: 'Mặt cắt',
    },
    layerHints: {
      concrete: 'Đài, cột và cọc dạng trong suốt',
      strut: 'Thanh chống dạng chai, màu theo tỷ số sử dụng',
      stm: 'Thanh chống, thanh giằng và nút của sơ đồ giàn ảo',
      bottom: 'Thép đáy phương X và Y',
      burstL: 'Thép bursting phương L (đã quy đổi ngang)',
      burstB: 'Thép bursting phương B',
      zone: 'Vùng rải thép bursting',
      labels: 'Tên cọc, góc θ và lực C',
      cuts: 'Vị trí mặt cắt A–A và B–B',
    },
    viewGroup: 'Góc nhìn',
    views: { '3d': '3D', front: 'Đứng', side: 'Cạnh', top: 'Bằng' },
    viewHints: { '3d': 'Phối cảnh 3D', front: 'Mặt đứng (nhìn theo phương y)', side: 'Mặt cạnh (nhìn theo phương x)', top: 'Mặt bằng (nhìn từ trên)' },
    fit: 'Vừa khung',
    fitHint: 'Đưa toàn bộ mô hình vào khung nhìn',
    hint: 'Kéo để xoay · cuộn để thu phóng · chuột phải hoặc Shift + kéo để dời hình',
    shortcut: (key) => `Phím tắt: ${key}`,
    noWebgl: 'Trình duyệt này không bật được WebGL nên không hiển thị được mô hình 3D. Các bản vẽ 2D và thuyết minh vẫn dùng bình thường.',
    invalid: 'Sửa các ô đang báo lỗi để xem mô hình 3D.',
    legendStrut: 'Thanh chống',
    legendStrutHint: 'Màu theo tỷ số sử dụng: xanh dưới 85 % · cam 85–100 % · đỏ trên 100 %',
    legendGhost: 'Phương án xem trước',
    tension: 'chịu kéo',
    expand: 'Mở rộng khung',
    expandHint: 'Cho mô hình 3D chiếm cả hàng, bảng kiểm tra chuyển xuống dưới',
    fullscreen: 'Xem toàn màn hình',
    exitFullscreen: 'Thoát toàn màn hình',
    pilesGroup: 'Tỷ số thanh chống theo cọc',
    chipHint: (id, ratio) => `${id}: tỷ số sử dụng thanh chống ${ratio}. Bấm để đánh dấu cọc này.`,
    chipTension: (id) => `${id}: cọc chịu kéo, không tạo thanh chống. Bấm để đánh dấu cọc này.`,
    ratio: 'Tỷ số',
    status: { ok: 'đạt', warn: 'gần giới hạn', fail: 'vượt giới hạn' },
    changesTitle: 'Thay đổi so với thiết kế hiện tại',
    changeLabels: {
      H: 'Chiều cao đài H',
      L: 'Chiều dài đài L',
      B: 'Bề rộng đài B',
      concrete: 'Bê tông đài',
      bottomX: 'Thép đáy phương X',
      bottomY: 'Thép đáy phương Y',
      burstX: 'Bursting phương L',
      burstY: 'Bursting phương B',
      strutRatio: 'Tỷ số thanh chống lớn nhất',
    },
    burstBars: (layers, n, phi) => `${layers} lớp × ${n}Φ${phi}`,
    notNeeded: 'không cần',
    nominal: 'cấu tạo',
    marked: (id) => `Đang đánh dấu cọc ${id}`,
  },
  en: {
    region: 'Pile cap 3D model',
    model: (L, B, H, n, ratio) => `3D model: cap ${L} × ${B} × ${H} mm, ${n} piles, highest strut ratio ${ratio}.`,
    layersGroup: 'Visible layers',
    layersButton: 'Layers',
    moreLayers: (n) => `${n} more`,
    layersMore: 'More layers',
    layers: {
      concrete: 'Concrete',
      strut: 'Struts',
      stm: 'STM model',
      bottom: 'Bottom bars',
      burstL: 'Bursting L',
      burstB: 'Bursting B',
      zone: 'Zone',
      labels: 'Labels',
      cuts: 'Sections',
    },
    layerHints: {
      concrete: 'Cap, column and piles as X-ray',
      strut: 'Bottle-shaped struts, coloured by utilisation',
      stm: 'Struts, ties and nodes of the strut-and-tie model',
      bottom: 'Bottom bars along X and Y',
      burstL: 'Bursting bars along L (horizontal equivalent)',
      burstB: 'Bursting bars along B',
      zone: 'Bursting reinforcement zone',
      labels: 'Pile names, angle θ and force C',
      cuts: 'Positions of sections A–A and B–B',
    },
    viewGroup: 'View',
    views: { '3d': '3D', front: 'Front', side: 'Side', top: 'Top' },
    viewHints: { '3d': '3D perspective', front: 'Front elevation (looking along y)', side: 'Side elevation (looking along x)', top: 'Plan (from above)' },
    fit: 'Fit',
    fitHint: 'Fit the whole model in the view',
    hint: 'Drag to orbit · scroll to zoom · right-drag or Shift + drag to pan',
    shortcut: (key) => `Shortcut: ${key}`,
    noWebgl: 'This browser cannot start WebGL, so the 3D model is not shown. The 2D drawings and the calculation note still work.',
    invalid: 'Fix the inputs marked as errors to see the 3D model.',
    legendStrut: 'Struts',
    legendStrutHint: 'Colour by utilisation: blue below 85 % · amber 85–100 % · red above 100 %',
    legendGhost: 'Preview',
    tension: 'tension',
    expand: 'Widen the view',
    expandHint: 'Give the 3D model the whole row; the checks move below it',
    fullscreen: 'View full screen',
    exitFullscreen: 'Exit full screen',
    pilesGroup: 'Strut ratio by pile',
    chipHint: (id, ratio) => `${id}: strut utilisation ${ratio}. Click to mark this pile.`,
    chipTension: (id) => `${id}: pile in tension, it forms no strut. Click to mark this pile.`,
    ratio: 'Ratio',
    status: { ok: 'pass', warn: 'near the limit', fail: 'over the limit' },
    changesTitle: 'Changes from the current design',
    changeLabels: {
      H: 'Cap depth H',
      L: 'Cap length L',
      B: 'Cap width B',
      concrete: 'Cap concrete',
      bottomX: 'Bottom bars along X',
      bottomY: 'Bottom bars along Y',
      burstX: 'Bursting along L',
      burstY: 'Bursting along B',
      strutRatio: 'Highest strut ratio',
    },
    burstBars: (layers, n, phi) => `${layers} layers × ${n}Φ${phi}`,
    notNeeded: 'not needed',
    nominal: 'nominal',
    marked: (id) => `Pile ${id} is marked`,
  },
};
