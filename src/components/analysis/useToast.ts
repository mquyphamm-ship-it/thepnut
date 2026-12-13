import { useCallback, useEffect, useRef, useState } from 'react';

export interface ToastState {
  id: number;
  text: string;
  tone: 'info' | 'ok' | 'fail';
}

/** One transient message at a time (2.6 s, like the reference tool). */
export function useToast(duration = 2600) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const seq = useRef(0);

  const show = useCallback(
    (text: string, tone: ToastState['tone'] = 'info') => {
      window.clearTimeout(timer.current);
      seq.current += 1;
      setToast({ id: seq.current, text, tone });
      timer.current = window.setTimeout(() => setToast(null), duration);
    },
    [duration],
  );

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return { toast, show };
}
