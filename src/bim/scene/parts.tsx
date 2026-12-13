/**
 * Building blocks of the 4D scene: the material of an element in the current style, unit-geometry parts of the
 * procedural models, tubes between two points, the 3D labels (hover / selection tags and the story labels of the load
 * path, in the app's .ui-label3d language), and the idle-motion wrappers (spin, beacon) that move only while the
 * timeline plays.
 *
 * Hover and selection never tint a fill (an accent glow turned warm materials violet): a hovered element gets a 1 px
 * accent outline, a selected one a 2 px outline plus its tag, and the hidden part of a selected outline shows faintly
 * through whatever covers it.
 */
import { Edges } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useContext, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { DomLabel, type LabelPart } from '../../components/viewer3d/DomLabel';
import type { V3 } from '../types';
import { PartHighlight, highlightOutline, siteColors, surfaceMode, unitGeometries, useLook, type Role } from './look';
import { BEACON_REST, beaconGlow, stepIdlePhase, tagParts, tubeBetween, type TagDot } from './sceneMath';

export type Highlight = 0 | 1 | 2;

/** Opacity of the thin drawing-style outline of shaded concrete and formwork (the plan view reads like a drawing). */
export const SHADED_EDGE_OPACITY = 0.35;
/** Opacity of the hidden part of a selected element's outline, drawn through the concrete or soil around it. */
const HIDDEN_EDGE_OPACITY = 0.45;

interface SurfaceProps {
  role: Role;
  color: string;
  highlight?: Highlight;
  /** Extra opacity factor 0 … 1 (fade in / out, ghosted bars, a planned STM element). */
  fade?: number;
  side?: THREE.Side;
  roughness?: number;
  metalness?: number;
  flat?: boolean;
  /** Draw the style outline (X-ray, wire, the drawing outline of shaded concrete and formwork). Default true. */
  edges?: boolean;
  /** Draw the accent outline when hovered or selected. Default true. */
  hlEdges?: boolean;
  emissive?: string;
  emissiveIntensity?: number;
}

/**
 * Material of an element mesh (attach as a child of the mesh): translucent in X-ray (and for ghosted concrete),
 * invisible with edges in wire style (the mesh stays pickable). Shaded concrete and formwork get a thin outline in the
 * drawing edge colour; hover / selection add an accent outline (1 / 2 px), and a selected element's outline also shows
 * faintly through whatever hides it (a pile under the lean concrete, a layer inside the cap).
 */
export function Surface({ role, color, highlight = 0, fade = 1, side, roughness = 0.82, metalness = 0.02, flat = false, edges = true, hlEdges = true, emissive, emissiveIntensity }: SurfaceProps) {
  const look = useLook();
  const mode = surfaceMode(role, look);
  const opacity = mode.opacity * Math.max(0, Math.min(1, fade));
  const transparent = mode.translucent || opacity < 0.999;
  const accent = look.palette.accent;
  const outline = hlEdges ? highlightOutline(highlight) : null;
  const shadedOutline = look.style === 'shaded' && (role === 'concrete' || role === 'formwork') && !mode.translucent;
  const styleEdges = edges && (mode.edgesOnly || mode.translucent || shadedOutline);
  const faint = !outline && (mode.translucent || shadedOutline);
  const edgeOpacity = mode.translucent ? 0.55 * Math.max(0.2, fade) : SHADED_EDGE_OPACITY;
  return (
    <>
      <meshStandardMaterial
        key={`${transparent ? 't' : 'o'}${mode.edgesOnly ? 'w' : 's'}`}
        color={color}
        roughness={roughness}
        metalness={metalness}
        flatShading={flat}
        transparent={transparent}
        opacity={opacity}
        depthWrite={!transparent}
        visible={!mode.edgesOnly}
        side={side ?? THREE.FrontSide}
        emissive={emissive ?? '#000000'}
        emissiveIntensity={emissiveIntensity ?? 0}
        clippingPlanes={look.clip}
        clipShadows
      />
      {(styleEdges || outline) && (
        <Edges
          threshold={20}
          color={outline ? accent : look.palette.edge}
          lineWidth={outline ? outline.width : 1}
          transparent={faint}
          opacity={faint ? edgeOpacity : 1}
          clippingPlanes={look.clip ?? []}
        />
      )}
      {outline && highlight === 2 && !mode.edgesOnly && (
        // Hidden part of the selection outline: no depth test, drawn after the scene (transparent, high render order).
        <Edges threshold={20} color={accent} lineWidth={1.5} transparent opacity={HIDDEN_EDGE_OPACITY} depthTest={false} depthWrite={false} renderOrder={20} clippingPlanes={look.clip ?? []} />
      )}
    </>
  );
}

/** Edges of a procedural part: the drawing edges in wire style, the accent outline when its owner is highlighted. */
export function PartEdges() {
  const look = useLook();
  const hl = useContext(PartHighlight);
  const outline = highlightOutline(hl);
  if (!outline && look.style !== 'wire') return null;
  return <Edges threshold={20} color={outline ? look.palette.accent : look.palette.edge} lineWidth={outline ? outline.width : 1} clippingPlanes={look.clip ?? []} />;
}

