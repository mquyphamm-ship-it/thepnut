/**
 * Procedural low-poly construction machines of the 4D scene, in real metres: excavator, dump truck, hydraulic pile
 * press ("robot ép cọc"), drill rig, mobile crane, concrete mixer and boom pump, plus the stack of precast piles waiting
 * next to the press. They are model pieces in the greys of the studio model (look.ts SITE), never in a hue of their own.
 * Each machine is modelled facing +X with its origin on the ground; its pose is a pure function of the activity
 * progress (sceneMath.ts), with idle motion (dig cycles, drum and kelly spin, beacons) from the clock only while the
 * timeline plays. Hover and selection outline every part in the accent (PartHighlight).
 */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import type { BimModel, MachineKind, V3 } from '../types';
import { PartHighlight, SITE, unitGeometries, useLook, useMaterials, type MatSpec, type SiteColors } from './look';
import { Beacon, Part, PartEdges, Spin, Tube, type Highlight } from './parts';
import {
  DIG_CYCLES,
  EXCAVATOR,
  MM,
  RIG_TOOL_OFFSET,
  craneAim,
  dropOffset,
  elementBounds,
  excavatorPose,
  frac,
  headingTo,
  localToWorld,
  machinePlacement,
  pileMotion,
  pileTopY,
  pilingPiles,
  pressCycle,
  pressProgress,
  pumpBoomPose,
  rotY,
  stepIdlePhase,
  tubeBetween,
  workTarget,
  wrapAngle,
  type MachinePlacement,
} from './sceneMath';
import { elementState } from '../time';

const machineSpec = (c: SiteColors) =>
  ({
    yellow: { color: c.yellow, roughness: 0.55, metalness: 0.1 },
    dark: { color: c.dark, roughness: 0.6, metalness: 0.2 },
    track: { color: c.track, roughness: 0.9 },
    steel: { color: c.steel, roughness: 0.4, metalness: 0.6 },
    glass: { color: c.glass, roughness: 0.1, metalness: 0.3, opacity: 0.8 },
    block: { color: c.counterweight, roughness: 0.9 },
    block2: { color: c.block2, roughness: 0.9 },
    tire: { color: c.tire, roughness: 0.95 },
    soil: { color: c.soilLoad, roughness: 1, flat: true },
    drum: { color: c.drum, roughness: 0.4, metalness: 0.15 },
    hose: { color: c.hose, roughness: 0.8 },
    hook: { color: c.hook, roughness: 0.5 },
    sling: { color: c.sling, roughness: 0.7 },
    pile: { color: c.pile, roughness: 0.85 },
    timber: { color: c.timber, roughness: 0.9 },
    white: { color: c.white, roughness: 0.5 },
  }) as const satisfies Record<string, MatSpec>;

/** Machine materials of each theme (module constants: useMaterials keys its cache on the spec). */
const MACHINE = { light: machineSpec(SITE.light), dark: machineSpec(SITE.dark) } as const;

type Mats = Record<keyof ReturnType<typeof machineSpec>, THREE.MeshStandardMaterial>;

// ─────────────────────────────────────────────────────────────────────────────
// Shared parts
// ─────────────────────────────────────────────────────────────────────────────

/** Wheel with its axle along Z. */
function Wheel({ p, r, w, mats }: { p: V3; r: number; w: number; mats: Mats }) {
  const side = Math.sign(p[2]) || 1;
  return (
    <group>
      <Part geo="cyl" mat={mats.tire} p={p} s={[r, w, r]} r={[Math.PI / 2, 0, 0]} />
      <Part geo="cyl8" mat={mats.steel} p={[p[0], p[1], p[2] + (side * w) / 2]} s={[r * 0.45, 0.04, r * 0.45]} r={[Math.PI / 2, 0, 0]} cast={false} />
    </group>
  );
}

/** Crawler track: a belt with rounded ends. */
function Track({ z, len, h, w, mats }: { z: number; len: number; h: number; w: number; mats: Mats }) {
  const straight = Math.max(0.1, len - h);
  return (
    <group>
      <Part mat={mats.track} p={[0, h / 2, z]} s={[straight, h, w]} />
      <Part geo="cyl" mat={mats.track} p={[straight / 2, h / 2, z]} s={[h / 2, w, h / 2]} r={[Math.PI / 2, 0, 0]} />
      <Part geo="cyl" mat={mats.track} p={[-straight / 2, h / 2, z]} s={[h / 2, w, h / 2]} r={[Math.PI / 2, 0, 0]} />
      <Part mat={mats.dark} p={[0, h * 0.55, z - Math.sign(z) * (w / 2 + 0.01)]} s={[straight * 0.9, h * 0.38, 0.04]} cast={false} />
    </group>
  );
}

