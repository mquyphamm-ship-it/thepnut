/**
 * Construction site of the 4D scene, drawn from BimModel.site as a calm studio model: pale ground round the fenced site
 * pad (a hole over the pit), the road with lane dashes and a driveway to the gate, the fence and its open gate, sage
 * trees, the site office, cones, neutral model people, and the foundation pit whose floor lowers with the excavation
 * progress. The plan view draws only the flat ground; the elevations draw none of the site, only a ground line
 * (GroundLine) and the soil section behind the piles (SoilBackdrop).
 */
import { Line } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ActivityId, BimSite, V3 } from '../types';
import { SITE, siteColors, unitGeometries, useLook, useMaterials, type MatSpec, type SiteColors } from './look';
import { Part, Surface, type Highlight, type UnitGeo } from './parts';
import { fenceLayout, fillPitWalls, grow, headingTo, pitAt, pitTopRect, rectShapePoints, roadDashes, type Rect } from './sceneMath';

const decorSpec = (c: SiteColors) =>
  ({
    trunk: { color: c.trunk, role: 'decor', flat: true, instanced: true },
    canopy: { color: '#ffffff', role: 'decor', flat: true, instanced: true, roughness: 0.9 },
    post: { color: c.fencePost, role: 'decor', instanced: true, metalness: 0.3, roughness: 0.6 },
    panel: { color: c.fencePanel, role: 'decor', instanced: true, metalness: 0.15, roughness: 0.55 },
    band: { color: c.fenceBand, role: 'decor', instanced: true },
    gate: { color: c.fencePost, role: 'decor', metalness: 0.3, roughness: 0.6 },
    leaf: { color: c.fencePanel, role: 'decor', metalness: 0.15, roughness: 0.55 },
    sign: { color: c.fenceBand, role: 'decor' },
    office: { color: c.office, role: 'decor', roughness: 0.6 },
    trim: { color: c.officeTrim, role: 'decor' },
    door: { color: c.door, role: 'decor' },
    glass: { color: c.glass, role: 'decor', roughness: 0.15, metalness: 0.25 },
    unit: { color: c.unit, role: 'decor' },
    cone: { color: c.cone, role: 'decor' },
    white: { color: c.roadLine, role: 'decor' },
    hivis: { color: c.worker, role: 'decor' },
    helmet: { color: c.helmet, role: 'decor', roughness: 0.4 },
    skin: { color: c.skin, role: 'decor' },
    trousers: { color: c.trousers, role: 'decor' },
  }) as const satisfies Record<string, MatSpec>;

/** Decor materials of each theme (module constants: useMaterials keys its cache on the spec). */
const DECOR = { light: decorSpec(SITE.light), dark: decorSpec(SITE.dark) } as const;

type DecorMats = Record<keyof ReturnType<typeof decorSpec>, THREE.MeshStandardMaterial>;

/**
 * Heights of the flat overlays above the natural ground (top faces), m. The site view stands ~100 m away, where the
 * depth buffer resolves ≈ 6 mm (near = 0.1 m): the gaps (≥ 25 mm, ×0.56 at the site view's slant) keep the road and
 * its markings from flickering against the grass and each other.
 */
const GROUND_LIFT = { drive: 0.025, road: 0.035, marking: 0.07 } as const;

export interface InstanceSpec {
  p: V3;
  s: V3;
  r?: V3;
  color?: string;
}

