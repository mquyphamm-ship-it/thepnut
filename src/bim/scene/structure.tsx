/**
 * Structural elements of the 4D scene (piles, cut-off heads, lean concrete, bar rows and layers, formwork, cap,
 * column) and the strut-and-tie model shown by the load simulation (bottle struts, ties, nodes, bursting forces).
 * Each element is drawn from its engine geometry (BimElement.geometry) in the state elementState() gives at t:
 * piles are pressed down, the pit floor lowers, bar rows drop into place, formwork rises, the cap fills, the column
 * grows, and the STM fades and grows in with the load.
 *
 * The load path is staged like the analysis viewer draws it: dashed strut axes and the solid tie on a paper-coloured
 * casing, ink nodes and the bursting arrows in their exact token colours, all drawn over the ghosted cap (no depth
 * test, OVERLAY_ORDER), while the bars recede to GHOST_STEEL_OPACITY.
 */
import { Edges, Line } from '@react-three/drei';
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { createBottleGeometry } from '../../components/viewer3d/bottleGeometry';
import type { ElementState } from '../time';
import type { BimElement, Box3, V3 } from '../types';
import { CATEGORY_ROLE, GHOST_STEEL_OPACITY, OVERLAY_ORDER, elementColor, highlightOutline, siteColors, unitGeometries, useLook } from './look';
import { Surface, type Highlight } from './parts';
import { dropOffset, easeInOutCubic, quatFromY, tubeBetween } from './sceneMath';

interface ViewProps {
  el: BimElement;
  state: ElementState;
  highlight: Highlight;
  /** Offset of a pile (and its head) while it is driven, m. */
  motion?: V3 | null;
  /** Cap soffit and top (world Y, m): the struts are clipped to it. */
  capY?: readonly [number, number] | null;
  /** A selected strut-and-tie element that is not loaded yet: drawn whole as a ghost (0.35, accent outline). */
  planned?: boolean;
}

/** Opacity of a planned (not loaded yet) strut-and-tie element drawn because it is selected. */
const PLANNED_OPACITY = 0.35;

/** Vertical scale factor and translation of a box / cylinder element at its state. */
function solidTransform(el: BimElement, state: ElementState): { k: number; fade: number } {
  switch (el.category) {
    case 'cap':
    case 'lean':
    case 'column':
      // Fill / grow from the bottom.
      return { k: Math.max(1e-3, state.built), fade: 1 };
    case 'pileHead':
      // Cut from the top down while it is removed.
      return { k: Math.max(1e-3, 1 - state.removed), fade: 1 };
    default:
      return { k: 1, fade: 1 };
  }
}

function SolidElement({ el, state, highlight, motion }: ViewProps) {
  const { palette, dark } = useLook();
  const g = el.geometry;
  if (g.kind !== 'box' && g.kind !== 'cylinder') return null;
  const role = CATEGORY_ROLE[el.category];
  const { k, fade } = solidTransform(el, state);
  const [cx, cy, cz] = g.kind === 'box' ? g.box.center : g.center;
  const h = g.kind === 'box' ? g.box.size[1] : g.height;
  const bottom = cy - h / 2;
  const off = motion ?? [0, 0, 0];
  const pos: V3 = [cx + off[0], bottom + (h * k) / 2 + off[1], cz + off[2]];
  const color = elementColor(el, palette, dark);
  if (g.kind === 'box') {
    return (
      <mesh geometry={unitGeometries().box} position={pos} scale={[g.box.size[0], h * k, g.box.size[2]]} castShadow receiveShadow>
        <Surface role={role} color={color} highlight={highlight} fade={fade} />
      </mesh>
    );
  }
  return (
    <mesh geometry={unitGeometries().cyl} position={pos} scale={[g.radius, h * k, g.radius]} castShadow receiveShadow>
      <Surface role={role} color={color} highlight={highlight} fade={fade} />
    </mesh>
  );
}

