/**
 * Sections A–A (cut along L at y, tool: drawLong with isSec = true) and B–B (cut along B at x, tool: drawSecB),
 * generalised to N piles: hatched concrete, bottle sections of the struts the plane cuts, cut / beyond piles,
 * bars along the view as lines and bars across it as dots (inside the covers), dimensions and leaders.
 */
import type { DesignResult } from '../../core/types';
import { bottleSection, effectiveCutX, effectiveCutY, pathOf, sectionDrawable, strutFrame } from './geom';
import { num } from './labels';
import { capRange, insideCover, leaderPad, longExtent, longLeaderItems, titleEnd, type HAxis } from './layout';
import { ColumnStub, GhostLong, LongBars, LongDims, NoBurstText, PileStubs, type CutPlane } from './longParts';
import type { LongSheetOpts } from './elevationSheet';
import { Leaders, placeLeaderItems } from './parts';
import type { Sheet } from './Stage';
import { CutMark, GhostTag, Hatch, Note, RectW, Title, ZoneBand } from './svg';
import { mkView } from './svgMath';

export type SectionKind = 'A' | 'B';

/** Position of the plane of a section (clamped to the cap): y for A–A, x for B–B. */
export const sectionCut = (r: DesignResult, kind: SectionKind, o: Pick<LongSheetOpts, 'cutX' | 'cutY'>): number =>
  kind === 'A' ? effectiveCutY(r, o.cutY) : effectiveCutX(r, o.cutX);

export function drawSection(r: DesignResult, kind: SectionKind, o: LongSheetOpts): Sheet | null {
  if (!sectionDrawable(r)) return null;
  const { s, uid } = o;
  const g = o.ghost && sectionDrawable(o.ghost) ? o.ghost : null;
  const hl = o.highlight ?? null;
  const h: HAxis = kind === 'A' ? 'x' : 'y';
  const v = sectionCut(r, kind, o);
  const cut: CutPlane = { axis: kind === 'A' ? 1 : 0, v };
  const { input } = r;
  const { H, cover } = input;
  const ext = longExtent(r, g, h);

  // bars across the view are cut by the plane only between the covers
  const [clo, chi] = kind === 'A' ? r.geometry.capY : r.geometry.capX;
  const dots = insideCover(v, clo, chi, cover);

  // sheet (tool: A–A as the elevation, B–B with a wider right margin); the right margin grows for long leader texts
  const pad = kind === 'A' ? { l: 112, r: 236, t: 86, b: 106 } : { l: 116, r: 270, t: 86, b: 106 };
  const gap = kind === 'A' ? 30 : 34;
  const fit = (padR: number) => mkView(ext.lo, ext.hi, ext.zMin, ext.zMax, o.W, kind === 'A' ? 690 : 720, { ...pad, r: padR });
  const V0 = fit(pad.r);
  const padR = leaderPad(longLeaderItems(V0, r, h, dots, s), gap, pad.r);
  const V = padR > pad.r ? fit(padR) : V0;
  const { X, Y } = V;
  const [lo, hi] = capRange(r, h);
  const { zone } = r.geometry;
  const hid = `${uid}-h`;
  const cid = `${uid}-c`;

  const bottles = r.piles
    .filter((p) => p.active)
    .flatMap((p) =>
      bottleSection(strutFrame(p, r), cut.axis, v).map((poly, i) => ({
        key: `${p.id}-${i}`,
        d: pathOf(poly, X, Y),
        hl: p.id === hl,
      })),
    );

  const items = placeLeaderItems(longLeaderItems(V, r, h, dots, s), 64, V.H - 40);
  const other = kind === 'A' ? effectiveCutX(r, o.cutX) : effectiveCutY(r, o.cutY);

  const body = (
    <>
      <defs>
        <clipPath id={cid}>
          <RectW V={V} x1={lo} z1={0} x2={hi} z2={H} />
        </clipPath>
        <Hatch id={hid} />
      </defs>
      <Title
        x={16}
        y={30}
        title={kind === 'A' ? s.secATitle : s.secBTitle}
        sub={kind === 'A' ? s.secASub(num(v)) : s.secBSub(num(v))}
      />
      <ColumnStub V={V} r={r} h={h} cut={cut} hatchId={hid} />
      <PileStubs V={V} r={r} h={h} cut={cut} hatchId={hid} s={s} highlight={hl} onPile={o.onPile} />
      <RectW V={V} x1={lo} z1={0} x2={hi} z2={H} fill={`url(#${hid})`} />
      {zone.h > 0 && <ZoneBand V={V} a={lo} b={hi} zBot={zone.zBot} zTop={zone.zTop} />}
      <g clipPath={`url(#${cid})`} className="nopt">
        {bottles.map((b) => (b.d ? <path key={b.key} className={b.hl ? 'bottle hl-s' : 'bottle'} d={b.d} /> : null))}
      </g>
      <RectW V={V} x1={lo} z1={0} x2={hi} z2={H} className="c-out" />
      <LongBars V={V} r={r} h={h} dots={dots} />
      <NoBurstText V={V} r={r} h={h} s={s} />
      <LongDims V={V} r={r} h={h} s={s} />
      <CutMark dir="v" at={X(other)} from={Y(H) - 20} to={Y(0) + 20} letter={kind === 'A' ? 'B' : 'A'} />
      <g className="nopt">
        <Leaders items={items} ex={X(ext.hi) + gap} />
      </g>
      <Note V={V} text={s.note} />
      {g && <GhostLong V={V} g={g} h={h} struts={false} />}
      {g && <GhostTag W={V.W} text={s.ghostTag} after={titleEnd(kind === 'A' ? s.secATitle : s.secBTitle, kind === 'A' ? s.secASub(num(v)) : s.secBSub(num(v)))} />}
    </>
  );
  return { W: V.W, H: V.H, body };
}
