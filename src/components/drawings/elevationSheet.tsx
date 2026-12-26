/**
 * Elevation (Mặt đứng): projection of the cap on the XZ plane, looking along +y (tool: drawLong with isSec = false),
 * generalised to N piles. Piles, struts and nodes that coincide in the projection are drawn once and labelled (×n).
 */
import type { ReactNode } from 'react';
import type { DesignResult } from '../../core/types';
import { effectiveCutX, groupPiles, projectedBottleXZ, sectionDrawable, stubColumn, stubPile, strutFrame, strutGroupsXZ, pathOf } from './geom';
import { axialLabel, kN, leaderWidth, momentLabel, reactionLabel, strutBurstLabel, strutForceLabel, thetaLabel } from './labels';
import {
  arcPile,
  barRowSegs,
  boxClearOf,
  boxInside,
  leaderPad,
  longExtent,
  longLeaderItems,
  NO_BURST_FS,
  NO_BURST_LH,
  noBurstBars,
  noBurstLines,
  nudges,
  shiftBox,
  thetaArc,
  titleEnd,
  uprightAngle,
  type Seg,
} from './layout';
import { ColumnStub, GhostLong, LongBars, LongDims, NoBurstText, PileStubs } from './longParts';
import { Leaders, placeLeaderItems } from './parts';
import type { Sheet } from './Stage';
import type { DrawingStrings } from './strings';
import { Arrow, CutMark, GhostTag, Hatch, Note, RectW, Rich, Title, ZoneBand } from './svg';
import { distinct, LabelSpace, mkView, nn, rotatedBox, textBox, textWidth, type Box } from './svgMath';

export interface LongSheetOpts {
  s: DrawingStrings;
  /** Prefix of the ids of <clipPath>/<pattern> (unique per drawing). */
  uid: string;
  /** Sheet width, px. */
  W: number;
  /** Stored cut positions (cuts.ts); null = default. */
  cutX: number | null;
  cutY: number | null;
  ghost?: DesignResult | null;
  highlight?: string | null;
  onPile?: (id: string) => void;
}