/** Formwork panels rise (grow from the bottom) while built, then lower and fade while stripped, with two walers each. */
function PanelsElement({ el, state, highlight }: ViewProps) {
  const { dark } = useLook();
  const colors = siteColors(dark);
  const g = el.geometry;
  const centre = useMemo<V3>(() => {
    const s: V3 = [0, 0, 0];
    if (g.kind !== 'panels' || !g.boxes.length) return s;
    for (const b of g.boxes) for (let i = 0; i < 3; i++) s[i] += b.center[i] / g.boxes.length;
    return s;
  }, [g]);
  if (g.kind !== 'panels') return null;
  const boxes: Box3[] = g.boxes;
  const k = Math.max(1e-3, easeInOutCubic(state.built));
  const drop = state.removed * 0.6;
  const fade = 1 - 0.85 * state.removed;
  return (
    <group>
      {boxes.map((b, i) => {
        const [sx, sy, sz] = b.size;
        const h = sy * k;
        const y = b.center[1] - sy / 2 + h / 2 - drop * sy;
        // Walers on the outer face: the thin axis of the panel, away from the panels' centre.
        const thinX = sx <= sz;
        const out = thinX ? Math.sign(b.center[0] - centre[0]) || 1 : Math.sign(b.center[2] - centre[2]) || 1;
        const t = Math.min(sx, sz);
        const walerOff = out * (t / 2 + 0.03);
        return (
          <group key={i}>
            <mesh geometry={unitGeometries().box} position={[b.center[0], y, b.center[2]]} scale={[sx, h, sz]} castShadow receiveShadow>
              <Surface role="formwork" color={colors.formwork} highlight={highlight} fade={fade} roughness={0.7} />
            </mesh>
            {[0.28, 0.74].map((f) =>
              f * sy <= h + 1e-6 ? (
                <mesh
                  key={f}
                  geometry={unitGeometries().box}
                  position={[b.center[0] + (thinX ? walerOff : 0), b.center[1] - sy / 2 + f * sy - drop * sy, b.center[2] + (thinX ? 0 : walerOff)]}
                  scale={thinX ? [0.06, 0.09, sz + 0.1] : [sx + 0.1, 0.09, 0.06]}
                  castShadow
                >
                  <Surface role="formwork" color={colors.formworkRib} highlight={highlight} fade={fade} edges={false} hlEdges={false} />
                </mesh>
              ) : null,
            )}
          </group>
        );
      })}
    </group>
  );
}

/**
 * One bar row / layer: instanced bars, lowered from BAR_DROP into place while built goes 0 → 1, receding to
 * GHOST_STEEL_OPACITY while the concrete is ghosted (the load path is the story then). Hover and selection draw the bar
 * axes in the accent (an instanced mesh cannot carry per-instance edges); the hidden part of a selection shows through.
 */
function BarsElement({ el, state, highlight }: ViewProps) {
  const { palette, ghost, clip } = useLook();
  const g = el.geometry;
  const bars = g.kind === 'bars' ? g.bars : null;
  const radius = g.kind === 'bars' ? g.radius : 0;
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m || !bars) return;
    const o = new THREE.Object3D();
    bars.forEach((b, i) => {
      o.position.set(b.center[0], b.center[1], b.center[2]);
      o.rotation.set(b.axis === 'y' ? Math.PI / 2 : 0, 0, b.axis === 'x' ? -Math.PI / 2 : 0);
      o.scale.set(radius, b.length, radius);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    m.computeBoundingBox();
  }, [bars, radius]);
  const axes = useMemo(() => {
    const pts: V3[] = [];
    for (const b of bars ?? []) {
      const h = b.length / 2;
      if (b.axis === 'x') pts.push([b.center[0] - h, b.center[1], b.center[2]], [b.center[0] + h, b.center[1], b.center[2]]);
      else pts.push([b.center[0], b.center[1], b.center[2] - h], [b.center[0], b.center[1], b.center[2] + h]);
    }
    return pts;
  }, [bars]);
  if (!bars || !bars.length) return null;
  const outline = highlightOutline(highlight);
  return (
    <group position={[0, dropOffset(state.built), 0]}>
      <instancedMesh key={bars.length} ref={ref} args={[unitGeometries().cyl8, undefined, bars.length]} castShadow>
        <Surface role="steel" color={elementColor(el, palette)} fade={ghost ? GHOST_STEEL_OPACITY : 1} roughness={0.45} metalness={0.35} edges={false} hlEdges={false} />
      </instancedMesh>
      {outline && axes.length > 0 && (
        <>
          <Line segments points={axes} color={palette.accent} lineWidth={outline.width} clippingPlanes={clip ?? []} raycast={() => null} />
          {highlight === 2 && (
            <Line segments points={axes} color={palette.accent} lineWidth={1.5} transparent opacity={0.45} depthTest={false} depthWrite={false} renderOrder={20} clippingPlanes={clip ?? []} raycast={() => null} />
          )}
        </>
      )}
    </group>
  );
}

