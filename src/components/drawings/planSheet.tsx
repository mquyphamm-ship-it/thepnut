/**
 * Plan (Mặt bằng), looking down, x to the right (L) and y up (B): cap, column (cut, hatched), piles (square or round,
 * P1…, reactions), plan projections of the struts (band width ∝ C) with their C-C-C sub-nodes, bottom bars X / Y,
 * bursting bars (layer), cut lines A–A / B–B at the shared positions, dimensions (edge, pile spacing, L, B) and leaders.
 */
import type { ReactNode } from 'react';
import type { DesignResult } from '../../core/types';
import { bottomPositions, effectiveCutX, effectiveCutY, planDrawable, subNodeRect } from './geom';
import { bottomLabel, bottomLine2, burstLabel, burstLine2, hasBars, kN, num, reactionLabel, strutBurstLabel, strutForceLabel } from './labels';
import { bandWidth, boxClearOf, chainStops, edgeSegments, pileTagSpot, planExtent, titleEnd, uprightAngle, type Seg } from './layout';
import { Leaders, PileHit, placeLeaderItems, type LeaderItem } from './parts';
import { GhostPlan, PileOutline, PlanRect } from './planParts';
import type { Sheet } from './Stage';
import type { DrawingStrings } from './strings';
import { CutMark, DimChainH, DimChainV, GhostTag, Hatch, Note, Rich, Title } from './svg';
import { LabelSpace, mkView, nn, rotatedBox, textBox, textWidth } from './svgMath';
import type { PlanLayers } from './viewState';

export interface PlanSheetOpts {
  s: DrawingStrings;
  uid: string;
  W: number;
  layers: PlanLayers;
  cutX: number | null;
  cutY: number | null;
  ghost?: DesignResult | null;
  highlight?: string | null;
  onPile?: (id: string) => void;
}

/** Gaps between the cap faces and the dimension lines (px): edge, pile axes, overall. */
const DIM_ROWS = [46, 72, 98] as const;

