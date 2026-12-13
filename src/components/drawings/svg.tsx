/**
 * SVG building blocks of the drawings, in the style of the reference tool (classes .dw … of src/index.css):
 * rich text, title block, dimensions with ticks, leaders, arrows, cut marks, stubs with break lines, hatch.
 * Extra classes used only by the drawings are defined in <DrawingStyle/> (scoped by the .dw root class).
 */
import { Fragment, type ReactNode, type SVGProps } from 'react';
import { nn, splitRich, textWidth, type View } from './svgMath';

const CSS = `
.dw .mn{font-family:var(--f-mono);font-variant-numeric:tabular-nums;font-weight:500;font-size:.9em}
.dw .dm-t .mn{font-weight:600}
.dw .pile{fill:var(--sheet);fill-opacity:.92;stroke:var(--ink);stroke-width:1.3}
.dw .pile-t{fill:var(--sheet);fill-opacity:.6;stroke:var(--tie);stroke-width:1.3;stroke-dasharray:6 4}
.dw .pid{font-size:12.5px;font-weight:700}
.dw .pr{font-size:11.5px;font-weight:500;fill:var(--ink-2)}
.dw .pr-t{fill:var(--tie)}
.dw .sband{stroke:var(--strut);stroke-linecap:round;opacity:.2}
.dw .sline{stroke:var(--strut);stroke-width:1.6;stroke-dasharray:9 5;fill:none}
.dw .rbp{stroke-linecap:round;fill:none}
.dw .rbp-bot{stroke:var(--s-bot)}
.dw .rbp-L{stroke:var(--s-L-edge);stroke-dasharray:10 4}
.dw .rbp-B{stroke:var(--s-B);stroke-dasharray:10 4}
.dw .cen{stroke:var(--ink-2);stroke-width:1.2;fill:none}
.dw .beyond{opacity:.42}
.dw .dimmed{opacity:.32}
.dw .hl-s{stroke:var(--accent)!important;opacity:1}
.dw .hl-f{fill:var(--accent-soft)!important;fill-opacity:1!important}
.dw .hl-e{stroke:var(--accent)!important;stroke-width:2.4!important}
.dw .frc-hl{fill:var(--accent)}
.dw .ghost{opacity:.4;pointer-events:none}
.dw .ghost *{fill:none!important}
.dw .ghost line,.dw .ghost rect,.dw .ghost path,.dw .ghost polyline,.dw .ghost circle{stroke-dasharray:6 4!important}
.dw .ghost .g-k{stroke:var(--ink);stroke-width:1.4}
.dw .ghost .g-s{stroke:var(--strut);stroke-width:1.8}
.dw .ghost .g-t{stroke:var(--tie);stroke-width:1.8}
.dw .ghost .g-bot{stroke:var(--s-bot);stroke-width:1.6}
.dw .ghost .g-L{stroke:var(--s-L-edge);stroke-width:1.6}
.dw .ghost .g-B{stroke:var(--s-B);stroke-width:1.4}
.dw .ghost .g-z{stroke:var(--zone-edge);stroke-width:1.2}
.dw .g-tag rect{fill:var(--accent-soft);stroke:var(--accent);stroke-width:1}
.dw .g-tag text{fill:var(--accent);font-size:12.5px;font-weight:700;letter-spacing:.02em}
.dw .hit{cursor:pointer;outline:none}
.dw .hit:hover .pile,.dw .hit:hover .pile-t,.dw .hit:hover .c-e,.dw .hit:hover .bey-e{stroke:var(--accent)}
.dw .hit:focus-visible .pile,.dw .hit:focus-visible .pile-t,.dw .hit:focus-visible .c-e,.dw .hit:focus-visible .bey-e{stroke:var(--accent);stroke-width:3}
.dw .hit-area{fill:transparent;stroke:none}
.dw .hit:focus-visible .hl-e{stroke-width:3.6!important}
.dw .axis{stroke:var(--ink-3);stroke-width:.8;stroke-dasharray:16 4 3 4;fill:none}
.dw .tens-e{stroke:var(--tie)}
.dw .tens-a line{stroke:var(--tie)}
.dw .tens-a path{fill:var(--tie)}
.dw .bottle.hl-s{stroke-width:1.9;stroke-dasharray:none}
.dw .sline.hl-s{stroke-width:2.2}
.dw .sband.hl-s{opacity:.42}
.dw .cen-mk{fill:var(--sheet);stroke:var(--ink);stroke-width:1.2}
.dw .nopt{pointer-events:none}
@media (prefers-reduced-motion:no-preference){.dw .pile,.dw .pile-t,.dw .sband,.dw .sline{transition:stroke var(--m-in) var(--m-ease),opacity var(--m-in) var(--m-ease)}}
`;

