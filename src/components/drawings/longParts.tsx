/**
 * Pieces shared by the elevation and the two sections (views along x or y with z up): pile and column stubs, bars,
 * dimensions, the "no bursting bars" text and the dashed outline of an Auto-fix candidate.
 */
import { cx } from '../../ui';
import type { DesignResult } from '../../core/types';
import { groupPiles, nextInGroup, pileCut, stubColumn, stubPile } from './geom';
import { hasBars, num, pileIds, reactionValue } from './labels';
import { capRange, chainStops, columnHalf, longBars, NO_BURST_LH, nodeAt, noBurstBars, noBurstLines, pileAt, type HAxis } from './layout';
import { PileHit, ZoneDims } from './parts';
import type { DrawingStrings } from './strings';
import { DimChainH, Rich, RectW, Stub, type StubStyle } from './svg';
import { nn, type View } from './svgMath';

/** Cut plane of a section: axis 0 = plane x = v (B–B), 1 = plane y = v (A–A). null = elevation (projection). */
export type CutPlane = { axis: 0 | 1; v: number } | null;

/** Column stub above the cap: concrete (elevation), hatched when the section cuts it, dashed beyond it. */
export function ColumnStub({ V, r, h, cut, hatchId }: { V: View; r: DesignResult; h: HAxis; cut: CutPlane; hatchId: string }) {
  const { H, ac, bc } = r.input;
  const half = columnHalf(r, h);
  let sty: StubStyle = 'el';
  if (cut) sty = Math.abs(cut.v) <= (cut.axis === 0 ? ac : bc) / 2 + 1e-9 ? 'cut' : 'bey';
  return <Stub V={V} a={-half} b={half} z0={H} z1={H + stubColumn(H)} sty={sty} hatchId={hatchId} side="top" />;
}

/**
 * Pile stubs under the cap, one per group of piles that coincide along h. A section hatches the piles it cuts (with the
 * cut width of a round pile) and dashes the others. Piles in tension get a dashed red outline; groups are buttons.
 */
export function PileStubs({ V, r, h, cut, hatchId, s, highlight, onPile }: {
  V: View;
  r: DesignResult;
  h: HAxis;
  cut: CutPlane;
  hatchId: string;
  s: DrawingStrings;
  highlight?: string | null;
  onPile?: (id: string) => void;
}) {
  const { D, H, pileShape } = r.input;
  const circ = pileShape === 'CIRCULAR';
  const pileH = stubPile(H);
  return (
    <>
      {groupPiles(r.piles, h).map((g) => {
        let a = g.at - D / 2;
        let b = g.at + D / 2;
        let sty: StubStyle = 'el';
        if (cut) {
          const ext = g.piles.map((p) => pileCut(p, D, circ, cut.axis, cut.v)).filter((e): e is [number, number] => e !== null);
          if (ext.length) {
            a = Math.min(...ext.map((e) => e[0]));
            b = Math.max(...ext.map((e) => e[1]));
            sty = 'cut';
          } else {
            sty = 'bey';
          }
        }
        const ids = g.piles.map((p) => p.id);
        const marked = !!highlight && ids.includes(highlight);
        const tension = r.ok && !g.active;
        return (
          <PileHit
            key={`${g.at}-${ids[0]}`}
            label={s.pileButton(pileIds(g.piles), reactionValue(g.piles))}
            pressed={marked}
            onActivate={onPile ? () => onPile(nextInGroup(ids, highlight)) : undefined}
            x={V.X(g.at - D / 2)}
            y={V.Y(0)}
            w={D * V.k}
            h={pileH * V.k}
          >
            <Stub
              V={V}
              a={a}
              b={b}
              z0={-pileH}
              z1={0}
              sty={sty}
              hatchId={hatchId}
              side="bot"
              edgeClass={cx(tension && 'tens-e', marked && 'hl-e') || undefined}
              dashed={tension}
            />
          </PileHit>
        );
      })}
    </>
  );
}

/**
 * Bars of a view along h (tool: rebarLong / drawSecB): bars running along h as lines, bars across h as dots when
 * `dots` (always on the elevation, inside the covers for a section).
 */
export function LongBars({ V, r, h, dots }: { V: View; r: DesignResult; h: HAxis; dots: boolean }) {
  const { cover } = r.input;
  const [lo, hi] = capRange(r, h);
  const xa = nn(V.X(lo + cover));
  const xb = nn(V.X(hi - cover));
  const { botLine, botDot, burLine, burDot } = longBars(r, h);
  const wBot = nn(Math.max(2.6, botLine.phi * V.k));
  const rBot = nn(Math.max(2.8, (botDot.phi * V.k) / 2));
  const wBur = Math.max(2.2, burLine.phi * V.k);
  const rBur = nn(Math.max(burDot.dir === 'X' ? 2.4 : 1.9, (burDot.phi * V.k) / 2));
  return (
    <g className="nopt">
      {botLine.rows.map((w, i) =>
        w.n > 0 ? <line key={`bl${i}`} className="rb-bot" x1={xa} y1={nn(V.Y(w.z))} x2={xb} y2={nn(V.Y(w.z))} strokeWidth={wBot} /> : null,
      )}
      {dots &&
        botDot.rows.map((w, i) =>
          w.n > 0
            ? w.pos.map((p, j) => <circle key={`bd${i}-${j}`} className="rb-botd" cx={nn(V.X(p))} cy={nn(V.Y(w.z))} r={rBot} />)
            : null,
        )}
      {hasBars(burLine) &&
        burLine.z.map((z, i) => {
          const y = nn(V.Y(z));
          return burLine.dir === 'X' ? (
            <g key={`ul${i}`}>
              <line className="rb-Le" x1={xa} y1={y} x2={xb} y2={y} strokeWidth={nn(wBur + 1.6)} />
              <line className="rb-L" x1={xa} y1={y} x2={xb} y2={y} strokeWidth={nn(wBur)} />
            </g>
          ) : (
            <line key={`ul${i}`} className="rb-Bl" x1={xa} y1={y} x2={xb} y2={y} strokeWidth={nn(wBur)} />
          );
        })}
      {dots &&
        hasBars(burDot) &&
        burDot.z.map((z, i) =>
          burDot.pos.map((p, j) => (
            <circle key={`ud${i}-${j}`} className={burDot.dir === 'X' ? 'rb-Ld' : 'rb-B'} cx={nn(V.X(p))} cy={nn(V.Y(z))} r={rBur} />
          )),
        )}
    </g>
  );
}