/** Instanced unit primitive (matrices and colours written once per item list). */
function Instanced({ geo, items, mat, receive = false }: { geo: UnitGeo; items: InstanceSpec[]; mat: THREE.Material; receive?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    items.forEach((it, i) => {
      o.position.set(it.p[0], it.p[1], it.p[2]);
      o.rotation.set(it.r?.[0] ?? 0, it.r?.[1] ?? 0, it.r?.[2] ?? 0);
      o.scale.set(it.s[0], it.s[1], it.s[2]);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (it.color) m.setColorAt(i, c.set(it.color));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    m.computeBoundingBox();
  }, [items]);
  if (!items.length) return null;
  // The material is a prop (not an argument) so a style change swaps it without re-creating the mesh and its matrices.
  return <instancedMesh key={items.length} ref={ref} args={[unitGeometries()[geo], undefined, items.length]} material={mat} castShadow receiveShadow={receive} />;
}

function shapeWithHole(outer: Rect, hole: Rect): THREE.ShapeGeometry {
  const shape = new THREE.Shape(rectShapePoints(outer).map(([x, y]) => new THREE.Vector2(x, y)));
  shape.holes.push(new THREE.Path(rectShapePoints(hole).map(([x, y]) => new THREE.Vector2(x, y))));
  return new THREE.ShapeGeometry(shape);
}

/** Grass (hole over the fenced pad) and the site pad (hole over the pit top). */
function Ground({ site }: { site: BimSite }) {
  const colors = siteColors(useLook().dark);
  const { grass, pad } = useMemo(() => {
    const sb = site.siteBounds;
    const half = Math.max(160, sb.radius * 6);
    const outer: Rect = { x0: sb.center[0] - half, x1: sb.center[0] + half, z0: sb.center[2] - half, z1: sb.center[2] + half };
    return { grass: shapeWithHole(outer, site.fence), pad: shapeWithHole(site.fence, pitTopRect(site)) };
  }, [site]);
  useEffect(
    () => () => {
      grass.dispose();
      pad.dispose();
    },
    [grass, pad],
  );
  return (
    <group position={[0, site.groundY, 0]}>
      <mesh geometry={grass} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <Surface role="ground" color={colors.grass} roughness={0.95} />
      </mesh>
      <mesh geometry={pad} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <Surface role="ground" color={colors.pad} roughness={0.95} />
      </mesh>
    </group>
  );
}

/** Thin box lying on the ground (top at groundY + lift). */
function Slab({ r, y, lift, color }: { r: Rect; y: number; lift: number; color: string }) {
  const w = r.x1 - r.x0;
  const d = r.z1 - r.z0;
  if (!(w > 0 && d > 0)) return null;
  return (
    <mesh geometry={unitGeometries().box} position={[(r.x0 + r.x1) / 2, y + lift - 0.02, (r.z0 + r.z1) / 2]} scale={[w, 0.04, d]} receiveShadow>
      <Surface role="ground" color={color} roughness={0.9} />
    </mesh>
  );
}

function Road({ site, mats }: { site: BimSite; mats: DecorMats }) {
  const colors = siteColors(useLook().dark);
  const { road, fence, gate } = site;
  const y = site.groundY;
  const dashes = useMemo<InstanceSpec[]>(
    () =>
      roadDashes(road).map((d) => ({
        p: [d.x, y + GROUND_LIFT.marking - 0.006, d.z],
        s: d.along === 'x' ? [d.length, 0.012, 0.16] : [0.16, 0.012, d.length],
      })),
    [road, y],
  );
  const alongX = road.x1 - road.x0 >= road.z1 - road.z0;
  const roadZ = (road.z0 + road.z1) / 2;
  const toward = roadZ >= (fence.z0 + fence.z1) / 2 ? 1 : -1;
  const gateZ = toward > 0 ? fence.z1 : fence.z0;
  const roadEdge = toward > 0 ? road.z0 : road.z1;
  const drive: Rect = { x0: gate.x - gate.width / 2, x1: gate.x + gate.width / 2, z0: Math.min(gateZ, roadEdge), z1: Math.max(gateZ, roadEdge) };
  const edgeLines: Rect[] = alongX
    ? [
        { x0: road.x0, x1: road.x1, z0: road.z0 + 0.25, z1: road.z0 + 0.37 },
        { x0: road.x0, x1: road.x1, z0: road.z1 - 0.37, z1: road.z1 - 0.25 },
      ]
    : [
        { x0: road.x0 + 0.25, x1: road.x0 + 0.37, z0: road.z0, z1: road.z1 },
        { x0: road.x1 - 0.37, x1: road.x1 - 0.25, z0: road.z0, z1: road.z1 },
      ];
  return (
    <group>
      <Slab r={road} y={y} lift={GROUND_LIFT.road} color={colors.road} />
      {edgeLines.map((r, i) => (
        <Slab key={i} r={r} y={y} lift={GROUND_LIFT.marking} color={colors.roadLine} />
      ))}
      {drive.z1 - drive.z0 > 0.05 && <Slab r={drive} y={y} lift={GROUND_LIFT.drive} color={colors.gravel} />}
      <Instanced geo="box" items={dashes} mat={mats.white} receive />
    </group>
  );
}

function Fence({ site, mats }: { site: BimSite; mats: DecorMats }) {
  const y = site.groundY;
  const layout = useMemo(() => fenceLayout(site), [site]);
  const { posts, panels, bands } = useMemo(() => {
    const posts: InstanceSpec[] = layout.posts.map(([x, z]) => ({ p: [x, y + 1.1, z], s: [0.09, 2.2, 0.09] }));
    const panels: InstanceSpec[] = layout.panels.map((p) => ({ p: [p.x, y + 1.05, p.z], s: p.along === 'x' ? [p.length, 1.9, 0.035] : [0.035, 1.9, p.length] }));
    const bands: InstanceSpec[] = layout.panels.map((p) => ({ p: [p.x, y + 1.82, p.z], s: p.along === 'x' ? [p.length, 0.22, 0.05] : [0.05, 0.22, p.length] }));
    return { posts, panels, bands };
  }, [layout, y]);
  const [g0, g1] = layout.gatePosts.length === 2 ? [...layout.gatePosts].sort((a, b) => a[0] - b[0]) : [null, null];
  const inward = layout.gateZ === site.fence.z1 ? -1 : 1;
  return (
    <group>
      <Instanced geo="box" items={posts} mat={mats.post} />
      <Instanced geo="box" items={panels} mat={mats.panel} />
      <Instanced geo="box" items={bands} mat={mats.band} />
      {g0 && g1 && (
        <group>
          <Part mat={mats.gate} p={[g0[0], y + 1.6, g0[1]]} s={[0.32, 3.2, 0.32]} />
          <Part mat={mats.gate} p={[g1[0], y + 1.6, g1[1]]} s={[0.32, 3.2, 0.32]} />
          <Part mat={mats.sign} p={[(g0[0] + g1[0]) / 2, y + 3.45, g0[1]]} s={[g1[0] - g0[0] + 0.5, 0.55, 0.16]} />
          {/* Gate leaves swung open into the site. */}
          <Part mat={mats.leaf} p={[g0[0] + 0.2, y + 1.05, g0[1] + (inward * (g1[0] - g0[0])) / 4]} s={[0.05, 1.9, (g1[0] - g0[0]) / 2 - 0.1]} />
          <Part mat={mats.leaf} p={[g1[0] - 0.2, y + 1.05, g1[1] + (inward * (g1[0] - g0[0])) / 4]} s={[0.05, 1.9, (g1[0] - g0[0]) / 2 - 0.1]} />
        </group>
      )}
    </group>
  );
}

/** Deterministic variety from an index (no Math.random: the scene is a pure function of the model). */
const hash01 = (i: number, salt: number) => {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Size of the model trees relative to the site layout's tree scale (small, so they frame the site and never crowd it). */
const TREE_SCALE = 0.85;

/** Model trees: upright, one sage family, rounder crowns (ico1) and a few cone pines. */
function Trees({ site, mats }: { site: BimSite; mats: DecorMats }) {
  const canopy = siteColors(useLook().dark).canopy;
  const { trunks, round, pines } = useMemo(() => {
    const trunks: InstanceSpec[] = [];
    const round: InstanceSpec[] = [];
    const pines: InstanceSpec[] = [];
    site.trees.forEach((tr, i) => {
      const s = (Number.isFinite(tr.scale) && tr.scale > 0 ? tr.scale : 1) * TREE_SCALE;
      const [x, y, z] = tr.at;
      const color = canopy[Math.floor(hash01(i, 1) * canopy.length) % canopy.length];
      const spin = hash01(i, 2) * Math.PI * 2;
      if (i % 3 === 2) {
        trunks.push({ p: [x, y + 0.6 * s, z], s: [0.16 * s, 1.2 * s, 0.16 * s] });
        pines.push({ p: [x, y + 2.9 * s, z], s: [1.25 * s, 3.8 * s, 1.25 * s], r: [0, spin, 0], color });
      } else {
        trunks.push({ p: [x, y + 0.85 * s, z], s: [0.18 * s, 1.7 * s, 0.18 * s] });
        round.push({ p: [x, y + 2.75 * s, z], s: [1.55 * s, 1.4 * s, 1.55 * s], r: [0, spin, 0], color });
      }
    });
    return { trunks, round, pines };
  }, [site.trees, canopy]);
  return (
    <group>
      <Instanced geo="cyl8" items={trunks} mat={mats.trunk} />
      <Instanced geo="ico1" items={round} mat={mats.canopy} />
      <Instanced geo="pine" items={pines} mat={mats.canopy} />
    </group>
  );
}

/** Site office container with door, windows, roof trim, steps and an AC unit, on the long side facing the pit. */
function Office({ site, mats }: { site: BimSite; mats: DecorMats }) {
  const { center, size } = site.office;
  if (!center.every(Number.isFinite) || !size.every((v) => Number.isFinite(v) && v > 0)) return null;
  const pitX = (site.pit.x0 + site.pit.x1) / 2;
  const pitZ = (site.pit.z0 + site.pit.z1) / 2;
  const longX = size[0] >= size[2];
  const sign = longX ? Math.sign(pitZ - center[2]) || 1 : Math.sign(pitX - center[0]) || 1;
  const rotY = longX ? (sign > 0 ? 0 : Math.PI) : sign > 0 ? Math.PI / 2 : -Math.PI / 2;
  const L = longX ? size[0] : size[2];
  const D = longX ? size[2] : size[0];
  const Hh = size[1];
  const f = D / 2;
  return (
    <group position={center} rotation={[0, rotY, 0]}>
      <Part mat={mats.office} s={[L, Hh, D]} receive />
      <Part mat={mats.trim} p={[0, Hh / 2 + 0.07, 0]} s={[L + 0.3, 0.14, D + 0.3]} />
      <Part mat={mats.trim} p={[0, -Hh / 2 + 0.08, 0]} s={[L + 0.04, 0.16, D + 0.04]} />
      <Part mat={mats.door} p={[-L * 0.3, -Hh / 2 + 1.1, f + 0.03]} s={[0.9, 2.0, 0.06]} />
      <Part mat={mats.trim} p={[-L * 0.3, -Hh / 2 + 0.1, f + 0.35]} s={[1.2, 0.2, 0.6]} />
      {[0.05, 0.3].map((k) => (
        <group key={k}>
          <Part mat={mats.trim} p={[L * k, 0.25, f + 0.02]} s={[1.38, 1.06, 0.04]} />
          <Part mat={mats.glass} p={[L * k, 0.25, f + 0.045]} s={[1.2, 0.9, 0.03]} />
        </group>
      ))}
      <Part mat={mats.sign} p={[-L * 0.3, Hh / 2 - 0.3, f + 0.03]} s={[1.5, 0.32, 0.03]} />
      <Part mat={mats.unit} p={[L / 2 + 0.17, 0.25, 0]} s={[0.3, 0.55, 0.8]} />
    </group>
  );
}

function Cones({ site, mats }: { site: BimSite; mats: DecorMats }) {
  const { fence, gate, road } = site;
  const roadZ = (road.z0 + road.z1) / 2;
  const out = roadZ >= (fence.z0 + fence.z1) / 2 ? 1 : -1;
  const gateZ = out > 0 ? fence.z1 : fence.z0;
  const y = site.groundY;
  const xs = [gate.x - gate.width / 2 - 0.7, gate.x - gate.width / 2 - 1.7, gate.x + gate.width / 2 + 0.7, gate.x + gate.width / 2 + 1.7];
  return (
    <group>
      {xs.map((x) => (
        <group key={x} position={[x, y, gateZ + out * 1.2]}>
          <Part mat={mats.trousers} p={[0, 0.02, 0]} s={[0.42, 0.04, 0.42]} />
          <Part geo="cone" mat={mats.cone} p={[0, 0.39, 0]} s={[0.17, 0.7, 0.17]} />
          <Part geo="cyl" mat={mats.white} p={[0, 0.42, 0]} s={[0.105, 0.1, 0.105]} />
        </group>
      ))}
    </group>
  );
}

/** One model person (vest and helmet in neutral greys, as in an architectural model), facing +X (origin at the feet). */
function Worker({ p, heading, mats }: { p: V3; heading: number; mats: DecorMats }) {
  return (
    <group position={p} rotation={[0, heading, 0]}>
      <Part mat={mats.trousers} p={[0, 0.41, 0]} s={[0.22, 0.82, 0.34]} />
      <Part mat={mats.hivis} p={[0, 1.12, 0]} s={[0.26, 0.6, 0.44]} />
      <Part mat={mats.hivis} p={[0.04, 1.08, 0.29]} s={[0.13, 0.55, 0.12]} />
      <Part mat={mats.hivis} p={[0.04, 1.08, -0.29]} s={[0.13, 0.55, 0.12]} />
      <Part geo="sphere" mat={mats.skin} p={[0, 1.55, 0]} s={[0.11, 0.12, 0.11]} />
      <Part geo="sphere" mat={mats.helmet} p={[0, 1.63, 0]} s={[0.135, 0.085, 0.135]} />
    </group>
  );
}

const IN_PIT: ReadonlySet<ActivityId> = new Set<ActivityId>(['pileHead', 'lean', 'bottom', 'burst', 'formwork', 'strip', 'column']);
const AT_EDGE: ReadonlySet<ActivityId> = new Set<ActivityId>(['setup', 'piling', 'excavation', 'pour']);

/**
 * A few model people where the current activity happens: on the pit floor (cap works) or at the pit edge. None while
 * the load runs or at the end (`hidden`): the load path is the story then.
 */
function Workers({ site, activityId, hidden, mats }: { site: BimSite; activityId: ActivityId | null; hidden: boolean; mats: DecorMats }) {
  if (!activityId || hidden) return null;
  const { pit } = site;
  const c: V3 = [(pit.x0 + pit.x1) / 2, site.groundY, (pit.z0 + pit.z1) / 2];
  const top = pitTopRect(site);
  const spots: V3[] = [];
  if (IN_PIT.has(activityId)) {
    spots.push([pit.x0 + 0.3, pit.floorY, pit.z0 + 0.3], [pit.x1 - 0.3, pit.floorY, pit.z1 - 0.3], [top.x1 + 0.9, site.groundY, (top.z0 + top.z1) / 2]);
  } else if (AT_EDGE.has(activityId)) {
    // Far corners from the default (front-left) camera, so the crew never stands in front of the pit; clear of the
    // machine stations (≥ r + 0.6 m off the mid-edges of the pit top).
    spots.push([top.x0 - 1.1, site.groundY, top.z0 - 1.1], [top.x1 + 1.1, site.groundY, top.z0 - 1.1]);
  }
  return (
    <group>
      {spots.map((p, i) => (
        <Worker key={i} p={p} heading={headingTo(p, c)} mats={mats} />
      ))}
    </group>
  );
}

/**
 * Ground, road, fence, trees, office, cones and people (category 'site', not selectable). Without `decor` (the plan
 * view) only the flat ground and the road are drawn; `ghost` (the load runs) sends the people away.
 */
export function Site({ site, activityId, decor = true, ghost = false }: { site: BimSite; activityId: ActivityId | null; decor?: boolean; ghost?: boolean }) {
  const { dark } = useLook();
  const mats = useMaterials(dark ? DECOR.dark : DECOR.light) as DecorMats;
  return (
    <group>
      <Ground site={site} />
      <Road site={site} mats={mats} />
      {decor && (
        <>
          <Fence site={site} mats={mats} />
          <Trees site={site} mats={mats} />
          <Office site={site} mats={mats} />
          <Cones site={site} mats={mats} />
          <Workers site={site} activityId={activityId} hidden={ghost} mats={mats} />
        </>
      )}
    </group>
  );
}

/** How far the ground line and the soil section of the elevation views run past the top edge of the pit, at least, m. */
const GROUND_LINE_REACH = 2.5;
/** Margin of the soil section beyond the picture, m (the frustum is read from the last frame). */
const SPAN_MARGIN = 2;
/** Reach of the soil section when the camera looks away from its plane, m. */
const SPAN_FAR = 60;

const viewDir = new THREE.Vector3();
const camPos = new THREE.Vector3();
const corner = new THREE.Vector3();

/** What an elevation picture covers on the vertical plane just behind the far top edge of the pit. */
interface ElevationSpan {
  /** The plane faces Z (the camera looks along ∓Z, Đứng) or X (Cạnh). */
  alongZ: boolean;
  /** Its Z (alongZ) or X. */
  plane: number;
  /** Horizontal extent on it (X when alongZ, else Z) and the lowest Y the picture shows there, m. */
  u0: number;
  u1: number;
  y0: number;
}

/**
 * The plane of the elevation's soil section and ground line (on the far top edge of the pit, which side follows the
 * camera) and the part of it the camera frustum covers, plus a margin: the section then fills the canvas width and
 * runs below its bottom edge at any zoom, never shorter than the pit plus GROUND_LINE_REACH.
 */
function elevationSpan(camera: THREE.Camera, top: Rect, bottomY: number): ElevationSpan {
  camera.getWorldDirection(viewDir);
  const alongZ = Math.abs(viewDir.z) >= Math.abs(viewDir.x);
  const plane = alongZ ? (viewDir.z < 0 ? top.z0 - 0.01 : top.z1 + 0.01) : viewDir.x < 0 ? top.x0 - 0.01 : top.x1 + 0.01;
  const reach = grow(top, GROUND_LINE_REACH);
  let u0 = alongZ ? reach.x0 : reach.z0;
  let u1 = alongZ ? reach.x1 : reach.z1;
  let y0 = bottomY;
  camera.getWorldPosition(camPos);
  for (const [cx, cy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    corner.set(cx, cy, 0.5).unproject(camera).sub(camPos);
    const d = alongZ ? corner.z : corner.x;
    const k = (plane - (alongZ ? camPos.z : camPos.x)) / d;
    if (!(k > 0) || !Number.isFinite(k)) {
      u0 = Math.min(u0, (alongZ ? camPos.x : camPos.z) - SPAN_FAR);
      u1 = Math.max(u1, (alongZ ? camPos.x : camPos.z) + SPAN_FAR);
      y0 = Math.min(y0, camPos.y - SPAN_FAR);
      continue;
    }
    const u = alongZ ? camPos.x + corner.x * k : camPos.z + corner.z * k;
    u0 = Math.min(u0, u - SPAN_MARGIN);
    u1 = Math.max(u1, u + SPAN_MARGIN);
    y0 = Math.min(y0, camPos.y + corner.y * k - SPAN_MARGIN);
  }
  return { alongZ, plane, u0, u1, y0 };
}

/** Puts a unit part (along local X, centred) on the elevation plane: across [u0, u1] at height y. */
function placeOnSpan(o: THREE.Object3D, s: ElevationSpan, y: number, height: number): void {
  if (s.alongZ) {
    o.rotation.set(0, 0, 0);
    o.position.set((s.u0 + s.u1) / 2, y, s.plane);
  } else {
    o.rotation.set(0, Math.PI / 2, 0);
    o.position.set(s.plane, y, (s.u0 + s.u1) / 2);
  }
  o.scale.set(s.u1 - s.u0, height, 1);
}

const UNIT_LINE = (() => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0], 3));
  return g;
})();

