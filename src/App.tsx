/**
 * App shell: one 56 px header row (tool mark and brand · the two-step stepper · status chip, "Mô phỏng 4D" |
 * "Lưu thiết kế", language, theme, shortcuts), a notice that floats under the header, hash-routed pages with a
 * fade + 8 px rise, route skeletons while a page chunk loads, and the global hotkeys (Ctrl+Enter, E, ?).
 * The 4D page (#/bim) sits outside the two-step flow of spec §2: it only reads the result.
 */
import { Boxes, ChevronRight, CircleHelp, Moon, Save, Sun } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useHotkeys } from './app/hotkeys';
import { blockedNotice, blockingErrors, headerStatus } from './app/shell';
import ShortcutsDialog from './app/ShortcutsDialog';
import { useDesign, useRoute, useUi, type Route } from './app/store';
import type { CurrentDesign } from './components/CloudPanel';
import { focusField, scrollToSection } from './components/input/dom';
import { inputIssues } from './components/input/model';
import type { Lang } from './core/types';
import InputPage from './pages/InputPage';
import { Button, Drawer, IconButton, Kbd, Notice, NumText, Segmented, Skeleton, StatusPill, Tooltip } from './ui';

/** Warm a lazy chunk (hover, focus, idle). A failed fetch is left to the page's own lazy() load to report. */
const prefetch = (load: () => Promise<unknown>) => void load().catch(() => undefined);

const loadAnalysis = () => import('./pages/AnalysisPage');
const AnalysisPage = lazy(loadAnalysis);
// The 4D page pulls three.js: loaded on demand, with the three.js console filter (drops only the THREE.Clock
// deprecation warning of each Canvas mount) so three stays out of the start bundle.
const loadBim = () => Promise.all([import('./pages/BimPage'), import('./app/threeConsole')]).then(([page]) => page);
const BimPage = lazy(loadBim);

// Supabase (≈ 180 kB) loads with the save drawer. A magic-link sign-in returns with the session in the URL
// (#access_token=… or ?code=…): load it at once so the client can read and clear it.
const loadCloud = () => import('./components/CloudPanel');
const CloudPanel = lazy(loadCloud);
if (typeof window !== 'undefined' && /access_token=|refresh_token=|error_description=|[?&]code=/.test(window.location.hash + window.location.search)) {
  prefetch(loadCloud);
}

/** How long the header notice stays (unless the pointer or focus rests on it), and its exit fade (--m-out). */
const NOTICE_MS = 6000;
const NOTICE_OUT_MS = 200;

const S = {
  vi: {
    title: 'Đài cọc · STM & Bursting',
    titleShort: 'Đài cọc',
    titleRest: ' · STM & Bursting',
    skip: 'Bỏ qua đến nội dung',
    steps: 'Các bước thiết kế',
    step1: 'Nhập số liệu',
    step2: 'Phân tích',
    step2Hint: 'Phím tắt: Ctrl + Enter',
    step2Locked: (n: number) => `Sửa ${n}\u00a0lỗi số liệu để phân tích`,
    toError: 'Đến ô lỗi',
    statusTitle: 'Trạng thái tổng của thiết kế',
    lang: 'Ngôn ngữ',
    toDark: 'Chuyển sang giao diện tối',
    toLight: 'Chuyển sang giao diện sáng',
    save: 'Lưu thiết kế',
    saveTitle: 'Lưu thiết kế',
    saveDesc: 'Lưu vào tài khoản, hoặc tải tệp .json về máy để mở lại sau.',
    shortcuts: 'Phím tắt (?)',
    loading: 'Đang tải trang phân tích…',
    loadingBim: 'Đang tải trang mô phỏng 4D…',
    bim: 'Mô phỏng 4D',
    bimTitle: 'Xem đài được thi công và chịu tải, từ kết quả phân tích',
    loadingCloud: 'Đang tải…',
    footerA: 'Nhấn',
    footerB: 'để xem phím tắt',
  },
  en: {
    title: 'Pile cap · STM & Bursting',
    titleShort: 'Pile cap',
    titleRest: ' · STM & Bursting',
    skip: 'Skip to content',
    steps: 'Design steps',
    step1: 'Input',
    step2: 'Analysis',
    step2Hint: 'Shortcut: Ctrl + Enter',
    step2Locked: (n: number) => `Fix ${n}\u00a0input error${n === 1 ? '' : 's'} to analyse`,
    toError: 'Go to the error',
    statusTitle: 'Overall design status',
    lang: 'Language',
    toDark: 'Switch to the dark theme',
    toLight: 'Switch to the light theme',
    save: 'Save design',
    saveTitle: 'Save design',
    saveDesc: 'Save to your account, or download a .json file to open later.',
    shortcuts: 'Keyboard shortcuts (?)',
    loading: 'Loading the analysis page…',
    loadingBim: 'Loading the 4D simulation…',
    bim: '4D simulation',
    bimTitle: 'Watch the cap being built and loaded, from the analysis result',
    loadingCloud: 'Loading…',
    footerA: 'Press',
    footerB: 'for shortcuts',
  },
};

