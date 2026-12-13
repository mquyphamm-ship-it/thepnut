/**
 * Design presets (spec §13): the reference 2-pile example of the tool of 20/11, then the 6 Vietnamese high-rise
 * pile caps of "auto_fix_cost_optimization_UX_Improvement.md" §2.2, converted to TCVN inputs.
 *
 * Conversion of the 06/11 document (old field → DesignInput):
 *   bc → ac (column along x / L), hc → bc (column along y / B), Lx → L, Ly → B, h → H, c → aBottom,
 *   a = 0.14·H rounded to 10 mm, cover 50, N_Ed → Nuls, Nsls = round(0.75·N_Ed), M_Ed,x → Mx, M_Ed,y → My,
 *   bursting φ of the document, bottom φ 25 (28/32 for the heavy caps), clear gaps 100, row pitch 100, σs 150,
 *   manual cap size (autoSize = false) with the document's Lx × Ly.
 * Pure data, no React.
 */
import { REFERENCE_INPUT } from './defaults';
import { generatePiles, numberPiles } from './piles';
import type { ArrangementId, DesignInput, PileType, Txt } from './types';

export interface Preset {
  id: string;
  title: Txt;
  description: Txt;
  input: DesignInput;
}

interface VnSpec {
  name: string;
  /** TCVN class number of the cap (30 ⇒ B30). */
  B: number;
  /** TCVN class number of the piles. */
  Bpile: number;
  /** 400 ⇒ CB400-V, 500 ⇒ CB500-V. */
  steel: 400 | 500;
  pileType: PileType;
  D: number;
  arrangement: ArrangementId;
  sx: number;
  sy: number;
  /** Exact coordinates for CUSTOM. */
  custom?: [number, number][];
  /** Column of the document: bc (along x) × hc (along y). */
  bcDoc: number;
  hcDoc: number;
  Lx: number;
  Ly: number;
  h: number;
  c: number;
  NEd: number;
  MEdx: number;
  MEdy: number;
  phiBurst: number;
  phiBottom: number;
}

/** a = 0.14·H rounded to 10 mm. */
const nodeDepth = (H: number) => Math.round((0.14 * H) / 10) * 10;

function vnInput(s: VnSpec): DesignInput {
  const piles =
    s.arrangement === 'CUSTOM' && s.custom
      ? numberPiles(s.custom.map(([x, y]) => ({ x, y })))
      : generatePiles(s.arrangement, s.sx, s.sy);
  return {
    ...REFERENCE_INPUT,
    schema: 2,
    name: s.name,
    standard: 'TCVN',
    concreteCap: s.B,
    concretePile: s.Bpile,
    steel: s.steel,
    gammaB1: 1.0,
    boredPileReduction: false,
    gammaCbPrime: 0.7,
    pileShape: 'CIRCULAR',
    pileType: s.pileType,
    D: s.D,
    arrangement: s.arrangement,
    sx: s.sx,
    sy: s.sy,
    piles,
    ac: s.bcDoc,
    bc: s.hcDoc,
    L: s.Lx,
    B: s.Ly,
    H: s.h,
    autoSize: false,
    edge: 150,
    Nuls: s.NEd,
    Nsls: Math.round(0.75 * s.NEd),
    Mx: s.MEdx,
    My: s.MEdy,
    includeSelfWeight: false,
    pileCapacity: null,
    aBottom: s.c,
    a: nodeDepth(s.h),
    cover: 50,
    phiBottom: s.phiBottom,
    clearBottom: 100,
    rowPitch: 100,
    phiBurst: s.phiBurst,
    clearBurst: 100,
    sigmaS: 150,
    sMaxOverride: null,
  };
}

const CONVERSION_VI = 'Chuyển sang TCVN: a = 0.14·H làm tròn 10 mm, N_SLS = 0.75·N_ULS, kích thước đài nhập tay.';
const CONVERSION_EN = 'Converted to TCVN: a = 0.14·H rounded to 10 mm, N_SLS = 0.75·N_ULS, manual cap size.';