/** Cab: dark body with a glass front (+X) and glass on the outer side. */
function Cab({ p, s, outer, mats }: { p: V3; s: V3; outer: 1 | -1; mats: Mats }) {
  const [sx, sy, sz] = s;
  return (
    <group position={p}>
      <Part mat={mats.dark} s={s} />
      <Part mat={mats.glass} p={[sx / 2 + 0.015, sy * 0.12, 0]} s={[0.03, sy * 0.55, sz * 0.82]} cast={false} />
      <Part mat={mats.glass} p={[0, sy * 0.12, outer * (sz / 2 + 0.015)]} s={[sx * 0.78, sy * 0.5, 0.03]} cast={false} />
    </group>
  );
}

/** Sets a unit-cylinder mesh between two points (per frame, in the mesh's parent frame). */
function placeTube(mesh: THREE.Mesh | null, a: V3, b: V3, r: number) {
  if (!mesh) return;
  const t = tubeBetween(a, b);
  mesh.position.set(t.mid[0], t.mid[1], t.mid[2]);
  mesh.quaternion.set(t.quat[0], t.quat[1], t.quat[2], t.quat[3]);
  mesh.scale.set(r, Math.max(1e-4, t.length), r);
}

// ─────────────────────────────────────────────────────────────────────────────
// Excavator + dump truck
// ─────────────────────────────────────────────────────────────────────────────

