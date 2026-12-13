/**
 * 3D viewport of the 4D page (contract: BimViewportProps in src/bim/types.ts): the designed pile cap built on its site
 * in the six chapters of the schedule, then loaded so the strut-and-tie model of the engine shows the load path.
 *
 * The scene is a pure function of props.t through src/bim/time.ts (elementState, machineWorking…) and sceneMath.ts:
 * scrubbing works both ways. Engineering values (strut status, forces, quantities, geometry) come from the model
 * elements, which come from the engine; nothing is recomputed here.
 *
 * Look: a calm studio model (look.ts) — paper and grey site and machines under a soft light (NeutralToneMapping in the
 * light theme, none in the dark one, whose slate colours its toe would crush to navy),
 * the engineering colours of the drawings on the structure, the accent only for hover and selection (outlines, never a
 * tint). Styles: shaded · xray (concrete, soil, ground and formwork translucent, depthWrite off) · wire (edges only).
 * The concrete is also ghosted while the load runs or a selected pile, bar or STM element would be hidden inside it;
 * the load path is then drawn over it (structure.tsx) and told by story labels, beat by beat (storyLabels), laid out
 * clear of each other and of the page's cards (StoryLayout, labelLayout.ts).
 * Picking: click selects (site decor excluded; X-ray surfaces let what is behind them be picked), hover highlights,
 * 3D labels (DomLabel, .ui-label3d) show the element's tag. Section box: six local clipping planes from structural mm,
 * drawn as the cut face over the cap (CutFaces). Drawing views (Bằng / Đứng / Cạnh) leave out the machines, the site
 * decor and the shadows; the elevations leave out the ground too and stand the piles in front of a soil section that
 * fills the picture (SoilBackdrop).
 * Camera: OrbitControls with damping, kept above the natural ground, eased fly-to for views and focus (a jump under
 * prefers-reduced-motion), the chapter camera on the chapter's subject at each new activity and at the end, clear of
 * the page's cards and framed again when the canvas changes size; the product's axis gizmo bottom-right.
 */
import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import '../../app/threeConsole'; // drops three's THREE.Clock deprecation notice (idempotent; also loaded by App.tsx)
import { FOV_DEG, easeOutCubic, lerpAngle, lerpDistance, offsetFromSpherical, sphericalFromOffset } from '../../components/viewer3d/camera';
import { usePalette, type Palette3D } from '../../components/viewer3d/palette';
import { Gizmo } from '../../components/viewer3d/parts';
import { tx } from '../../i18n';
import { currentActivity, elementState, type ElementState } from '../time';
import type { BimElement, BimModel, BimViewportProps, Bounds3, MachineKind, PointerMm, SectionBox, V3 } from '../types';
import { useCssColor, useDarkTheme, useReducedMotion } from './hooks';
import { edgeOn, labelLink, placeLabels, screenSpan, type LabelBox, type LabelSlot, type ScreenRect } from './labelLayout';
import { CATEGORY_ROLE, LIGHTS, LookContext, SKY, seeThrough, surfaceMode, type Look, type Role } from './look';
import { MachineView } from './machines';
import { Tag, type Highlight } from './parts';
import {
  clipToSectionBox,
  concreteGhosted,
  cutFaces,
  dropOffset,
  elementBounds,
  elementVisible,
  focusBoundsAt,
  focusFraming,
  followFraming,
  followKey,
  groundMaxPolar,
  insideSectionBox,
  isDrawingView,
  isElevationView,
  isSelectable,
  lerp,
  loadFactor,
  machinePlacement,
  pickElement,
  pileMotion,
  pitClearPhi,
  plannedStm,
  propagateGroupOrder,
  sectionPlanes,
  storyLabels,
  strutTagPoint,
  type FrameRoom,
  type StoryLabel,
  tagDot,
  toStructuralMm,
  viewFraming,
  type Framing,
  type MachinePlacement,
  type PickInfo,
} from './sceneMath';
import { GroundLine, Pit, PitCover, Site, SoilBackdrop } from './site';
import { ElementView } from './structure';
import './scene.css';

const S = {
  vi: {
    label: 'Mô hình 3D của đài cọc: đài được thi công theo từng bước, rồi tải truyền qua giàn ảo xuống cọc. Kéo để xoay, cuộn để thu phóng, bấm để chọn cấu kiện.',
  },
  en: {
    label: '3D model of the pile cap: built step by step, then the load travels through the strut-and-tie model into the piles. Drag to orbit, scroll to zoom, click to select an element.',
  },
};

/** State of a planned strut-and-tie element drawn whole because it is selected (a ghost, see structure.tsx). */
const WHOLE: ElementState = { built: 1, removed: 0, present: true, animating: false };

/** Duration of a view / focus flight, ms. */
const FLY_MS = 700;
/** Duration of a flight of the camera that follows the schedule (slower: the scene keeps building meanwhile), ms. */
const FOLLOW_MS = 1600;
/** Duration of the refit when the canvas changes size (the schedule drawer slides in at --m-slide), ms. */
const REFIT_MS = 240;
/** Change of the canvas width or height (share) that refits the camera. */
const REFIT_SHARE = 0.1;

// ─────────────────────────────────────────────────────────────────────────────
// Overlay cards over the canvas (owned by the page: chapter card, cut panel, selection card, legend)
// ─────────────────────────────────────────────────────────────────────────────

const OVERLAYS = '.bim-ov-left > *, .bim-ov-right > *, .bim-legend';
/** Corner the axis gizmo takes, bottom-right, px. */
const GIZMO_PX = 100;
/** Share of the cards' width and height the framed subject moves away from them (FrameRoom.shift). */
const ROOM_SHARE = 0.25;

