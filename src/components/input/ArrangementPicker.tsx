import { useRef, type KeyboardEvent } from 'react';
import { ARRANGEMENTS } from '../../core/piles';
import type { ArrangementId, Lang, PileShape } from '../../core/types';
import { NumText, cx } from '../../ui';
import { PatternGlyph } from './PatternGlyph';
import type { InputStrings } from './strings';

export interface ArrangementPickerProps {
  value: ArrangementId;
  shape: PileShape;
  onChange: (id: ArrangementId) => void;
  lang: Lang;
  s: InputStrings;
  /** Labelled by the surrounding field. */
  labelledBy?: string;
  describedBy?: string;
  id?: string;
}

/**
 * Pile layout picker: one radio card per arrangement with a tiny plan and one label, the pile count ("2 cọc") or
 * "Tự nhập". The layout code (P2…P9) is in the tooltip and the accessible name only. A radio group with a roving tab
 * stop: ←/→/↑/↓ move the selection, Home/End jump.
 */
export function ArrangementPicker({ value, shape, onChange, lang, s, labelledBy, describedBy, id }: ArrangementPickerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    const i = Math.max(0, ARRANGEMENTS.findIndex((a) => a.id === value));
    const n = ARRANGEMENTS.length;
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + n) % n;
    const target = ARRANGEMENTS[next].id;
    onChange(target);
    requestAnimationFrame(() => ref.current?.querySelector<HTMLButtonElement>(`[data-value="${target}"]`)?.focus());
  };
  return (
    <div
      ref={ref}
      id={id}
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className="grid grid-cols-4 gap-2 @min-[560px]:grid-cols-8"
      onKeyDown={onKeyDown}
    >
      {ARRANGEMENTS.map((a) => {
        const checked = a.id === value;
        const custom = a.id === 'CUSTOM';
        const name = custom ? a.label[lang] : `${a.label[lang]} (${a.id})`;
        return (
          <button
            key={a.id}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={name}
            data-value={a.id}
            tabIndex={checked ? 0 : -1}
            title={name}
            onClick={() => {
              if (!checked) onChange(a.id);
            }}
            className={cx(
              'group flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-sm border px-1 pt-2 pb-2',
              'transition-[transform,border-color,background-color,color] duration-[200ms] ease-std',
              'hover:-translate-y-px hover:duration-[140ms] active:scale-[0.985] active:duration-[90ms]',
              checked ? 'border-accent bg-accent-soft text-accent' : 'border-rule bg-sheet text-ink-2 hover:border-ink-3 hover:text-ink',
            )}
          >
            <PatternGlyph arrangement={a.id} shape={shape} />
            {/* line-height 1.35: the overflow clip of `truncate` must not cut the dot below (ậ, ọ) */}
            <span className="max-w-full truncate text-sm leading-[1.35] font-semibold">{custom ? s.customTile : <NumText text={s.nPiles(a.n ?? 0)} />}</span>
          </button>
        );
      })}
    </div>
  );
}
