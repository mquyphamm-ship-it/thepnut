import { Check, Info, X } from 'lucide-react';
import { NumText } from '../../ui';
import type { ToastState } from './useToast';

/** Bottom-centre toast (ink sheet). The live region is always mounted so screen readers hear it; numbers stay glued to their units. */
export function Toast({ toast }: { toast: ToastState | null }) {
  const Icon = toast?.tone === 'ok' ? Check : toast?.tone === 'fail' ? X : Info;
  return (
    <div className="an-toast-host no-print" role="status" aria-live="polite">
      {toast && (
        <div key={toast.id} className="an-toast" data-tone={toast.tone}>
          <Icon size={16} strokeWidth={2} aria-hidden="true" />
          <span>
            <NumText text={toast.text} />
          </span>
        </div>
      )}
    </div>
  );
}