/** The page's overlay cards over the canvas, in canvas px (none outside the 4D page). */
function overlayRects(canvas: HTMLCanvasElement): ScreenRect[] {
  const host = canvas.closest('.bim-view') ?? canvas.ownerDocument;
  const c = canvas.getBoundingClientRect();
  const out: ScreenRect[] = [];
  host.querySelectorAll<HTMLElement>(OVERLAYS).forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width >= 1 && r.height >= 1) out.push({ l: r.left - c.left, t: r.top - c.top, r: r.right - c.left, b: r.bottom - c.top });
  });
  return out;
}

/** The part of the canvas its view shows (px, canvas coordinates): all of it, unless a layout runs it past the view. */
function viewRect(canvas: HTMLCanvasElement, width: number, height: number): ScreenRect {
  const all: ScreenRect = { l: 0, t: 0, r: width, b: height };
  const view = canvas.closest('.bim-view');
  if (!view) return all;
  const c = canvas.getBoundingClientRect();
  const v = view.getBoundingClientRect();
  const r: ScreenRect = { l: Math.max(0, v.left - c.left), t: Math.max(0, v.top - c.top), r: Math.min(width, v.right - c.left), b: Math.min(height, v.bottom - c.top) };
  return r.r - r.l >= 1 && r.b - r.t >= 1 ? r : all;
}

/** Room the cards take (FrameRoom): a framing moves its subject right of the chapter card, below it, and left of a right card. */
function frameRoom(canvas: HTMLCanvasElement, width: number, height: number): FrameRoom {
  let left = 0;
  let right = 0;
  let top = 0;
  for (const r of overlayRects(canvas)) {
    if (r.t > height / 2) continue; // the legend, bottom-left, is small
    if (r.l < width / 2) {
      left = Math.max(left, r.r);
      top = Math.max(top, r.b);
    } else right = Math.max(right, width - r.l);
  }
  return { width, height, shift: [ROOM_SHARE * (left - right), ROOM_SHARE * top] };
}

const highlightOf = (id: string, selectedId: string | null, hoveredId: string | null): Highlight => (id === selectedId ? 2 : id === hoveredId ? 1 : 0);

// ─────────────────────────────────────────────────────────────────────────────
// Camera
// ─────────────────────────────────────────────────────────────────────────────

interface CameraRigProps {
  model: BimModel;
  view: BimViewportProps['view'];
  focus: BimViewportProps['focus'];
  t: number;
  reduced: boolean;
  playing: boolean;
  palette: Palette3D;
}

type Tween = { from: Framing; to: Framing; t0: number; ms: number };

/** Current framing of the camera around the controls' target. */
function framingOf(camera: THREE.Camera, controls: OrbitControlsImpl | null): Framing {
  const tg = controls ? controls.target : new THREE.Vector3();
  const sp = sphericalFromOffset([camera.position.x - tg.x, camera.position.y - tg.y, camera.position.z - tg.z]);
  return { target: [tg.x, tg.y, tg.z], theta: sp.theta, phi: sp.phi, distance: sp.r };
}

function applyFraming(camera: THREE.Camera, controls: OrbitControlsImpl | null, f: Framing): void {
  const o = offsetFromSpherical(f.distance, f.theta, f.phi);
  camera.position.set(f.target[0] + o[0], f.target[1] + o[1], f.target[2] + o[2]);
  camera.up.set(0, 1, 0);
  if (controls) {
    // A framing is applied as built (a drawing view is horizontal): the orbit limit is set again on the next frame.
    controls.maxPolarAngle = Math.PI;
    controls.target.set(f.target[0], f.target[1], f.target[2]);
    controls.update();
  } else {
    camera.lookAt(f.target[0], f.target[1], f.target[2]);
  }
}

/** Starts a flight (or jumps when `animate` is false). */
function flyTo(tween: { current: Tween | null }, camera: THREE.Camera, controls: OrbitControlsImpl | null, to: Framing, animate: boolean, ms = FLY_MS): void {
  if (!animate) {
    tween.current = null;
    applyFraming(camera, controls, to);
    return;
  }
  tween.current = { from: framingOf(camera, controls), to, t0: performance.now(), ms };
}

/** Sets the lowest orbit angle (from the zenith); OrbitControls applies it at its next update(). */
function setOrbitLimit(controls: OrbitControlsImpl, maxPolar: number): void {
  controls.maxPolarAngle = maxPolar;
}

/** What the camera framed last, so a new canvas size frames it again: the schedule, a named view, an element. */
type Fit = { kind: 'follow' } | { kind: 'view' } | { kind: 'focus'; id: string } | null;

/**
 * Camera: named views and focus fly the camera; the chapter camera follows the schedule (followFraming: the chapter's
 * subject — the work area, the pit with the structure — with the machines at work as a second weight, then the close-up
 * of the load path) at each new activity and at the end — while the 4D plays and when the activity is stepped
 * (← → Home End) while paused — until the user takes over (orbit, zoom, the axis gizmo, focus or a view other than 3D).
 * The 3D view (after the opening framing, which stays the static work area), or playing again from day 0 outside the
 * drawing views, hands the camera back to the schedule and frames the current activity at once. The 3D framings leave
 * the overlay cards their room (frameRoom). A new canvas size (the schedule drawer, the rail) frames the last fit again
 * unless the user has taken over. The orbit never goes below the natural ground (groundMaxPolar), except in the
 * elevations, which leave it out.
 */
