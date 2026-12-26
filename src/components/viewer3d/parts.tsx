/**
 * Scene parts of the 3D view (React Three Fiber, rendered inside <Canvas> by PileCapScene3D).
 * Everything is drawn from the SceneModel (model.ts) built from the engine result; the pure helpers are in scene.ts.
 *
 * Resources: geometries made here with useMemo are disposed in an effect cleanup (useDisposable); materials and
 * geometries written as JSX elements are disposed by R3F when they unmount; drei's <Line>/<Edges> dispose their own.
 * Transparency (project_overview.md §4.2): the X-ray concrete never writes depth, so struts and bars inside show.
 * Draw order of the transparent pass: concrete 1 · struts 2 · zone 3 · cuts / ghost bars 4 · STM casing 4.5 ·
 * STM lines 5–6 · ghost wireframe 7 (lines and nodes ignore depth so the strut-and-tie model is always readable; each
 * STM line sits on a paper-coloured casing so it reads over the bars, as the drawings do).
 */
import { Edges, GizmoHelper, GizmoViewport, Line, OrbitControls } from '@react-three/drei';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type ComponentRef, type RefObject } from 'react';
import { CylinderGeometry, DoubleSide, Plane, SphereGeometry, Vector3, type InstancedMesh } from 'three';
import { prefersReducedMotion } from '../../ui';
import { createBottleGeometry } from './bottleGeometry';
import { TWEEN_MS } from './camera';
import { wireframeSegments, type BarGroup, type BoxSpec, type PileSpec, type PlaneSpec, type SceneModel, type Segment, type StrutSpec, type V3 } from './model';
import type { Layers3D, View3D } from './options';
import type { Palette3D } from './palette';
import {
  isDarkPalette,
  barMatrices,
  barRotation,
  blendPose,
  clipPlaneSpecs,
  clipRange,
  distanceLimits,
  fitPose,
  pointMatrices,
  poseFrom,
  posePosition,
  shouldRefit,
  strutColor,
  strutEmphasis,
  strutLabel,
  strutLook,
  tweenProgress,
  viewPose,
  type CamPose,
  type GhostDiff,
} from './scene';
import type { Strings3D } from './strings';
import { DomLabel } from './DomLabel';

// ─────────────────────────────────────────────────────────────────────────────
// Shared helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Disposes a three.js resource made with useMemo when it is replaced or the part unmounts. */
function useDisposeOnChange(value: { dispose: () => void }): void {
  useEffect(() => () => value.dispose(), [value]);
}

/**
 * Writes instance matrices into an <instancedMesh> after each commit that changes them, then asks for a frame:
 * with frameloop="demand" a write that changes no JSX prop (bars moved, same count and Φ) would otherwise stay unseen.
 */
function useInstanceMatrices(ref: RefObject<InstancedMesh | null>, matrices: Float32Array): void {
  const invalidate = useThree((st) => st.invalidate);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const arr = mesh.instanceMatrix.array;
    arr.set(matrices.length > arr.length ? matrices.subarray(0, arr.length) : matrices);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [ref, matrices, invalidate]);
}

const segPoints = (segs: readonly Segment[]): V3[] => segs.flatMap((s) => [s.a, s.b]);

/** Pointer handlers of a pile or its strut: click marks the pile, hover emphasises it. Drags never click. */
export interface PickProps {
  onPick?: (id: string) => void;
  onHover?: (id: string | null) => void;
}

function pickHandlers(id: string, { onPick, onHover }: PickProps) {
  return {
    onClick: onPick
      ? (e: ThreeEvent<MouseEvent>) => {
          if (e.delta > 4) return;
          e.stopPropagation();
          onPick(id);
        }
      : undefined,
    onPointerOver: onHover
      ? (e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          onHover(id);
        }
      : undefined,
    onPointerOut: onHover ? () => onHover(null) : undefined,
  };
}

const Z_LABEL: [number, number] = [19, 10];
const Z_LABEL_TOP: [number, number] = [24, 20];

