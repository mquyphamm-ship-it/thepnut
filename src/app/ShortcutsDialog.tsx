import type { Txt } from '../core/types';
import { Dialog, KeyCombo, NumText } from '../ui';
import { SHORTCUT_GROUPS, type ShortcutGroup } from './shortcuts';
import { useUi } from './store';

const TEXT = {
  title: { vi: 'Phím tắt', en: 'Keyboard shortcuts' },
  desc: {
    vi: 'Phím một ký tự không có tác dụng khi đang gõ trong ô nhập. Ô số nhận dấu “,” hoặc “.” và phép tính như 2*950.',
    en: 'Single-key shortcuts are off while typing in a field. Number fields accept “,” or “.” and arithmetic such as 2*950.',
  },
} satisfies Record<string, Txt>;

/** Two columns: the shell, analysis and number-field keys on the left, the 4D page on the right (stacked when narrow). */
const COLUMNS: readonly (readonly ShortcutGroup['id'][])[] = [['general', 'analysis', 'number'], ['bim']];

/** The "?" dialog listing every shortcut of the app (spec §14 and the 4D page). */
export default function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tx } = useUi();
  return (
    <Dialog open={open} onClose={onClose} title={tx(TEXT.title)} description={<NumText text={tx(TEXT.desc)} />} size="lg">
      <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
        {COLUMNS.map((ids) => (
          <div key={ids.join()} className="flex min-w-0 flex-col gap-6">
            {ids.map((id) => {
              const g = SHORTCUT_GROUPS.find((x) => x.id === id);
              if (!g) return null;
              const headId = `sc-${g.id}`;
              return (
                <section key={g.id} aria-labelledby={headId}>
                  <h3 id={headId} className="label mb-1">
                    {tx(g.title)}
                  </h3>
                  <dl className="m-0">
                    {g.rows.map((r) => (
                      <div key={r.keys.join() + r.label.en} className="flex min-h-9 items-center justify-between gap-4 border-b border-rule-2 py-1 last:border-b-0">
                        <dt className="min-w-0 text-base text-ink">
                          <NumText text={tx(r.label)} />
                          {r.detail && (
                            <span className="block text-sm text-ink-2">
                              <NumText text={tx(r.detail)} />
                            </span>
                          )}
                        </dt>
                        <dd className="m-0 flex flex-none items-center gap-1">
                          {r.keys.map((k, i) => (
                            <span key={k} className="inline-flex items-center gap-1">
                              {i > 0 && <span className="text-xs text-ink-3">{r.join ?? '/'}</span>}
                              <KeyCombo combo={k} />
                            </span>
                          ))}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              );
            })}
          </div>
        ))}
      </div>
    </Dialog>
  );
}

export { ShortcutsDialog };