function CameraRig({ model, view, focus, t, reduced, playing, palette }: CameraRigProps) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null;
  const size = useThree((s) => s.size);
  const gl = useThree((s) => s.gl);
  const tween = useRef<Tween | null>(null);
  const started = useRef(false);
  const follow = useRef(true);
  const fit = useRef<Fit>(null);
  const fitSize = useRef<{ w: number; h: number } | null>(null);
  const wasPlaying = useRef(playing);
  // The chapter key: the running activity, or the end of the schedule (End flies to the load close-up).
  const activityId = followKey(model, t);
  const lastActivity = useRef(activityId);
  const viewName = view.name;
  const viewNonce = view.nonce;
  const focusId = focus?.id ?? null;
  const focusNonce = focus?.nonce ?? 0;
  const latest = useRef({ model, t, size, reduced, viewName });
  useLayoutEffect(() => {
    latest.current = { model, t, size, reduced, viewName };
  });

  /** The framing of a fit at the current t and canvas size (null when there is nothing to frame). */
  const frameFor = useCallback(
    (f: Fit): Framing | null => {
      if (!f) return null;
      const { model: m, t: tt, size: sz, viewName: vn } = latest.current;
      const aspect = sz.width / Math.max(1, sz.height);
      const room = frameRoom(gl.domElement, sz.width, sz.height);
      if (f.kind === 'follow') return followFraming(m, tt, aspect, undefined, room);
      if (f.kind === 'view') return viewFraming(vn, m.site, aspect, undefined, room);
      // an element, keeping the view direction; nothing to fly to when it is not in the scene at t (not built yet,
      // removed, a machine off site — or any machine in a drawing view, which leaves them out)
      const el = m.byId[f.id];
      if (!el || (isDrawingView(vn) && el.geometry.kind === 'machine')) return null;
      const b = focusBoundsAt(m, el, tt);
      if (!b) return null;
      const cur = framingOf(camera, controls);
      // An elevation keeps its horizontal direction (no ground to look over: it is left out).
      const elevation = isElevationView(vn);
      const phi = elevation ? cur.phi : pitClearPhi(b.center, cur.theta, cur.phi, m.site);
      return focusFraming(b, cur.theta, phi, aspect, undefined, elevation ? undefined : m.site.groundY + 1);
    },
    [camera, controls, gl],
  );
  const fly = useCallback(
    (f: Fit, ms: number, animate: boolean): boolean => {
      const to = frameFor(f);
      if (!to) return false;
      flyTo(tween, camera, controls, to, animate, ms);
      fit.current = f;
      fitSize.current = { w: latest.current.size.width, h: latest.current.size.height };
      return true;
    },
    [frameFor, camera, controls],
  );

  // Named views (the first framing on mount jumps). Model, size and t are read from `latest`: only a command flies.
  // After the opening view, 3D frames the current activity as the schedule camera does (the static work area put the
  // camera inside the piling rig or under the excavator boom on a small cap).
  useEffect(() => {
    if (!controls) return;
    const animate = started.current && !latest.current.reduced;
    const schedule = viewName === 'iso' && started.current && fly({ kind: 'follow' }, FLY_MS, animate);
    if (!schedule) fly({ kind: 'view' }, FLY_MS, animate);
    started.current = true;
    follow.current = viewName === 'iso';
  }, [viewName, viewNonce, controls, camera, fly]);

  // Fly to an element, keeping the view direction.
  useEffect(() => {
    if (!focusId || !controls) return;
    if (fly({ kind: 'focus', id: focusId }, FLY_MS, !latest.current.reduced)) follow.current = false;
  }, [focusId, focusNonce, controls, camera, fly]);

  // Playing again from day 0 hands the camera back to the schedule (a drawing view chosen by the user is kept).
  useEffect(() => {
    if (playing && !wasPlaying.current && latest.current.t <= 1e-6 && !isDrawingView(viewName)) follow.current = true;
    wasPlaying.current = playing;
  }, [playing, viewName]);

  // Follow the schedule: a flight at each new activity, slow while playing (the scene keeps building meanwhile),
  // also when the activity is stepped while paused; never on mount, so the opening view stays.
  useEffect(() => {
    const changed = lastActivity.current !== activityId;
    lastActivity.current = activityId;
    if (!controls || !follow.current || (!playing && !changed)) return;
    fly({ kind: 'follow' }, playing ? FOLLOW_MS : FLY_MS, !latest.current.reduced);
  }, [activityId, playing, controls, camera, fly]);

  // A new canvas size (the schedule drawer opens or closes, the rail folds) frames the last fit again: a flight in
  // progress is retargeted, else the camera eases to it over REFIT_MS.
  useEffect(() => {
    const was = fitSize.current;
    if (!controls || !was || !fit.current) return;
    if (Math.abs(size.width - was.w) < REFIT_SHARE * was.w && Math.abs(size.height - was.h) < REFIT_SHARE * was.h) return;
    const to = frameFor(fit.current);
    fitSize.current = { w: size.width, h: size.height };
    if (!to) return;
    if (tween.current) tween.current = { ...tween.current, to };
    else flyTo(tween, camera, controls, to, !latest.current.reduced, REFIT_MS);
  }, [size.width, size.height, controls, camera, frameFor]);

  // The user takes over (orbit, zoom, a turn of the axis gizmo): stop the flight and the schedule camera.
  const takeOver = useCallback(() => {
    tween.current = null;
    follow.current = false;
    fit.current = null;
  }, []);
  useEffect(() => {
    if (!controls) return;
    controls.addEventListener('start', takeOver);
    return () => controls.removeEventListener('start', takeOver);
  }, [controls, takeOver]);

  useFrame(() => {
    const tw = tween.current;
    if (controls) {
      // Orbit limit: the camera stays above the natural ground (applied by the next controls.update()). A flight is
      // not clamped (its framings are built above the ground); an elevation, without the ground, stops at horizontal.
      const { model: m, viewName: vn } = latest.current;
      setOrbitLimit(controls, tw ? Math.PI : isElevationView(vn) ? Math.PI / 2 : groundMaxPolar(controls.target.y, camera.position.distanceTo(controls.target), m.site.groundY));
    }
    if (!tw) return;
    const k = easeOutCubic((performance.now() - tw.t0) / tw.ms);
    applyFraming(camera, controls, {
      target: [lerp(tw.from.target[0], tw.to.target[0], k), lerp(tw.from.target[1], tw.to.target[1], k), lerp(tw.from.target[2], tw.to.target[2], k)],
      theta: lerpAngle(tw.from.theta, tw.to.theta, k),
      phi: lerp(tw.from.phi, tw.to.phi, k),
      distance: lerpDistance(tw.from.distance, tw.to.distance, k),
    });
    if (k >= 1) tween.current = null;
  });
  // The product's axis gizmo (as on the analysis page), bottom-right; a turn hands the camera to the user.
  return <Gizmo palette={palette} onTurn={takeOver} />;
}