const PAGE_NAME: Record<Route, Record<Lang, string>> = {
  input: { vi: 'Nhập số liệu', en: 'Input' },
  analysis: { vi: 'Phân tích', en: 'Analysis' },
  bim: { vi: 'Thi công & truyền lực', en: 'Construction & load path' },
};

const LANG_OPTIONS = [
  { value: 'vi' as const, label: 'VI', title: 'Tiếng Việt' },
  { value: 'en' as const, label: 'EN', title: 'English' },
];

/** The header notice: a nonce (a repeated Ctrl+Enter restarts it) and its exit phase. */
type NoticeState = { id: number; closing: boolean } | null;

export default function App() {
  const { result } = useDesign();
  const { route, go } = useRoute();
  const { lang, setLang, theme, setTheme } = useUi();
  const s = S[lang];

  const [helpOpen, setHelpOpen] = useState(false);
  const [cloudOpen, setCloudOpen] = useState(false);
  const [current, setCurrent] = useState<CurrentDesign | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const okRef = useRef(result.ok);
  const errorCount = blockingErrors(result);

  useLayoutEffect(() => {
    okRef.current = result.ok;
  }, [result.ok]);

  // ── Header notice: floats under the header, fades in, stays NOTICE_MS (paused while hovered or focused), fades out.
  const [notice, setNotice] = useState<NoticeState>(null);
  const [heldId, setHeldId] = useState<number | null>(null);
  const showNotice = useCallback(() => setNotice((n) => ({ id: (n?.id ?? 0) + 1, closing: false })), []);
  const closeNotice = useCallback(() => setNotice((n) => (n && !n.closing ? { ...n, closing: true } : n)), []);
  const held = notice != null && heldId === notice.id;
  useEffect(() => {
    if (!notice || notice.closing || held) return;
    const t = window.setTimeout(closeNotice, NOTICE_MS);
    return () => window.clearTimeout(t);
  }, [notice, held, closeNotice]);
  useEffect(() => {
    if (!notice?.closing) return;
    const t = window.setTimeout(() => setNotice(null), NOTICE_OUT_MS);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Step 2 needs a valid input. Landing on it (link, back button) or breaking the input while on it shows the
  // notice (adjusted during render) and bounces back to step 1 without a history entry (effect below). A valid
  // input again sends the notice out.
  const blocked = route === 'analysis' && !result.ok;
  const [prev, setPrev] = useState({ blocked: false, ok: result.ok });
  if (prev.blocked !== blocked || prev.ok !== result.ok) {
    setPrev({ blocked, ok: result.ok });
    if (blocked) showNotice();
    else if (result.ok) closeNotice();
  }
  useEffect(() => {
    if (blocked) go('input', { replace: true });
  }, [blocked, go]);

  // Title, scroll and focus follow the route. Scroll and focus run only when the route really changes: comparing
  // with the last route (not a "first render" flag) keeps StrictMode's second mount run and HMR from focusing
  // <main> on load, so the first Tab still reaches the skip link.
  const prevRoute = useRef(route);
  useEffect(() => {
    document.title = `${PAGE_NAME[route][lang]} · ${s.title}`;
  }, [route, lang, s.title]);
  useEffect(() => {
    if (prevRoute.current === route) return;
    prevRoute.current = route;
    window.scrollTo({ top: 0 });
    mainRef.current?.focus({ preventScroll: true });
  }, [route]);

  // Fetch the analysis bundle in the background once the input is valid.
  useEffect(() => {
    if (!result.ok) return;
    const t = window.setTimeout(() => prefetch(loadAnalysis), 1200);
    return () => window.clearTimeout(t);
  }, [result.ok]);

  const tryAnalyse = () => {
    // Deferred one tick so a value committed by the same Ctrl+Enter (NumberInput) is already in the result.
    window.setTimeout(() => {
      if (okRef.current) go('analysis');
      else showNotice();
    }, 0);
  };

  /** The notice's action: the first field with an error (the input page's own helpers), from any page. */
  const toFirstError = () => {
    closeNotice();
    const focus = () => {
      const k = inputIssues(result).first;
      if (k) focusField(k);
      else scrollToSection('materials');
    };
    if (route === 'input') focus();
    else {
      go('input');
      // after the route change has scrolled to the top and focused <main>
      window.setTimeout(focus, 60);
    }
  };

  useHotkeys({
    'ctrl+enter': tryAnalyse,
    '?': () => setHelpOpen((o) => !o),
    e: () => {
      if (route === 'analysis') go('input');
    },
  });

  const status = headerStatus(result, route, lang);
  const saveLabel = current?.name ?? s.save;

  return (
    <>
      <a href="#main" className="app-skip">
        {s.skip}
      </a>
      <header className="app-top no-print">
        <div className="app-top-in">
          {/* The brand gives way first: the full name while it fits (a container query on the brand), else "Đài cọc". */}
          <div className="app-brand @container flex-1 basis-0">
            <ToolMark />
            <h1>
              <span className="sr-only">{s.title}</span>
              <span aria-hidden="true">
                {s.titleShort}
                <span className="hidden @min-[200px]:inline">{s.titleRest}</span>
              </span>
            </h1>
          </div>

          <nav aria-label={s.steps} className="order-3 flex w-full justify-center lg:order-none lg:w-auto lg:flex-none">
            <ol className="m-0 flex list-none items-center gap-1 p-0">
              <li>
                <button type="button" className="app-step" aria-current={route === 'input' ? 'step' : undefined} onClick={() => go('input')}>
                  <span className="app-step-no" aria-hidden="true">
                    1
                  </span>
                  {s.step1}
                </button>
              </li>
              <li aria-hidden="true" className="app-step-sep flex">
                <ChevronRight size={16} strokeWidth={2} />
              </li>
              <li>
                <Tooltip content={result.ok ? s.step2Hint : s.step2Locked(errorCount)} side="bottom">
                  <button
                    type="button"
                    className="app-step"
                    aria-current={route === 'analysis' ? 'step' : undefined}
                    aria-disabled={!result.ok || undefined}
                    aria-keyshortcuts="Control+Enter"
                    onPointerEnter={() => prefetch(loadAnalysis)}
                    onFocus={() => prefetch(loadAnalysis)}
                    onClick={() => (result.ok ? go('analysis') : showNotice())}
                  >
                    <span className="app-step-no" aria-hidden="true">
                      2
                    </span>
                    {s.step2}
                  </button>
                </Tooltip>
              </li>
            </ol>
          </nav>

          <div className="app-actions flex-1 basis-0 justify-end">
            {status && (
              <StatusPill status={status.st} title={s.statusTitle} className="hidden sm:inline-flex">
                {/* one span: the pill is a flex row with a gap, so loose text runs would each be spaced apart */}
                <NumText text={status.text} className="min-w-0" />
              </StatusPill>
            )}
            <Tooltip content={s.bimTitle} side="bottom">
              <Button
                icon={<Boxes size={16} strokeWidth={2} aria-hidden="true" />}
                aria-current={route === 'bim' ? 'page' : undefined}
                className="app-bim-btn"
                onPointerEnter={() => prefetch(loadBim)}
                onFocus={() => prefetch(loadBim)}
                onClick={() => go('bim')}
              >
                {s.bim}
              </Button>
            </Tooltip>
            <span className="app-sep" aria-hidden="true" />
            <Button
              variant="ghost"
              className="max-xl:w-9 max-xl:px-0"
              icon={<Save size={16} strokeWidth={2} aria-hidden="true" />}
              onPointerEnter={() => prefetch(loadCloud)}
              onFocus={() => prefetch(loadCloud)}
              onClick={() => setCloudOpen(true)}
              aria-label={current ? `${s.save}: ${current.name}` : s.save}
              title={saveLabel}
            >
              <span className="app-wide max-w-48 truncate leading-[1.4]">{saveLabel}</span>
            </Button>
            <Segmented value={lang} options={LANG_OPTIONS} onChange={setLang} ariaLabel={s.lang} />
            <IconButton
              variant="ghost"
              label={theme === 'dark' ? s.toLight : s.toDark}
              icon={theme === 'dark' ? <Sun size={16} strokeWidth={2} aria-hidden="true" /> : <Moon size={16} strokeWidth={2} aria-hidden="true" />}
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            />
            <IconButton variant="ghost" label={s.shortcuts} icon={<CircleHelp size={16} strokeWidth={2} aria-hidden="true" />} aria-keyshortcuts="?" onClick={() => setHelpOpen(true)} />
          </div>
        </div>

        {/* Always mounted, so the message is announced; the notice itself floats under the header (no layout shift). */}
        <div role="status" aria-live="polite">
          {notice && (
            <Notice
              key={notice.id}
              tone="bad"
              className="app-notice"
              data-closing={notice.closing ? '' : undefined}
              action={
                <Button variant="ghost" size="sm" onClick={toFirstError}>
                  {s.toError}
                </Button>
              }
              onPointerEnter={() => setHeldId(notice.id)}
              onPointerLeave={() => setHeldId(null)}
              onFocus={() => setHeldId(notice.id)}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeldId(null);
              }}
            >
              <NumText text={blockedNotice(errorCount, lang)} />
            </Notice>
          )}
        </div>
      </header>

      <main id="main" ref={mainRef} tabIndex={-1} className="app-main" data-route={route}>
        <div key={route} className="app-page">
          {route === 'bim' ? (
            <Suspense fallback={<PageLoading route="bim" label={s.loadingBim} />}>
              <BimPage />
            </Suspense>
          ) : route === 'analysis' && result.ok ? (
            <Suspense fallback={<PageLoading route="analysis" label={s.loading} />}>
              <AnalysisPage />
            </Suspense>
          ) : (
            <InputPage />
          )}
        </div>
      </main>

      {route !== 'bim' && (
        <footer className="app-footer no-print">
          {s.footerA} <Kbd>?</Kbd> {s.footerB}
        </footer>
      )}

      <Drawer open={cloudOpen} onClose={() => setCloudOpen(false)} title={s.saveTitle} description={s.saveDesc}>
        <Suspense fallback={<CloudLoading label={s.loadingCloud} />}>
          <CloudPanel current={current} onCurrentChange={setCurrent} />
        </Suspense>
      </Drawer>
      <ShortcutsDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </>
  );
}

