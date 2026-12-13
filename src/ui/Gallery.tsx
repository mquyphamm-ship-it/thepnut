/**
 * Dev-only showcase of the UI primitives and the shared classes of src/index.css: open http://localhost:5199/#/ui
 * while `npm run dev` runs. Not part of the production bundle (main.tsx loads it only when import.meta.env.DEV).
 * Forced states (hover, focus ring) are drawn with the same variables the real states use. The copy follows the app
 * language (VI/EN switch in the header), so long English labels can be checked against the same primitives.
 */
import { ArrowRight, Box, CircleHelp, Inbox, Layers, Moon, Pencil, Ruler, Wrench } from 'lucide-react';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { useUi } from '../app/store';
import {
  Badge,
  Button,
  Card,
  Collapsible,
  Dialog,
  Drawer,
  EngineText,
  Field,
  IconButton,
  Kbd,
  KeyCombo,
  KeyFigure,
  Legend,
  Meter,
  Notice,
  Num,
  NumberInput,
  NumText,
  Segmented,
  Select,
  Skeleton,
  StatusPill,
  SwatchToggle,
  Switch,
  Sym,
  TabPanel,
  Tabs,
  Tooltip,
} from './index';

const NB = '\u00a0';
/** The hover look of a .ui-btn, forced (same variables as :hover). */
const HOVER: CSSProperties = { background: 'var(--btn-bg-h)', borderColor: 'var(--btn-bd-h)', color: 'var(--btn-fg-h)', transform: 'translateY(-1px)' };
/** The focus look of a well, forced. */
const FOCUS: CSSProperties = { borderColor: 'var(--accent)', boxShadow: 'var(--ring)' };