// ─────────────────────────────────────────────────────────────────────────────
// Story labels
// ─────────────────────────────────────────────────────────────────────────────

const storyPoint = new THREE.Vector3();
/** Story labels show only while the cap spans at least this many px on screen (none over the whole-site view). */
const STORY_MIN_CAP_PX = 120;

/** Where a story label sits and how it is tied to its anchor, as written on its box (see scene.css). */
interface StoryPlace {
  slot: LabelSlot;
  /** CSS custom properties and data attributes, serialised: written only when they change. */
  key: string;
  vars: Record<string, string>;
  moved: boolean;
}

function storyPlace(box: LabelBox | null, slot: LabelSlot): StoryPlace {
  const link = box ? labelLink(box, slot) : null;
  const vars: Record<string, string> = { '--dx': `${Math.round(slot.dx)}px`, '--dy': `${Math.round(slot.dy)}px` };
  if (link?.kind === 'pointer') vars['--px'] = `${Math.round(link.x)}px`;
  if (link?.kind === 'leader') {
    vars['--lx'] = `${link.x.toFixed(1)}px`;
    vars['--ly'] = `${link.y.toFixed(1)}px`;
    vars['--ll'] = `${link.length.toFixed(1)}px`;
    vars['--la'] = `${link.angle.toFixed(1)}deg`;
  }
  const moved = link?.kind === 'leader';
  return { slot, vars, moved, key: `${slot.shown ? 1 : 0}${moved ? 'm' : ''}${Object.values(vars).join()}` };
}

/** Writes a place on a label box (no-op when it is already there). */
function writePlace(el: HTMLElement, p: StoryPlace, written: WeakMap<HTMLElement, string>): void {
  if (written.get(el) === p.key) return;
  written.set(el, p.key);
  for (const k of ['--px', '--lx', '--ly', '--ll', '--la']) if (!(k in p.vars)) el.style.removeProperty(k);
  for (const [k, v] of Object.entries(p.vars)) el.style.setProperty(k, v);
  if (p.slot.shown) {
    el.dataset.placed = '';
    delete el.dataset.off;
  } else el.dataset.off = '';
  if (p.moved) el.dataset.moved = '';
  else delete el.dataset.moved;
}

const CAP_CORNERS = Array.from({ length: 8 }, () => new THREE.Vector3());
const eye = new THREE.Vector3();

/**
 * Keeps the story labels of the load path readable (labelLayout.ts): every frame, in order of priority (the selected
 * element, then the beats as they were told), each label takes the nearest free place clear of the labels before it,
 * of the points every label of the story points at (`reserved`, so a later beat never has to push it away), of the
 * page's cards over the canvas and of the canvas edges — up, down or sideways, tied to its element by a leader —
 * or hides when there is none, when it repeats a label of its beat (two struts seen edge-on) or when the cap is too
 * small on screen to carry them. Boxes are measured every frame (a label shown later, or whose text grew, is never
 * measured at 0 × 0 for good). A label rebuilt by DomLabel (its state changed) gets its place back before paint; a
 * new one stays hidden until it is placed.
 */