/** Extra drawing classes; rendered once inside every drawing SVG (identical blocks are harmless). */
export function DrawingStyle() {
  return <style>{CSS}</style>;
}

type TextProps = Omit<SVGProps<SVGTextElement>, 'children'>;

/** Text with `_{sub}` subscripts and numbers in JetBrains Mono (splitRich). */
export function Rich({ text, ...rest }: TextProps & { text: string }) {
  const nodes: ReactNode[] = [];
  let lowered = false;
  splitRich(text).forEach((p, i) => {
    if (p.kind === 'sub') {
      nodes.push(
        <tspan key={i} dy={lowered ? undefined : '0.32em'} fontSize="0.72em">
          {p.text}
        </tspan>,
      );
      lowered = true;
      return;
    }
    const inner = p.kind === 'num' ? <tspan className="mn">{p.text}</tspan> : p.text;
    if (lowered) {
      nodes.push(
        <tspan key={i} dy="-0.23em">
          {inner}
        </tspan>,
      );
      lowered = false;
    } else {
      nodes.push(<Fragment key={i}>{inner}</Fragment>);
    }
  });
  return <text {...rest}>{nodes}</text>;
}

/** Title block: "MẶT ĐỨNG" + one line of subtitle (tool: ttl + sub). */
export function Title({ x, y, title, sub }: { x: number; y: number; title: string; sub: string }) {
  return (
    <g>
      <Rich className="ttl" x={x} y={y} text={title} />
      <Rich className="sub" x={x} y={y + 18} text={sub} />
    </g>
  );
}

/** Hatch pattern for cut concrete (tool: hatchDef). Put it inside <defs>. */
export function Hatch({ id }: { id: string }) {
  return (
    <pattern id={id} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width={7} height={7} className="h-bg" />
      <line x1={0} y1={0} x2={0} y2={7} className="h-ln" />
    </pattern>
  );
}

/** Arrow from (x1, y1) to (x2, y2) with a filled head at the end (tool: arrow). */
export function Arrow({ x1, y1, x2, y2, className }: { x1: number; y1: number; x2: number; y2: number; className?: string }) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const h = 9;
  const w = 4.5;
  const bx = x2 - h * Math.cos(a);
  const by = y2 - h * Math.sin(a);
  const px = -Math.sin(a);
  const py = Math.cos(a);
  return (
    <g className={className ? `arw ${className}` : 'arw'}>
      <line x1={nn(x1)} y1={nn(y1)} x2={nn(bx)} y2={nn(by)} />
      <path d={`M${nn(x2)} ${nn(y2)}L${nn(bx + px * w)} ${nn(by + py * w)}L${nn(bx - px * w)} ${nn(by - py * w)}Z`} />
    </g>
  );
}