/** A labelled row of samples, separated from the previous one by a hairline. Numbers in the label are mono. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid items-center gap-x-4 gap-y-2 border-t border-rule-2 py-3 first:border-t-0 first:pt-0 md:grid-cols-[8rem_minmax(0,1fr)]">
      <span className="label">
        <NumText text={label} />
      </span>
      <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export default function Gallery() {
  const { theme, setTheme, lang, setLang } = useUi();
  const [H, setH] = useState<number | null>(1300);
  const [fck, setFck] = useState(40);
  const [shape, setShape] = useState<'SQUARE' | 'CIRCULAR'>('SQUARE');
  const [cut, setCut] = useState<string>('custom');
  const [arr, setArr] = useState('P2');
  const [auto, setAuto] = useState(true);
  const [tab, setTab] = useState('elev');
  const [dlg, setDlg] = useState(false);
  const [drw, setDrw] = useState(false);
  const [rd, setRd] = useState<number | null>(null);
  const [layers, setLayers] = useState({ strut: true, bot: true, burst: false, zone: true, node: false, hatch: false });
  const flip = (k: keyof typeof layers) => setLayers((l) => ({ ...l, [k]: !l[k] }));
  /** Gallery copy in the app language. */
  const t = (vi: string, en: string) => (lang === 'en' ? en : vi);

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-4 p-4 2xl:p-6">
      <header className="flex flex-wrap items-start gap-4">
        <div className="mr-auto min-w-0">
          <h1 className="h-page">{t('Thư viện thành phần', 'Component library')}</h1>
          <p className="mt-1 max-w-[70ch] text-ink-2">
            {t(
              'Thành phần dùng chung (src/ui) và lớp CSS dùng chung (src/index.css). Trạng thái rê chuột và vòng sáng được vẽ cố định để dễ so sánh.',
              'Shared components (src/ui) and shared CSS classes (src/index.css). Hover states and the focus ring are drawn fixed, so they are easy to compare.',
            )}
          </p>
        </div>
        <Segmented value={lang} onChange={setLang} ariaLabel={t('Ngôn ngữ', 'Language')} options={[{ value: 'vi', label: 'VI' }, { value: 'en', label: 'EN' }]} />
        <Segmented
          value={theme}
          onChange={setTheme}
          ariaLabel={t('Giao diện', 'Theme')}
          options={[
            { value: 'light', label: t('Sáng', 'Light') },
            { value: 'dark', label: t('Tối', 'Dark'), icon: <Moon size={14} aria-hidden="true" /> },
          ]}
        />
      </header>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        {/* ── Type ─────────────────────────────────────────────── */}
        <Card
          title={t('Chữ và số', 'Type and numbers')}
          subtitle={
            <NumText
              text={t(
                'Bảy cỡ chữ 12 · 13 · 14 · 16 · 18 · 22 · 26 px. Tiêu đề viết hoa đầu câu, mọi con số dùng JetBrains Mono.',
                'Seven sizes: 12 · 13 · 14 · 16 · 18 · 22 · 26 px. Titles in sentence case, every number in JetBrains Mono.',
              )}
            />
          }
        >
          <Row label={t('Trang · 22', 'Page · 22')}>
            <span className="h-page">{t('Số liệu đầu vào', 'Input data')}</span>
          </Row>
          <Row label={t('Tiêu đề · 18', 'Title · 18')}>
            <span className="h-disp">{t('Kết quả sơ bộ', 'Preliminary results')}</span>
          </Row>
          <Row label={t('Dòng dẫn · 16', 'Lead · 16')}>
            <span style={{ font: 'var(--t-lead)' }}>{t('Đài cọc đã thi công xong', 'The pile cap is built')}</span>
          </Row>
          <Row label={t('Nội dung · 14', 'Body · 14')}>
            <span>{t('Chiều cao đài, tính từ đáy đến mặt trên.', 'Cap depth, from the underside to the top face.')}</span>
          </Row>
          <Row label={t('Dữ liệu · 13', 'Data · 13')}>
            <span style={{ font: 'var(--t-data)' }} className="text-ink-2">
              <NumText text={t('Bước 50 mm, Shift × 10. Giới hạn 300–3000 mm.', 'Step 50 mm, Shift × 10. Range 300–3000 mm.')} />
            </span>
          </Row>
          <Row label={t('Nhãn · 13', 'Label · 13')}>
            <span className="label">{t('Thép đáy theo phương L', 'Bottom bars along L')}</span>
          </Row>
          <Row label={t('Chú thích · 12', 'Caption · 12')}>
            <span style={{ font: 'var(--t-meta)' }} className="text-ink-3">
              <NumText text={t('TCVN 5574:2018 · Bảng 19', 'TCVN 5574:2018 · Table 19')} />
            </span>
          </Row>
          <Row label={t('Số · mono', 'Numbers · mono')}>
            <Num value={4600} digits={0} unit="kN" />
            <Num value={53.96} digits={2} unit="°" />
            <Num value={0.97} digits={2} />
            <Num value={20346} digits={0} unit="kg" />
          </Row>
        </Card>

        {/* ── Key figures ──────────────────────────────────────── */}
        <Card
          title={t('Số liệu chính', 'Key figures')}
          subtitle={
            <NumText
              text={t(
                'KeyFigure cỡ l (26 px), m (22 px) và s (18 px). Một tấm, ngăn bằng đường mảnh, không có ô viền.',
                'KeyFigure sizes l (26 px), m (22 px) and s (18 px). One sheet divided by hairlines, no bordered tiles.',
              )}
            />
          }
          padded={false}
        >
          <div className="ui-kf-row border-b border-rule-2" style={{ '--kf-cols': 2 } as CSSProperties}>
            <KeyFigure
              size="l"
              label={t('Góc thanh chống', 'Strut angle')}
              swatch={{ color: 'var(--strut)', kind: 'dash' }}
              sub={<NumText text="z = 1134 mm · C = 2844 kN" />}
            >
              53.96°
            </KeyFigure>
            <KeyFigure
              size="l"
              label={t('Thép bursting', 'Bursting bars')}
              swatch={{ color: 'var(--s-L)' }}
              sub={<NumText text={t('Bố trí 2032 mm² · cần 1910 mm²', 'Provided 2032 mm² · required 1910 mm²')} />}
            >
              4<span className="w">{`${NB}${t('lớp', 'layers')} ×${NB}`}</span>6Φ16
            </KeyFigure>
          </div>
          <div className="ui-kf-row" style={{ '--kf-cols': 2 } as CSSProperties}>
            <KeyFigure size="l" label={t('Thép đáy', 'Bottom bars')} swatch={{ color: 'var(--s-bot)' }} sub={<NumText text="T = 1673 kN" />}>
              8Φ25
            </KeyFigure>
            <KeyFigure size="l" label={t('Kiểm tra', 'Checks')} status="ok" sub={t('Không có mục nào vượt giới hạn', 'No check over its limit')}>
              34/34
            </KeyFigure>
          </div>
          <div className="grid gap-x-6 gap-y-3 px-4 pb-4 sm:grid-cols-2">
            <KeyFigure size="m" label={t('Chiều cao đài', 'Cap depth')} className="border-t border-rule-2 pt-3">
              1300<span className="u">{NB}mm</span>
            </KeyFigure>
            <KeyFigure size="m" label={t('Phản lực cọc lớn nhất', 'Largest pile reaction')} status="warn" className="border-t border-rule-2 pt-3">
              2300<span className="u">{NB}kN</span>
            </KeyFigure>
            <KeyFigure
              size="s"
              label={
                <>
                  {t('Ứng suất nút', 'Node stress')} <Sym>{'σ_{c}'}</Sym>
                </>
              }
              status="fail"
              sub={<NumText text={t('giới hạn 19.04 MPa', 'limit 19.04 MPa')} />}
              className="border-t border-rule-2 pt-3"
            >
              21.30<span className="u">{NB}MPa</span>
            </KeyFigure>
            <KeyFigure size="s" label={t('Thép đã đặt', 'Steel placed')} className="border-t border-rule-2 pt-3">
              291<span className="u">{NB}kg</span>
            </KeyFigure>
          </div>
        </Card>

        {/* ── Buttons ──────────────────────────────────────────── */}
        <Card
          title={t('Nút', 'Buttons')}
          subtitle={
            <NumText
              text={t(
                'Bốn kiểu, hai cỡ (36 và 28 px). Rê chuột ở nút phụ là màu trung tính; màu nhấn chỉ cho nút chính và trạng thái đang bật.',
                'Four variants, two sizes (36 and 28 px). Secondary hover is neutral; the accent is kept for the primary action and the pressed state.',
              )}
            />
          }
        >
          <Row label={t('Chính', 'Primary')}>
            <Button variant="primary" iconRight={<ArrowRight size={16} aria-hidden="true" />}>
              {t('Phân tích', 'Analyse')}
            </Button>
            <Button variant="primary" style={HOVER}>
              {t('Rê chuột', 'Hover')}
            </Button>
            <Button variant="primary" size="sm">
              {t('Áp dụng', 'Apply')}
            </Button>
            <Button variant="primary" disabled>
              {t('Đã khóa', 'Locked')}
            </Button>
            <Button variant="primary" icon={<Wrench size={16} aria-hidden="true" />} kbd="a">
              {t('Auto-fix & tối ưu chi phí', 'Auto-fix & cost optimiser')}
            </Button>
          </Row>
          <Row label={t('Phụ', 'Secondary')}>
            <Button icon={<Pencil size={16} aria-hidden="true" />} kbd="e">
              {t('Sửa số liệu', 'Edit the input')}
            </Button>
            <Button style={HOVER}>{t('Rê chuột', 'Hover')}</Button>
            <Button aria-pressed>{t('Đang bật', 'On')}</Button>
            <Button size="sm">{t('Cỡ nhỏ', 'Small')}</Button>
            <Button disabled>{t('Không dùng được', 'Unavailable')}</Button>
          </Row>
          <Row label={t('Nút mờ', 'Ghost')}>
            <Button variant="ghost">{t('Sao chép thuyết minh', 'Copy the calculation note')}</Button>
            <Button variant="ghost" style={HOVER}>
              {t('Rê chuột', 'Hover')}
            </Button>
            <Button variant="ghost" size="sm" aria-pressed>
              {t('Cắt đài', 'Cut the cap')}
            </Button>
            <Button variant="ghost" size="sm" disabled>
              {t('Không dùng được', 'Unavailable')}
            </Button>
          </Row>
          <Row label={t('Nguy hiểm', 'Danger')}>
            <Button variant="danger">{t('Xóa thiết kế', 'Delete the design')}</Button>
            <Button variant="danger" style={HOVER}>
              {t('Rê chuột', 'Hover')}
            </Button>
            <Tooltip content={<NumText text={t('Chưa có kết quả: còn 1 lỗi ở nhóm 3 Đài & cột.', 'No results yet: 1 error left in group 3, Cap & column.')} />}>
              <Button variant="danger" size="sm" aria-disabled data-locked="">
                <NumText text={t('Sửa 1 lỗi', 'Fix 1 error')} />
              </Button>
            </Tooltip>
          </Row>
          <Row label={t('Biểu tượng', 'Icons')}>
            <IconButton label={t('Phím tắt', 'Shortcuts')} icon={<CircleHelp size={16} aria-hidden="true" />} variant="ghost" />
            <IconButton label={t('Vừa khung', 'Fit view')} icon={<Layers size={16} aria-hidden="true" />} />
            <IconButton label={t('Vừa khung', 'Fit view')} icon={<Layers size={14} aria-hidden="true" />} size="sm" />
            <IconButton label={t('Đang bật', 'On')} icon={<Box size={14} aria-hidden="true" />} size="sm" pressed />
          </Row>
        </Card>

        {/* ── Status ───────────────────────────────────────────── */}
        <Card title={t('Trạng thái', 'Status')} subtitle={t('Viết hoa đầu câu, có biểu tượng, không dựa riêng vào màu.', 'Sentence case, with an icon, never colour alone.')}>
          <Row label={t('Trạng thái', 'Status')}>
            <StatusPill status="ok">{t('Đạt', 'Pass')}</StatusPill>
            <StatusPill status="fail">
              <NumText text={t('Không đạt · 2 mục', 'Fail · 2 items')} />
            </StatusPill>
            <StatusPill status="warn">{t('Cảnh báo', 'Warning')}</StatusPill>
            <StatusPill status="ok" size="sm">
              <NumText text={t('Đạt · 0.53', 'Pass · 0.53')} />
            </StatusPill>
            <StatusPill status="fail" size="sm">
              <NumText text={t('3 lỗi số liệu', '3 input errors')} />
            </StatusPill>
          </Row>
          <Row label={t('Nhãn nhỏ', 'Badges')}>
            <Badge>
              <NumText text={t('12 cọc', '12 piles')} />
            </Badge>
            <Badge tone="accent">EC2</Badge>
            <Badge tone="ok">{t('Đạt', 'Pass')}</Badge>
            <Badge tone="warn">
              <NumText text="θ < 30°" />
            </Badge>
            <Badge tone="fail">
              <NumText text="2" />
            </Badge>
            <Badge tone="outline">
              <NumText text="TCVN 5574:2018" />
            </Badge>
          </Row>
          <Row label={t('Tỷ số', 'Ratios')}>
            <div className="grid w-full max-w-md gap-2">
              {[
                { n: t('Nút C\u2011C\u2011C · A1', 'C\u2011C\u2011C node · A1'), r: 0.53 },
                { n: t('Thanh chống P1', 'Strut P1'), r: 0.97 },
                { n: t('Thép bursting B', 'Bursting bars B'), r: 1.18 },
              ].map((c) => (
                <div key={c.n} className="grid grid-cols-[9rem_minmax(0,1fr)_4rem] items-center gap-3 text-sm">
                  <span>{c.n}</span>
                  <Meter ratio={c.r} label={c.n} />
                  <Num value={c.r} digits={2} className="text-right" />
                </div>
              ))}
            </div>
          </Row>
          <Row label={t('Phím', 'Keys')}>
            <Kbd>?</Kbd>
            <KeyCombo combo="ctrl+enter" />
            <KeyCombo combo="shift+arrowup" />
          </Row>
        </Card>

        {/* ── Form ─────────────────────────────────────────────── */}
        <Card
          title={t('Ô nhập', 'Inputs')}
          subtitle={t(
            'Hàng: ký hiệu · nhãn · ô. Gợi ý và lỗi bắt đầu dưới nhãn. Ô tính sẵn có viền nét đứt.',
            'Row: symbol · label · field. Hints and errors start under the label. Computed values have a dashed border.',
          )}
        >
          <div className="ui-group">
            <Field label={t('Chiều cao đài', 'Cap depth')} symbol="H" unit="mm" hint={<NumText text={t('Bước 50 mm (Shift × 10)', 'Step 50 mm (Shift × 10)')} />}>
              <NumberInput value={H} onChange={setH} step={50} min={300} />
            </Field>
            <Field label={t('Sức chịu tải một cọc', 'Capacity of one pile')} symbol="R_{d}" unit="kN">
              <NumberInput value={rd} onChange={setRd} placeholder={t('không kiểm tra', 'not checked')} step={50} />
            </Field>
            <Field
              label={t('Lớp bảo vệ', 'Concrete cover')}
              symbol="a_{bottom}"
              unit="mm"
              error={<EngineText text={t('a_bottom phải ≥ 40 mm (TCVN 5574:2018 Bảng 19)', 'a_bottom must be ≥ 40 mm (TCVN 5574:2018 Table 19)')} />}
            >
              <NumberInput value={30} onChange={() => {}} />
            </Field>
            <Field label={t('Chiều dài đài (tự tính)', 'Cap length (computed)')} symbol="L" unit="mm">
              <NumberInput value={2600} onChange={() => {}} readOnly />
            </Field>
            <div className="ui-field" data-has-symbol="">
              <span className="ui-field-sym">B</span>
              <span className="ui-field-label">{t('Ô đang nhập (vòng sáng)', 'Field in focus (ring)')}</span>
              <div className="ui-field-ctl">
                <div className="ui-num" style={FOCUS}>
                  <input defaultValue="950" aria-label={t('Ví dụ ô đang nhập', 'Sample field in focus')} />
                  <span className="ui-num-unit">mm</span>
                </div>
              </div>
            </div>
            <Field label={t('Bê tông đài', 'Cap concrete')} symbol="f_{ck}" unit="MPa">
              <Select value={fck} onChange={setFck} options={[25, 30, 35, 40, 45, 50].map((v) => ({ value: v, label: `C${v}/${v + (v >= 40 ? 10 : 7)}` }))} />
            </Field>
            <Field label={t('Tự tính L, B', 'Compute L, B')}>
              <Switch checked={auto} onChange={setAuto} />
            </Field>
            <Field label={t('Hình dạng cọc', 'Pile shape')}>
              <Segmented
                value={shape}
                onChange={setShape}
                options={[
                  { value: 'SQUARE', label: t('Vuông', 'Square') },
                  { value: 'CIRCULAR', label: t('Tròn', 'Circular') },
                ]}
              />
            </Field>
          </div>
          <div className="ui-group">
            <Field
              label={t('Bố trí cọc', 'Pile layout')}
              layout="stack"
              hint={t('Nhãn đặt trên ô dùng cho hộp thoại, ngăn kéo và lựa chọn không phải số.', 'The label goes above the field in dialogs, drawers and non-numeric choices.')}
            >
              <Segmented value={arr} onChange={setArr} options={['P2', 'P3', 'P4', 'P5', 'P6', 'P8', 'P9'].map((v) => ({ value: v, label: v }))} />
            </Field>
            <Field
              label={t('Vị trí cắt (thanh trượt nằm giữa hai mốc: không chọn mốc nào)', 'Cut position (slider between two presets: none selected)')}
              layout="stack"
            >
              <Segmented
                size="sm"
                value={cut}
                onChange={setCut}
                options={[
                  { value: 'edge', label: t('Mép cọc', 'Pile edge') },
                  { value: 'axis', label: t('Trục cọc', 'Pile axis') },
                  { value: 'mid', label: t('Giữa đài', 'Cap centre') },
                ]}
              />
            </Field>
            <Field label={t('Tốc độ (bị khóa)', 'Speed (locked)')} layout="stack">
              <Segmented size="sm" disabled value="1" onChange={() => {}} options={[{ value: '0.5', label: '0.5×' }, { value: '1', label: '1×' }, { value: '2', label: '2×' }]} />
            </Field>
            <Switch checked={!auto} onChange={(v) => setAuto(!v)} label={t('Kể trọng lượng bản thân đài', 'Include the cap self-weight')} />
          </div>
        </Card>

        {/* ── Tabs, stage, overlays, 3D labels ────────────────── */}
        <div className="flex min-w-0 flex-col gap-4">
          <Card padded={false}>
            <Tabs
              idBase="g"
              value={tab}
              onChange={setTab}
              ariaLabel={t('Bản vẽ', 'Drawings')}
              tabs={[
                { value: 'plan', label: t('Mặt bằng', 'Plan'), icon: <Ruler size={16} aria-hidden="true" />, title: t('Mặt bằng · phím 1', 'Plan · key 1') },
                { value: 'elev', label: t('Mặt đứng', 'Elevation'), title: t('Mặt đứng · phím 2', 'Elevation · key 2') },
                { value: 'A', label: t('Mặt cắt A–A', 'Section A–A'), title: t('Mặt cắt A–A · phím 3', 'Section A–A · key 3') },
                { value: 'B', label: t('Mặt cắt B–B', 'Section B–B'), title: t('Mặt cắt B–B · phím 4', 'Section B–B · key 4') },
                { value: '3d', label: t('Mô hình 3D', '3D model'), icon: <Box size={16} aria-hidden="true" />, title: t('Mô hình 3D · phím 5', '3D model · key 5') },
              ]}
              trailing={<IconButton variant="ghost" size="sm" label={t('Vừa khung', 'Fit view')} icon={<Layers size={14} aria-hidden="true" />} />}
            />
            <TabPanel idBase="g" value={tab} className="stage relative h-72">
              <div className="ui-overlay absolute top-3 left-4 flex items-center gap-2 px-3 py-2 text-sm">
                <span className="inline-block size-2 rounded-full bg-accent" aria-hidden="true" />
                {t('Đang xem trước', 'Previewing')} · <NumText text="H 1350 mm" />
              </div>
              <div className="ui-overlay absolute top-3 right-3 px-3 py-2 text-xs text-ink-2">{t('Kéo để xoay · cuộn để thu phóng', 'Drag to orbit · scroll to zoom')}</div>
              <div className="absolute top-20 left-10 flex flex-wrap items-start gap-3">
                <span className="ui-label3d">
                  <b>P1</b>
                  <span>
                    <span className="dot" style={{ '--c': 'var(--ok)' } as CSSProperties} />
                    53{NB}%
                  </span>
                </span>
                <span className="ui-label3d" data-st="warn">
                  <b>S-P1</b>
                  <span>C = 2844{NB}kN</span>
                </span>
                <span className="ui-label3d" data-st="fail">
                  <b>{t('Nút A1', 'Node A1')}</b>
                  <span>
                    <span className="dot" style={{ '--c': 'var(--bad)' } as CSSProperties} />
                    1.12
                  </span>
                </span>
                <span className="ui-label3d" data-selected="">
                  <b>{t('Giằng', 'Tie')}</b>
                  <span>T = 1673{NB}kN</span>
                </span>
                <span className="ui-label3d">θ = 53.96°</span>
              </div>
              <div className="ui-overlay absolute bottom-3 left-3 px-3 py-2">
                <Legend
                  title={t('Thanh chống', 'Struts')}
                  items={[
                    { color: 'var(--strut)', kind: 'box', label: <NumText text="< 85 %" /> },
                    { color: 'var(--warn)', kind: 'box', label: <NumText text="85–100 %" /> },
                    { color: 'var(--bad)', kind: 'box', label: <NumText text="> 100 %" /> },
                  ]}
                />
              </div>
            </TabPanel>
          </Card>

          <Card
            title={t('Lớp và chú giải', 'Layers and legend')}
            subtitle={
              <NumText
                text={t(
                  'Nút bật lớp kiêm chú giải: bật là chữ đậm trên nền nhạt, tắt là chữ mờ và dấu mờ 40 %.',
                  'A layer toggle is also its legend: on is ink text on a light fill, off is faded text with the mark at 40 %.',
                )}
              />
            }
          >
            <div className="flex flex-wrap items-center gap-1">
              <SwatchToggle label={t('Thanh chống', 'Struts')} color="var(--strut)" kind="dash" pressed={layers.strut} onClick={() => flip('strut')} kbd="b" />
              <SwatchToggle label={t('Thép đáy', 'Bottom bars')} color="var(--s-bot)" pressed={layers.bot} onClick={() => flip('bot')} kbd="r" />
              <SwatchToggle label="Bursting" color="var(--s-L)" pressed={layers.burst} onClick={() => flip('burst')} />
              <SwatchToggle label={t('Vùng bursting', 'Bursting zone')} color="var(--zone-edge)" kind="box" pressed={layers.zone} onClick={() => flip('zone')} />
              <SwatchToggle label={t('Nút', 'Nodes')} color="var(--strut)" kind="dot" pressed={layers.node} onClick={() => flip('node')} />
              <SwatchToggle label={t('Bê tông', 'Concrete')} color="var(--hatch)" kind="hatch" pressed={layers.hatch} onClick={() => flip('hatch')} />
            </div>
            <div className="mt-4 border-t border-rule-2 pt-4">
              <Legend
                items={[
                  { color: 'var(--strut)', kind: 'dash', label: t('Thanh chống', 'Struts') },
                  { color: 'var(--tie)', label: t('Thanh giằng', 'Ties') },
                  { color: 'var(--s-bot)', label: t('Thép đáy', 'Bottom bars') },
                  { color: 'var(--s-L)', label: t('Bursting phương L', 'Bursting along L') },
                  { color: 'var(--s-B)', label: t('Bursting phương B', 'Bursting along B') },
                  { color: 'var(--zone-edge)', kind: 'box', label: t('Vùng bursting', 'Bursting zone') },
                ]}
              />
            </div>
          </Card>
        </div>

        {/* ── Notices, loading, empty ─────────────────────────── */}
        <Card
          title={t('Thông báo, đang tải, trống', 'Notices, loading, empty')}
          subtitle={t(
            'Một câu, một biểu tượng, tối đa một thao tác. Khung xương giữ đúng chiều cao nội dung.',
            'One sentence, one icon, at most one action. A skeleton keeps the height of the content.',
          )}
        >
          <div className="grid gap-2">
            <Notice>{t('Tiến độ, máy thi công và công trường là minh họa.', 'The schedule, machines and site are illustrative.')}</Notice>
            <Notice tone="accent">
              <NumText text={t('Đang xem trước phương án H = 1350 mm.', 'Previewing the option H = 1350 mm.')} />
            </Notice>
            <Notice tone="ok">{t('Đã lưu thiết kế vào tài khoản.', 'Design saved to your account.')}</Notice>
            <Notice tone="warn">
              <NumText text={t('θ = 28.4° nhỏ hơn 30°: thanh chống quá thoải.', 'θ = 28.4° is below 30°: the struts are too flat.')} />
            </Notice>
            <Notice
              tone="bad"
              action={
                <Button variant="ghost" size="sm">
                  {t('Đến ô lỗi', 'Go to the field')}
                </Button>
              }
            >
              <NumText text={t('Chưa phân tích được: còn 2 lỗi số liệu.', 'Cannot analyse yet: 2 input errors left.')} />
            </Notice>
          </div>
          <div className="ui-group mt-4 border-t border-rule-2 pt-4">
            <div role="status" className="grid gap-3">
              <span className="sr-only">{t('Đang tải trang phân tích…', 'Loading the analysis page…')}</span>
              <Skeleton w="40%" h={22} />
              <div className="grid grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="grid gap-2">
                    <Skeleton w="60%" h={13} radius="xs" />
                    <Skeleton w="80%" h={26} />
                  </div>
                ))}
              </div>
              <Skeleton h={96} radius="md" />
            </div>
          </div>
          <div className="mt-4 border-t border-rule-2">
            <div className="ui-empty">
              <Inbox size={20} aria-hidden="true" />
              <p className="ui-empty-t">{t('Chưa có thiết kế nào được lưu.', 'No saved designs yet.')}</p>
              <p>{t('Lưu thiết kế hiện tại để mở lại trên máy khác.', 'Save the current design to open it on another computer.')}</p>
              <Button variant="primary" size="sm">
                {t('Lưu thiết kế', 'Save design')}
              </Button>
            </div>
          </div>
        </Card>

        {/* ── Table, engine text, collapsible ─────────────────── */}
        <Card
          title={t('Bảng và văn bản kỹ thuật', 'Tables and engineering text')}
          subtitle={t(
            'Bảng không có khung ngoài; số canh phải. Ký hiệu của lõi tính có chỉ số dưới thật; một đẳng thức không bao giờ bị ngắt dòng giữa hai vế.',
            'Tables have no outer frame; numbers align right. Engine symbols get real subscripts; an equation never wraps between its sides.',
          )}
        >
          <table className="ui-table">
            <thead>
              <tr>
                <th>{t('Cọc', 'Pile')}</th>
                <th className="n">
                  x <span className="u">(mm)</span>
                </th>
                <th className="n">
                  y <span className="u">(mm)</span>
                </th>
                <th className="n">
                  R <span className="u">(kN)</span>
                </th>
                <th className="n">{t('Tỷ số', 'Ratio')}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>P1</td>
                <td className="n">−950</td>
                <td className="n">0</td>
                <td className="n">2300</td>
                <td className="n">0.53</td>
              </tr>
              <tr data-selected="">
                <td>P2</td>
                <td className="n">950</td>
                <td className="n">0</td>
                <td className="n">2300</td>
                <td className="n">0.53</td>
              </tr>
            </tbody>
          </table>
          <div className="mt-4 grid gap-2 border-t border-rule-2 pt-4 text-sm">
            {[
              t('Lớp bảo vệ a_bottom phải ≥ 40 mm (TCVN 5574:2018 Bảng 19).', 'Cover a_bottom must be ≥ 40 mm (TCVN 5574:2018 Table 19).'),
              'σ_{c} = 14.2 MPa ≤ f_cd = 26.7 MPa; N_ULS = 4600 kN.',
              t('Riêng thành phần này chưa cần thép (T ≤ T_b,cr/2).', 'This component alone needs no bars yet (T ≤ T_b,cr/2).'),
              t(
                'Thép bursting 4 lớp × 6Φ16 a150, bê tông C40/50, M = \u221212.5 kN·m.',
                'Bursting bars 4 layers × 6Φ16 a150, concrete C40/50, M = \u221212.5 kN·m.',
              ),
            ].map((line) => (
              <p key={line}>
                <EngineText text={line} />
              </p>
            ))}
            {/* a narrow measure, so the sentence wraps: each equation stays whole on its line */}
            <p className="max-w-[17rem] border-t border-rule-2 pt-2 text-ink-2">
              <EngineText
                text={t(
                  'Thanh chống dạng chai mang C = 2844 kN xuống cọc, θ = 53.96°; lực tách T_L = 593 kN.',
                  'Bottle struts carry C = 2844 kN to the piles at θ = 53.96°; splitting force T_L = 593 kN.',
                )}
              />
            </p>
            <p className="text-ink-2">
              {t('Ký hiệu trường', 'Field symbols')}: <Sym>{"f'_{c}"}</Sym>, <Sym>{'f_{1cd}'}</Sym>, <Sym>{'R_{b,n}'}</Sym>, <Sym>{'A_{s}^{2}'}</Sym>
            </p>
          </div>
          <div className="mt-4 border-t border-rule-2">
            <Collapsible title={t('Giả định tính toán', 'Design assumptions')} defaultOpen={false} actions={<span className="num text-sm text-ink-3">10</span>}>
              <p className="text-sm text-ink-2">{t('Lực và cốt thép lấy từ kết quả phân tích.', 'Forces and bars come from the analysis.')}</p>
            </Collapsible>
            <Collapsible title={t('Hộp thoại và ngăn kéo', 'Dialogs and drawers')}>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setDlg(true)}>{t('Mở hộp thoại', 'Open the dialog')}</Button>
                <Button variant="ghost" onClick={() => setDrw(true)}>
                  {t('Mở ngăn kéo', 'Open the drawer')}
                </Button>
                <Tooltip content={t('Xem đài được thi công và chịu tải, từ kết quả phân tích', 'Watch the cap being built and loaded, from the analysis results')}>
                  <Button>{t('Mô phỏng 4D', '4D simulation')}</Button>
                </Tooltip>
              </div>
            </Collapsible>
          </div>
        </Card>
      </div>

      <Dialog
        open={dlg}
        onClose={() => setDlg(false)}
        title={t('Đổi mẫu thiết kế', 'Change the design preset')}
        description={t('Esc hoặc bấm ra ngoài để đóng. Ô đầu tiên nhận tiêu điểm.', 'Esc or a click outside closes it. The first field takes the focus.')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDlg(false)}>
              {t('Hủy', 'Cancel')}
            </Button>
            <Button variant="primary" onClick={() => setDlg(false)}>
              {t('Nạp mẫu', 'Load the preset')}
            </Button>
          </>
        }
      >
        <Field label={t('Chiều cao đài', 'Cap depth')} symbol="H" unit="mm" layout="stack">
          <NumberInput value={H} onChange={setH} step={50} />
        </Field>
      </Dialog>
      <Drawer
        open={drw}
        onClose={() => setDrw(false)}
        title={t('Lưu thiết kế', 'Save design')}
        description={t('Ngăn kéo không có ô nhập: tiêu điểm nằm trên khung.', 'A drawer without fields: the focus goes to the panel.')}
      >
        <p className="text-sm text-ink-2">{t('Nội dung ngăn kéo.', 'Drawer content.')}</p>
      </Drawer>
    </div>
  );
}