function StoryLayout({ labels, reserved, cap, selectedId }: { labels: readonly StoryLabel[]; reserved: readonly V3[]; cap: Bounds3 | null; selectedId: string | null }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const places = useRef(new Map<string, StoryPlace>());
  const written = useRef(new WeakMap<HTMLElement, string>());
  const ordered = useMemo(() => [...labels].sort((a, b) => (a.id === selectedId ? -1 : b.id === selectedId ? 1 : a.beat - b.beat)), [labels, selectedId]);
  const find = (root: ParentNode, id: string) => root.querySelector<HTMLElement>(`.bim-story[data-sid="${CSS.escape(id)}"]`);

  // after every commit: a label DomLabel has just rebuilt keeps its place at once
  useLayoutEffect(() => {
    const root = gl.domElement.parentNode;
    if (!root) return;
    for (const l of ordered) {
      const el = find(root, l.id);
      const p = places.current.get(l.id);
      if (el && p) writePlace(el, p, written.current);
    }
  });

  useFrame(() => {
    const canvas = gl.domElement;
    const root = canvas.parentNode as HTMLElement | null;
    if (!root || !ordered.length) return;
    const W = size.width;
    const H = size.height;
    // reads first (one layout per frame), then the writes
    const obstacles: ScreenRect[] = [...overlayRects(canvas), { l: W - GIZMO_PX, t: H - GIZMO_PX, r: W, b: H }];
    const els = ordered.map((l) => find(root, l.id));
    const dims = els.map((el) => (el ? [el.offsetWidth, el.offsetHeight] : [0, 0]));
    let small = false;
    if (cap) {
      const pts: [number, number][] = [];
      CAP_CORNERS.forEach((v, i) => {
        v.set(i & 1 ? cap.max[0] : cap.min[0], i & 2 ? cap.max[1] : cap.min[1], i & 4 ? cap.max[2] : cap.min[2]).project(camera);
        if (v.z > -1 && v.z < 1) pts.push([((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H]);
      });
      const span = pts.length === 8 ? screenSpan(pts) : null;
      small = !!span && Math.max(span.r - span.l, span.b - span.t) < STORY_MIN_CAP_PX;
    }
    // a label of a beat seen edge-on behind another one of its beat (two struts from the side) repeats it
    camera.getWorldPosition(eye);
    const eyeAt: V3 = [eye.x, eye.y, eye.z];
    const repeats = ordered.map((l, i) => ordered.some((o, j) => j < i && o.beat === l.beat && edgeOn(o.at, l.at, eyeAt)));
    const boxes: (LabelBox | null)[] = ordered.map((l, i) => {
      if (small || !els[i] || repeats[i]) return null;
      storyPoint.set(l.at[0], l.at[1], l.at[2]).project(camera);
      if (!(storyPoint.z > -1 && storyPoint.z < 1)) return null;
      return { x: ((storyPoint.x + 1) / 2) * W, y: ((1 - storyPoint.y) / 2) * H, w: dims[i][0], h: dims[i][1], group: l.beat };
    });
    // the anchors of the beats still to come stay clear, so no label has to move for them later
    const anchors: [number, number][] = [];
    for (const a of reserved) {
      storyPoint.set(a[0], a[1], a[2]).project(camera);
      if (storyPoint.z > -1 && storyPoint.z < 1) anchors.push([((storyPoint.x + 1) / 2) * W, ((1 - storyPoint.y) / 2) * H]);
    }
    const slots = placeLabels(boxes, { bounds: viewRect(canvas, W, H), obstacles, anchors, prev: ordered.map((l) => places.current.get(l.id)?.slot) });
    ordered.forEach((l, i) => {
      const el = els[i];
      // not measured yet (its box was not shown on this frame): measured and placed on the next one
      if (!el || (!small && boxes[i] && !(dims[i][0] > 0))) return;
      const p = storyPlace(boxes[i], slots[i]);
      places.current.set(l.id, p);
      writePlace(el, p, written.current);
    });
  });
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Lights, section box
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Studio light of the theme (look.ts LIGHTS): sky / ground hemisphere, a warm key that casts the shadows, a cool fill.
 * The drawing views (Bằng / Đứng / Cạnh) show no shadow, as drawings do: a soft shadow band read as dirt on the plan.
 * Its intensity drops to 0 rather than switching castShadow off, which would recompile every material at each view.
 */
function Lights({ model, dark, drawing }: { model: BimModel; dark: boolean; drawing: boolean }) {
  const sun = useRef<THREE.DirectionalLight>(null);
  const L = dark ? LIGHTS.dark : LIGHTS.light;
  const sb = model.site.siteBounds;
  const R = Math.max(10, sb.radius * 1.05);
  const c = sb.center;
  const pos: V3 = [c[0] + R * 0.9, c[1] + R * 1.6, c[2] + R * 0.7];
  useLayoutEffect(() => {
    const l = sun.current;
    if (!l) return;
    l.target.position.set(c[0], c[1], c[2]);
    l.target.updateMatrixWorld();
    const cam = l.shadow.camera;
    cam.left = -R;
    cam.right = R;
    cam.top = R;
    cam.bottom = -R;
    cam.near = 0.5;
    cam.far = R * 5;
    cam.updateProjectionMatrix();
    l.shadow.needsUpdate = true;
  }, [c, R]);
  return (
    <>
      <hemisphereLight args={[L.hemi[0], L.hemi[1], L.hemi[2]]} />
      <directionalLight
        ref={sun}
        position={pos}
        intensity={L.key[1]}
        color={L.key[0]}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-radius={3}
        shadow-intensity={drawing ? 0 : L.shadow}
      />
      <directionalLight position={[c[0] - R, c[1] + R * 0.6, c[2] - R * 0.8]} intensity={L.fill[1]} color={L.fill[0]} />
    </>
  );
}

/** Opacity of the faint fill of a cut face. */
const CUT_FILL_OPACITY = 0.08;

/**
 * The cut of the cap (Cắt đài): only the cut-plane rectangle, over the cap plus 300 mm (cutFaces), as an --ink-2
 * hairline with a faint fill — not the section box's edges, which ran off the screen in the selection colour. The
 * outline shows through the cap; the fill does not hide what is behind it.
 */
function CutFaces({ box, cap, color }: { box: SectionBox; cap: Bounds3 | null; color: string }) {
  const plane = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const edges = useMemo(() => new THREE.EdgesGeometry(plane), [plane]);
  useEffect(
    () => () => {
      plane.dispose();
      edges.dispose();
    },
    [plane, edges],
  );
  const faces = cap ? cutFaces(box, cap) : [];
  return (
    <>
      {faces.map((f, i) => {
        // the unit plane lies in XY: turned onto the face's plane, scaled to its two spans
        const rot: [number, number, number] = f.axis === 0 ? [0, Math.PI / 2, 0] : f.axis === 1 ? [-Math.PI / 2, 0, 0] : [0, 0, 0];
        const scale: [number, number, number] = f.axis === 0 ? [f.size[2], f.size[1], 1] : f.axis === 1 ? [f.size[0], f.size[2], 1] : [f.size[0], f.size[1], 1];
        return (
          <group key={i} position={f.center} rotation={rot} scale={scale}>
            <mesh geometry={plane} raycast={() => null} renderOrder={9}>
              <meshBasicMaterial color={color} transparent opacity={CUT_FILL_OPACITY} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>
            <lineSegments geometry={edges} raycast={() => null} renderOrder={10}>
              <lineBasicMaterial color={color} transparent opacity={0.9} depthTest={false} />
            </lineSegments>
          </group>
        );
      })}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Scene
// ─────────────────────────────────────────────────────────────────────────────

interface SceneProps extends BimViewportProps {
  dark: boolean;
  reduced: boolean;
}

/** Id and material role of the element a hit object belongs to (userData set on the element groups). */
function owner(obj: THREE.Object3D | null): { id: string | null; role: Role } {
  for (let o = obj; o; o = o.parent) {
    const u = o.userData as { bimId?: unknown; role?: Role };
    if (typeof u?.bimId === 'string' || u?.bimId === null) return { id: (u.bimId as string | null) ?? null, role: u.role ?? 'decor' };
  }
  return { id: null, role: 'decor' };
}

/** Where the label of an element sits: a strut's mid-point inside the cap, the top of anything else. */
function tagAnchor(el: BimElement, b: { min: V3; max: V3; center: V3 }, groundY: number, capY: readonly [number, number] | null): V3 {
  const g = el.geometry;
  if (g.kind === 'strut') return strutTagPoint(g.mid, capY);
  const top = el.category === 'pile' ? Math.min(b.max[1], groundY) : b.max[1];
  return [b.center[0], top + 0.12, b.center[2]];
}

function Scene(props: SceneProps) {
  const { model, t, style, visibility, hiddenIds, isolateIds, selectedId, hoveredId, sectionBox, showTags, lang, dark, reduced, playing } = props;
  const palette = usePalette();
  const ink2 = useCssColor('--ink-2', palette.ink3);
  const gl = useThree((s) => s.gl);
  const sky = dark ? SKY.dark : SKY.light;
  // Neutral tone mapping in the light theme keeps the paper-white concrete and the token colours true under the studio
  // light. The dark theme renders untone-mapped: the Neutral curve's toe (x → 6.25x² below 0.08 linear) crushes and
  // saturates every dark colour, which turned the slate ground navy. three recompiles the materials when it changes.
  const getState = useThree((s) => s.get);
  useLayoutEffect(() => {
    getState().gl.toneMapping = dark ? THREE.NoToneMapping : THREE.NeutralToneMapping;
  }, [getState, dark]);

  // ── section box planes (shared, mutated in place) ──
  const planes = useMemo(() => Array.from({ length: 6 }, () => new THREE.Plane()), []);
  const [bx0, bx1] = sectionBox.x;
  const [by0, by1] = sectionBox.y;
  const [bz0, bz1] = sectionBox.z;
  useLayoutEffect(() => {
    const sp = sectionPlanes({ enabled: true, x: [bx0, bx1], y: [by0, by1], z: [bz0, bz1] });
    for (let i = 0; i < 6; i++) planes[i].set(planes[i].normal.set(sp[i].normal[0], sp[i].normal[1], sp[i].normal[2]), sp[i].constant);
  }, [planes, bx0, bx1, by0, by1, bz0, bz1]);
  const clip = sectionBox.enabled ? planes : null;

  // ── 4D state at t ──
  const states = useMemo(() => {
    const m = new Map<string, ElementState>();
    for (const el of model.elements) m.set(el.id, elementState(model, el, t));
    return m;
  }, [model, t]);
  const motion = useMemo(() => pileMotion(model, t), [model, t]);
  // Cap soffit … top (world Y): the bottle struts are clipped to it, as in the analysis view.
  const capY = useMemo<[number, number] | null>(() => {
    const g = model.byId['cap']?.geometry;
    return g?.kind === 'box' ? [g.box.center[1] - g.box.size[1] / 2, g.box.center[1] + g.box.size[1] / 2] : null;
  }, [model]);
  const capBounds = useMemo(() => {
    const cap = model.byId['cap'];
    return cap ? elementBounds(cap, model.site) : null;
  }, [model]);
  // Bottom of the soil section of the elevations: a metre under the deepest pile tip.
  const soilBottom = useMemo(() => {
    let y = model.site.structureBounds.min[1];
    for (const el of model.elements) {
      if (el.category !== 'pile') continue;
      const b = elementBounds(el, model.site);
      if (b) y = Math.min(y, b.min[1]);
    }
    return y - 1;
  }, [model]);
  // Concrete ghosted while the load runs, and while a selected pile, bar or STM element would be hidden inside it.
  const ghost = concreteGhosted(model, t, selectedId ? model.byId[selectedId] : null);
  const loading = loadFactor(model, t) > 0;
  const activity = currentActivity(model, t);
  // Drawing views (Bằng / Đứng / Cạnh) leave out the machines and the site decor, the elevations (Đứng / Cạnh) the
  // ground too: a clean plan or elevation on any day.
  const viewName = props.view.name;
  const drawing = isDrawingView(viewName);
  const elevation = isElevationView(viewName);
  const placements = useMemo(() => {
    if (drawing) return [];
    const kinds: MachineKind[] = [];
    for (const a of model.activities) for (const k of a.machines) if (!kinds.includes(k)) kinds.push(k);
    return kinds.map((k) => machinePlacement(model, k, t)).filter((p): p is MachinePlacement => p !== null);
  }, [model, t, drawing]);

  const look = useMemo<Look>(() => ({ style, dark, palette, clip, ghost, playing, reduced }), [style, dark, palette, clip, ghost, playing, reduced]);

  const shown = (el: Pick<BimElement, 'id' | 'category'>) => elementVisible(el, visibility, hiddenIds, isolateIds);
  // Translucent layers draw back to front by group order (three.js sorts by a parent group's renderOrder first).
  const order = (role: Role) => surfaceMode(role, look).renderOrder;
  const siteEl = model.byId['site'] ?? { id: 'site', category: 'site' as const };
  const pitEl = model.byId['excavation'] ?? model.elements.find((e) => e.geometry.kind === 'pit') ?? null;
  const pitState = pitEl ? states.get(pitEl.id) : undefined;
  const pitDug = !!pitEl && !!pitState && pitState.built > 0;

  // Translucent layers keep their order under the element groups' inner groups (three.js uses the nearest Group).
  const rootRef = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    for (const g of root.children) propagateGroupOrder(g, g.renderOrder);
  });

  // ── picking ──
  const hoverRef = useRef<string | null>(null);
  const pointerRef = useRef<string>('');
  const hits = (e: ThreeEvent<PointerEvent | MouseEvent>): { list: PickInfo[]; point: THREE.Vector3 | null } => {
    const list: PickInfo[] = [];
    let point: THREE.Vector3 | null = null;
    for (const h of e.intersections) {
      if (sectionBox.enabled && !insideSectionBox([h.point.x, h.point.y, h.point.z], sectionBox)) continue;
      if (!point) point = h.point;
      const { id, role } = owner(h.object);
      const el = id ? model.byId[id] : undefined;
      list.push({ id: el ? id : null, selectable: !!el && isSelectable(el), seeThrough: seeThrough(role, look) });
    }
    return { list, point };
  };
  const reportPointer = (p: PointerMm | null) => {
    const key = p ? `${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.z)}` : '';
    if (key === pointerRef.current) return;
    pointerRef.current = key;
    props.onPointerMove?.(p ? { x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z) } : null);
  };
  const setHover = (id: string | null) => {
    if (id === hoverRef.current) return;
    hoverRef.current = id;
    props.onHover(id);
  };
  // Leaving the canvas clears the hover and the pointer read-out.
  const onHoverRef = useRef(props.onHover);
  const onPointerRef = useRef(props.onPointerMove);
  useLayoutEffect(() => {
    onHoverRef.current = props.onHover;
    onPointerRef.current = props.onPointerMove;
  });
  useEffect(() => {
    const el = gl.domElement;
    const leave = () => {
      if (hoverRef.current !== null) {
        hoverRef.current = null;
        onHoverRef.current(null);
      }
      if (pointerRef.current !== '') {
        pointerRef.current = '';
        onPointerRef.current?.(null);
      }
    };
    el.addEventListener('pointerleave', leave);
    return () => el.removeEventListener('pointerleave', leave);
  }, [gl]);

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 4) return;
    props.onSelect(pickElement(hits(e).list));
  };
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const { list, point } = hits(e);
    const id = pickElement(list);
    setHover(id);
    reportPointer(point ? toStructuralMm([point.x, point.y, point.z]) : null);
  };
  const onOut = () => {
    setHover(null);
    reportPointer(null);
  };

  // A selected strut-and-tie element that is not loaded yet is still drawn, as a ghost.
  const plannedSel = (el: BimElement, st: ElementState | undefined): boolean => !!st && el.id === selectedId && plannedStm(el, st);

  // ── labels ──
  /** Keeps a label anchor on what the section box leaves of an element; null when it clips the element away. */
  const boxed = (pos: V3, b: { min: V3; max: V3 }, shift: V3 = [0, 0, 0]): V3 | null => {
    if (!sectionBox.enabled) return pos;
    const kept = clipToSectionBox({ min: [b.min[0] + shift[0], b.min[1] + shift[1], b.min[2] + shift[2]], max: [b.max[0] + shift[0], b.max[1] + shift[1], b.max[2] + shift[2]] }, sectionBox);
    if (!kept) return null;
    return [Math.min(Math.max(pos[0], kept.min[0]), kept.max[0]), Math.min(pos[1], kept.max[1] + 0.12), Math.min(Math.max(pos[2], kept.min[2]), kept.max[2])];
  };

  // Story labels of the load path (node, struts, tie, forces), revealed beat by beat with the load.
  const story = useMemo(() => (showTags ? storyLabels(model, t, capY) : []), [showTags, model, t, capY]);
  const storyShown: StoryLabel[] = [];
  for (const s of story) {
    const el = model.byId[s.id];
    if (!el || !shown(el) || !states.get(s.id)?.present) continue;
    // on what the section box leaves of the element; none when it clips the element away
    const b = elementBounds(el, model.site);
    const at = b ? boxed(s.at, b) : null;
    if (at) storyShown.push({ ...s, at });
  }
  const storyIds = new Set(storyShown.map((s) => s.id));
  // where every label of the story will point, once all its beats are told (kept clear by the labels shown before)
  const storyAll = useMemo(() => (showTags ? storyLabels(model, model.duration, capY) : []), [showTags, model, capY]);
  const storyReserved: V3[] = [];
  for (const s of storyAll) {
    const el = model.byId[s.id];
    const b = el && shown(el) ? elementBounds(el, model.site) : null;
    const at = b ? boxed(s.at, b) : null;
    if (at) storyReserved.push(at);
  }

  const tagFor = (id: string | null, selected: boolean) => {
    if (!showTags || !id || storyIds.has(id)) return null;
    const el = model.byId[id];
    if (!el) return null;
    const st = states.get(id);
    if (el.category !== 'site' && el.category !== 'machine' && !(st && (st.present || plannedSel(el, st)))) return null;
    if (!shown(el)) return null;
    let at: MachinePlacement | null = null;
    const g = el.geometry;
    if (g.kind === 'machine') {
      at = placements.find((p) => p.kind === g.machine) ?? null;
      if (!at) return null;
    }
    const b = elementBounds(el, model.site, at);
    if (!b) return null;
    const dy = el.geometry.kind === 'bars' && st ? dropOffset(st.built) : 0;
    const off = el.pileId && (el.category === 'pile' || el.category === 'pileHead') ? motion.get(el.pileId) : undefined;
    const shift: V3 = [off?.[0] ?? 0, dy + (off?.[1] ?? 0), off?.[2] ?? 0];
    const a = tagAnchor(el, b, model.site.groundY, capY);
    // No tag over an element the section box clips away; the tag of a partly clipped one sits on what is left.
    const pos = boxed([a[0] + shift[0], a[1] + shift[1], a[2] + shift[2]], b, shift);
    if (!pos) return null;
    return <Tag key={`${selected ? 's' : 'h'}${id}`} position={pos} text={tx(el.tag, lang)} selected={selected} dot={tagDot(el)} />;
  };

  return (
    <LookContext.Provider value={look}>
      <color attach="background" args={[sky]} />
      {/* Haze only beyond the site: the "site" view stands ~4 radii away, the ground plane reaches ~6 radii out. */}
      <fog attach="fog" args={[sky, model.site.siteBounds.radius * 4.5, model.site.siteBounds.radius * 11]} />
      <Lights model={model} dark={dark} drawing={drawing} />

      <group ref={rootRef} onClick={onClick} onPointerMove={onMove} onPointerOut={onOut}>
        {shown(siteEl) && !elevation && (
          <group userData={{ bimId: 'site', role: 'ground' }} renderOrder={order('ground')}>
            <Site site={model.site} activityId={activity?.id ?? null} decor={!drawing} ghost={loading} />
            {!pitDug && <PitCover site={model.site} />}
          </group>
        )}
        {shown(siteEl) && elevation && <GroundLine site={model.site} />}
        {pitEl && pitDug && shown(pitEl) && (
          <group userData={{ bimId: pitEl.id, role: CATEGORY_ROLE[pitEl.category] }} renderOrder={order(CATEGORY_ROLE[pitEl.category])}>
            <Pit site={model.site} built={pitState?.built ?? 0} highlight={highlightOf(pitEl.id, selectedId, hoveredId)} />
          </group>
        )}
        {model.elements.map((el) => {
          const k = el.geometry.kind;
          if (k === 'site' || k === 'pit' || k === 'machine') return null;
          const st = states.get(el.id);
          if (!st || !shown(el)) return null;
          const planned = plannedSel(el, st);
          if (!st.present && !planned) return null;
          const off = el.pileId && (el.category === 'pile' || el.category === 'pileHead') ? (motion.get(el.pileId) ?? null) : null;
          return (
            <group key={el.id} userData={{ bimId: el.id, role: CATEGORY_ROLE[el.category] }} renderOrder={order(CATEGORY_ROLE[el.category])}>
              <ElementView el={el} state={planned ? WHOLE : st} planned={planned} highlight={highlightOf(el.id, selectedId, hoveredId)} motion={off} capY={capY} />
            </group>
          );
        })}
        {placements.map((p) => {
          const id = `machine:${p.kind}`;
          const el = model.byId[id];
          if (!shown(el ?? { id, category: 'machine' })) return null;
          return (
            <group key={id} userData={{ bimId: el ? id : null, role: 'machine' }}>
              <MachineView kind={p.kind} placement={p} model={model} t={t} highlight={highlightOf(id, selectedId, hoveredId)} />
            </group>
          );
        })}
      </group>
      {elevation && <SoilBackdrop site={model.site} bottomY={soilBottom} />}

      {sectionBox.enabled && <CutFaces box={sectionBox} cap={capBounds} color={ink2} />}
      {storyShown.map((s) => {
        const el = model.byId[s.id];
        return <Tag key={`story${s.id}`} position={s.at} text={tx(el.tag, lang)} selected={s.id === selectedId} dot={tagDot(el)} story={s.current ? 'now' : 'past'} sid={s.id} />;
      })}
      {storyShown.length > 0 && <StoryLayout labels={storyShown} reserved={storyReserved} cap={capBounds} selectedId={selectedId} />}
      {tagFor(hoveredId !== selectedId ? hoveredId : null, false)}
      {tagFor(selectedId, true)}

      {/* maxPolarAngle is set every frame by CameraRig (the camera stays above the natural ground). */}
      <OrbitControls makeDefault enableDamping dampingFactor={0.12} minDistance={0.4} maxDistance={Math.max(60, model.site.siteBounds.radius * 8)} />
      <CameraRig model={model} view={props.view} focus={props.focus} t={t} reduced={reduced} playing={playing} palette={palette} />
    </LookContext.Provider>
  );
}

