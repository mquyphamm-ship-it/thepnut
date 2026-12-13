/** SVG pieces of the plan (x to the right, y up): pile outline, rectangle between two corners, Auto-fix outline. */
import type { DesignResult } from '../../core/types';
import { nn, type View } from './svgMath';

/** Square or round pile outline at its plan position. */
export function PileOutline({ V, x, y, D, circ, className }: { V: View; x: number; y: number; D: number; circ: boolean; className: string }) {
  return circ ? (
    <circle className={className} cx={nn(V.X(x))} cy={nn(V.Y(y))} r={nn((D / 2) * V.k)} />
  ) : (
    <rect className={className} x={nn(V.X(x - D / 2))} y={nn(V.Y(y + D / 2))} width={nn(D * V.k)} height={nn(D * V.k)} />
  );
}

/** Plan rectangle between two world corners. */
export function PlanRect({ V, x0, y0, x1, y1, className, fill }: {
  V: View;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  className?: string;
  fill?: string;
}) {
  return (
    <rect
      className={className}
      fill={fill}
      x={nn(V.X(Math.min(x0, x1)))}
      y={nn(V.Y(Math.max(y0, y1)))}
      width={nn(Math.abs(x1 - x0) * V.k)}
      height={nn(Math.abs(y1 - y0) * V.k)}
    />
  );
}

/** Dashed outline of an Auto-fix candidate on the plan: cap, column, piles and strut axes. */
export function GhostPlan({ V, g }: { V: View; g: DesignResult }) {
  const { D, ac, bc } = g.input;
  const circ = g.input.pileShape === 'CIRCULAR';
  const [x0, x1] = g.geometry.capX;
  const [y0, y1] = g.geometry.capY;
  return (
    <g className="ghost" aria-hidden="true">
      <PlanRect V={V} x0={x0} y0={y0} x1={x1} y1={y1} className="g-k" />
      <PlanRect V={V} x0={-ac / 2} y0={-bc / 2} x1={ac / 2} y1={bc / 2} className="g-k" />
      {g.piles.map((p) => (
        <PileOutline key={`p${p.id}`} V={V} x={p.x} y={p.y} D={D} circ={circ} className="g-k" />
      ))}
      {g.piles.map((p) =>
        p.active && p.l > 0.5 ? (
          <line key={`s${p.id}`} className="g-s" x1={nn(V.X(p.x))} y1={nn(V.Y(p.y))} x2={nn(V.X(p.xc))} y2={nn(V.Y(p.yc))} />
        ) : null,
      )}
    </g>
  );
}