/**
 * Route skeleton while a page chunk loads: blocks shaped like the page (Skeleton), the loading text visually hidden
 * in a status region. Analysis: header row, key-figure sheet, drawing card, side column. 4D: rail, toolbar,
 * viewport, timeline.
 */
function PageLoading({ route, label }: { route: 'analysis' | 'bim'; label: string }) {
  return (
    <div className="app-skel" data-route={route}>
      <p role="status" className="sr-only">
        {label}
      </p>
      {route === 'analysis' ? <AnalysisSkeleton /> : <BimSkeleton />}
    </div>
  );
}

/** A block on the ground (outside a sheet): one step darker than the ground, so it reads in both themes. */
const ground = 'bg-rule';

function AnalysisSkeleton() {
  return (
    <>
      <div data-area="head" className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 pb-2">
        <div className="grid gap-1">
          <div className="flex h-9 items-center gap-3">
            <Skeleton w={280} h={26} className={ground} />
            <Skeleton w={64} h={28} className={ground} style={{ borderRadius: 999 }} />
          </div>
          <Skeleton w={360} h={16} className={ground} />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton w={136} h={36} className={ground} />
          <Skeleton w={232} h={36} className={ground} />
          <span className="app-sep" aria-hidden="true" />
          <Skeleton w={36} h={36} className={ground} />
          <Skeleton w={36} h={36} className={ground} />
        </div>
      </div>

      <div data-area="figs" className="ui-card ui-kf-row" style={{ '--kf-cols': 4 } as CSSProperties}>
        {[176, 200, 188, 196].map((w, i) => (
          <div key={i} className="ui-kf">
            <Skeleton w={112} h={16} />
            <Skeleton w={w} h={30} />
            <Skeleton w="88%" h={14} />
            <Skeleton w="64%" h={14} />
            <Skeleton w="48%" h={14} />
          </div>
        ))}
      </div>

      <div data-area="draw" className="ui-card overflow-hidden">
        <div className="flex h-11 items-center gap-6 border-b border-rule px-4">
          {[72, 72, 96, 96, 88].map((w, i) => (
            <Skeleton key={i} w={w} h={14} />
          ))}
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <Skeleton w="44%" h={14} />
          <Skeleton w={156} h={28} />
        </div>
        <div className="px-4 pb-4">
          <Skeleton w="100%" h={540} radius="md" />
        </div>
      </div>

      <div data-area="side" className="ui-card self-start">
        <div className="flex items-center justify-between px-4 pt-4 pb-3">
          <Skeleton w={88} h={20} />
          <Skeleton w={72} h={14} />
        </div>
        <ul className="m-0 list-none px-4 pb-2">
          {[128, 96, 116, 108, 140, 92, 124, 100].map((w, i) => (
            <li key={i} className="flex h-10 items-center justify-between gap-3 border-t border-rule-2">
              <Skeleton w={w} h={14} />
              <Skeleton w={40} h={14} />
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function BimSkeleton() {
  return (
    <>
      <div data-area="rail">
        <Skeleton w={120} h={28} />
        <Skeleton w={168} h={22} />
        <Skeleton w={184} h={14} />
        <Skeleton w="100%" h={28} />
        <Skeleton w={72} h={14} className="mt-3" />
        {[112, 96, 120, 128, 104, 92].map((w, i) => (
          <div key={i} className="flex items-start gap-3 py-1">
            <Skeleton w={8} h={8} className="mt-1 flex-none" style={{ borderRadius: 999 }} />
            <div className="grid flex-1 gap-2">
              <Skeleton w={w} h={14} />
              <Skeleton w="62%" h={12} />
            </div>
          </div>
        ))}
      </div>
      <div data-area="bar">
        <Skeleton w={164} h={28} />
        <Skeleton w={84} h={28} />
        <Skeleton w={92} h={28} />
        <Skeleton w={116} h={28} />
        <Skeleton w={300} h={28} className="ml-auto" />
        <Skeleton w={88} h={28} />
      </div>
      <div data-area="view" className="grid place-items-center bg-sheet-2">
        <CapOutline />
      </div>
      <div data-area="time">
        <Skeleton w={88} h={28} />
        <Skeleton w={28} h={28} />
        <Skeleton w={28} h={28} />
        <Skeleton h={8} radius="xs" className="min-w-0 flex-1" />
        <Skeleton w={112} h={16} />
        <Skeleton w={40} h={28} />
        <Skeleton w={176} h={14} />
        <Skeleton w={148} h={28} />
      </div>
    </>
  );
}

/** The 4D viewport placeholder: the cap, column stub and two piles as a 2 px outline (static, no loop). */
function CapOutline() {
  return (
    <svg width="280" height="168" viewBox="0 0 280 168" fill="none" aria-hidden="true">
      <g stroke="var(--rule)" strokeWidth="2" strokeLinejoin="round">
        <rect x="120" y="2" width="40" height="34" />
        <rect x="20" y="36" width="240" height="64" rx="2" />
        <rect x="46" y="100" width="32" height="66" />
        <rect x="202" y="100" width="32" height="66" />
      </g>
    </svg>
  );
}

function CloudLoading({ label }: { label: string }) {
  return (
    <div className="grid gap-3">
      <p role="status" className="sr-only">
        {label}
      </p>
      <Skeleton w={136} h={16} />
      <Skeleton w="92%" h={14} />
      <Skeleton w="70%" h={14} />
      <Skeleton w="100%" h={36} />
    </div>
  );
}

/** The tool's mark: cap, column, two piles and the dashed struts. */
function ToolMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 36 36" aria-hidden="true" className="flex-none">
      <rect x="2" y="10" width="32" height="14" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="14" y="2" width="8" height="8" fill="currentColor" />
      <rect x="5" y="24" width="6" height="10" fill="currentColor" />
      <rect x="25" y="24" width="6" height="10" fill="currentColor" />
      <path d="M18 11 8 22.5M18 11l10 11.5" fill="none" stroke="var(--strut)" strokeWidth="1.7" strokeDasharray="3 2" />
    </svg>
  );
}