/**
 * Natural ground level of the elevation views (Đứng / Cạnh), which leave the site out: the ground line of an
 * elevation drawing, along the far top edge of the pit (behind the structure, so it never crosses it), across the
 * whole picture like the soil section under it. Not pickable.
 */
export function GroundLine({ site }: { site: BimSite }) {
  const look = useLook();
  const camera = useThree((s) => s.camera);
  const ref = useRef<THREE.LineSegments>(null);
  const top = useMemo(() => pitTopRect(site), [site]);
  useFrame(() => {
    if (ref.current) placeOnSpan(ref.current, elevationSpan(camera, top, site.groundY), site.groundY, 1);
  });
  return (
    <lineSegments ref={ref} geometry={UNIT_LINE} raycast={() => null}>
      <lineBasicMaterial color={look.palette.edge} transparent opacity={0.7} clippingPlanes={look.clip} />
    </lineSegments>
  );
}

/** Flat ground over the pit area before the excavation starts (part of the site). */
export function PitCover({ site }: { site: BimSite }) {
  return <Slab r={pitTopRect(site)} y={site.groundY} lift={0} color={siteColors(useLook().dark).pad} />;
}

/**
 * Soil section of the elevation views (Đứng / Cạnh, which leave the ground out): a flat, unlit plane in the soil tone,
 * standing on the far top edge of the pit from the ground line down past `bottomY` and the bottom of the picture,
 * across the whole picture (elevationSpan), so the piles stand in front of soil as in an elevation drawing instead of
 * hanging in the sky. Its side follows the camera (an orbit to the other side moves it behind the structure again).
 * Not pickable, clipped by the section box.
 */
