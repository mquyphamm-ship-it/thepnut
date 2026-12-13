/**
 * Shared look of the 4D viewport: the render style, theme palette, clipping planes and "ghost" state every mesh of
 * the scene reads from one context, the material roles (what turns translucent in X-ray / edges-only in wire), the
 * colours of the site and the machines (a calm "studio model": greys and paper tones, so the only saturated colours in
 * the scene are the engineering tokens of the drawings and the one accent of the selection), the sky, and the unit
 * geometries the procedural models are scaled from.
 */
import { createContext, useContext, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { LIGHT_PALETTE, type Palette3D } from '../../components/viewer3d/palette';
import type { BimCategory, BimElement, BimStyle } from '../types';
import { strutColor3, strutStatus } from './sceneMath';

export interface Look {
  style: BimStyle;
  dark: boolean;
  palette: Palette3D;
  /** Section box planes (shared, mutated in place) or null when the section box is off. */
  clip: THREE.Plane[] | null;
  /** Concrete ghosted: the load simulation runs (load > 0), or a selected element sits inside the concrete. */
  ghost: boolean;
  /** The 4D timeline plays: idle motion from the clock is allowed. */
  playing: boolean;
  /** prefers-reduced-motion: no idle motion. */
  reduced: boolean;
}

export const DEFAULT_LOOK: Look = { style: 'shaded', dark: false, palette: LIGHT_PALETTE, clip: null, ghost: false, playing: false, reduced: false };

export const LookContext = createContext<Look>(DEFAULT_LOOK);

export function useLook(): Look {
  return useContext(LookContext);
}

/**
 * Material roles: concrete / soil / ground / formwork turn translucent in X-ray (concrete also while the load runs);
 * steel and the strut-and-tie model always stay solid so the cage and the load path read in every style.
 */
export type Role = 'concrete' | 'soil' | 'ground' | 'formwork' | 'steel' | 'stm' | 'machine' | 'decor';

export const CATEGORY_ROLE: Record<BimCategory, Role> = {
  site: 'ground',
  excavation: 'soil',
  pile: 'concrete',
  pileHead: 'concrete',
  lean: 'concrete',
  bottomX: 'steel',
  bottomY: 'steel',
  burstX: 'steel',
  burstY: 'steel',
  formwork: 'formwork',
  cap: 'concrete',
  column: 'concrete',
  strut: 'stm',
  tie: 'stm',
  node: 'stm',
  force: 'stm',
  machine: 'machine',
};

/** Opacity of each translucent layer in X-ray: the concrete stays readable, the soil and the ground recede. */
export const XRAY_OPACITY: Readonly<Partial<Record<Role, number>>> = { concrete: 0.2, soil: 0.16, ground: 0.12, formwork: 0.32 };
/** Translucent objects draw back to front by layer: ground, soil, formwork, concrete. */
const XRAY_ORDER: Partial<Record<Role, number>> = { ground: 1, soil: 2, formwork: 3, concrete: 4 };
/**
 * Group render order of the strut-and-tie overlay (axes, casings, nodes, force arrows): after every translucent layer,
 * so the load path is drawn over the ghosted cap and the cage.
 */
export const OVERLAY_ORDER = 20;

export interface SurfaceMode {
  /** Drawn translucent (depthWrite off). */
  translucent: boolean;
  /** Only the edges are drawn (wire style); the mesh stays pickable. */
  edgesOnly: boolean;
  opacity: number;
  renderOrder: number;
}

export function surfaceMode(role: Role, look: Pick<Look, 'style' | 'ghost'>): SurfaceMode {
  const solid = role === 'steel' || role === 'stm';
  if (look.style === 'wire' && !solid) return { translucent: false, edgesOnly: true, opacity: 1, renderOrder: 0 };
  const xray = (look.style === 'xray' && XRAY_OPACITY[role] !== undefined) || (look.ghost && role === 'concrete');
  if (xray) return { translucent: true, edgesOnly: false, opacity: XRAY_OPACITY[role] ?? 0.25, renderOrder: XRAY_ORDER[role] ?? 1 };
  return { translucent: false, edgesOnly: false, opacity: 1, renderOrder: 0 };
}

/** What is behind a surface shows through it (used by picking). */
export const seeThrough = (role: Role, look: Pick<Look, 'style' | 'ghost'>): boolean => {
  const m = surfaceMode(role, look);
  return m.translucent || m.edgesOnly;
};

/** Opacity of the bar rows and layers while the concrete is ghosted: the cage stays in the story behind the load path. */
export const GHOST_STEEL_OPACITY = 0.55;

// ─────────────────────────────────────────────────────────────────────────────
// Colours
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Site and machine colours of one theme. Decor and machines carry no hue of their own (warm and cool greys, paper and
 * earth tones of low chroma): the engineering tokens (bars, struts, ties) and the accent stay the only saturated colours.
 * Concrete keeps the same greys in both themes, so the cap reads the same.
 */
export interface SiteColors {
  concrete: string;
  pile: string;
  lean: string;
  /** A shade darker than the cap, so the column stub reads against the cap top in the plan view. */
  column: string;
  formwork: string;
  formworkRib: string;
  soil: string;
  pitWall: string;
  pitFloor: string;
  grass: string;
  pad: string;
  gravel: string;
  road: string;
  roadLine: string;
  trunk: string;
  /** One sage family; each tree takes one shade. */
  canopy: readonly string[];
  fencePanel: string;
  fencePost: string;
  fenceBand: string;
  office: string;
  officeTrim: string;
  door: string;
  glass: string;
  /** Air-conditioning unit of the site office. */
  unit: string;
  /** Machine body (was the yellow of construction machines; a warm grey of the studio model now). */
  yellow: string;
  dark: string;
  track: string;
  steel: string;
  counterweight: string;
  /** Alternate counterweight blocks of the pile press. */
  block2: string;
  tire: string;
  soilLoad: string;
  drum: string;
  drumBand: string;
  hose: string;
  beacon: string;
  sling: string;
  hook: string;
  /** Model people: vest, helmet, head, trousers (neutral figures, as in an architectural model). */
  worker: string;
  helmet: string;
  skin: string;
  trousers: string;
  cone: string;
  timber: string;
  /** Light trim of the machines. */
  white: string;
  /** Soil section behind the piles in the elevations (SoilBackdrop, unlit). */
  backdrop: string;
}

export const SITE: Readonly<{ light: SiteColors; dark: SiteColors }> = {
  light: {
    concrete: '#c9ced5',
    pile: '#b9bfc7',
    lean: '#a9afb7',
    column: '#b4bbc4',
    formwork: '#d2b894',
    formworkRib: '#a68d6c',
    soil: '#bcae9b',
    pitWall: '#b3a38f',
    pitFloor: '#c4b7a5',
    grass: '#dfe5db',
    pad: '#e9e5dc',
    gravel: '#d6d1c6',
    road: '#9aa3ad',
    roadLine: '#f7f8f9',
    trunk: '#b3a38f',
    canopy: ['#b4c4ad', '#bfcdb8', '#a9baa2', '#c6d3bf'],
    fencePanel: '#f1f3f6',
    fencePost: '#98a2ad',
    fenceBand: '#b4bdc7',
    office: '#f5f7f9',
    officeTrim: '#9aa5b1',
    door: '#6f7a87',
    glass: '#c9d5e0',
    unit: '#d5dae0',
    yellow: '#dcd7cc',
    dark: '#5b6573',
    track: '#434c58',
    steel: '#8d959e',
    counterweight: '#c3c7cc',
    block2: '#b5bac0',
    tire: '#3d4550',
    soilLoad: '#b5a690',
    drum: '#eef1f4',
    drumBand: '#dcd7cc',
    hose: '#3d4550',
    beacon: '#d9a066',
    sling: '#4b5461',
    hook: '#7f8a97',
    worker: '#8d99a7',
    helmet: '#f3f5f7',
    skin: '#c9ced5',
    trousers: '#6c7787',
    cone: '#d99a6c',
    timber: '#b8a183',
    white: '#f4f6f8',
    backdrop: '#ddd6cb',
  },
  dark: {
    concrete: '#c9ced5',
    pile: '#b9bfc7',
    lean: '#a9afb7',
    column: '#b4bbc4',
    formwork: '#857259',
    formworkRib: '#5f5242',
    soil: '#5f574d',
    // Lifted from the earth tones so the pit walls read against the dark ground.
    pitWall: '#6e665c',
    pitFloor: '#7a7166',
    grass: '#27313b',
    pad: '#3a4450',
    gravel: '#434e5a',
    road: '#1c242d',
    roadLine: '#8995a2',
    trunk: '#5a5249',
    canopy: ['#3d5048', '#44574f', '#374a42', '#4a5e55'],
    fencePanel: '#414c58',
    fencePost: '#5f6b78',
    fenceBand: '#4c5866',
    office: '#55616e',
    officeTrim: '#6a7684',
    door: '#2a333d',
    glass: '#6a7d90',
    unit: '#64707c',
    yellow: '#76818e',
    dark: '#3b4450',
    track: '#232b34',
    steel: '#8d959e',
    counterweight: '#76818d',
    block2: '#66717d',
    tire: '#1e252d',
    soilLoad: '#625a4f',
    drum: '#8c96a1',
    drumBand: '#76818e',
    hose: '#1e252d',
    beacon: '#c08a4e',
    sling: '#313a44',
    hook: '#8a95a1',
    worker: '#7a8694',
    helmet: '#d2d9e1',
    skin: '#a3acb6',
    trousers: '#39434e',
    cone: '#a06a48',
    timber: '#75664f',
    white: '#7c8793',
    backdrop: '#222a33',
  },
};

/** Site and machine colours of the light or dark theme. */
export const siteColors = (dark: boolean): SiteColors => (dark ? SITE.dark : SITE.light);

/** Background (and fog) of the viewport: the page ground in light theme (--bg), a dark slate in dark theme. */
export const SKY = { light: '#e7ebf0', dark: '#121a23' } as const;

/**
 * Lights of each theme (hemisphere sky / ground / intensity, key and fill colour / intensity) under NeutralToneMapping:
 * a soft studio light that keeps the paper-white concrete and the token colours true.
 */
export const LIGHTS = {
  light: { hemi: ['#f4f7fb', '#c9ced6', 1.75] as const, key: ['#fff8ee', 2.1] as const, fill: ['#dfe8f5', 0.5] as const, shadow: 0.55 },
  dark: { hemi: ['#b8c2ce', '#232b35', 1.6] as const, key: ['#eef3fa', 1.9] as const, fill: ['#b9c8dc', 0.45] as const, shadow: 0.7 },
} as const;

// ─────────────────────────────────────────────────────────────────────────────
// Geometry and materials
// ─────────────────────────────────────────────────────────────────────────────

type UnitSet = {
  box: THREE.BoxGeometry;
  cyl: THREE.CylinderGeometry;
  cyl8: THREE.CylinderGeometry;
  sphere: THREE.SphereGeometry;
  cone: THREE.ConeGeometry;
  ico: THREE.IcosahedronGeometry;
  ico1: THREE.IcosahedronGeometry;
  pine: THREE.ConeGeometry;
  plane: THREE.PlaneGeometry;
};

/** Unit primitives, shared by every procedural model and scaled per mesh (never disposed: they live with the app). */
let unit: UnitSet | null = null;

/**
 * box 1×1×1 · cyl radius 1, height 1 (24 sides) · cyl8 (8 sides, bars and tubes) · sphere radius 1 ·
 * cone radius 1, height 1 · ico radius 1 (low-poly) · ico1 radius 1 (rounder tree crown) ·
 * pine cone radius 1, height 1 (7 sides) · plane 1×1 in XY.
 */
export function unitGeometries(): UnitSet {
  if (!unit) {
    unit = {
      box: new THREE.BoxGeometry(1, 1, 1),
      cyl: new THREE.CylinderGeometry(1, 1, 1, 24),
      cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
      sphere: new THREE.SphereGeometry(1, 16, 12),
      cone: new THREE.ConeGeometry(1, 1, 16),
      ico: new THREE.IcosahedronGeometry(1, 0),
      ico1: new THREE.IcosahedronGeometry(1, 1),
      pine: new THREE.ConeGeometry(1, 1, 7),
      plane: new THREE.PlaneGeometry(1, 1),
    };
  }
  return unit;
}

/** Standard material for the procedural models (machines, decor) in the current style. */
export function makeMaterial(
  color: string,
  role: Role,
  look: Pick<Look, 'style' | 'ghost' | 'clip'>,
  opts: { emissive?: string; emissiveIntensity?: number; roughness?: number; metalness?: number; flat?: boolean; opacity?: number; instanced?: boolean; edge?: string } = {},
): THREE.MeshStandardMaterial {
  const mode = surfaceMode(role, look);
  const opacity = mode.opacity * (opts.opacity ?? 1);
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.75,
    metalness: opts.metalness ?? 0.05,
    flatShading: opts.flat ?? false,
    transparent: mode.translucent || opacity < 1,
    opacity,
    depthWrite: !(mode.translucent || opacity < 1),
    emissive: opts.emissive ?? '#000000',
    emissiveIntensity: opts.emissiveIntensity ?? 0,
  });
  m.visible = !mode.edgesOnly;
  if (mode.edgesOnly && opts.instanced) {
    // Instanced meshes cannot carry per-instance edges: draw their triangles as a faint wireframe instead.
    m.visible = true;
    m.wireframe = true;
    m.color.set(opts.edge ?? '#33445a');
    m.transparent = true;
    m.opacity = 0.35;
    m.depthWrite = false;
  }
  m.clippingPlanes = look.clip;
  m.clipShadows = true;
  return m;
}