/** Cut line with lettered circles at both ends. dir 'v': vertical line at x from y1 to y2; 'h': horizontal at y from x1 to x2. */
export function CutMark({ dir, at, from, to, letter }: { dir: 'v' | 'h'; at: number; from: number; to: number; letter: string }) {
  if (dir === 'v') {
    return (
      <g className="cutm">
        <line className="cutl" x1={nn(at)} y1={nn(from)} x2={nn(at)} y2={nn(to)} />
        <circle cx={nn(at)} cy={nn(from - 10)} r={9} />
        <text x={nn(at)} y={nn(from - 5.5)} textAnchor="middle">{letter}</text>
        <circle cx={nn(at)} cy={nn(to + 10)} r={9} />
        <text x={nn(at)} y={nn(to + 14.5)} textAnchor="middle">{letter}</text>
      </g>
    );
  }
  return (
    <g className="cutm">
      <line className="cutl" x1={nn(from)} y1={nn(at)} x2={nn(to)} y2={nn(at)} />
      <circle cx={nn(from - 10)} cy={nn(at)} r={9} />
      <text x={nn(from - 10)} y={nn(at + 4.5)} textAnchor="middle">{letter}</text>
      <circle cx={nn(to + 10)} cy={nn(at)} r={9} />
      <text x={nn(to + 10)} y={nn(at + 4.5)} textAnchor="middle">{letter}</text>
    </g>
  );
}

/** Break line across a stub end (tool: brk). */
function breakPath(xa: number, xb: number, y: number): string {
  const m = (xa + xb) / 2;
  const d = Math.min(7, (xb - xa) / 6);
  return `M${nn(xa - 6)} ${nn(y)}H${nn(m - d)}L${nn(m - d / 2)} ${nn(y - d * 1.5)}L${nn(m + d / 2)} ${nn(y + d * 1.5)}L${nn(m + d)} ${nn(y)}H${nn(xb + 6)}`;
}

export type StubStyle = 'el' | 'cut' | 'bey';

/**
 * Column or pile stub between a and b (horizontal, mm) and z0…z1 (mm), with a break line at the free end (tool: stub).
 * sty: el = elevation (concrete fill), cut = cut by the section (hatched), bey = beyond the section (dashed).
 */
export function Stub({ V, a, b, z0, z1, sty, hatchId, side, edgeClass, dashed }: {
  V: View;
  a: number;
  b: number;
  z0: number;
  z1: number;
  sty: StubStyle;
  hatchId: string;
  side: 'top' | 'bot';
  edgeClass?: string;
  dashed?: boolean;
}) {
  const xa = V.X(a);
  const xb = V.X(b);
  const yt = V.Y(Math.max(z0, z1));
  const yb = V.Y(Math.min(z0, z1));
  const base = sty === 'bey' ? 'bey-e' : 'c-e';
  const cls = edgeClass ? `${base} ${edgeClass}` : base;
  const dash = dashed && sty !== 'bey' ? '6 4' : undefined;
  return (
    <g>
      {sty === 'cut' && <rect x={nn(xa)} y={nn(yt)} width={nn(xb - xa)} height={nn(yb - yt)} fill={`url(#${hatchId})`} />}
      {sty === 'el' && <rect className="c-fill" x={nn(xa)} y={nn(yt)} width={nn(xb - xa)} height={nn(yb - yt)} />}
      <line className={cls} strokeDasharray={dash} x1={nn(xa)} y1={nn(yt)} x2={nn(xa)} y2={nn(yb)} />
      <line className={cls} strokeDasharray={dash} x1={nn(xb)} y1={nn(yt)} x2={nn(xb)} y2={nn(yb)} />
      <path className={cls} strokeDasharray={dash} d={breakPath(xa, xb, side === 'top' ? yt : yb)} />
    </g>
  );
}

/** Rectangle between two world points. */
export function RectW({ V, x1, z1, x2, z2, className, fill }: { V: View; x1: number; z1: number; x2: number; z2: number; className?: string; fill?: string }) {
  return (
    <rect
      className={className}
      fill={fill}
      x={nn(V.X(Math.min(x1, x2)))}
      y={nn(V.Y(Math.max(z1, z2)))}
      width={nn(Math.abs(x2 - x1) * V.k)}
      height={nn(Math.abs(z2 - z1) * V.k)}
    />
  );
}