export function drawElevation(r: DesignResult, o: LongSheetOpts): Sheet | null {
  if (!sectionDrawable(r)) return null;
  const { s, uid } = o;
  const g = o.ghost && sectionDrawable(o.ghost) ? o.ghost : null;
  const hl = o.highlight ?? null;
  const { input } = r;
  const { H, a, aBottom, ac, D, Nuls, My } = input;
  const colH = stubColumn(H);
  const pileH = stubPile(H);
  const ext = longExtent(r, g, 'x');
  const pad = { l: 112, r: 236, t: 86, b: 106 };
  const fit = (padR: number) => mkView(ext.lo, ext.hi, ext.zMin, ext.zMax, o.W, 690, { ...pad, r: padR });
  // widen the right margin when a leader text would run past the sheet (the texts do not depend on the scale)
  const V0 = fit(pad.r);
  const padR = leaderPad(longLeaderItems(V0, r, 'x', true, s), 30, pad.r);
  const V = padR > pad.r ? fit(padR) : V0;
  const { X, Y } = V;
  const [lo, hi] = r.geometry.capX;
  const { zone } = r.geometry;
  const hid = `${uid}-h`;
  const cid = `${uid}-c`;
  const zt = H - a / 2;
  const space = new LabelSpace();
  const marked = (ids: readonly { id: string }[]) => !!hl && ids.some((p) => p.id === hl);

  // ── struts that coincide in the projection ──
  const groups = strutGroupsXZ(r);
  const bottles = groups.map((sg) => {
    const rep = sg.piles.find((p) => p.id === hl) ?? [...sg.piles].sort((p, q) => q.C - p.C)[0];
    return { sg, d: pathOf(projectedBottleXZ(strutFrame(rep, r)), X, Y), hl: marked(sg.piles) };
  });

  // ── STM: struts, tie, top chord, nodes ──
  const bots = distinct(groups.map((sg) => sg.at));
  const tops = distinct(groups.map((sg) => sg.top));
  const tieOn = r.bottom.X.T > 0 && bots.length > 1;
  const stm: ReactNode[] = [];
  // lateral bursting forces T_in · T_out of the struts (user request 26/12/2026), placed after every other label;
  // the parallel label C of the same strut is not an obstacle (their axis-aligned boxes overlap on a skew strut)
  const burstLabels: { own: Box; box: Box; node: ReactNode }[] = [];
  for (const { sg, hl: h1 } of bottles) {
    stm.push(
      <line key={`c${sg.at}-${sg.top}`} className={h1 ? 'stm-c hl-s' : 'stm-c'} x1={nn(X(sg.at))} y1={nn(Y(aBottom))} x2={nn(X(sg.top))} y2={nn(Y(zt))} />,
    );
  }
  if (tops.length > 1) {
    stm.push(<line key="chord" className="stm-c" x1={nn(X(tops[0]))} y1={nn(Y(zt))} x2={nn(X(tops[tops.length - 1]))} y2={nn(Y(zt))} />);
  }
  if (tieOn) {
    stm.push(<line key="tie" className="stm-t" x1={nn(X(bots[0]))} y1={nn(Y(aBottom))} x2={nn(X(bots[bots.length - 1]))} y2={nn(Y(aBottom))} />);
  }
  for (const x of bots) stm.push(<circle key={`nb${x}`} className="stm-n" cx={nn(X(x))} cy={nn(Y(aBottom))} r={4} />);
  for (const x of tops) stm.push(<circle key={`nt${x}`} className="stm-n" cx={nn(X(x))} cy={nn(Y(zt))} r={4} />);

  // ── labels: T first (centre), then the node labels, the strut forces and θ ──
  const labels: ReactNode[] = [];
  if (tieOn) {
    const tx = X((bots[0] + bots[bots.length - 1]) / 2);
    const ty = Y(0) + 16;
    const t = `T = ${kN(r.bottom.X.T)}`;
    space.add(textBox(tx, ty, textWidth(t, 13), 13, 'middle'));
    labels.push(<Rich key="T" className="frc frc-t halo" x={nn(tx)} y={nn(ty)} textAnchor="middle" text={t} />);
  }
  {
    const x = X(ac / 2) + 7;
    const y = Y(zt) + 4;
    if (space.tryAdd(textBox(x, y, textWidth(s.nodeCCC, 12), 12))) {
      labels.push(<Rich key="ccc" className="nlab halo" x={nn(x)} y={nn(y)} text={s.nodeCCC} />);
    }
  }
  const actGroups = groupPiles(r.piles, 'x').filter((pg) => pg.active);
  if (actGroups.length) {
    // labels point to the middle of the cap: right of the left-most node, left of the right-most one
    const ends =
      actGroups.length > 1
        ? [
            { pg: actGroups[0], left: true },
            { pg: actGroups[actGroups.length - 1], left: false },
          ]
        : [{ pg: actGroups[0], left: actGroups[0].at <= 0 }];
    ends.forEach(({ pg, left }, i) => {
      const x = left ? X(pg.at + D / 2) + 7 : X(pg.at - D / 2) - 7;
      const y = Y(0) + 16;
      const anchor = left ? 'start' : 'end';
      if (space.tryAdd(textBox(x, y, textWidth(s.nodeCCT, 12), 12, anchor))) {
        labels.push(<Rich key={`cct${i}`} className="nlab halo" x={nn(x)} y={nn(y)} textAnchor={anchor} text={s.nodeCCT} />);
      }
    });
  }
  for (const { sg, hl: h1 } of bottles) {
    const x1 = X(sg.at);
    const y1 = Y(aBottom);
    const x2 = X(sg.top);
    const y2 = Y(zt);
    const ang = uprightAngle(x1, y1, x2, y2);
    const t = strutForceLabel(sg.piles);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    // the text sits 8 px above the axis (in the rotated frame)
    const rad = (ang * Math.PI) / 180;
    const cx = mx + 12 * Math.sin(rad);
    const cy = my - 12 * Math.cos(rad);
    const cBox = rotatedBox(cx, cy, textWidth(t, 13), 15, ang);
    if (!t || !space.tryAdd(cBox)) continue;
    // the lateral bursting forces go on the other side of the axis, under C: placed last (below), where room is left
    const tb = strutBurstLabel(sg.piles);
    if (tb) {
      burstLabels.push({
        own: cBox,
        box: rotatedBox(mx - 13 * Math.sin(rad), my + 13 * Math.cos(rad), textWidth(tb, 12), 14, ang),
        node: (
          <Rich
            key={`b${sg.at}-${sg.top}`}
            className={h1 ? 'frc frc-b frc-hl halo' : 'frc frc-b halo'}
            transform={`translate(${nn(mx)} ${nn(my)}) rotate(${nn(ang)})`}
            textAnchor="middle"
            dy={17}
            text={tb}
          />
        ),
      });
    }
    labels.push(
      <Rich
        key={`f${sg.at}-${sg.top}`}
        className={h1 ? 'frc frc-hl halo' : 'frc halo'}
        transform={`translate(${nn(mx)} ${nn(my)}) rotate(${nn(ang)})`}
        textAnchor="middle"
        dy={-8}
        text={t}
      />,
    );
  }
  const ap = arcPile(r, hl);
  const arc = ap ? thetaArc(X(ap.x), Y(aBottom), X(ap.xc), Y(zt)) : null;
  if (ap && arc) {
    const t = thetaLabel(ap, s, Math.abs(ap.uy) > 1e-3);
    labels.push(<path key="arc" className="ang" d={arc.d} />);
    // next to the arc, nudged up (or a little down) off the bar rows and dots and the strut axis when it sits on them
    const base = textBox(arc.lx, arc.ly, textWidth(t, 13), 13, arc.anchor);
    const strutAxis: Seg = [X(ap.x), Y(aBottom), X(ap.xc), Y(zt)];
    const rowSegs = barRowSegs(V, r, 'x', true);
    const dy = nudges(30, 8).find((d) => {
      const b = shiftBox(base, d);
      return boxClearOf(b, rowSegs, 4) && boxClearOf(b, [strutAxis], 3) && !space.hits(b);
    }) ?? 0;
    if (space.tryAdd(shiftBox(base, dy))) {
      labels.push(<Rich key="th" className="frc frc-k halo" x={nn(arc.lx)} y={nn(arc.ly + dy)} textAnchor={arc.anchor} text={t} />);
    }
  }

  // ── "no bursting bars" text, clear of the force labels: centred on the cap (middle of the zone, under its top, over
  // its bottom), else at the left or the right end of the zone; the middle when no spot is free ──
  let noBurstAt: { x: number; y: number } | undefined;
  if (noBurstBars(r) && zone.h > 0) {
    const lines = noBurstLines(s.noBurst, (hi - lo) * V.k - 12);
    const w = Math.max(...lines.map((t) => textWidth(t, NO_BURST_FS)));
    const hh = lines.length * NO_BURST_LH;
    const top = Y(zone.zTop);
    const bot = Y(zone.zBot);
    const xL = X(lo) + 8 + w / 2;
    const xR = X(hi) - 8 - w / 2;
    const xs = [X((lo + hi) / 2), ...(xR > xL ? [xL, xR] : [])];
    const ys = [(top + bot) / 2, top + hh / 2 + 6, bot - hh / 2 - 6];
    const spots = xs.flatMap((x) => ys.map((y) => ({ x, y })));
    const box = (p: { x: number; y: number }) => ({ x0: p.x - w / 2, y0: p.y - hh / 2, x1: p.x + w / 2, y1: p.y + hh / 2 });
    noBurstAt = spots.find((p) => !space.hits(box(p), 2)) ?? spots[0];
    space.add(box(noBurstAt));
  }

  // ── leaders on the right (placed first: the reactions keep clear of their text) ──
  const items = placeLeaderItems(longLeaderItems(V, r, 'x', true, s), 64, V.H - 40);
  const ex = X(ext.hi) + 30;
  for (const it of items) space.add({ x0: ex, y0: it.y - 20, x1: ex + leaderWidth(it), y1: it.y + 18 });

  // ── loads: N (and M_y) on the column, reactions under the piles ──
  const yTop = Y(H + colH);
  const loads: ReactNode[] = [
    <Arrow key="N" x1={X(0)} y1={yTop - 44} x2={X(0)} y2={yTop - 7} />,
    <Rich key="Nt" className="frc frc-k" x={nn(X(0) + 9)} y={nn(yTop - 24)} text={axialLabel(Nuls)} />,
  ];
  if (Math.abs(My) > 1e-9) {
    loads.push(<Rich key="My" className="frc frc-k" x={nn(X(0) - 9)} y={nn(yTop - 24)} textAnchor="end" text={momentLabel('y', My)} />);
  }
  // lines a reaction label must not cross: the pile stub outlines and the cap-edge extension lines of the dimension
  // chains, which run down past the pile stubs
  const yDimEnd = Y(-pileH) + 72;
  const pileGroups = groupPiles(r.piles, 'x');
  const loadLines: Seg[] = [
    [X(lo), Y(0), X(lo), yDimEnd],
    [X(hi), Y(0), X(hi), yDimEnd],
    ...pileGroups.flatMap((pg): Seg[] => [
      [X(pg.at - D / 2), Y(0), X(pg.at - D / 2), Y(-pileH)],
      [X(pg.at + D / 2), Y(0), X(pg.at + D / 2), Y(-pileH)],
    ]),
  ];
  for (const pg of pileGroups) {
    const side = pg.at < -0.5 ? -1 : 1;
    const xa = X(pg.at + (side * D) / 4);
    const compression = pg.active;
    loads.push(
      compression ? (
        <Arrow key={`r${pg.at}`} x1={xa} y1={Y(-0.9 * pileH)} x2={xa} y2={Y(-0.3 * pileH)} />
      ) : (
        <Arrow key={`r${pg.at}`} x1={xa} y1={Y(-0.3 * pileH)} x2={xa} y2={Y(-0.9 * pileH)} className="tens-a" />
      ),
    );
    const t = reactionLabel(pg.piles, s);
    // outside the pile first (as the tool), then on its inner side, one line lower each time
    const spots = [side, -side, side, -side, side, -side].map((sd, i) => ({
      x: X(pg.at + (sd * D) / 2) + sd * 7,
      y: Y(-0.6 * pileH) + 4 + Math.floor(i / 2) * 16,
      anchor: (sd < 0 ? 'end' : 'start') as 'end' | 'start',
    }));
    // still outside the pile, but past the cap-edge extension line when the text does not fit before it
    const capEdge = X(side < 0 ? lo : hi);
    const nearEdge = Math.abs(capEdge - spots[0].x) < textWidth(t, 13) + 16;
    const past = spots.flatMap((p, i) => (i % 2 === 0 && nearEdge ? [p, { ...p, x: capEdge + side * 9 }] : [p]));
    // a spot must keep the whole text on the sheet (a long range "R = −513 … −303 kN · kéo" left of the cap would be cut)
    const fits = (p: (typeof spots)[number], clear: boolean) => {
      const box = textBox(p.x, p.y, textWidth(t, 13), 13, p.anchor);
      return boxInside(box, V.W, V.H) && (!clear || boxClearOf(box, loadLines, 3)) && space.tryAdd(box, 8);
    };
    // clear of the lines first; when no spot is, the first free one (as before) so the reaction is never lost
    const spot = past.find((p) => fits(p, true)) ?? spots.find((p) => fits(p, false));
    if (spot) {
      loads.push(
        <Rich key={`rt${pg.at}`} className={compression ? 'frc frc-k' : 'frc frc-t'} x={nn(spot.x)} y={nn(spot.y)} textAnchor={spot.anchor} text={t} />,
      );
    }
  }

  for (const b of burstLabels) {
    if (space.hitsExcept(b.box, [b.own])) continue;
    space.add(b.box);
    labels.push(b.node);
  }

  const xCut = effectiveCutX(r, o.cutX);

  const body = (
    <>
      <defs>
        <clipPath id={cid}>
          <RectW V={V} x1={lo} z1={0} x2={hi} z2={H} />
        </clipPath>
        <Hatch id={hid} />
      </defs>
      <Title x={16} y={30} title={s.elevTitle} sub={s.elevSub} />
      <ColumnStub V={V} r={r} h="x" cut={null} hatchId={hid} />
      <PileStubs V={V} r={r} h="x" cut={null} hatchId={hid} s={s} highlight={hl} onPile={o.onPile} />
      <RectW V={V} x1={lo} z1={0} x2={hi} z2={H} className="c-fill" />
      {zone.h > 0 && <ZoneBand V={V} a={lo} b={hi} zBot={zone.zBot} zTop={zone.zTop} />}
      <g className="nopt">
        <RectW V={V} x1={-ac / 2} z1={H - a} x2={ac / 2} z2={H} className="node" />
        {actGroups.map((pg) => {
          const wt = pg.piles.find((p) => p.active)?.cct.wt ?? 0;
          return wt > 0 ? <RectW key={`n${pg.at}`} V={V} x1={pg.at - D / 2} z1={0} x2={pg.at + D / 2} z2={Math.min(wt, H)} className="node" /> : null;
        })}
      </g>
      <g clipPath={`url(#${cid})`} className="nopt">
        {bottles.map((b) => (b.d ? <path key={`b${b.sg.at}-${b.sg.top}`} className={b.hl ? 'bottle hl-s' : 'bottle'} d={b.d} /> : null))}
      </g>
      <RectW V={V} x1={lo} z1={0} x2={hi} z2={H} className="c-out" />
      <LongBars V={V} r={r} h="x" dots />
      <NoBurstText V={V} r={r} h="x" s={s} at={noBurstAt} />
      <g className="nopt">{stm}</g>
      <g className="nopt">{labels}</g>
      <g className="nopt">{loads}</g>
      <LongDims V={V} r={r} h="x" s={s} />
      <CutMark dir="v" at={X(xCut)} from={Y(H) - 20} to={Y(0) + 20} letter="B" />
      <g className="nopt">
        <Leaders items={items} ex={ex} />
      </g>
      <Note V={V} text={s.note} />
      {g && <GhostLong V={V} g={g} h="x" struts />}
      {g && <GhostTag W={V.W} text={s.ghostTag} after={titleEnd(s.elevTitle, s.elevSub)} />}
    </>
  );
  return { W: V.W, H: V.H, body };
}