/**
 * Group drawn after the ghosted concrete (OVERLAY_ORDER, kept by propagateGroupOrder): three.js sorts translucent
 * objects by their nearest Group's render order, so every group inside the overlay carries it too.
 */
function OverlayGroup({ children, position, quaternion, scale }: { children: ReactNode; position?: V3; quaternion?: [number, number, number, number]; scale?: V3 }) {
  return (
    <group renderOrder={OVERLAY_ORDER} userData={{ ownOrder: true }} position={position} quaternion={quaternion} scale={scale}>
      {children}
    </group>
  );
}

/** Width of the paper-coloured casing under the strut axes and the tie, px over the line width. */
const CASING = 3;

/**
 * An STM axis line over a paper casing (as the analysis viewer draws its strut-and-tie model): drawn over everything,
 * not pickable (the bottle and the tubes are). `points` are static; growth is a scale of the parent group.
 */
function AxisLine({ points, color, width, dashed = false }: { points: V3[]; color: string; width: number; dashed?: boolean }) {
  const { palette, clip } = useLook();
  const planes = clip ?? [];
  return (
    <>
      <Line segments points={points} color={palette.sheet} lineWidth={width + CASING} transparent opacity={0.9} depthTest={false} depthWrite={false} renderOrder={11} clippingPlanes={planes} raycast={() => null} />
      <Line
        segments
        points={points}
        color={color}
        lineWidth={width}
        dashed={dashed}
        dashSize={0.07}
        gapSize={0.045}
        transparent
        depthTest={false}
        depthWrite={false}
        renderOrder={12}
        clippingPlanes={planes}
        raycast={() => null}
      />
    </>
  );
}

/**
 * Opacity of a bottle strut as the analysis view draws it (viewer3d strutLook): translucent so the ties, nodes and
 * bars inside stay readable; a little stronger here, where it sits in a ghosted cap on a busy site.
 */
const STRUT_OPACITY = { normal: 0.42, notOk: 0.5, hover: 0.56, selected: 0.68 } as const;

/**
 * Bottle strut growing from the column node towards the pile head with the load, with its dashed axis in the strut
 * colour of its ratio (the accent when hovered or selected). Like the analysis view, the bottle is translucent,
 * double-sided and clipped to the cap (soffit … top, `capY`), so its node ends never poke out of it.
 */
