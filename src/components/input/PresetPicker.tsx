/**
 * Design presets (spec §13): the reference 2-pile example and the 6 Vietnamese high-rise caps. In the right column one
 * row: "Mẫu thiết kế", the name of the current design and "Đổi mẫu…". The dialog lists the presets as tiles with their
 * pile layout (a radio group); the tile of the preset that matches the current input says "Đang dùng". "Nạp mẫu"
 * replaces the whole input and offers "Hoàn tác".
 */
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useDesign, useUi } from '../../app/store';
import { NBSP, fmtInt } from '../../core/format';
import { PRESETS, type Preset } from '../../core/presets';
import { STANDARDS } from '../../core/standards';
import type { DesignInput } from '../../core/types';
import { useStrings } from '../../i18n';
import { Badge, Button, Dialog, NumText, cx } from '../../ui';
import { displayName, matchingPreset } from './model';
import { InlineNotice } from './parts';
import { PatternGlyph } from './PatternGlyph';
import { STRINGS, type InputStrings } from './strings';

/** "TCVN · 4 cọc D600 · H 1600 mm · N 9200 kN" */
function presetMeta(p: Preset, s: InputStrings): string {
  const i = p.input;
  const std = STANDARDS[i.standard]?.short ?? i.standard;
  return [std, `${s.presetPiles(i.piles.length)} D${fmtInt(i.D)}`, `H${NBSP}${fmtInt(i.H)}${NBSP}mm`, `N${NBSP}${fmtInt(i.Nuls)}${NBSP}kN`].join(' · ');
}

export function PresetPicker() {
  const { input, replace } = useDesign();
  const { tx, lang } = useUi();
  const s = useStrings(STRINGS);
  const titleId = `ip-presets-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const current = useMemo(() => matchingPreset(input, PRESETS), [input]);
  const currentPreset = PRESETS.find((p) => p.id === current) ?? null;
  const name = currentPreset ? tx(currentPreset.title) : displayName(input, PRESETS, lang) || s.ownInput;

  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ prev: DesignInput; name: string } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const openDialog = () => {
    setSel(null);
    setOpen(true);
  };
  const load = (id: string | null) => {
    const p = PRESETS.find((x) => x.id === id);
    // a second click during the exit animation must not load again (it would overwrite the undo snapshot)
    if (!open || !p || p.id === current) return;
    setNotice({ prev: input, name: tx(p.title) });
    replace(p.input);
    setOpen(false);
  };

  // radio group: arrows move the selection, Home / End jump
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(e.key) || PRESETS.length === 0) return;
    e.preventDefault();
    const n = PRESETS.length;
    const at = PRESETS.findIndex((p) => p.id === (sel ?? current));
    const i = at < 0 ? 0 : at;
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : at < 0 ? 0 : (i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + n) % n;
    const id = PRESETS[next].id;
    setSel(id);
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-value="${id}"]`)?.focus();
  };
  const stop = sel ?? current ?? PRESETS[0]?.id;

  return (
    <section className="ip-presets ui-card" aria-labelledby={titleId}>
      <div className="ip-presets-row">
        <h2 id={titleId} className="label">
          {s.presets}
        </h2>
        <p className="ip-presets-name" title={name}>
          <NumText text={name} />
        </p>
        <Button size="sm" aria-haspopup="dialog" onClick={openDialog} disabled={PRESETS.length === 0} title={PRESETS.length === 0 ? s.noPresets : undefined}>
          {s.changePreset}
        </Button>
      </div>

      <div aria-live="polite">
        {notice && (
          <InlineNotice
            className="ip-presets-notice"
            undoLabel={s.undo}
            closeLabel={s.dismiss}
            onClose={() => setNotice(null)}
            onUndo={() => {
              replace(notice.prev);
              setNotice(null);
            }}
          >
            {s.loaded(notice.name)}
          </InlineNotice>
        )}
      </div>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        size="lg"
        className="ip-preset-modal"
        title={s.choosePreset}
        description={s.loadDesc}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>{s.cancel}</Button>
            <Button variant="primary" disabled={!sel || sel === current} onClick={() => load(sel)}>
              {s.load}
            </Button>
          </>
        }
      >
        <div ref={gridRef} role="radiogroup" aria-label={s.choosePreset} className="ip-preset-grid" onKeyDown={onKeyDown}>
          {PRESETS.map((p) => {
            const inUse = current === p.id;
            const checked = sel === p.id;
            const title = tx(p.title);
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={checked}
                aria-label={inUse ? s.presetCurrent(title) : title}
                aria-describedby={`${titleId}-${p.id}-d`}
                data-value={p.id}
                data-autofocus={p.id === stop ? '' : undefined}
                tabIndex={p.id === stop ? 0 : -1}
                className={cx('ip-preset', inUse && 'is-current')}
                onClick={() => setSel(p.id)}
                onDoubleClick={() => load(p.id)}
              >
                <PatternGlyph piles={p.input.piles} shape={p.input.pileShape} width={52} height={38} className="ip-preset-g" />
                <span className="ip-preset-txt">
                  <span className="ip-preset-t">
                    <span className="ip-preset-name">
                      <NumText text={title} />
                    </span>
                    {inUse && (
                      <Badge tone="accent" className="ip-preset-tag">
                        {s.inUse}
                      </Badge>
                    )}
                  </span>
                  <span className="ip-preset-m">
                    <NumText text={presetMeta(p, s)} />
                  </span>
                  <span id={`${titleId}-${p.id}-d`} className="ip-preset-d">
                    <NumText text={tx(p.description)} />
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </Dialog>
    </section>
  );
}