export const PRESETS: Preset[] = [
  {
    id: 'REF_2PILE',
    title: { vi: 'Ví dụ tool 2 cọc (θ ≈ 54°)', en: '2-pile tool example (θ ≈ 54°)' },
    description: {
      vi: 'Số liệu mặc định của tool đài 2 cọc ngày 20/11: EC2, C40/50, B500, 2 cọc vuông 400 mm cách 1900 mm, N_ULS = 4600 kN, H = 1300 mm.',
      en: 'Defaults of the 2-pile tool of 20/11: EC2, C40/50, B500, 2 square 400 mm piles at 1900 mm, N_ULS = 4600 kN, H = 1300 mm.',
    },
    input: REFERENCE_INPUT,
  },
  {
    id: 'VN_PRESET_01',
    title: { vi: 'Chung cư 20–25 tầng · 4 cọc PHC D600', en: '20–25 storey apartments · 4 PHC D600 piles' },
    description: {
      vi: `Chung cư 22 tầng + 1 hầm trên đất yếu (Bình Dương, Long An, Gia Lâm). Cọc ống ly tâm PHC-A D600, khoảng 2400 kN/cọc; thanh chống dễ bị ép vỡ nếu H < 1500 mm hoặc bê tông dưới B30. B30, CB400-V, cọc B60. ${CONVERSION_VI}`,
      en: `22 storeys + 1 basement on soft ground (Binh Duong, Long An, Gia Lam). Spun PHC-A D600 piles, about 2400 kN each; struts crush easily if H < 1500 mm or the concrete is below B30. B30, CB400-V, piles B60. ${CONVERSION_EN}`,
    },
    input: vnInput({
      name: 'VN01 · Chung cư 20–25 tầng · 4 cọc PHC D600',
      B: 30, Bpile: 60, steel: 400, pileType: 'PHC', D: 600,
      arrangement: 'P4', sx: 1800, sy: 1800,
      bcDoc: 700, hcDoc: 1100, Lx: 3000, Ly: 3000, h: 1600, c: 180,
      NEd: 9200, MEdx: 450, MEdy: 300, phiBurst: 16, phiBottom: 25,
    }),
  },
  {
    id: 'VN_PRESET_02',
    title: { vi: 'Cao ốc 28–32 tầng · 3 cọc khoan nhồi D1000', en: '28–32 storey tower · 3 bored D1000 piles' },
    description: {
      vi: `Căn hộ và văn phòng 30 tầng + 2 hầm (Cầu Giấy, Thanh Xuân, Quận 7, Thủ Đức). Tam giác đều cạnh 3000 mm: cọc đỉnh trên trục y, hai cọc đáy lệch 30° trên mặt bằng. B35, CB400-V. ${CONVERSION_VI}`,
      en: `30 storeys + 2 basements of flats and offices (Cau Giay, Thanh Xuan, District 7, Thu Duc). Equilateral triangle of side 3000 mm: apex pile on the y axis, the two base piles at 30° in plan. B35, CB400-V. ${CONVERSION_EN}`,
    },
    input: vnInput({
      name: 'VN02 · Cao ốc 28–32 tầng · 3 cọc khoan nhồi D1000',
      B: 35, Bpile: 35, steel: 400, pileType: 'BORED', D: 1000,
      arrangement: 'P3', sx: 3000, sy: 3000,
      bcDoc: 1000, hcDoc: 1000, Lx: 5000, Ly: 4600, h: 2100, c: 200,
      NEd: 19500, MEdx: 850, MEdy: 600, phiBurst: 18, phiBottom: 28,
    }),
  },
  {
    id: 'VN_PRESET_03',
    title: { vi: 'Tháp 35–40 tầng · 4 cọc khoan nhồi D1200', en: '35–40 storey tower · 4 bored D1200 piles' },
    description: {
      vi: `Cột giữa tháp 38 tầng + 3–4 hầm, cọc D1200 tựa cuội sỏi hoặc đá phong hóa, 9000–10500 kN/cọc. Lực thanh chống lớn, cần nhiều lớp thép bursting φ20–φ22. B40, CB500-V. ${CONVERSION_VI}`,
      en: `Interior column of a 38-storey tower with 3–4 basements, D1200 piles on gravel or weathered rock, 9000–10500 kN each. Large strut forces need several layers of φ20–φ22 bursting bars. B40, CB500-V. ${CONVERSION_EN}`,
    },
    input: vnInput({
      name: 'VN03 · Tháp 35–40 tầng · 4 cọc khoan nhồi D1200',
      B: 40, Bpile: 40, steel: 500, pileType: 'BORED', D: 1200,
      arrangement: 'P4', sx: 3600, sy: 3600,
      bcDoc: 1200, hcDoc: 1400, Lx: 6000, Ly: 6000, h: 2600, c: 220,
      NEd: 36000, MEdx: 1600, MEdy: 1400, phiBurst: 20, phiBottom: 32,
    }),
  },
  {
    id: 'VN_PRESET_04',
    title: { vi: 'Đài 2 cọc D1000 · cột biên, vách cứng', en: '2-pile D1000 cap · edge column, core wall' },
    description: {
      vi: `Đài 2 cọc khoan nhồi dưới cột biên hoặc cánh vách nhà 25–30 tầng. Lực truyền trong mặt phẳng x–z, thép phương y chủ yếu là thép cấu tạo. B35, CB400-V. ${CONVERSION_VI}`,
      en: `2 bored piles under an edge column or core-wall flange of a 25–30 storey building. Load flows in the x–z plane; the y bars are mostly nominal. B35, CB400-V. ${CONVERSION_EN}`,
    },
    input: vnInput({
      name: 'VN04 · Đài 2 cọc D1000 · cột biên, vách cứng',
      B: 35, Bpile: 35, steel: 400, pileType: 'BORED', D: 1000,
      arrangement: 'P2', sx: 3000, sy: 3000,
      bcDoc: 600, hcDoc: 1500, Lx: 5000, Ly: 2200, h: 2000, c: 200,
      NEd: 13500, MEdx: 0, MEdy: 1100, phiBurst: 16, phiBottom: 25,
    }),
  },
  {
    id: 'VN_PRESET_05',
    title: { vi: 'Tháp 45+ tầng · 6 cọc khoan nhồi D1200 dưới cột lớn', en: '45+ storey tower · 6 bored D1200 piles under a mega column' },
    description: {
      vi: `Cột lớn của tháp 45 tầng trên lưới cọc 3 × 2. Hai cọc giữa có thanh chống dốc, bốn cọc góc thoải nên lực bursting phương x tăng mạnh; thử Auto-fix để so sánh phương án. B40, CB500-V. ${CONVERSION_VI}`,
      en: `Mega column of a 45-storey tower on a 3 × 2 pile grid. The two middle struts are steep, the four corner struts flat, so x bursting rises sharply; try Auto-fix to compare options. B40, CB500-V. ${CONVERSION_EN}`,
    },
    input: vnInput({
      name: 'VN05 · Tháp 45+ tầng · 6 cọc khoan nhồi D1200',
      B: 40, Bpile: 40, steel: 500, pileType: 'BORED', D: 1200,
      arrangement: 'P6', sx: 3600, sy: 3600,
      bcDoc: 1600, hcDoc: 1200, Lx: 9600, Ly: 6000, h: 2800, c: 250,
      NEd: 50000, MEdx: 2500, MEdy: 4200, phiBurst: 20, phiBottom: 32,
    }),
  },
  {
    id: 'VN_PRESET_06',
    title: { vi: 'Nhà xen cấy 18 tầng · 4 cọc lệch tâm sát tường vây', en: '18-storey infill · 4 eccentric piles by the diaphragm wall' },
    description: {
      vi: `Khách sạn, văn phòng 18 tầng xây chen trong nội đô (Quận 1, Quận 3, Hoàn Kiếm). Cột biên sát tường vây, cọc D800 lệch về phía +x (tọa độ tự nhập): thanh chống bên phải dốc, bên trái vươn dài. B35, CB400-V. ${CONVERSION_VI}`,
      en: `18-storey hotel or office infill in the city centre (District 1, District 3, Hoan Kiem). Edge column against the diaphragm wall, D800 piles shifted to +x (custom coordinates): steep right struts, long left struts. B35, CB400-V. ${CONVERSION_EN}`,
    },
    input: vnInput({
      name: 'VN06 · Nhà xen cấy 18 tầng · 4 cọc lệch tâm',
      B: 35, Bpile: 35, steel: 400, pileType: 'BORED', D: 800,
      arrangement: 'CUSTOM', sx: 2400, sy: 2400,
      custom: [[-600, 1200], [-600, -1200], [1800, 1200], [1800, -1200]],
      bcDoc: 800, hcDoc: 800, Lx: 4200, Ly: 3800, h: 1900, c: 180,
      NEd: 12800, MEdx: 400, MEdy: 2800, phiBurst: 16, phiBottom: 25,
    }),
  },
];

/** The app starts on the reference 2-pile example. */
export const DEFAULT_INPUT: DesignInput = REFERENCE_INPUT;