export function SoilBackdrop({ site, bottomY }: { site: BimSite; bottomY: number }) {
  const look = useLook();
  const camera = useThree((s) => s.camera);
  const ref = useRef<THREE.Mesh>(null);
  const top = useMemo(() => pitTopRect(site), [site]);
  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    const span = elevationSpan(camera, top, bottomY);
    const h = Math.max(0.5, site.groundY - span.y0);
    placeOnSpan(m, span, site.groundY - h / 2, h);
  });
  return (
    <mesh ref={ref} geometry={unitGeometries().plane} raycast={() => null} renderOrder={-1}>
      <meshBasicMaterial color={siteColors(look.dark).backdrop} side={THREE.DoubleSide} clippingPlanes={look.clip} />
    </mesh>
  );
}

/** Outline of the pit (top rectangle, floor rectangle, four slope edges), rewritten in place. */
function fillPitOutline(out: Float32Array, top: Rect, topY: number, floor: Rect, floorY: number): void {
  const tx = [top.x0, top.x1, top.x1, top.x0];
  const tz = [top.z0, top.z0, top.z1, top.z1];
  const bx = [floor.x0, floor.x1, floor.x1, floor.x0];
  const bz = [floor.z0, floor.z0, floor.z1, floor.z1];
  let k = 0;
  const seg = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    out[k++] = x0;
    out[k++] = y0;
    out[k++] = z0;
    out[k++] = x1;
    out[k++] = y1;
    out[k++] = z1;
  };
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    seg(tx[i], topY, tz[i], tx[j], topY, tz[j]);
    seg(bx[i], floorY, bz[i], bx[j], floorY, bz[j]);
    seg(tx[i], topY, tz[i], bx[i], floorY, bz[i]);
  }
}