/** 4D viewport: see the module comment and BimViewportProps (src/bim/types.ts). */
export function BimViewport(props: BimViewportProps) {
  const dark = useDarkTheme();
  const reduced = useReducedMotion();
  const s = S[props.lang] ?? S.vi;
  const onSelect = props.onSelect;
  return (
    // The pointer cursor follows the hovered element (set from this viewport's own hover through onHover).
    <div className="bim-scene" role="img" aria-label={s.label} style={props.hoveredId ? { cursor: 'pointer' } : undefined}>
      <Canvas
        shadows="percentage"
        dpr={[1, 2]}
        flat
        frameloop="always"
        // near 0.1 (orbit min distance 0.4): the 24-bit depth buffer then resolves ≈ 6 mm at the ~100 m of the site
        // view, finer than the gaps between the grass, the road and its markings (site.tsx GROUND_LIFT).
        camera={{ fov: FOV_DEG, near: 0.1, far: 4000, position: [-12, 10, 16] }}
        gl={{ antialias: true }}
        onCreated={({ gl }) => {
          gl.localClippingEnabled = true;
          // Neutral tone mapping keeps the token colours and the paper-white concrete true under the studio light
          // (R3F sets the tone mapping only when `flat` changes, so this survives resizes); Scene switches it off in
          // the dark theme.
          gl.toneMapping = dark ? THREE.NoToneMapping : THREE.NeutralToneMapping;
        }}
        onPointerMissed={(e) => {
          if (e.type === 'click') onSelect(null);
        }}
      >
        <Scene {...props} dark={dark} reduced={reduced} />
      </Canvas>
    </div>
  );
}