function StrutElement({ el, state, highlight, capY, planned }: ViewProps) {
  const look = useLook();
  const g = el.geometry;
  const geo = useMemo(() => (g.kind === 'strut' ? createBottleGeometry(g.profile, g.length) : null), [g]);
  useEffect(() => () => geo?.dispose(), [geo]);
  const lo = capY?.[0];
  const hi = capY?.[1];
  const planes = useMemo(() => {
    const out = [...(look.clip ?? [])];
    if (lo !== undefined && hi !== undefined && hi > lo) {
      out.push(new THREE.Plane(new THREE.Vector3(0, 1, 0), -lo), new THREE.Plane(new THREE.Vector3(0, -1, 0), hi));
    }
    return out;
  }, [look.clip, lo, hi]);
  const len = g.kind === 'strut' ? g.length : 0;
  const axis = useMemo<V3[]>(() => [
    [0, 0, 0],
    [0, len, 0],
  ], [len]);
  if (g.kind !== 'strut' || !geo) return null;
  const s = planned ? 1 : Math.max(1e-3, easeInOutCubic(state.built));
  const color = elementColor(el, look.palette);
  const base = highlight === 2 ? STRUT_OPACITY.selected : highlight === 1 ? STRUT_OPACITY.hover : el.status && el.status !== 'ok' ? STRUT_OPACITY.notOk : STRUT_OPACITY.normal;
  const opacity = planned ? PLANNED_OPACITY : base * Math.min(1, 0.25 + state.built);
  return (
    <group position={g.top} quaternion={g.quaternion}>
      <group scale={[1, s, 1]}>
        <mesh geometry={geo} position={[0, g.length / 2, 0]} renderOrder={2}>
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={0.08}
            transparent
            opacity={opacity}
            depthWrite={false}
            side={THREE.DoubleSide}
            clippingPlanes={planes}
            roughness={0.6}
          />
        </mesh>
      </group>
      <OverlayGroup scale={[1, s, 1]}>
        <AxisLine points={axis} color={highlight || planned ? look.palette.accent : color} width={highlight === 2 ? 3 : 2} dashed />
      </OverlayGroup>
    </group>
  );
}

/**
 * Ties and node links: tubes growing from their mid-points with the load. The tie is also drawn as a solid red line on
 * its casing over the cap (distinct from the bottom bars, which recede); the links between the column sub-nodes as
 * dashed strut lines, as in the analysis view.
 */
function SegmentsElement({ el, state, highlight, planned }: ViewProps) {
  const { palette } = useLook();
  const g = el.geometry;
  // Static line points per segment (a new array would rebuild the line geometry and its material at every frame).
  const segs = useMemo(
    () =>
      g.kind === 'segments'
        ? g.segments
            .map((seg) => tubeBetween(seg.a, seg.b))
            .filter((t) => t.length > 1e-6)
            .map((t) => ({
              ...t,
              pts: [
                [0, -t.length / 2, 0],
                [0, t.length / 2, 0],
              ] as V3[],
            }))
        : [],
    [g],
  );
  if (g.kind !== 'segments') return null;
  const s = planned ? 1 : Math.max(1e-3, easeInOutCubic(state.built));
  const color = elementColor(el, palette);
  const fade = planned ? PLANNED_OPACITY : Math.min(1, 0.25 + state.built);
  const tie = el.category === 'tie';
  const lineColor = highlight || planned ? palette.accent : tie ? palette.tie : palette.strut;
  return (
    <group>
      {segs.map((t, i) => (
        <group key={i}>
          <mesh geometry={unitGeometries().cyl8} position={t.mid} quaternion={t.quat} scale={[g.radius, t.length * s, g.radius]}>
            <Surface role="stm" color={color} highlight={planned ? 2 : highlight} fade={fade} edges={false} />
          </mesh>
          <OverlayGroup position={t.mid} quaternion={t.quat} scale={[1, s, 1]}>
            <AxisLine points={t.pts} color={lineColor} width={tie ? 3 : 2} dashed={!tie} />
          </OverlayGroup>
        </group>
      ))}
    </group>
  );
}

/** Nodes: ink spheres (as the node dots of the drawings), drawn over the cap; a soft accent halo when highlighted. */
function SpheresElement({ el, state, highlight, planned }: ViewProps) {
  const { palette, clip } = useLook();
  const g = el.geometry;
  if (g.kind !== 'spheres') return null;
  const r = g.radius * 1.5 * (planned ? 1 : Math.max(1e-3, easeInOutCubic(state.built)));
  const color = elementColor(el, palette);
  const opacity = planned ? PLANNED_OPACITY : Math.min(1, 0.25 + state.built);
  const hl = planned ? 2 : highlight;
  return (
    <OverlayGroup>
      {g.centers.map((c, i) => (
        <group key={i} position={c}>
          <mesh geometry={unitGeometries().sphere} scale={[r, r, r]} renderOrder={13}>
            <meshStandardMaterial color={color} roughness={0.5} metalness={0.05} transparent opacity={opacity} depthTest={false} depthWrite={false} clippingPlanes={clip} />
          </mesh>
          {hl > 0 && (
            <mesh geometry={unitGeometries().sphere} scale={[r * 1.45, r * 1.45, r * 1.45]} renderOrder={12.5} raycast={() => null}>
              <meshBasicMaterial color={palette.accent} transparent opacity={hl === 2 ? 0.5 : 0.32} side={THREE.BackSide} depthTest={false} depthWrite={false} clippingPlanes={clip} />
            </mesh>
          )}
        </group>
      ))}
    </OverlayGroup>
  );
}