/**
 * The foundation pit at an excavation progress: sloped walls and the floor at the current excavated level. Hover and
 * selection draw its outline in the accent (no tint on the earth).
 */
export function Pit({ site, built, highlight }: { site: BimSite; built: number; highlight: Highlight }) {
  const look = useLook();
  const colors = siteColors(look.dark);
  const walls = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(72), 3));
    return g;
  }, []);
  const outline = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(72), 3));
    return g;
  }, []);
  useEffect(
    () => () => {
      walls.dispose();
      outline.dispose();
    },
    [walls, outline],
  );
  const p = pitAt(site, built);
  const { top, floor, topY, floorY } = p;
  useLayoutEffect(() => {
    const t: Rect = { x0: top.x0, x1: top.x1, z0: top.z0, z1: top.z1 };
    const f: Rect = { x0: floor.x0, x1: floor.x1, z0: floor.z0, z1: floor.z1 };
    const a = walls.getAttribute('position') as THREE.BufferAttribute;
    fillPitWalls(a.array as Float32Array, t, topY, f, floorY);
    a.needsUpdate = true;
    walls.computeVertexNormals();
    walls.computeBoundingSphere();
    walls.computeBoundingBox();
    const o = outline.getAttribute('position') as THREE.BufferAttribute;
    fillPitOutline(o.array as Float32Array, t, topY, f, floorY);
    o.needsUpdate = true;
    outline.computeBoundingSphere();
  }, [walls, outline, top.x0, top.x1, top.z0, top.z1, floor.x0, floor.x1, floor.z0, floor.z1, topY, floorY]);
  const w = floor.x1 - floor.x0;
  const d = floor.z1 - floor.z0;
  const tint = highlight > 0;
  const showOutline = look.style !== 'shaded' || tint;
  // The selection outline is 2 px (a fat line); hover and the drawing outline stay hairlines.
  const selected = useMemo<[V3, V3][] | null>(() => {
    if (highlight !== 2) return null;
    const a = new Float32Array(72);
    fillPitOutline(a, { x0: top.x0, x1: top.x1, z0: top.z0, z1: top.z1 }, topY, { x0: floor.x0, x1: floor.x1, z0: floor.z0, z1: floor.z1 }, floorY);
    return Array.from({ length: 12 }, (_, i) => [
      [a[i * 6], a[i * 6 + 1], a[i * 6 + 2]],
      [a[i * 6 + 3], a[i * 6 + 4], a[i * 6 + 5]],
    ]);
  }, [highlight, top.x0, top.x1, top.z0, top.z1, floor.x0, floor.x1, floor.z0, floor.z1, topY, floorY]);
  return (
    <group>
      <mesh geometry={walls} receiveShadow castShadow={false}>
        {/* Front faces only (wound to face the inside): from an elevation, or any camera outside the pit, the near walls
            are culled like a cut through the soil and the structure stays visible in front of the far walls. */}
        <Surface role="soil" color={colors.pitWall} side={THREE.FrontSide} edges={false} hlEdges={false} roughness={0.95} flat />
      </mesh>
      {w > 0 && d > 0 && (
        <mesh geometry={unitGeometries().box} position={[(floor.x0 + floor.x1) / 2, floorY - 0.02, (floor.z0 + floor.z1) / 2]} scale={[w, 0.04, d]} receiveShadow>
          <Surface role="soil" color={colors.pitFloor} edges={false} hlEdges={false} roughness={0.95} />
        </mesh>
      )}
      {showOutline && !selected && (
        <lineSegments geometry={outline} raycast={() => null}>
          <lineBasicMaterial color={tint ? look.palette.accent : look.palette.edge} transparent opacity={tint ? 1 : 0.6} clippingPlanes={look.clip} />
        </lineSegments>
      )}
      {selected && <Line segments points={selected.flat()} color={look.palette.accent} lineWidth={2} raycast={() => null} clippingPlanes={look.clip ?? []} />}
    </group>
  );
}