function Excavator({ phase, dumpSwing, mats }: { phase: number; dumpSwing: number; mats: Mats }) {
  const look = useLook();
  const idle = useRef(0);
  const house = useRef<THREE.Group>(null);
  const boom = useRef<THREE.Group>(null);
  const stick = useRef<THREE.Group>(null);
  const bucket = useRef<THREE.Group>(null);
  const soil = useRef<THREE.Group>(null);
  const ram = useRef<THREE.Mesh>(null);
  const [px, py] = EXCAVATOR.pivot;
  const pivotLocal: V3 = [px, py - 1.2, 0.35];
  useFrame((_, dt) => {
    idle.current = stepIdlePhase(idle.current, dt, look.playing && !look.reduced, 0.3);
    const pose = excavatorPose(phase + idle.current, dumpSwing);
    if (house.current) house.current.rotation.y = pose.swing;
    if (boom.current) boom.current.rotation.z = pose.boom;
    if (stick.current) stick.current.rotation.z = pose.stick;
    if (bucket.current) bucket.current.rotation.z = pose.bucket;
    if (soil.current) {
      soil.current.visible = pose.load > 0.03;
      soil.current.scale.set(1, Math.max(0.05, pose.load), 1);
    }
    // Boom ram: from the house front to a point under the boom.
    const c = Math.cos(pose.boom);
    const s = Math.sin(pose.boom);
    const bx = 2.4;
    const by = -0.3;
    placeTube(ram.current, [px - 0.5, pivotLocal[1] - 0.55, 0.35], [pivotLocal[0] + bx * c - by * s, pivotLocal[1] + bx * s + by * c, 0.35], 0.1);
  });
  return (
    <group>
      <Track z={1.25} len={4.4} h={0.9} w={0.6} mats={mats} />
      <Track z={-1.25} len={4.4} h={0.9} w={0.6} mats={mats} />
      <Part mat={mats.dark} p={[0, 1.0, 0]} s={[2.0, 0.4, 1.9]} />
      <group ref={house} position={[0, 1.2, 0]}>
        <Part mat={mats.yellow} p={[-0.45, 0.55, 0.15]} s={[3.0, 1.05, 2.5]} />
        <Part mat={mats.dark} p={[-2.1, 0.5, 0.15]} s={[0.55, 1.0, 2.5]} />
        <Part mat={mats.yellow} p={[-0.9, 1.12, 0.55]} s={[1.6, 0.1, 1.4]} cast={false} />
        <Cab p={[0.6, 0.9, -0.85]} s={[1.0, 1.75, 0.9]} outer={-1} mats={mats} />
        <Part geo="cyl8" mat={mats.steel} p={[-1.25, 1.3, 0.85]} s={[0.05, 0.5, 0.05]} />
        <Beacon p={[0.6, 1.86, -0.85]} />
        <mesh ref={ram} geometry={unitGeometries().cyl8} material={mats.steel} castShadow />
        <group position={pivotLocal}>
          <group ref={boom}>
            <Part mat={mats.yellow} p={[EXCAVATOR.boom / 2, 0, 0]} s={[EXCAVATOR.boom, 0.5, 0.42]} />
            <group ref={stick} position={[EXCAVATOR.boom, 0, 0]}>
              <Part geo="cyl" mat={mats.dark} s={[0.22, 0.5, 0.22]} r={[Math.PI / 2, 0, 0]} />
              <Part mat={mats.yellow} p={[EXCAVATOR.stick / 2, 0, 0]} s={[EXCAVATOR.stick, 0.38, 0.32]} />
              <group ref={bucket} position={[EXCAVATOR.stick, 0, 0]}>
                <Part mat={mats.dark} p={[EXCAVATOR.bucket / 2, 0.08, 0]} s={[EXCAVATOR.bucket, 0.42, 0.95]} />
                <Part mat={mats.steel} p={[EXCAVATOR.bucket + 0.02, -0.08, 0]} s={[0.08, 0.16, 0.95]} />
                <group ref={soil} position={[EXCAVATOR.bucket / 2, -0.13, 0]}>
                  <Part mat={mats.soil} p={[0, -0.14, 0]} s={[0.85, 0.28, 0.82]} />
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

function DumpTruck({ load, mats }: { load: number; mats: Mats }) {
  const h = 0.08 + 1.0 * load;
  return (
    <group>
      <Part mat={mats.dark} p={[0, 0.95, 0]} s={[6.8, 0.35, 1.2]} />
      {[2.45, -0.9, -2.3].map((x) => (
        <group key={x}>
          <Wheel p={[x, 0.55, 1.0]} r={0.55} w={0.45} mats={mats} />
          <Wheel p={[x, 0.55, -1.0]} r={0.55} w={0.45} mats={mats} />
        </group>
      ))}
      <Cab p={[2.65, 1.95, 0]} s={[1.6, 1.6, 2.35]} outer={1} mats={mats} />
      <Part mat={mats.track} p={[3.5, 1.2, 0]} s={[0.1, 0.5, 2.3]} />
      <Beacon p={[2.65, 2.83, 0.6]} />
      <group>
        <Part mat={mats.yellow} p={[-0.9, 1.45, 0]} s={[4.6, 0.15, 2.4]} />
        <Part mat={mats.yellow} p={[-0.9, 2.05, 1.15]} s={[4.6, 1.1, 0.1]} />
        <Part mat={mats.yellow} p={[-0.9, 2.05, -1.15]} s={[4.6, 1.1, 0.1]} />
        <Part mat={mats.yellow} p={[1.4, 2.25, 0]} s={[0.12, 1.5, 2.4]} />
        <Part mat={mats.yellow} p={[-3.15, 2.05, 0]} s={[0.12, 1.1, 2.4]} />
        {load > 0.02 && <Part mat={mats.soil} p={[-0.9, 1.52 + h / 2, 0]} s={[4.3, h, 2.15]} />}
        {load > 0.35 && <Part geo="ico" mat={mats.soil} p={[-1.0, 1.52 + h, 0]} s={[1.6, 0.45 * load, 0.95]} />}
      </group>
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Pile press and drill rig
// ─────────────────────────────────────────────────────────────────────────────

/** Hydraulic static pile press: walking pontoons, frame, counterweight blocks, press tower with the moving clamp. */
function PileRig({ jack, pileTop, mats }: { jack: number; pileTop: number | null; mats: Mats }) {
  const clampY = 0.95 + jack * 1.7;
  const stacks: [number, number][] = [
    [-3.3, 1.75],
    [-3.3, -1.75],
    [3.3, 1.75],
    [3.3, -1.75],
  ];
  // Steel follower (dolly) between the pile head and the clamp once the head is below the clamp.
  const follower = pileTop !== null && pileTop < clampY + 0.2;
  const fBottom = pileTop ?? 0;
  const fTop = clampY + 0.55;
  return (
    <group>
      <Part mat={mats.dark} p={[0, 0.3, 2.9]} s={[10.5, 0.6, 1.0]} />
      <Part mat={mats.dark} p={[0, 0.3, -2.9]} s={[10.5, 0.6, 1.0]} />
      <Part mat={mats.dark} p={[3.6, 0.85, 0]} s={[1.1, 0.5, 6.8]} />
      <Part mat={mats.dark} p={[-3.6, 0.85, 0]} s={[1.1, 0.5, 6.8]} />
      <Part mat={mats.yellow} p={[0, 1.35, 1.6]} s={[8.4, 0.5, 1.4]} />
      <Part mat={mats.yellow} p={[0, 1.35, -1.6]} s={[8.4, 0.5, 1.4]} />
      <Part mat={mats.yellow} p={[1.25, 1.35, 0]} s={[0.5, 0.5, 1.8]} />
      <Part mat={mats.yellow} p={[-1.25, 1.35, 0]} s={[0.5, 0.5, 1.8]} />
      {stacks.map(([x, z]) =>
        [0, 1, 2, 3].map((i) => <Part key={`${x}${z}${i}`} mat={(i + (x > 0 ? 1 : 0)) % 2 ? mats.block2 : mats.block} p={[x, 1.6 + 0.29 + 0.58 * i, z]} s={[1.6, 0.55, 1.3]} />),
      )}
      {[
        [0.75, 0.75],
        [0.75, -0.75],
        [-0.75, 0.75],
        [-0.75, -0.75],
      ].map(([x, z]) => (
        <Part key={`${x}${z}`} mat={mats.yellow} p={[x, 4.0, z]} s={[0.24, 4.8, 0.24]} />
      ))}
      <Part mat={mats.yellow} p={[0, 6.5, 0]} s={[1.9, 0.35, 1.9]} />
      <Part mat={mats.dark} p={[0, clampY, 0]} s={[1.45, 0.75, 1.45]} />
      <Tube a={[0.45, clampY + 0.38, 0.45]} b={[0.45, 6.32, 0.45]} r={0.09} mat={mats.steel} />
      <Tube a={[-0.45, clampY + 0.38, -0.45]} b={[-0.45, 6.32, -0.45]} r={0.09} mat={mats.steel} />
      {follower && fTop > fBottom && <Part mat={mats.steel} p={[0, (fBottom + fTop) / 2, 0]} s={[0.34, fTop - fBottom, 0.34]} />}
      <Cab p={[-3.2, 1.5, -2.95]} s={[1.4, 1.8, 1.0]} outer={-1} mats={mats} />
      <Beacon p={[-3.2, 2.48, -2.95]} />
      {/* Side crane that lifts the piles into the press. */}
      <Part mat={mats.yellow} p={[3.6, 2.6, 2.9]} s={[0.35, 4.0, 0.35]} />
      <group position={[3.6, 4.5, 2.9]} rotation={[0, 2.3, 0.22]}>
        <Part mat={mats.yellow} p={[3.0, 0, 0]} s={[6.0, 0.3, 0.3]} />
      </group>
    </group>
  );
}

/** Drill rig: crawler, house, tall mast, rotary drive and the kelly bar with its bucket. */
function DrillRig({ kellyBottom, spin, mats }: { kellyBottom: number; spin: number; mats: Mats }) {
  const kx = RIG_TOOL_OFFSET.drillRig;
  const kellyLen = 12;
  const top = Math.min(19.4, kellyBottom + kellyLen);
  return (
    <group>
      <Track z={1.5} len={5.2} h={1.0} w={0.75} mats={mats} />
      <Track z={-1.5} len={5.2} h={1.0} w={0.75} mats={mats} />
      <Part mat={mats.dark} p={[0, 1.1, 0]} s={[2.2, 0.4, 2.2]} />
      <Part mat={mats.yellow} p={[-0.6, 1.95, 0]} s={[3.8, 1.4, 2.7]} />
      <Part mat={mats.dark} p={[-2.75, 1.9, 0]} s={[0.6, 1.3, 2.7]} />
      <Cab p={[1.55, 2.35, -0.95]} s={[1.2, 1.8, 0.9]} outer={-1} mats={mats} />
      <Beacon p={[1.55, 3.33, -0.95]} />
      <Part mat={mats.yellow} p={[kx - 0.45, 10.5, 0]} s={[0.55, 19, 0.7]} />
      <Tube a={[1.0, 2.6, 0.8]} b={[kx - 0.55, 7.0, 0.25]} r={0.12} mat={mats.yellow} />
      <Tube a={[1.0, 2.6, -0.8]} b={[kx - 0.55, 7.0, -0.25]} r={0.12} mat={mats.yellow} />
      <Part mat={mats.dark} p={[kx - 0.2, 20.2, 0]} s={[1.0, 0.5, 0.6]} />
      <Part mat={mats.dark} p={[kx, 2.7, 0]} s={[0.95, 1.0, 1.1]} />
      <Tube a={[kx, 20.0, 0]} b={[kx, top, 0]} r={0.03} mat={mats.hose} cast={false} />
      <group position={[kx, 0, 0]}>
        <Spin axis="y" base={spin} rate={0.7}>
          <Part geo="cyl8" mat={mats.steel} p={[0, (kellyBottom + top) / 2, 0]} s={[0.17, Math.max(0.1, top - kellyBottom), 0.17]} />
          <Part geo="cyl" mat={mats.dark} p={[0, kellyBottom + 0.6, 0]} s={[0.42, 1.2, 0.42]} />
          <Part mat={mats.yellow} p={[0.3, kellyBottom + 0.6, 0]} s={[0.25, 1.1, 0.06]} cast={false} />
        </Spin>
      </group>
    </group>
  );
}

/** Precast piles waiting on timber sleepers (one per pile not started yet). */
function PileStack({ count, length, size, mats }: { count: number; length: number; size: number; mats: Mats }) {
  if (count <= 0 || !(length > 0) || !(size > 0)) return null;
  const perRow = 4;
  const gap = 0.12;
  const items: V3[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    items.push([0, 0.16 + size / 2 + row * size, (col - (perRow - 1) / 2) * (size + gap)]);
  }
  const width = perRow * (size + gap);
  return (
    <group>
      <Part mat={mats.timber} p={[-length * 0.3, 0.08, 0]} s={[0.15, 0.16, width + 0.3]} />
      <Part mat={mats.timber} p={[length * 0.3, 0.08, 0]} s={[0.15, 0.16, width + 0.3]} />
      {items.map((p, i) => (
        <Part key={i} mat={mats.pile} p={p} s={[length, size, size]} />
      ))}
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Crane, mixer, pump
// ─────────────────────────────────────────────────────────────────────────────

/** Superstructure pivot of the mobile crane (local), m: the boom foot is on the slewing axis. */
const CRANE_PIVOT: V3 = [-1.8, 3.1, 0];
const PUMP_PIVOT: V3 = [1.0, 2.8, 0];
const PUMP_LENS: [number, number, number] = [7.5, 6.5, 6];

function Crane({ yaw, luff, length, mats }: { yaw: number; luff: number; length: number; mats: Mats }) {
  const ls = length / 2.6;
  const sections: { x0: number; s: [number, number] }[] = [
    { x0: 0, s: [0.75, 0.62] },
    { x0: (length - ls) / 2, s: [0.62, 0.5] },
    { x0: length - ls, s: [0.5, 0.4] },
  ];
  const c = Math.cos(luff);
  const s = Math.sin(luff);
  const ramB: V3 = [2.6 * c + 0.35 * s, 1.4 + 2.6 * s - 0.35 * c, 0];
  return (
    <group>
      <Part mat={mats.yellow} p={[0, 1.25, 0]} s={[10, 0.9, 2.5]} />
      <Cab p={[4.35, 2.4, -0.55]} s={[1.5, 1.4, 1.3]} outer={-1} mats={mats} />
      <Beacon p={[4.35, 3.18, -0.55]} />
      {[3.7, 2.2, -2.0, -3.6].map((x) => (
        <group key={x}>
          <Wheel p={[x, 0.6, 1.05]} r={0.6} w={0.5} mats={mats} />
          <Wheel p={[x, 0.6, -1.05]} r={0.6} w={0.5} mats={mats} />
        </group>
      ))}
      {[3.0, -4.3].map((x) =>
        [1, -1].map((side) => (
          <group key={`${x}${side}`}>
            <Part mat={mats.dark} p={[x, 0.95, side * 2.05]} s={[0.35, 0.3, 1.7]} />
            <Part geo="cyl8" mat={mats.steel} p={[x, 0.5, side * 2.85]} s={[0.1, 0.9, 0.1]} />
            <Part mat={mats.dark} p={[x, 0.05, side * 2.85]} s={[0.6, 0.1, 0.6]} receive />
          </group>
        )),
      )}
      <group position={[CRANE_PIVOT[0], 1.7, 0]} rotation={[0, yaw, 0]}>
        <Part geo="cyl" mat={mats.dark} p={[0, 0.1, 0]} s={[1.1, 0.2, 1.1]} />
        <Part mat={mats.yellow} p={[-0.6, 0.75, 0]} s={[3.0, 1.1, 2.3]} />
        <Cab p={[0.55, 1.0, -1.35]} s={[1.4, 1.4, 0.8]} outer={-1} mats={mats} />
        <Part mat={mats.dark} p={[-2.25, 0.75, 0]} s={[0.8, 1.2, 2.3]} />
        <Tube a={[1.0, 0.6, 0]} b={ramB} r={0.13} mat={mats.steel} />
        <group position={[0, CRANE_PIVOT[1] - 1.7, 0]} rotation={[0, 0, luff]}>
          {sections.map((sec, i) => (
            <Part key={i} mat={mats.yellow} p={[sec.x0 + ls / 2, 0, 0]} s={[ls, sec.s[0], sec.s[1]]} />
          ))}
          <Part mat={mats.dark} p={[length, 0, 0]} s={[0.55, 0.55, 0.45]} />
        </group>
      </group>
    </group>
  );
}

function useDrumGeometry() {
  const geo = useMemo(() => {
    const pts = [
      [0.32, -2.4],
      [0.95, -1.7],
      [1.18, -0.6],
      [1.15, 0.5],
      [0.85, 1.6],
      [0.36, 2.3],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    return new THREE.LatheGeometry(pts, 14);
  }, []);
  useEffect(() => () => geo.dispose(), [geo]);
  return geo;
}

function MixerTruck({ drum, mats }: { drum: number; mats: Mats }) {
  const geo = useDrumGeometry();
  return (
    <group>
      <Part mat={mats.dark} p={[0, 0.95, 0]} s={[7.6, 0.35, 1.1]} />
      {[3.0, -1.2, -2.6].map((x) => (
        <group key={x}>
          <Wheel p={[x, 0.55, 1.0]} r={0.55} w={0.45} mats={mats} />
          <Wheel p={[x, 0.55, -1.0]} r={0.55} w={0.45} mats={mats} />
        </group>
      ))}
      <Cab p={[3.1, 1.95, 0]} s={[1.5, 1.6, 2.35]} outer={1} mats={mats} />
      <Beacon p={[3.1, 2.83, 0.6]} />
      <Part mat={mats.dark} p={[0.95, 1.85, 0]} s={[0.3, 1.0, 1.6]} />
      <Part mat={mats.dark} p={[-2.75, 1.95, 0]} s={[0.3, 1.2, 1.4]} />
      <group position={[-0.9, 2.5, 0]} rotation={[0, 0, Math.PI / 2 - 0.2]}>
        <Spin axis="y" base={drum} rate={0.45}>
          <mesh geometry={geo} material={mats.drum} castShadow>
            <PartEdges />
          </mesh>
          <Part mat={mats.yellow} p={[1.2, -0.1, 0]} s={[0.08, 2.6, 0.22]} cast={false} />
          <Part mat={mats.yellow} p={[-1.2, -0.1, 0]} s={[0.08, 2.6, 0.22]} cast={false} />
        </Spin>
      </group>
      <Part mat={mats.dark} p={[-3.25, 3.2, 0]} s={[0.6, 0.5, 0.8]} />
      <group position={[-3.7, 2.4, 0]} rotation={[0, 0, -0.5]}>
        <Part mat={mats.steel} s={[1.2, 0.1, 0.45]} />
      </group>
    </group>
  );
}

function PumpTruck({ yaw, angles, mats }: { yaw: number; angles: [number, number, number]; mats: Mats }) {
  const [l1, l2, l3] = PUMP_LENS;
  const [a1, a2, a3] = angles;
  const legs: [V3, V3][] = [
    [
      [1.6, 1.0, 1.0],
      [3.0, 0.35, 3.4],
    ],
    [
      [1.6, 1.0, -1.0],
      [3.0, 0.35, -3.4],
    ],
    [
      [-3.4, 1.0, 1.0],
      [-4.4, 0.35, 3.2],
    ],
    [
      [-3.4, 1.0, -1.0],
      [-4.4, 0.35, -3.2],
    ],
  ];
  return (
    <group>
      <Part mat={mats.dark} p={[0, 1.0, 0]} s={[9.6, 0.4, 1.2]} />
      <Part mat={mats.yellow} p={[-0.9, 1.65, 0]} s={[6.6, 0.9, 2.3]} />
      <Cab p={[4.0, 2.0, 0]} s={[1.6, 1.7, 2.4]} outer={1} mats={mats} />
      <Beacon p={[4.0, 2.93, 0.6]} />
      {[3.9, 0.6, -2.4, -3.6].map((x) => (
        <group key={x}>
          <Wheel p={[x, 0.55, 1.05]} r={0.55} w={0.45} mats={mats} />
          <Wheel p={[x, 0.55, -1.05]} r={0.55} w={0.45} mats={mats} />
        </group>
      ))}
      {legs.map(([a, b], i) => (
        <group key={i}>
          <Tube a={a} b={b} r={0.14} mat={mats.yellow} />
          <Part geo="cyl8" mat={mats.steel} p={[b[0], b[1] / 2, b[2]]} s={[0.09, b[1], 0.09]} />
          <Part mat={mats.dark} p={[b[0], 0.04, b[2]]} s={[0.6, 0.08, 0.6]} receive />
        </group>
      ))}
      <Part mat={mats.dark} p={[-4.6, 1.35, 0]} s={[0.8, 0.7, 1.4]} />
      <Part geo="cyl" mat={mats.dark} p={[PUMP_PIVOT[0], 2.4, 0]} s={[0.6, 0.6, 0.6]} />
      <group position={PUMP_PIVOT} rotation={[0, yaw, 0]}>
        <group rotation={[0, 0, a1]}>
          <Part mat={mats.yellow} p={[l1 / 2, 0, 0]} s={[l1, 0.42, 0.38]} />
          <group position={[l1, 0, 0]} rotation={[0, 0, a2 - a1]}>
            <Part geo="cyl" mat={mats.dark} s={[0.24, 0.5, 0.24]} r={[Math.PI / 2, 0, 0]} />
            <Part mat={mats.yellow} p={[l2 / 2, 0, 0]} s={[l2, 0.36, 0.32]} />
            <group position={[l2, 0, 0]} rotation={[0, 0, a3 - a2]}>
              <Part geo="cyl" mat={mats.dark} s={[0.2, 0.44, 0.2]} r={[Math.PI / 2, 0, 0]} />
              <Part mat={mats.yellow} p={[l3 / 2, 0, 0]} s={[l3, 0.3, 0.26]} />
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Machine view: pose from the model at t
// ─────────────────────────────────────────────────────────────────────────────

export interface MachineViewProps {
  kind: MachineKind;
  placement: MachinePlacement;
  model: BimModel;
  t: number;
  highlight: Highlight;
}

/**
 * Heading of the machine body. Stations face the cap; wheeled vehicles are longer than their station clearance, so
 * they park along the pit edge instead: the crane and the dump truck side-on, the mixer with its chute towards the
 * pump's hopper and the pump with its hopper towards the mixer.
 */
function bodyHeading(kind: MachineKind, placement: MachinePlacement, model: BimModel): number {
  const { position, heading } = placement;
  const st = model.site.stations;
  switch (kind) {
    case 'crane':
    case 'dumpTruck':
      return heading + Math.PI / 2;
    case 'mixerTruck':
      return st.pumpTruck ? headingTo(st.pumpTruck.position, position) : heading + Math.PI / 2;
    case 'pumpTruck':
      return st.mixerTruck ? headingTo(st.mixerTruck.position, position) : heading + Math.PI / 2;
    default:
      return heading;
  }
}

/** One working machine at its placement, posed from the activity progress at t; outlined in the accent when highlighted. */
export function MachineView(props: MachineViewProps) {
  return (
    <PartHighlight.Provider value={props.highlight}>
      <MachineBody {...props} />
    </PartHighlight.Provider>
  );
}

function MachineBody({ kind, placement, model, t }: MachineViewProps) {
  const { dark } = useLook();
  const mats = useMaterials(dark ? MACHINE.dark : MACHINE.light) as Mats;
  const { position, progress, activity } = placement;
  const site = model.site;
  const heading = bodyHeading(kind, placement, model);
  const root = (body: ReactNode) => (
    <group position={position} rotation={[0, heading, 0]}>
      {body}
    </group>
  );

  switch (kind) {
    case 'excavator': {
      const truck = site.stations.dumpTruck;
      const dumpSwing = truck ? wrapAngle(headingTo(position, truck.position) - heading) : Math.PI / 2;
      return root(<Excavator phase={progress * DIG_CYCLES} dumpSwing={dumpSwing} mats={mats} />);
    }
    case 'dumpTruck':
      return root(<DumpTruck load={frac(progress * 2)} mats={mats} />);
    case 'pileRig':
    case 'drillRig': {
      const piles = pilingPiles(model);
      const cur = piles.find((p) => {
        const s = elementState(model, p, t);
        return s.built > 0 && s.built < 1;
      });
      let pileTop: number | null = null;
      let jack = 1;
      let u = 0;
      if (cur) {
        const top = pileTopY(model, cur);
        const off = pileMotion(model, t).get(cur.pileId ?? cur.id);
        if (top !== null) pileTop = top + (off ? off[1] : 0) - site.groundY;
        u = pressProgress(elementState(model, cur, t).built);
        jack = pressCycle(u).jack;
      }
      if (kind === 'pileRig') {
        const waiting = piles.filter((p) => elementState(model, p, t).built <= 0).length;
        const fb = piles.length ? elementBounds(piles[0], site) : null;
        const len = fb ? fb.max[1] - fb.min[1] + Math.max(0, site.cutOffMm) * MM : 0;
        const size = fb ? Math.min(fb.max[0] - fb.min[0], fb.max[2] - fb.min[2]) : 0;
        const station = site.stations.pileRig;
        // Lying parallel to the pit edge, behind the rig's parking spot so it stays clear of the rig over the piles.
        const back = station ? rotY([-(2 * (size + 0.12) + 0.9), 0, 0], station.heading) : null;
        return (
          <group>
            {root(<PileRig jack={jack} pileTop={pileTop} mats={mats} />)}
            {station && back && (
              <group position={[station.position[0] + back[0], station.position[1], station.position[2] + back[2]]} rotation={[0, station.heading + Math.PI / 2, 0]}>
                <PileStack count={waiting} length={len} size={size} mats={mats} />
              </group>
            )}
          </group>
        );
      }
      const kellyBottom = pileTop ?? 1.2;
      return root(<DrillRig kellyBottom={kellyBottom} spin={u * 6 * Math.PI * 2} mats={mats} />);
    }
    case 'crane': {
      const pivot = localToWorld(position, heading, CRANE_PIVOT);
      if (activity.id === 'piling') {
        // Serves the rig: boom over the rig, hook hanging above its tower.
        const rig = machinePlacement(model, 'pileRig', t) ?? machinePlacement(model, 'drillRig', t);
        const at: V3 = rig ? rig.position : site.structureBounds.center;
        const aim = craneAim(pivot, at);
        const hook: V3 = [aim.tip[0], Math.max(at[1] + 8.5, aim.tip[1] - 4), aim.tip[2]];
        return (
          <group>
            {root(<Crane yaw={wrapAngle(aim.yaw - heading)} luff={aim.luff} length={aim.length} mats={mats} />)}
            <Tube a={aim.tip} b={[hook[0], hook[1] + 0.3, hook[2]]} r={0.025} mat={mats.sling} cast={false} />
            <Part mat={mats.hook} p={[hook[0], hook[1] + 0.1, hook[2]]} s={[0.35, 0.45, 0.3]} />
          </group>
        );
      }
      const work = workTarget(model, activity, t);
      const b = work ? elementBounds(work.el, site) : null;
      const capB = model.byId['cap'] ? elementBounds(model.byId['cap'], site) : null;
      const focus = b ?? capB ?? site.structureBounds;
      const lifting = !!work && work.cursor.phase === 'work' && work.progress > 0 && work.progress < 1;
      const lift = !work ? 0 : work.el.geometry.kind === 'bars' ? dropOffset(work.progress) : (1 - work.progress) * 1.0;
      const target: V3 = [focus.center[0], focus.max[1], focus.center[2]];
      const aim = craneAim(pivot, target);
      const hook: V3 = lifting ? [focus.center[0], focus.max[1] + lift + 1.1, focus.center[2]] : [aim.tip[0], aim.tip[1] - 2.5, aim.tip[2]];
      const slings: V3[] = [];
      if (lifting) {
        const alongX = focus.max[0] - focus.min[0] >= focus.max[2] - focus.min[2];
        const y = focus.max[1] + lift;
        if (alongX) slings.push([focus.min[0] + (focus.max[0] - focus.min[0]) * 0.2, y, focus.center[2]], [focus.max[0] - (focus.max[0] - focus.min[0]) * 0.2, y, focus.center[2]]);
        else slings.push([focus.center[0], y, focus.min[2] + (focus.max[2] - focus.min[2]) * 0.2], [focus.center[0], y, focus.max[2] - (focus.max[2] - focus.min[2]) * 0.2]);
      }
      return (
        <group>
          {root(<Crane yaw={wrapAngle(aim.yaw - heading)} luff={aim.luff} length={aim.length} mats={mats} />)}
          <Tube a={aim.tip} b={[hook[0], hook[1] + 0.3, hook[2]]} r={0.025} mat={mats.sling} cast={false} />
          <Part mat={mats.hook} p={[hook[0], hook[1] + 0.1, hook[2]]} s={[0.35, 0.45, 0.3]} />
          <Part geo="cone" mat={mats.steel} p={[hook[0], hook[1] - 0.25, hook[2]]} s={[0.08, 0.25, 0.08]} r={[Math.PI, 0, 0]} />
          {slings.map((p, i) => (
            <Tube key={i} a={[hook[0], hook[1] - 0.3, hook[2]]} b={p} r={0.012} mat={mats.sling} cast={false} />
          ))}
        </group>
      );
    }
    case 'mixerTruck':
      return root(<MixerTruck drum={progress * 8 * Math.PI * 2} mats={mats} />);
    case 'pumpTruck': {
      const pivot = localToWorld(position, heading, PUMP_PIVOT);
      const cap = model.byId['cap'];
      const capB = cap ? elementBounds(cap, site) : null;
      const b = capB ?? site.structureBounds;
      const capState = cap ? elementState(model, cap, t) : null;
      const sweep = Math.sin(progress * Math.PI * 4) * (b.max[0] - b.min[0]) * 0.3;
      const target: V3 = [b.center[0] + sweep, b.max[1] + 3.2, b.center[2]];
      const pose = pumpBoomPose(pivot, target, PUMP_LENS);
      const fill = b.min[1] + (b.max[1] - b.min[1]) * (capState?.built ?? 0) + 0.2;
      const hoseEnd: V3 = [pose.tip[0], Math.max(fill, pose.tip[1] - 4.5), pose.tip[2]];
      return (
        <group>
          {root(<PumpTruck yaw={wrapAngle(pose.yaw - heading)} angles={pose.angles} mats={mats} />)}
          <Tube a={pose.tip} b={hoseEnd} r={0.09} mat={mats.hose} />
        </group>
      );
    }
    default:
      return null;
  }
}
