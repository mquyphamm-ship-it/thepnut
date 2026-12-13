/**
 * Overlays of the 3D canvas (HTML over WebGL), one per corner, the same grammar as the 4D page:
 *   top-left     · one chip per pile, "P1 · 53 %" with a status dot (keyboard-reachable, linked to the 3D highlight),
 *                  and under them the changes of a previewed Auto-fix option (the Auto-fix drawer covers the right side
 *                  of the stage while it previews, never the left);
 *   top-right    · the mouse hint until the first interaction;
 *   bottom-left  · the legend of the strut colours (Legend primitive);
 *   bottom-right · the axis gizmo (drawn in the canvas by PileCapScene3D).
 * Every number comes from the engine result (through the scene model or ghostChanges).
 */
import type { CSSProperties } from 'react';
import { NBSP } from '../../core/format';
import { Legend, NumText, Swatch, type LegendItem } from '../../ui';
import type { GhostChange, PileChip } from './scene';
import type { Strings3D } from './strings';

/** Status → colour token of the struts in the scene (scene.ts strutColor). */
const STATUS_C: Record<PileChip['status'], string> = {
  ok: 'var(--strut)',
  warn: 'var(--warn)',
  fail: 'var(--bad)',
  tension: 'var(--ink-3)',
};

/** Legend of the strut colours (utilisation = demand / capacity of the strut check, engine), as the checks write it. */
const RATIO_STEPS: { status: 'ok' | 'warn' | 'fail'; text: string }[] = [
  { status: 'ok', text: `<${NBSP}85${NBSP}%` },
  { status: 'warn', text: `85–100${NBSP}%` },
  { status: 'fail', text: `>${NBSP}100${NBSP}%` },
];

export interface Hud3DProps {
  s: Strings3D;
  chips: PileChip[];
  highlightId: string | null;
  /** Click on a pile chip (marks the pile, as a click on the pile in the scene). */
  onChip?: (id: string) => void;
  /** Pointer over a chip: emphasises that strut in the scene. */
  onChipHover?: (id: string | null) => void;
  /** A previewed Auto-fix option is drawn as a ghost. */
  ghost: boolean;
  changes: GhostChange[];
  /** Show the mouse hint (until the first interaction); it fades out when this turns false. */
  hint: boolean;
}

export function Hud3D({ s, chips, highlightId, onChip, onChipHover, ghost, changes, hint }: Hud3DProps) {
  const showChanges = ghost && changes.length > 0;
  const legend: LegendItem[] = RATIO_STEPS.map((r) => ({ color: STATUS_C[r.status], kind: 'box', label: <span className="num">{r.text}</span> }));
  if (ghost) legend.push({ color: 'var(--accent)', kind: 'dash', label: s.legendGhost });

  return (
    <>
      {/* top-left column: the chips, then the changes card; a second row of chips pushes the card down */}
      <div className="v3-tl">
        {chips.length > 0 && (
          <div className="v3-chips no-print" role="group" aria-label={s.pilesGroup}>
            {chips.map((c) => {
              const title = c.status === 'tension' ? s.chipTension(c.id) : s.chipHint(c.id, c.text);
              const body = (
                <>
                  <span className="v3-dot" aria-hidden="true" />
                  <b>{c.id}</b>
                  <span className="v3-chip-sep" aria-hidden="true">
                    ·
                  </span>
                  <span className={c.status === 'tension' ? 'v3-chip-v' : 'num v3-chip-v'}>{c.status === 'tension' ? s.tension : c.text}</span>
                </>
              );
              const style = { '--c': STATUS_C[c.status] } as CSSProperties;
              return onChip ? (
                <button
                  key={c.id}
                  type="button"
                  className="v3-chip"
                  data-st={c.status}
                  style={style}
                  aria-pressed={c.id === highlightId}
                  title={title}
                  aria-label={title}
                  onClick={() => onChip(c.id)}
                  onPointerEnter={() => onChipHover?.(c.id)}
                  onPointerLeave={() => onChipHover?.(null)}
                  onFocus={() => onChipHover?.(c.id)}
                  onBlur={() => onChipHover?.(null)}
                >
                  {body}
                </button>
              ) : (
                <span key={c.id} className="v3-chip" data-st={c.status} style={style} title={title}>
                  {body}
                </span>
              );
            })}
          </div>
        )}

        {showChanges && (
          <section className="v3-changes ui-overlay" aria-label={s.changesTitle}>
            <h3 className="label">
              <Swatch color="var(--accent)" kind="dash" />
              {s.legendGhost}
            </h3>
            <dl>
              {changes.map((c) => (
                <div key={c.key}>
                  <dt>{s.changeLabels[c.key]}</dt>
                  <dd>
                    {/* numbers in mono glued to their units, words ("không cần", "cấu tạo") in the UI font */}
                    <NumText className="v3-from" text={c.from} />
                    <span className="v3-arrow">→</span>
                    <NumText className="v3-to" text={c.to} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>

      <div className="v3-legend ui-overlay" title={s.legendStrutHint}>
        <Legend title={s.legendStrut} items={legend} ariaLabel={s.legendStrutHint} />
      </div>

      {/* top-right; it fades out after the first interaction and steps aside while an option is previewed */}
      <p className="v3-hint ui-overlay no-print" aria-hidden="true" data-gone={hint && !showChanges ? undefined : ''}>
        {s.hint}
      </p>
    </>
  );
}
