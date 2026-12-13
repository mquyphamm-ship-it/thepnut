/** React pieces shared by the plan, the elevation and the sections. */
import type { KeyboardEvent, ReactNode } from 'react';
import { num } from './labels';
import { DimChainV, Leader } from './svg';
import { nn, placeLeaders, type View } from './svgMath';

/**
 * Clickable pile (or group of piles that coincide on the drawing): a button for the mouse and the keyboard.
 * Without `onActivate` (printing) it is a plain group.
 */
export function PileHit({ label, pressed, onActivate, x, y, w, h, children }: {
  label: string;
  pressed: boolean;
  onActivate?: () => void;
  /** Hit rectangle in SVG px. */
  x: number;
  y: number;
  w: number;
  h: number;
  children: ReactNode;
}) {
  if (!onActivate) return <g>{children}</g>;
  const onKeyDown = (e: KeyboardEvent<SVGGElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    onActivate();
  };
  return (
    <g className="hit" role="button" tabIndex={0} aria-label={label} aria-pressed={pressed} onClick={onActivate} onKeyDown={onKeyDown}>
      {children}
      <rect className="hit-area" x={nn(x)} y={nn(y)} width={nn(Math.max(0, w))} height={nn(Math.max(0, h))} />
    </g>
  );
}

/** Vertical dimensions left of an elevation or section: z_bot · zone height · rest, then H (as the tool). */
export function ZoneDims({ V, x, H, zone, zoneWord }: {
  V: View;
  /** Screen x of the left cap face. */
  x: number;
  H: number;
  zone: { zTop: number; zBot: number; h: number };
  zoneWord: string;
}) {
  const inside = zone.h > 0 && zone.zBot > 0 && zone.zTop < H;
  return (
    <>
      {inside && (
        <DimChainV
          ys={[V.Y(H), V.Y(zone.zTop), V.Y(zone.zBot), V.Y(0)]}
          xFrom={x}
          xd={x - 28}
          labels={[num(H - zone.zTop), `${num(zone.h)} ${zoneWord}`, num(zone.zBot)]}
        />
      )}
      <DimChainV ys={[V.Y(H), V.Y(0)]} xFrom={x} xd={x - 64} labels={[num(H)]} />
    </>
  );
}

export interface LeaderItem {
  /** Point on the object, SVG px. */
  px: number;
  py: number;
  /** Wanted y of the text line. */
  want: number;
  l1: string;
  l2: string;
}

/** Leader labels in one column at x = ex, at least 46 px apart (tool: placeLd). */
export function placeLeaderItems(items: readonly LeaderItem[], yMin: number, yMax: number): (LeaderItem & { y: number })[] {
  return placeLeaders(items, 46, yMin, yMax);
}

export function Leaders({ items, ex }: { items: readonly (LeaderItem & { y: number })[]; ex: number }) {
  return (
    <>
      {items.map((q, i) => (
        <Leader key={i} px={q.px} py={q.py} ex={ex} ey={q.y} l1={q.l1} l2={q.l2} />
      ))}
    </>
  );
}