/** Bursting zone band with dashed top and bottom edges (tool: zoneBand). */
export function ZoneBand({ V, a, b, zBot, zTop }: { V: View; a: number; b: number; zBot: number; zTop: number }) {
  return (
    <g>
      <RectW V={V} x1={a} z1={zBot} x2={b} z2={zTop} className="zone" />
      <line className="zone-e" x1={nn(V.X(a))} y1={nn(V.Y(zTop))} x2={nn(V.X(b))} y2={nn(V.Y(zTop))} />
      <line className="zone-e" x1={nn(V.X(a))} y1={nn(V.Y(zBot))} x2={nn(V.X(b))} y2={nn(V.Y(zBot))} />
    </g>
  );
}

const DIM_FS = 13;
const TICK = 3.6;

/**
 * Horizontal dimension chain through the screen x positions xs (sorted). Extension lines start at yFrom (per point or
 * one value) and run to the dimension line at yd. Labels that do not fit between their ticks alternate below / above.
 * `outside`: a first ('start') or last ('end') label that does not fit is written beyond that end of the line instead
 * (short edge dimensions, so they do not fall on the chain below).
 */
export function DimChainH({ xs, yFrom, yd, labels, outside }: {
  xs: number[];
  yFrom: number | number[];
  yd: number;
  labels: string[];
  outside?: 'start' | 'end';
}) {
  if (xs.length < 2) return null;
  const n = xs.length - 1;
  const from = (i: number) => (Array.isArray(yFrom) ? yFrom[i] : yFrom);
  const s = (i: number) => (yd > from(i) ? 1 : -1);
  // label spots, computed before rendering: crowded labels alternate below / above the line
  const spots: { x: number; y: number; anchor: 'start' | 'middle' | 'end' }[] = [];
  let alt = 0;
  labels.slice(0, n).forEach((label, i) => {
    const mid = (xs[i] + xs[i + 1]) / 2;
    if (textWidth(label, DIM_FS) + 6 <= Math.abs(xs[i + 1] - xs[i])) {
      spots.push({ x: mid, y: yd - 5, anchor: 'middle' });
      alt = 0;
    } else if (outside === 'start' && i === 0) {
      spots.push({ x: xs[0] - 8, y: yd - 5, anchor: 'end' });
    } else if (outside === 'end' && i === n - 1) {
      spots.push({ x: xs[n] + 8, y: yd - 5, anchor: 'start' });
    } else {
      spots.push({ x: mid, y: alt % 2 === 0 ? yd + 15 : yd - 5, anchor: 'middle' });
      alt++;
    }
  });
  return (
    <g>
      {xs.map((x, i) => (
        <line key={`e${i}`} className="dm-e" x1={nn(x)} y1={nn(from(i) + s(i) * 4)} x2={nn(x)} y2={nn(yd + s(i) * 5)} />
      ))}
      <line className="dm-l" x1={nn(xs[0] - 6)} y1={nn(yd)} x2={nn(xs[xs.length - 1] + 6)} y2={nn(yd)} />
      <path className="dm-k" d={xs.map((x) => `M${nn(x - TICK)} ${nn(yd + TICK)}L${nn(x + TICK)} ${nn(yd - TICK)}`).join('')} />
      {spots.map((p, i) => (
        <Rich key={`t${i}`} className="dm-t" x={nn(p.x)} y={nn(p.y)} textAnchor={p.anchor} text={labels[i]} />
      ))}
    </g>
  );
}

/**
 * Vertical dimension chain through the screen y positions ys (sorted top → bottom). Extension lines run from xFrom
 * to the dimension line at xd. Labels read upwards; a label that does not fit goes above the top end (first segment),
 * below the bottom end (last segment) or horizontally beside the line.
 */
