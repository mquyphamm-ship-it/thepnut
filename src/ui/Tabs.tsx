import { useId, useRef, type HTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from './cx';
import { useIndicator } from './useIndicator';

export interface TabItem<T extends string | number> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
  /** Small trailing element (a count badge). */
  extra?: ReactNode;
  /** Native tooltip of the tab, e.g. its key hint: 'Mặt đứng · phím 2'. */
  title?: string;
}

export interface TabsProps<T extends string | number> {
  value: T;
  tabs: TabItem<T>[];
  onChange: (v: T) => void;
  ariaLabel?: string;
  /** Prefix for the tab / panel ids; pair with <TabPanel idBase=… value=…>. Default: generated. */
  idBase?: string;
  className?: string;
  /** Extra content at the right end of the tab bar (zoom buttons…). */
  trailing?: ReactNode;
}

const slug = (v: string | number) => String(v).replace(/[^A-Za-z0-9_-]/g, '_');
const tabId = (base: string, v: string | number) => `${base}-tab-${slug(v)}`;
const panelId = (base: string, v: string | number) => `${base}-panel-${slug(v)}`;

/**
 * Tab bar: Be Vietnam Pro 600 14 px in sentence case, 44 px high, the selected tab in ink over a sliding 2 px accent
 * underline. Hover tints the text only (no lift); press scales to .985. Arrow keys / Home / End move between tabs.
 */
export function Tabs<T extends string | number>({ value, tabs, onChange, ariaLabel, idBase, className, trailing }: TabsProps<T>) {
  const autoId = useId();
  const base = idBase ?? `t${autoId.replace(/:/g, '')}`;
  const listRef = useRef<HTMLDivElement>(null);
  const ind = useIndicator(listRef, '[aria-selected="true"]', `${String(value)}|${tabs.length}`);
  const enabled = tabs.filter((t) => !t.disabled);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key) || enabled.length === 0) return;
    e.preventDefault();
    const i = enabled.findIndex((t) => t.value === value);
    const next =
      e.key === 'Home' ? 0 : e.key === 'End' ? enabled.length - 1 : (Math.max(0, i) + (e.key === 'ArrowRight' ? 1 : -1) + enabled.length) % enabled.length;
    const target = enabled[next];
    onChange(target.value);
    requestAnimationFrame(() => document.getElementById(tabId(base, target.value))?.focus());
  };

  return (
    <div className={cx('flex items-stretch', className)}>
      <div ref={listRef} role="tablist" aria-label={ariaLabel} className="ui-tabs min-w-0 flex-1" onKeyDown={onKeyDown}>
        {tabs.map((t) => {
          const selected = t.value === value;
          return (
            <button
              key={String(t.value)}
              id={tabId(base, t.value)}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={panelId(base, t.value)}
              tabIndex={selected ? 0 : -1}
              disabled={t.disabled}
              title={t.title}
              className="ui-tab"
              onClick={() => {
                if (!selected) onChange(t.value);
              }}
            >
              {t.icon}
              {t.label}
              {t.extra}
            </button>
          );
        })}
        <span className="ui-tab-ind" data-instant={ind.instant ? '' : undefined} style={ind.style} aria-hidden="true" />
      </div>
      {trailing && <div className="flex flex-none items-center gap-2 border-b border-rule px-2">{trailing}</div>}
    </div>
  );
}

export interface TabPanelProps extends HTMLAttributes<HTMLDivElement> {
  idBase: string;
  value: string | number;
  /** Render the panel (others should not be rendered, or pass hidden). */
  children?: ReactNode;
}

/** Panel paired with a tab of <Tabs idBase=…>. */
export function TabPanel({ idBase, value, children, ...rest }: TabPanelProps) {
  return (
    <div role="tabpanel" id={panelId(idBase, value)} aria-labelledby={tabId(idBase, value)} tabIndex={0} {...rest}>
      {children}
    </div>
  );
}