export function drawPlan(r: DesignResult, o: PlanSheetOpts): Sheet | null {
  if (!planDrawable(r)) return null;
  const { s, uid, layers } = o;
  const g = o.ghost && planDrawable(o.ghost) ? o.ghost : null;
  const hl = o.highlight ?? null;
  const { input } = r;
  const { D, ac, bc, cover } = input;
  const circ = input.pileShape === 'CIRCULAR';
  const [x0, x1] = r.geometry.capX;
  const [y0, y1] = r.geometry.capY;
  const ext = planExtent(r, g);
  const V = mkView(ext.x0, ext.x1, ext.y0, ext.y1, o.W, 720, { l: 136, r: 296, t: 96, b: 150 });
  const { X, Y, k } = V;
  const hid = `${uid}-h`;
  const space = new LabelSpace();
  const act = r.piles.filter((p) => p.active);
  const Cmax = act.reduce((m, p) => Math.max(m, p.C), 0);
  const tension = r.ok && r.piles.some((p) => !p.active);

  // ── lines the pile ids and reactions keep clear of: cut lines, centre lines, bars drawn, strut axes, cap outline ──
  const xCutAt = X(effectiveCutX(r, o.cutX));
  const yCutAt = Y(effectiveCutY(r, o.cutY));
  const sheetLines: Seg[] = [
    [xCutAt, 0, xCutAt, V.H],
    [0, yCutAt, V.W, yCutAt],
    [X(0), 0, X(0), V.H],
    [0, Y(0), V.W, Y(0)],
    [X(x0), Y(y0), X(x1), Y(y0)],
    [X(x0), Y(y1), X(x1), Y(y1)],
    [X(x0), Y(y0), X(x0), Y(y1)],
    [X(x1), Y(y0), X(x1), Y(y1)],
  ];
  if (r.ok) {
    const xa = X(x0 + cover);
    const xb = X(x1 - cover);
    const ya = Y(y0 + cover);
    const yb2 = Y(y1 - cover);
    const rowsY: number[] = [];
    const rowsX: number[] = [];
    if (layers.bottom) {
      rowsY.push(...bottomPositions(r.bottom.X));
      rowsX.push(...bottomPositions(r.bottom.Y));
    }
    if (layers.burst && hasBars(r.burst.X)) rowsY.push(...r.burst.X.pos);
    if (layers.burst && hasBars(r.burst.Y)) rowsX.push(...r.burst.Y.pos);
    for (const y of rowsY) sheetLines.push([xa, Y(y), xb, Y(y)]);
    for (const x of rowsX) sheetLines.push([X(x), ya, X(x), yb2]);
    if (layers.strut) for (const p of act) if (p.l > 0.5) sheetLines.push([X(p.x), Y(p.y), X(p.xc), Y(p.yc)]);
  }

  // ── piles (buttons, under the bars as in reality); ids and reactions on the label layer above everything ──
  const piles: ReactNode[] = [];
  const pileLabels: ReactNode[] = [];
  for (const p of r.piles) {
    const isT = r.ok && !p.active;
    const mk = p.id === hl;
    const cls = `${isT ? 'pile-t' : 'pile'}${mk ? ' hl-e hl-f' : ''}`;
    const cx = X(p.x);
    const cy = Y(p.y);
    const rad = (D / 2) * k;
    // the id sits in the quarter of the pile away from the column, off the cut / centre lines through its centre
    const idW = textWidth(p.id, 12.5);
    const away = (d: number) => (d > 0.5 ? -1 : d < -0.5 ? 1 : 0);
    const tag = pileTagSpot({
      cx,
      cy,
      rad,
      circ,
      w: idW,
      fs: 12.5,
      sx: away(p.xc - p.x) || -1,
      sy: -away(p.yc - p.y) || -1,
      segs: sheetLines,
    });
    space.add(textBox(tag.x, tag.y + 4.5, idW, 12.5, 'middle'));
    piles.push(
      <PileHit
        key={p.id}
        label={s.pileButton(p.id, num(p.R))}
        pressed={mk}
        onActivate={o.onPile ? () => o.onPile?.(p.id) : undefined}
        x={cx - rad}
        y={cy - rad}
        w={2 * rad}
        h={2 * rad}
      >
        <PileOutline V={V} x={p.x} y={p.y} D={D} circ={circ} className={cls} />
      </PileHit>,
    );
    // the label layer lets clicks through (nopt), so the id stays part of the pile button for the pointer
    pileLabels.push(
      <text key={`id${p.id}`} className={mk ? 'pid halo frc-hl' : 'pid halo'} x={nn(tag.x)} y={nn(tag.y + 4.5)} textAnchor="middle">
        {p.id}
      </text>,
    );
  }
  if (r.ok) {
    for (const p of r.piles) {
      const t = reactionLabel([p], s);
      const cx = X(p.x);
      const rad = (D / 2) * k;
      const w = textWidth(t, 11.5);
      const ys = [Y(p.y) + rad + 14, Y(p.y) - rad - 6];
      // under (or over) the pile, slid sideways within the pile's width off the lines that cross it (the B–B cut
      // through the pile centre, the bars); centred as before when no position is clear
      const outward = p.xc > p.x + 0.5 ? -1 : 1;
      const shifts = [0];
      for (let d = 2; d <= rad; d += 2) shifts.push(outward * d, -outward * d);
      const clear = ys.flatMap((y) => shifts.map((dx) => ({ x: cx + dx, y }))).find((c) => {
        const b = textBox(c.x, c.y, w, 11.5, 'middle');
        return boxClearOf(b, sheetLines, 2) && !space.hits(b);
      });
      const spot = clear ?? ys.map((y) => ({ x: cx, y })).find((c) => !space.hits(textBox(c.x, c.y, w, 11.5, 'middle')));
      if (spot) {
        space.add(textBox(spot.x, spot.y, w, 11.5, 'middle'));
        pileLabels.push(
          <Rich key={p.id} className={p.active ? 'pr halo' : 'pr pr-t halo'} x={nn(spot.x)} y={nn(spot.y)} textAnchor="middle" text={t} />,
        );
      }
    }
  }

  // ── bars ──
  const bars: ReactNode[] = [];
  if (layers.bottom && r.ok) {
    const wX = nn(Math.max(1.4, r.bottom.X.phi * k));
    const wY = nn(Math.max(1.2, r.bottom.Y.phi * k * 0.8));
    for (const y of bottomPositions(r.bottom.X)) {
      bars.push(<line key={`bx${y}`} className="rbp rbp-bot" x1={nn(X(x0 + cover))} y1={nn(Y(y))} x2={nn(X(x1 - cover))} y2={nn(Y(y))} strokeWidth={wX} />);
    }
    for (const x of bottomPositions(r.bottom.Y)) {
      bars.push(
        <line key={`by${x}`} className="rbp rbp-bot" opacity={0.7} x1={nn(X(x))} y1={nn(Y(y0 + cover))} x2={nn(X(x))} y2={nn(Y(y1 - cover))} strokeWidth={wY} />,
      );
    }
  }
  if (layers.burst && r.ok) {
    const w = nn(Math.max(1.2, input.phiBurst * k));
    if (hasBars(r.burst.X)) {
      for (const y of r.burst.X.pos) {
        bars.push(<line key={`ux${y}`} className="rbp rbp-L" x1={nn(X(x0 + cover))} y1={nn(Y(y))} x2={nn(X(x1 - cover))} y2={nn(Y(y))} strokeWidth={w} />);
      }
    }
    if (hasBars(r.burst.Y)) {
      for (const x of r.burst.Y.pos) {
        bars.push(<line key={`uy${x}`} className="rbp rbp-B" x1={nn(X(x))} y1={nn(Y(y0 + cover))} x2={nn(X(x))} y2={nn(Y(y1 - cover))} strokeWidth={w} />);
      }
    }
  }

  // ── struts: bands under the column, axes and sub-nodes over it, forces along the bands ──
  const bands: ReactNode[] = [];
  const axes: ReactNode[] = [];
  const nodes: ReactNode[] = [];
  const forces: ReactNode[] = [];
  if (layers.strut) {
    for (const p of act) {
      const mk = p.id === hl;
      const bw = nn(bandWidth(p.C, Cmax));
      const ax = X(p.x);
      const ay = Y(p.y);
      const bx = X(p.xc);
      const by = Y(p.yc);
      if (p.l > 0.5) {
        bands.push(<line key={p.id} className={mk ? 'sband hl-s' : 'sband'} x1={nn(ax)} y1={nn(ay)} x2={nn(bx)} y2={nn(by)} strokeWidth={bw} />);
        axes.push(<line key={p.id} className={mk ? 'sline hl-s' : 'sline'} x1={nn(ax)} y1={nn(ay)} x2={nn(bx)} y2={nn(by)} />);
      } else {
        // pile straight under its sub-node: vertical strut, seen end-on
        bands.push(<circle key={p.id} className={mk ? 'sband hl-s' : 'sband'} cx={nn(ax)} cy={nn(ay)} r={nn(bw / 2)} fill="var(--strut)" />);
      }
      const rect = subNodeRect(p, r);
      if (rect) nodes.push(<PlanRect key={p.id} V={V} x0={rect.x0} y0={rect.y0} x1={rect.x1} y1={rect.y1} className="node" />);
      nodes.push(<circle key={`c${p.id}`} className="stm-n" cx={nn(bx)} cy={nn(by)} r={2.6} />);
    }
    for (const p of act) {
      if (!(p.l > 0.5)) continue;
      const ax = X(p.x);
      const ay = Y(p.y);
      const bx = X(p.xc);
      const by = Y(p.yc);
      const len = Math.hypot(bx - ax, by - ay);
      const t = strutForceLabel([p]);
      const w = textWidth(t, 12);
      const rad = (D / 2) * k;
      if (len - rad < w + 12) continue;
      // centre of the free part of the band (from the pile face to the column face)
      const f = (rad + (len - rad) / 2) / len;
      const mx = ax + (bx - ax) * f;
      const my = ay + (by - ay) * f;
      const ang = uprightAngle(ax, ay, bx, by);
      const a = (ang * Math.PI) / 180;
      const cx = mx + 11 * Math.sin(a);
      const cy = my - 11 * Math.cos(a);
      const cBox = rotatedBox(cx, cy, w, 14, ang);
      if (space.hits(cBox)) continue;
      // the lateral bursting forces under the band, on the other side of the axis (tested against the other labels
      // only: the two parallel labels of one strut have overlapping axis-aligned boxes on a skew strut)
      const tb = strutBurstLabel([p]);
      const wb = textWidth(tb, 11);
      const tBox = rotatedBox(mx - 12 * Math.sin(a), my + 12 * Math.cos(a), wb, 13, ang);
      const tbOk = tb !== '' && len - rad >= wb + 12 && !space.hits(tBox);
      space.add(cBox);
      if (tbOk) space.add(tBox);
      forces.push(
        <Rich
          key={p.id}
          className={p.id === hl ? 'frc frc-hl halo' : 'frc halo'}
          fontSize={12}
          transform={`translate(${nn(mx)} ${nn(my)}) rotate(${nn(ang)})`}
          textAnchor="middle"
          dy={-7}
          text={t}
          aria-label={s.strutOf(p.id, kN(p.C))}
        />,
      );
      if (tbOk) {
        forces.push(
          <Rich
            key={`b${p.id}`}
            className={p.id === hl ? 'frc frc-b frc-hl halo' : 'frc frc-b halo'}
            fontSize={11}
            transform={`translate(${nn(mx)} ${nn(my)}) rotate(${nn(ang)})`}
            textAnchor="middle"
            dy={16}
            text={tb}
          />,
        );
      }
    }
  }

  // ── centre lines of the column, centroid of the pile group ──
  const cen = r.geometry.centroid;
  const showG = Number.isFinite(cen.x) && Number.isFinite(cen.y) && Math.hypot(cen.x, cen.y) > 1;

  // ── cut lines at the shared positions ──
  const xCut = effectiveCutX(r, o.cutX);
  const yCut = effectiveCutY(r, o.cutY);

  // ── dimensions: edge · pile axes · overall, below (x) and left (y) ──
  const xs = r.piles.map((p) => p.x);
  const ys = r.piles.map((p) => p.y);
  const yb = Y(ext.y0);
  const xl = X(ext.x0);
  const chX = chainStops(x0, x1, xs);
  const chY = chainStops(y0, y1, ys);
  const dims = (
    <g className="nopt">
      {edgeSegments(x0, x1, xs, D).map(([a, b]) => (
        <DimChainH
          key={`ex${a}`}
          xs={[X(a), X(b)]}
          yFrom={Y(y0)}
          yd={yb + DIM_ROWS[0]}
          labels={[num(b - a)]}
          outside={a <= x0 + 0.5 ? 'start' : 'end'}
        />
      ))}
      {chX.stops.length > 2 && <DimChainH xs={chX.stops.map((v) => X(v))} yFrom={Y(y0)} yd={yb + DIM_ROWS[1]} labels={chX.labels} />}
      <DimChainH xs={[X(x0), X(x1)]} yFrom={Y(y0)} yd={yb + DIM_ROWS[2]} labels={[num(x1 - x0)]} />
      {edgeSegments(y0, y1, ys, D).map(([a, b]) => (
        <DimChainV key={`ey${a}`} ys={[Y(b), Y(a)]} xFrom={X(x0)} xd={xl - DIM_ROWS[0]} labels={[num(b - a)]} />
      ))}
      {chY.stops.length > 2 && (
        <DimChainV ys={[...chY.stops].reverse().map((v) => Y(v))} xFrom={X(x0)} xd={xl - DIM_ROWS[1]} labels={[...chY.labels].reverse()} />
      )}
      <DimChainV ys={[Y(y1), Y(y0)]} xFrom={X(x0)} xd={xl - DIM_ROWS[2]} labels={[num(y1 - y0)]} />
    </g>
  );

  // ── leaders on the right: dots ordered top → bottom like their texts, so the leader lines never cross ──
  // bottom X on the top bar, bursting X on the next one, bottom Y and bursting Y low on the right-most bar
  const items: LeaderItem[] = [];
  const atHeight = (f: number) => Y(y0 + cover + f * Math.max(0, y1 - y0 - 2 * cover));
  if (layers.bottom && r.ok) {
    const px = bottomPositions(r.bottom.X);
    if (px.length) {
      const py = Y(px[px.length - 1]);
      items.push({ px: X(x1 - cover) - 6, py, want: py, l1: bottomLabel(r.bottom.X, s), l2: bottomLine2(r.bottom.X, s) });
    }
  }
  if (layers.burst && r.ok && hasBars(r.burst.X)) {
    const pos = r.burst.X.pos;
    const py = Y(pos[Math.max(0, pos.length - 2)]);
    items.push({ px: X(x1 - cover) - 18, py, want: py + 0.5, l1: burstLabel(r.burst.X, s), l2: burstLine2(r.burst.X, s) });
  }
  if (layers.bottom && r.ok) {
    const pos = bottomPositions(r.bottom.Y);
    if (pos.length) {
      const py = atHeight(0.3);
      items.push({ px: X(pos[pos.length - 1]), py, want: py, l1: bottomLabel(r.bottom.Y, s), l2: bottomLine2(r.bottom.Y, s) });
    }
  }
  if (layers.burst && r.ok && hasBars(r.burst.Y)) {
    const pos = r.burst.Y.pos;
    const py = atHeight(0.1);
    items.push({ px: X(pos[pos.length - 1]), py, want: py, l1: burstLabel(r.burst.Y, s), l2: burstLine2(r.burst.Y, s) });
  }
  const leaders = placeLeaderItems(items, 64, V.H - 40);

  const body = (
    <>
      <defs>
        <Hatch id={hid} />
      </defs>
      <Title x={16} y={30} title={s.planTitle} sub={s.planSub} />
      <g className="nopt">
        <line className="axis" x1={nn(X(0))} y1={nn(Y(ext.y1) - 12)} x2={nn(X(0))} y2={nn(Y(ext.y0) + 12)} />
        <line className="axis" x1={nn(X(ext.x0) - 12)} y1={nn(Y(0))} x2={nn(X(ext.x1) + 12)} y2={nn(Y(0))} />
      </g>
      <PlanRect V={V} x0={x0} y0={y0} x1={x1} y1={y1} className="c-fill" />
      {piles}
      <g className="nopt">{bars}</g>
      <g className="nopt">{bands}</g>
      <g className="nopt">
        <PlanRect V={V} x0={-ac / 2} y0={-bc / 2} x1={ac / 2} y1={bc / 2} fill={`url(#${hid})`} />
        <PlanRect V={V} x0={-ac / 2} y0={-bc / 2} x1={ac / 2} y1={bc / 2} className="c-e" />
      </g>
      <g className="nopt">{nodes}</g>
      <g className="nopt">{axes}</g>
      <PlanRect V={V} x0={x0} y0={y0} x1={x1} y1={y1} className="c-out" />
      <g className="nopt">
        {pileLabels}
        {forces}
      </g>
      {showG && (
        <g className="nopt">
          <title>{s.centroid}</title>
          <circle className="cen-mk" cx={nn(X(cen.x))} cy={nn(Y(cen.y))} r={5} />
          <path className="cen" d={`M${nn(X(cen.x) - 8)} ${nn(Y(cen.y))}H${nn(X(cen.x) + 8)}M${nn(X(cen.x))} ${nn(Y(cen.y) - 8)}V${nn(Y(cen.y) + 8)}`} />
        </g>
      )}
      {dims}
      {/* after the dimensions: the filled circles hide the extension lines that pass under the letters */}
      <CutMark dir="h" at={Y(yCut)} from={X(ext.x0) - 14} to={X(ext.x1) + 14} letter="A" />
      <CutMark dir="v" at={X(xCut)} from={Y(ext.y1) - 14} to={Y(ext.y0) + 14} letter="B" />
      <g className="nopt">
        <Leaders items={leaders} ex={X(ext.x1) + 48} />
      </g>
      <Note V={V} text={tension ? s.tensionNote : s.planNote} />
      {g && <GhostPlan V={V} g={g} />}
      {g && <GhostTag W={V.W} text={s.ghostTag} after={titleEnd(s.planTitle, s.planSub)} />}
    </>
  );
  return { W: V.W, H: V.H, body };
}