export function DimChainV({ ys, xFrom, xd, labels }: { ys: number[]; xFrom: number; xd: number; labels: string[] }) {
  if (ys.length < 2) return null;
  const s = xd > xFrom ? 1 : -1;
  const n = ys.length - 1;
  return (
    <g>
      {ys.map((y, i) => (
        <line key={`e${i}`} className="dm-e" x1={nn(xFrom + s * 4)} y1={nn(y)} x2={nn(xd + s * 5)} y2={nn(y)} />
      ))}
      <line className="dm-l" x1={nn(xd)} y1={nn(ys[0] - 6)} x2={nn(xd)} y2={nn(ys[n] + 6)} />
      <path className="dm-k" d={ys.map((y) => `M${nn(xd - TICK)} ${nn(y + TICK)}L${nn(xd + TICK)} ${nn(y - TICK)}`).join('')} />
      {labels.slice(0, n).map((label, i) => {
        const a = ys[i];
        const b = ys[i + 1];
        const w = textWidth(label, DIM_FS);
        const tx = nn(xd - 5);
        if (w + 6 <= Math.abs(b - a)) {
          return <Rich key={`t${i}`} className="dm-t" transform={`translate(${tx} ${nn((a + b) / 2)}) rotate(-90)`} textAnchor="middle" text={label} />;
        }
        if (i === n - 1) {
          // below the bottom end, reading upwards
          return <Rich key={`t${i}`} className="dm-t" transform={`translate(${tx} ${nn(b + 8)}) rotate(-90)`} textAnchor="end" text={label} />;
        }
        if (i === 0) {
          return <Rich key={`t${i}`} className="dm-t" transform={`translate(${tx} ${nn(a - 8)}) rotate(-90)`} textAnchor="start" text={label} />;
        }
        return <Rich key={`t${i}`} className="dm-t" x={nn(xd + s * 6)} y={nn((a + b) / 2 + 4)} textAnchor={s < 0 ? 'end' : 'start'} text={label} />;
      })}
    </g>
  );
}

/** Leader: dot on the object, elbow to (ex, ey), two text lines (tool: leader). */
export function Leader({ px, py, ex, ey, l1, l2 }: { px: number; py: number; ex: number; ey: number; l1: string; l2: string }) {
  const w = Math.max(textWidth(l1, 14), textWidth(l2, 12)) + 10;
  return (
    <g>
      <circle className="ld-d" cx={nn(px)} cy={nn(py)} r={2.6} />
      <polyline className="ld-l" points={`${nn(px)},${nn(py)} ${nn(ex)},${nn(ey)} ${nn(ex + w)},${nn(ey)}`} />
      <Rich className="ld-1" x={nn(ex + 4)} y={nn(ey - 6)} text={l1} />
      <Rich className="ld-2" x={nn(ex + 4)} y={nn(ey + 14)} text={l2} />
    </g>
  );
}

/**
 * "Đang xem trước phương án" tag at the top of the sheet: right after the title block (`after`, px) when it fits, so the
 * Auto-fix drawer on the right of the page does not hide it; in the top-right corner otherwise.
 */
export function GhostTag({ W, text, after }: { W: number; text: string; after?: number }) {
  const w = textWidth(text, 12.5) + 22;
  const x0 = after !== undefined && after + 18 + w <= W - 16 ? after + 18 : W - 16 - w;
  return (
    <g className="g-tag">
      <rect x={nn(x0)} y={14} width={nn(w)} height={24} rx={12} />
      <text x={nn(x0 + w / 2)} y={30.5} textAnchor="middle">
        {text}
      </text>
    </g>
  );
}

/** Note line at the bottom of a drawing (tool: noteTxt). */
export function Note({ V, text }: { V: View; text: string }) {
  return <Rich className="sub" x={16} y={V.H - 12} text={text} />;
}