export type UnitGeo = 'box' | 'cyl' | 'cyl8' | 'sphere' | 'cone' | 'ico' | 'ico1' | 'pine' | 'plane';

interface PartProps {
  geo?: UnitGeo;
  mat: THREE.Material;
  p?: V3;
  s?: V3;
  r?: V3;
  q?: [number, number, number, number];
  cast?: boolean;
  receive?: boolean;
}

/** One unit primitive scaled into a part of a procedural model; edges in wire style or when its owner is highlighted. */
export function Part({ geo = 'box', mat, p, s, r, q, cast = true, receive = false }: PartProps) {
  return (
    <mesh geometry={unitGeometries()[geo]} material={mat} position={p} scale={s} rotation={r} quaternion={q} castShadow={cast} receiveShadow={receive}>
      <PartEdges />
    </mesh>
  );
}

/** Cylinder (8 sides) of radius r from a to b, in the parent frame. */
export function Tube({ a, b, r, mat, cast = true }: { a: V3; b: V3; r: number; mat: THREE.Material; cast?: boolean }) {
  const t = tubeBetween(a, b);
  if (!(t.length > 1e-6)) return null;
  return <Part geo="cyl8" mat={mat} p={t.mid} q={t.quat} s={[r, t.length, r]} cast={cast} />;
}

/**
 * A 3D label of an element (DomLabel next to the canvas, styled by .ui-label3d and scene.css): the mark in bold on
 * the first line with its status dot, the values on the second, symbol markup ('T_{X}', 'A_req') as real subscripts.
 * `story` marks a label of the load-path story: 'now' fades in, 'past' (an earlier beat) steps its text down to
 * --ink-2 on an opaque box; `sid` (its element id) lets the story layout place it clear of the others, of the page's
 * cards and of the canvas edges (CSS --dx / --dy, with a leader when moved away).
 */
export function Tag({ position, text, selected, dot = null, story, sid }: { position: V3; text: string; selected: boolean; dot?: TagDot | null; story?: 'now' | 'past'; sid?: string }) {
  const { head, body } = tagParts(text);
  const parts: LabelPart[] = [];
  if (dot) parts.push({ text: '', className: 'dot' });
  if (head) parts.push({ text: head, tag: 'b' });
  if (head && body.length) parts.push({ text: '', className: 'bim-tag-br' });
  for (const r of body) parts.push(r.sub ? { text: r.text, className: 'bim-tag-sub' } : { text: r.text });
  const data: Record<string, string> = {};
  if (dot) data.dot = dot;
  if (dot === 'warn' || dot === 'fail') data.st = dot;
  if (selected) data.selected = '';
  if (story) data.story = story;
  // the story layout (BimViewport) finds the label box by its element id to place it
  if (sid) data.sid = sid;
  return (
    <DomLabel
      position={position}
      zIndexRange={[30, 0]}
      wrapperClass="bim-tag-wrap"
      className={story ? 'ui-label3d bim-tag bim-story' : 'ui-label3d bim-tag'}
      parts={parts}
      data={data}
    />
  );
}

/**
 * Spins its children about a local axis: `base` (rad, a pure function of t) plus idle turns from the clock while the
 * timeline plays (rate in turns per second); the idle turns settle on a whole turn when playback stops.
 */
export function Spin({ axis, base = 0, rate, children }: { axis: 'x' | 'y' | 'z'; base?: number; rate: number; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const phase = useRef(0);
  const { playing, reduced } = useLook();
  useFrame((_, dt) => {
    phase.current = stepIdlePhase(phase.current, dt, playing && !reduced, rate);
    if (ref.current) ref.current.rotation[axis] = base + phase.current * Math.PI * 2;
  });
  return (
    <group ref={ref} rotation={axis === 'x' ? [base, 0, 0] : axis === 'y' ? [0, base, 0] : [0, 0, base]}>
      {children}
    </group>
  );
}

/** Beacon on a machine roof: a steady soft glow, a slow pulse only while the timeline plays (never under reduced motion). */
export function Beacon({ p }: { p: V3 }) {
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  const clock = useRef(0);
  const look = useLook();
  const color = siteColors(look.dark).beacon;
  useFrame((_, dt) => {
    const m = mat.current;
    if (!m) return;
    if (look.playing && !look.reduced) {
      clock.current += Math.min(dt, 0.1);
      m.emissiveIntensity = beaconGlow(clock.current);
    } else {
      clock.current = 0;
      m.emissiveIntensity = BEACON_REST;
    }
  });
  return (
    <mesh geometry={unitGeometries().cyl} position={p} scale={[0.1, 0.16, 0.1]}>
      <meshStandardMaterial ref={mat} color={color} emissive={color} emissiveIntensity={BEACON_REST} clippingPlanes={look.clip} visible={look.style !== 'wire'} />
    </mesh>
  );
}