// ─────────────────────────────────────────────────────────────────────────────
// Lights
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Soft studio light: a cool sky / ground hemisphere, a warm-neutral key from the front-right and a cool fill from
 * behind-left, so the faces of the cap read apart without any colour cast. The Canvas is `flat` with the neutral tone
 * mapping (PileCapScene3D onCreated), which keeps the token colours of struts and bars true.
 */
export function Lights({ palette }: { palette: Palette3D }) {
  const dark = isDarkPalette(palette);
  return (
    <>
      <hemisphereLight args={['#ffffff', dark ? '#2a333e' : '#b8c0ca', 1.15]} />
      <directionalLight position={[3, 6, 4]} intensity={1.9} />
      <directionalLight position={[-4, 2, -3]} color="#dfe8f5" intensity={0.5} />
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Concrete (X-ray): cap, column stub, pile stubs
// ─────────────────────────────────────────────────────────────────────────────

/** project_overview.md §4.2: meshPhysicalMaterial, transparent, opacity 0.16, depthWrite = false, roughness 0.2. */
function XrayMaterial({ color, opacity = 0.16 }: { color: string; opacity?: number }) {
  return <meshPhysicalMaterial color={color} transparent opacity={opacity} depthWrite={false} roughness={0.2} />;
}

function XrayBox({ box, palette }: { box: BoxSpec; palette: Palette3D }) {
  return (
    <mesh position={box.center} renderOrder={1}>
      <boxGeometry args={box.size} />
      <XrayMaterial color={palette.concrete} />
      <Edges threshold={15} color={palette.edge} />
    </mesh>
  );
}

function PileStub({ pile, circular, palette, state, pick }: { pile: PileSpec; circular: boolean; palette: Palette3D; state: 'normal' | 'hover' | 'focus'; pick: PickProps }) {
  const { center, size } = pile.box;
  const color = state === 'focus' ? palette.accent : palette.concrete;
  const opacity = state === 'focus' ? 0.36 : state === 'hover' ? 0.28 : 0.16;
  const edge = state !== 'normal' ? palette.accent : pile.tension ? palette.warn : palette.edge;
  return (
    <mesh position={center} renderOrder={1} {...pickHandlers(pile.id, pick)}>
      {circular ? <cylinderGeometry args={[size[0] / 2, size[0] / 2, size[1], 32]} /> : <boxGeometry args={size} />}
      <XrayMaterial color={color} opacity={opacity} />
      <Edges threshold={15} color={edge} />
    </mesh>
  );
}

export function ConcreteLayer({ model, palette, highlightId, hoverId, pick }: { model: SceneModel; palette: Palette3D; highlightId: string | null; hoverId: string | null; pick: PickProps }) {
  return (
    <group>
      <XrayBox box={model.cap} palette={palette} />
      <XrayBox box={model.column} palette={palette} />
      {model.piles.map((p) => (
        <PileStub key={p.id} pile={p} circular={model.circular} palette={palette} state={p.id === highlightId ? 'focus' : p.id === hoverId ? 'hover' : 'normal'} pick={pick} />
      ))}
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Bottle-shaped struts, coloured by utilisation, clipped to the cap
// ─────────────────────────────────────────────────────────────────────────────

function Bottle({ strut, palette, planes, highlightId, hoverId, pick }: { strut: StrutSpec; palette: Palette3D; planes: Plane[]; highlightId: string | null; hoverId: string | null; pick: PickProps }) {
  const geometry = useMemo(() => createBottleGeometry(strut.profile, strut.length), [strut.profile, strut.length]);
  useDisposeOnChange(geometry);
  const look = strutLook(strut, highlightId, hoverId, palette);
  return (
    <mesh geometry={geometry} position={strut.mid} quaternion={strut.quaternion} renderOrder={2} {...pickHandlers(strut.id, pick)}>
      <meshStandardMaterial
        color={look.color}
        emissive={look.color}
        emissiveIntensity={look.emissive}
        transparent
        opacity={look.opacity}
        side={DoubleSide}
        depthWrite={false}
        clippingPlanes={planes}
        roughness={0.6}
      />
    </mesh>
  );
}

export function StrutLayer({ model, palette, highlightId, hoverId, pick }: { model: SceneModel; palette: Palette3D; highlightId: string | null; hoverId: string | null; pick: PickProps }) {
  const { min, max } = model.clip;
  const planes = useMemo(() => clipPlaneSpecs({ min, max }).map((c) => new Plane(new Vector3(...c.normal), c.constant)), [min, max]);
  return (
    <group>
      {model.struts.map((s) => (
        <Bottle key={s.id} strut={s} palette={palette} planes={planes} highlightId={highlightId} hoverId={hoverId} pick={pick} />
      ))}
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Strut-and-tie model: strut axes (dashed), links between the column sub-nodes, bottom ties, nodes
// ─────────────────────────────────────────────────────────────────────────────

function NodeDots({ centers, radius, color }: { centers: V3[]; radius: number; color: string }) {
  const geometry = useMemo(() => new SphereGeometry(radius, 16, 12), [radius]);
  useDisposeOnChange(geometry);
  const matrices = useMemo(() => pointMatrices(centers), [centers]);
  const ref = useRef<InstancedMesh>(null);
  useInstanceMatrices(ref, matrices);
  if (centers.length === 0) return null;
  // keyed by the count: a new count mounts a new mesh (and ref) instead of relying on R3F's in-place reconstruction
  return (
    <instancedMesh key={centers.length} ref={ref} args={[undefined, undefined, centers.length]} geometry={geometry} renderOrder={6}>
      <meshBasicMaterial color={color} depthTest={false} transparent />
    </instancedMesh>
  );
}

/** Paper-coloured casing under an STM line (as the drawings set a line on paper): +3 px, drawn just before it. */
const CASING_W = 3;

export function StmLayer({ model, palette, highlightId }: { model: SceneModel; palette: Palette3D; highlightId: string | null }) {
  const strutPts = useMemo(() => segPoints(model.stm.struts), [model]);
  const linkPts = useMemo(() => segPoints(model.stm.topLinks), [model]);
  const tiePts = useMemo(() => segPoints(model.stm.ties), [model]);
  const focus = highlightId ? model.struts.find((s) => s.id === highlightId) : undefined;
  const focusPts = useMemo<V3[] | null>(() => (focus ? [focus.top, focus.bottom] : null), [focus]);
  const faded = focus !== undefined;
  const casing = { color: palette.sheet, depthTest: false, transparent: true, opacity: faded ? 0.35 : 0.9, renderOrder: 4.5 } as const;
  return (
    <group>
      {strutPts.length > 0 && <Line segments points={strutPts} lineWidth={1.6 + CASING_W} {...casing} />}
      {strutPts.length > 0 && (
        <Line segments points={strutPts} color={palette.strut} lineWidth={1.6} dashed dashSize={0.07} gapSize={0.045} depthTest={false} transparent opacity={faded ? 0.4 : 1} renderOrder={5} />
      )}
      {linkPts.length > 0 && <Line segments points={linkPts} lineWidth={1.6 + CASING_W} {...casing} />}
      {linkPts.length > 0 && (
        <Line segments points={linkPts} color={palette.strut} lineWidth={1.6} dashed dashSize={0.07} gapSize={0.045} depthTest={false} transparent opacity={faded ? 0.4 : 1} renderOrder={5} />
      )}
      {tiePts.length > 0 && <Line segments points={tiePts} lineWidth={3 + CASING_W} {...casing} />}
      {tiePts.length > 0 && <Line segments points={tiePts} color={palette.tie} lineWidth={3} depthTest={false} transparent opacity={faded ? 0.5 : 1} renderOrder={5} />}
      {focus && focusPts && <Line points={focusPts} lineWidth={3.4 + CASING_W} {...casing} opacity={0.9} renderOrder={5.5} />}
      {focus && focusPts && <Line points={focusPts} color={strutColor(focus.status, palette)} lineWidth={3.4} depthTest={false} transparent renderOrder={6} />}
      <NodeDots centers={model.stm.nodes} radius={model.stm.nodeRadius * 1.3} color={palette.edge} />
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Bars (one instanced mesh per group), bursting zone, section planes
// ─────────────────────────────────────────────────────────────────────────────

export function BarLayer({ group, color, ghost = false }: { group: BarGroup; color: string; ghost?: boolean }) {
  const axis = group.bars[0]?.axis ?? 'x';
  const geometry = useMemo(() => {
    const g = new CylinderGeometry(group.radius, group.radius, 1, 12, 1);
    const [rx, , rz] = barRotation(axis);
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    return g;
  }, [group.radius, axis]);
  useDisposeOnChange(geometry);
  const matrices = useMemo(() => barMatrices(group.bars), [group.bars]);
  const ref = useRef<InstancedMesh>(null);
  useInstanceMatrices(ref, matrices);
  if (group.bars.length === 0) return null;
  return (
    <instancedMesh key={group.bars.length} ref={ref} args={[undefined, undefined, group.bars.length]} geometry={geometry} renderOrder={ghost ? 4 : 0}>
      {ghost ? (
        <meshStandardMaterial color={color} roughness={0.45} metalness={0.1} transparent opacity={0.42} depthWrite={false} />
      ) : (
        <meshStandardMaterial color={color} roughness={0.45} metalness={0.2} />
      )}
    </instancedMesh>
  );
}

export function ZoneLayer({ zone, palette }: { zone: BoxSpec; palette: Palette3D }) {
  return (
    <mesh position={zone.center} renderOrder={3}>
      <boxGeometry args={zone.size} />
      <meshBasicMaterial color={palette.zone} transparent opacity={0.09} depthWrite={false} />
      <Edges threshold={15} color={palette.zone} transparent opacity={0.45} />
    </mesh>
  );
}

function CutPlane({ plane, name, color }: { plane: PlaneSpec; name: string; color: string }) {
  const rotation: V3 = plane.orient === 'yz' ? [0, Math.PI / 2, 0] : [0, 0, 0];
  return (
    <group>
      <mesh position={plane.center} rotation={rotation} renderOrder={4}>
        <planeGeometry args={[plane.width, plane.height]} />
        <meshBasicMaterial color={color} transparent opacity={0.14} side={DoubleSide} depthWrite={false} />
        <Edges threshold={15} color={color} />
      </mesh>
      <DomLabel position={plane.labelAt} center zIndexRange={Z_LABEL} className="v3-tag ui-label3d" parts={[{ tag: 'b', text: name }]} />
    </group>
  );
}

export function CutLayer({ cuts, palette }: { cuts: SceneModel['cuts']; palette: Palette3D }) {
  return (
    <group>
      <CutPlane plane={cuts.aa} name="A–A" color={palette.accent} />
      <CutPlane plane={cuts.bb} name="B–B" color={palette.accent} />
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Labels: pile id, θ and C on every strut (layer "labels"); the hovered / marked one always, with its ratio
// ─────────────────────────────────────────────────────────────────────────────

export function LabelLayer({ model, labels, highlightId, hoverId, s }: { model: SceneModel; labels: boolean; highlightId: string | null; hoverId: string | null; s: Strings3D }) {
  return (
    <group>
      {model.struts.map((st) => {
        const em = strutEmphasis(st.id, highlightId, hoverId);
        const open = em === 'focus' || em === 'hover';
        if (!labels && !open) return null;
        const t = strutLabel(st);
        return (
          <DomLabel
            key={st.id}
            position={st.mid}
            center
            zIndexRange={open ? Z_LABEL_TOP : Z_LABEL}
            className="v3-lbl ui-label3d"
            data={em === 'focus' ? { em, st: st.status, selected: '' } : { em, st: st.status }}
            parts={[
              { text: '', className: 'dot' },
              { tag: 'b', text: t.id },
              { text: t.theta },
              { text: t.force },
              { text: t.burstIn, rich: true, className: 'v3-lbl-b' },
              { text: t.burstOut, rich: true, className: 'v3-lbl-b' },
              ...(open ? [{ text: `${s.ratio} ${t.ratio} · ${s.status[st.status]}`, className: 'v3-lbl-r' }] : []),
            ]}
          />
        );
      })}
      {model.piles
        .filter((p) => p.tension && (labels || p.id === highlightId || p.id === hoverId))
        .map((p) => (
          <DomLabel
            key={`t-${p.id}`}
            position={p.labelAt}
            center
            zIndexRange={Z_LABEL}
            className="v3-lbl ui-label3d"
            data={p.id === highlightId ? { em: 'focus', st: 'tension', selected: '' } : { em: 'normal', st: 'tension' }}
            parts={[{ text: '', className: 'dot' }, { tag: 'b', text: p.id }, { text: s.tension }]}
          />
        ))}
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Auto-fix ghost: dashed wireframe of the option, its changed bar groups translucent
// ─────────────────────────────────────────────────────────────────────────────

export function GhostLayer({ ghost, diff, layers, palette }: { ghost: SceneModel; diff: GhostDiff; layers: Layers3D; palette: Palette3D }) {
  const pts = useMemo(() => segPoints(wireframeSegments(ghost)), [ghost]);
  return (
    <group>
      {pts.length > 0 && (
        <Line segments points={pts} color={palette.accent} lineWidth={1.5} dashed dashSize={0.06} gapSize={0.04} depthTest={false} transparent opacity={0.9} renderOrder={7} />
      )}
      {layers.bottom && diff.bottomX && <BarLayer group={ghost.bottomX} color={palette.bottom} ghost />}
      {layers.bottom && diff.bottomY && <BarLayer group={ghost.bottomY} color={palette.bottom} ghost />}
      {layers.burstL && diff.burstX && <BarLayer group={ghost.burstX} color={palette.burstL} ghost />}
      {layers.burstB && diff.burstY && <BarLayer group={ghost.burstY} color={palette.burstB} ghost />}
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Camera: preset views with a smooth tween, fit, orbit controls with damping
// ─────────────────────────────────────────────────────────────────────────────

type Bounds = SceneModel['bounds'];
type Controls = ComponentRef<typeof OrbitControls>;

export interface CameraRigProps {
  bounds: Bounds;
  view: View3D;
  /** Changes on every press of a view button (the same view is applied again). */
  viewToken: number;
  /** Changes on every press of "Vừa khung": re-frame the model from the current angles. */
  fitToken: number;
  /** The camera still sits at the preset `view`: keep it framed when the canvas is resized (wide, full screen). */
  autoFrame?: boolean;
  /** The user starts to orbit / pan / zoom. */
  onUserStart?: () => void;
}

export function CameraRig({ bounds, view, viewToken, fitToken, autoFrame = false, onUserStart }: CameraRigProps) {
  const controls = useRef<Controls>(null);
  const get = useThree((st) => st.get);
  const size = useThree((st) => st.size);
  const aspect = size.width > 0 && size.height > 0 ? size.width / size.height : 1;
  const tween = useRef<{ from: CamPose; to: CamPose; t0: number } | null>(null);
  const placed = useRef(false);
  const lastFit = useRef(fitToken);
  const lastBounds = useRef<Bounds | null>(null);
  const lastAspect = useRef(aspect);
  // Latest props for the effects that must run only on their own trigger (a button press, a resize).
  const latest = useRef({ bounds, view, aspect, autoFrame });
  useLayoutEffect(() => {
    latest.current = { bounds, view, aspect, autoFrame };
  });

  const current = useCallback(
    (fallback: V3): CamPose => {
      const { camera } = get();
      const t = controls.current?.target;
      return poseFrom([camera.position.x, camera.position.y, camera.position.z], t ? [t.x, t.y, t.z] : fallback);
    },
    [get],
  );
  /** A pointer / wheel gesture is down on the canvas (between the controls' start and end). */
  const gesture = useRef(false);
  /** The rig itself is moving the camera (its 'change' events are not the user's). */
  const applying = useRef(false);
  const apply = useCallback(
    (p: CamPose) => {
      const { camera } = get();
      const [x, y, z] = posePosition(p);
      camera.position.set(x, y, z);
      const c = controls.current;
      if (c) {
        c.target.set(p.target[0], p.target[1], p.target[2]);
        applying.current = true;
        try {
          c.update();
        } finally {
          applying.current = false;
        }
      } else {
        camera.lookAt(p.target[0], p.target[1], p.target[2]);
      }
    },
    [get],
  );
  const go = useCallback(
    (to: CamPose, animate: boolean) => {
      if (animate && !prefersReducedMotion()) {
        tween.current = { from: current(to.target), to, t0: performance.now() };
      } else {
        tween.current = null;
        apply(to);
      }
      get().invalidate();
    },
    [get, current, apply],
  );

  // Near / far planes follow the model size.
  useLayoutEffect(() => {
    const { camera } = get();
    const { near, far } = clipRange(bounds.radius);
    camera.near = near;
    camera.far = far;
    camera.updateProjectionMatrix();
  }, [get, bounds.radius]);

  // Preset view: placed at once on mount, eased on every later press of a view button.
  useLayoutEffect(() => {
    const l = latest.current;
    go(viewPose(l.bounds, l.view, l.aspect), placed.current);
    placed.current = true;
  }, [viewToken, go]);

  // "Vừa khung": keep the angles, frame the whole model.
  useLayoutEffect(() => {
    if (lastFit.current === fitToken) return;
    lastFit.current = fitToken;
    const l = latest.current;
    const c = current(l.bounds.center);
    go(fitPose(l.bounds, c.theta, c.phi, l.aspect), true);
  }, [fitToken, current, go]);

  // A new result that changes the model size noticeably is re-framed from the user's angles.
  useLayoutEffect(() => {
    const prev = lastBounds.current;
    lastBounds.current = bounds;
    if (prev === null || prev === bounds || !shouldRefit(prev, bounds)) return;
    const c = current(bounds.center);
    go(fitPose(bounds, c.theta, c.phi, latest.current.aspect), true);
  }, [bounds, current, go]);

  // Resized canvas (wide layout, full screen, window): a camera still at its preset is framed again.
  useLayoutEffect(() => {
    if (Math.abs(lastAspect.current - aspect) < 1e-3) return;
    lastAspect.current = aspect;
    const l = latest.current;
    if (!placed.current || !l.autoFrame || tween.current) return;
    go(viewPose(l.bounds, l.view, aspect), false);
  }, [aspect, go]);

  useFrame((state) => {
    const tw = tween.current;
    if (!tw) return;
    const k = tweenProgress(performance.now() - tw.t0, TWEEN_MS);
    apply(blendPose(tw.from, tw.to, k));
    if (k >= 1) tween.current = null;
    else state.invalidate();
  });

  const lim = distanceLimits(bounds.radius);
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.12}
      minDistance={lim.min}
      maxDistance={lim.max}
      // The controls fire 'start' on pointer-down, before any movement: a plain click (marking a pile, clearing the
      // mark) must not release the view preset. The camera has left its preset only once the gesture really moves it
      // (a wheel zoom fires start → change → end, so it still counts).
      onStart={() => {
        gesture.current = true;
      }}
      onChange={() => {
        if (!gesture.current || applying.current) return;
        gesture.current = false;
        tween.current = null;
        onUserStart?.();
      }}
      onEnd={() => {
        gesture.current = false;
      }}
    />
  );
}

/**
 * Axis gizmo (bottom-right). Labels are the structural axes: three X = x, three Y = z, three Z = −y. Only the positive
 * axes are drawn, with small heads, so it reads as a compact compass rather than a CAD cube.
 * A click on an axis turns the camera (drei animates it around the orbit target); `onTurn` tells the view that the
 * camera has left its preset, so the view buttons release and a resize no longer snaps it back.
 * Public API frozen (the 4D scene imports it): Gizmo({ palette, onTurn }).
 */
export function Gizmo({ palette, onTurn }: { palette: Palette3D; onTurn?: () => void }) {
  const controls = useThree((st) => st.controls) as { target?: Vector3 } | null;
  const origin = useMemo(() => new Vector3(), []);
  const onTarget = useCallback(() => {
    onTurn?.();
    return controls?.target ?? origin;
  }, [controls, origin, onTurn]);
  return (
    <GizmoHelper alignment="bottom-right" margin={[48, 48]} onTarget={onTarget}>
      <GizmoViewport
        axisColors={[palette.bad, palette.accent, palette.ok]}
        labels={['x', 'z', '−y']}
        labelColor={palette.sheet}
        hideNegativeAxes
        axisHeadScale={0.7}
        // the heads are 0.7 of drei's size: a larger face in their 64 px texture keeps the axis letters legible
        font="700 23px 'JetBrains Mono', Consolas, monospace"
      />
    </GizmoHelper>
  );
}