/**
 * Accent outline of a hovered (1, 1 px) or selected (2, 2 px) element; null when neither. Hover and selection never
 * tint the fill: an accent glow added to a warm surface (earth, plywood, red ties) turned it violet (spec §14: no purple).
 */
export function highlightOutline(level: 0 | 1 | 2): { width: number } | null {
  return level === 2 ? { width: 2 } : level === 1 ? { width: 1 } : null;
}

/**
 * Hover (1) / selection (2) of the procedural model being drawn (a machine): every part inside it draws an accent
 * outline (parts.tsx PartEdges). Decor never sets it.
 */
export const PartHighlight = createContext<0 | 1 | 2>(0);

export interface MatSpec {
  color: string;
  role?: Role;
  roughness?: number;
  metalness?: number;
  flat?: boolean;
  opacity?: number;
  emissive?: string;
  emissiveIntensity?: number;
  /** Used by an InstancedMesh: wireframe instead of edges in wire style. */
  instanced?: boolean;
}

/**
 * A set of materials (one per key of a module-constant spec) in the current look. Disposed when the look changes or
 * on unmount. Hover and selection add accent outlines on the parts (parts.tsx PartHighlight), never a tint.
 */
export function useMaterials<K extends string>(spec: Readonly<Record<K, MatSpec>>): Record<K, THREE.MeshStandardMaterial> {
  const { style, ghost, clip, palette } = useLook();
  const mats = useMemo(() => {
    const out = {} as Record<K, THREE.MeshStandardMaterial>;
    for (const k of Object.keys(spec) as K[]) {
      const s = spec[k];
      out[k] = makeMaterial(s.color, s.role ?? 'machine', { style, ghost, clip }, { ...s, edge: palette.edge });
    }
    return out;
  }, [spec, style, ghost, clip, palette.edge]);
  useEffect(
    () => () => {
      for (const m of Object.values(mats) as THREE.Material[]) m.dispose();
    },
    [mats],
  );
  return mats;
}

/**
 * Colour of an element: concrete greys, plywood, the bar colours of the 2D drawings, strut utilisation from the engine,
 * the tie red and the nodes in ink (as the node dots of the drawings).
 */
export function elementColor(el: Pick<BimElement, 'category' | 'status' | 'ratio'>, palette: Palette3D, dark = false): string {
  const c = siteColors(dark);
  switch (el.category) {
    case 'pile':
    case 'pileHead':
      return c.pile;
    case 'lean':
      return c.lean;
    case 'column':
      return c.column;
    case 'formwork':
      return c.formwork;
    case 'bottomX':
    case 'bottomY':
      return palette.bottom;
    case 'burstX':
      return palette.burstL;
    case 'burstY':
      return palette.burstB;
    case 'strut':
      // By the engine utilisation ratio, exactly as the analysis viewer and the 2D drawings (blue when ok).
      return strutColor3(strutStatus(el), palette);
    case 'tie':
      return palette.tie;
    case 'node':
      return palette.ink;
    case 'force':
      return palette.burstL;
    case 'excavation':
      return c.soil;
    default:
      return c.concrete;
  }
}