/** Dimensions of a view along h: chain through the pile axes, overall length, zone and H on the left (tool). */
export function LongDims({ V, r, h, s }: { V: View; r: DesignResult; h: HAxis; s: DrawingStrings }) {
  const { H } = r.input;
  const [lo, hi] = capRange(r, h);
  const yb = V.Y(-stubPile(H));
  const { stops, labels } = chainStops(lo, hi, r.piles.map((p) => pileAt(p, h)));
  const last = stops.length - 1;
  return (
    <g className="nopt">
      {stops.length > 2 && (
        <DimChainH
          xs={stops.map((v) => V.X(v))}
          yFrom={stops.map((_, i) => (i === 0 || i === last ? V.Y(0) : yb))}
          yd={yb + 30}
          labels={labels}
        />
      )}
      <DimChainH xs={[V.X(lo), V.X(hi)]} yFrom={V.Y(0)} yd={yb + 62} labels={[num(hi - lo)]} />
      <ZoneDims V={V} x={V.X(lo)} H={H} zone={r.geometry.zone} zoneWord={s.zone} />
    </g>
  );
}

/**
 * Text in the bursting zone when no bursting bar is needed, centred at `at` (screen px; default: the middle of the
 * zone on the cap). On a cap narrower than the text (B–B of a 2-pile cap) it is set on two lines, broken after the
 * colon, so it does not run over the dimensions.
 */
export function NoBurstText({ V, r, h, s, at }: { V: View; r: DesignResult; h: HAxis; s: DrawingStrings; at?: { x: number; y: number } }) {
  const { zone } = r.geometry;
  if (!noBurstBars(r) || !(zone.h > 0)) return null;
  const [lo, hi] = capRange(r, h);
  const x = nn(at ? at.x : V.X((lo + hi) / 2));
  const y = (at ? at.y : V.Y((zone.zTop + zone.zBot) / 2)) + 4;
  const lines = noBurstLines(s.noBurst, (hi - lo) * V.k - 12);
  return (
    <g className="nopt">
      {lines.map((t, i) => (
        <Rich key={i} className="nlab halo" x={x} y={nn(y + (i - (lines.length - 1) / 2) * NO_BURST_LH)} textAnchor="middle" text={t} />
      ))}
    </g>
  );
}

/**
 * Dashed outline of an Auto-fix candidate on a view along h: cap, column and pile stubs, bursting zone, bars along h
 * and (elevation only) the strut axes.
 */
export function GhostLong({ V, g, h, struts }: { V: View; g: DesignResult; h: HAxis; struts: boolean }) {
  const { H, D, a, aBottom } = g.input;
  const [lo, hi] = capRange(g, h);
  const half = columnHalf(g, h);
  const colH = stubColumn(H);
  const pileH = stubPile(H);
  const { zone } = g.geometry;
  const { botLine, burLine } = longBars(g, h);
  const xa = nn(V.X(lo + g.input.cover));
  const xb = nn(V.X(hi - g.input.cover));
  const hline = (z: number, cls: string, key: string) => (
    <line key={key} className={cls} x1={xa} y1={nn(V.Y(z))} x2={xb} y2={nn(V.Y(z))} />
  );
  return (
    <g className="ghost" aria-hidden="true">
      <RectW V={V} x1={lo} z1={0} x2={hi} z2={H} className="g-k" />
      <RectW V={V} x1={-half} z1={H} x2={half} z2={H + colH} className="g-k" />
      {groupPiles(g.piles, h).map((p) => (
        <RectW key={`p${p.at}`} V={V} x1={p.at - D / 2} z1={-pileH} x2={p.at + D / 2} z2={0} className="g-k" />
      ))}
      {zone.h > 0 && (
        <>
          <line className="g-z" x1={nn(V.X(lo))} y1={nn(V.Y(zone.zTop))} x2={nn(V.X(hi))} y2={nn(V.Y(zone.zTop))} />
          <line className="g-z" x1={nn(V.X(lo))} y1={nn(V.Y(zone.zBot))} x2={nn(V.X(hi))} y2={nn(V.Y(zone.zBot))} />
        </>
      )}
      {struts &&
        g.piles
          .filter((p) => p.active)
          .map((p) => (
            <line
              key={`s${p.id}`}
              className="g-s"
              x1={nn(V.X(pileAt(p, h)))}
              y1={nn(V.Y(aBottom))}
              x2={nn(V.X(nodeAt(p, h)))}
              y2={nn(V.Y(H - a / 2))}
            />
          ))}
      {botLine.rows.map((w, i) => (w.n > 0 ? hline(w.z, 'g-bot', `b${i}`) : null))}
      {hasBars(burLine) && burLine.z.map((z, i) => hline(z, burLine.dir === 'X' ? 'g-L' : 'g-B', `u${i}`))}
    </g>
  );
}