/** Unlit material of an STM overlay mesh in its exact token colour, over the cap; accent edges when highlighted. */
function OverlayMaterial({ color, opacity, highlight }: { color: string; opacity: number; highlight: Highlight }) {
  const { clip, palette } = useLook();
  const outline = highlightOutline(highlight);
  return (
    <>
      <meshBasicMaterial color={color} transparent opacity={opacity} depthTest={false} depthWrite={false} clippingPlanes={clip} />
      {outline && <Edges threshold={20} color={palette.accent} lineWidth={outline.width} depthTest={false} renderOrder={13} clippingPlanes={clip ?? []} />}
    </>
  );
}

/** Bursting force arrows (in-plane: colour of the L bursting bars, out-of-plane: B bars), growing with the load. */
function ArrowsElement({ el, state, highlight, planned }: ViewProps) {
  const { palette } = useLook();
  const g = el.geometry;
  if (g.kind !== 'arrows') return null;
  const s = planned ? 1 : easeInOutCubic(state.built);
  const opacity = planned ? PLANNED_OPACITY : Math.min(1, 0.25 + state.built);
  const hl = planned ? 2 : highlight;
  return (
    <OverlayGroup>
      {g.arrows.map((a, i) => {
        const len = a.length * s;
        if (!(len > 1e-4)) return null;
        const head = Math.min(0.14, 0.4 * len);
        const shaft = Math.max(0, len - head);
        const q = quatFromY(a.dir);
        const color = a.plane === 'in' ? palette.burstL : palette.burstB;
        const shaftMid: V3 = [a.origin[0] + (a.dir[0] * shaft) / 2, a.origin[1] + (a.dir[1] * shaft) / 2, a.origin[2] + (a.dir[2] * shaft) / 2];
        const headMid: V3 = [a.origin[0] + a.dir[0] * (shaft + head / 2), a.origin[1] + a.dir[1] * (shaft + head / 2), a.origin[2] + a.dir[2] * (shaft + head / 2)];
        return (
          <group key={i}>
            {shaft > 1e-4 && (
              <mesh geometry={unitGeometries().cyl8} position={shaftMid} quaternion={q} scale={[0.02, shaft, 0.02]} renderOrder={12}>
                <OverlayMaterial color={color} opacity={opacity} highlight={hl} />
              </mesh>
            )}
            <mesh geometry={unitGeometries().cone} position={headMid} quaternion={q} scale={[0.05, head, 0.05]} renderOrder={12}>
              <OverlayMaterial color={color} opacity={opacity} highlight={hl} />
            </mesh>
          </group>
        );
      })}
    </OverlayGroup>
  );
}

/** Draws one structural element (pit, site and machines are drawn by their own components). */
export function ElementView(props: ViewProps) {
  switch (props.el.geometry.kind) {
    case 'box':
    case 'cylinder':
      return <SolidElement {...props} />;
    case 'panels':
      return <PanelsElement {...props} />;
    case 'bars':
      return <BarsElement {...props} />;
    case 'strut':
      return <StrutElement {...props} />;
    case 'segments':
      return <SegmentsElement {...props} />;
    case 'spheres':
      return <SpheresElement {...props} />;
    case 'arrows':
      return <ArrowsElement {...props} />;
    default:
      return null;
  }
}
