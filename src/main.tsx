import { Component, lazy, StrictMode, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from './App.tsx';
import { AppProvider, STORAGE_KEYS } from './app/store';
import './index.css';

/**
 * Last line of defence: if rendering or the engine throws (e.g. a corrupt saved input), show a plain message with
 * a way back to the reference example instead of a blank page.
 */
class CrashScreen extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[pilecap] render error', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const vi = document.documentElement.lang !== 'en';
    const reset = () => {
      try {
        localStorage.removeItem(STORAGE_KEYS.input);
      } catch {
        /* ignore */
      }
      window.location.hash = '#/nhap-lieu';
      window.location.reload();
    };
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 p-6">
        <h1 className="h-disp text-2xl">{vi ? 'Ứng dụng gặp lỗi' : 'Something went wrong'}</h1>
        <p className="text-ink-2">
          {vi
            ? 'Không hiển thị được trang với số liệu hiện tại. Bạn có thể tải lại, hoặc khôi phục ví dụ 2 cọc (số liệu đang lưu trên máy sẽ bị xóa).'
            : 'The page could not be shown with the current input. Reload, or restore the 2-pile example (the input saved in this browser is cleared).'}
        </p>
        <pre className="num max-h-40 overflow-auto rounded-md border border-rule bg-sheet p-3 text-xs whitespace-pre-wrap text-bad">{error.message}</pre>
        <div className="flex gap-2">
          <button type="button" className="ui-btn ui-btn--primary" onClick={reset}>
            {vi ? 'Khôi phục ví dụ' : 'Restore the example'}
          </button>
          <button type="button" className="ui-btn" onClick={() => window.location.reload()}>
            {vi ? 'Tải lại' : 'Reload'}
          </button>
        </div>
      </main>
    );
  }
}

// Dev-only gallery of the UI primitives at #/ui (dropped from production builds).
const Gallery = import.meta.env.DEV ? lazy(() => import('./ui/Gallery')) : null;
const showGallery = Gallery !== null && window.location.hash.startsWith('#/ui');

// One root per page, also when the dev server re-runs this module after an engine edit (HMR).
const host = window as Window & { __pilecapRoot?: Root };
host.__pilecapRoot ??= createRoot(document.getElementById('root')!);

host.__pilecapRoot.render(
  <StrictMode>
    <CrashScreen>
      <AppProvider>
        {showGallery && Gallery ? (
          <Suspense fallback={null}>
            <Gallery />
          </Suspense>
        ) : (
          <App />
        )}
      </AppProvider>
    </CrashScreen>
  </StrictMode>,
);
