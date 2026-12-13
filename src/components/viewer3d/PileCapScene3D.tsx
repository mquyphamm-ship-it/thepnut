/**
 * "Mô hình 3D" tab of the analysis page (spec §12, project_overview.md §4): React Three Fiber scene of the pile cap
 * drawn from the engine result —
 *   X-ray concrete (depthWrite = false) · bottle-shaped struts (quaternion setFromUnitVectors) coloured by their
 *   utilisation ratio · strut-and-tie model · bottom bars · bursting bars X / Y · bursting zone · section planes A–A /
 *   B–B (shared cut state of the 2D sections) · labels (pile, θ, C) · Auto-fix ghost.
 * Layers switch on the toolbar or with X (concrete) · B (bottle struts) · R (reinforcement) (spec §14); the views
 * 3D · Đứng · Cạnh · Bằng ease the camera (a jump with prefers-reduced-motion); OrbitControls with damping.
 * Corners of the canvas: pile chips top-left · mouse hint (or the Auto-fix changes) top-right · strut legend
 * bottom-left · axis gizmo bottom-right. A click on a pile, its strut or its chip marks the pile on every drawing.
 * Look: a soft studio light on a flat canvas with the neutral tone mapping (set once in onCreated; `flat` stays for the
 * colour management and R3F re-applies it only when the prop changes, so it survives resizes).
 *
 * DrawingCard lazy-loads this module: import('../viewer3d/PileCapScene3D').then((m) => ({ default: m.PileCapScene3D })).
 */
import { Canvas } from '@react-three/fiber';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { NeutralToneMapping } from 'three';
import { useHotkeys } from '../../app/hotkeys';
// drops only three's THREE.Clock deprecation warning (R3F creates a Clock on every Canvas mount)
import '../../app/threeConsole';
import { fmt, fmtInt } from '../../core/format';
import { useStrings } from '../../i18n';
import { useCuts } from '../drawings/cuts';
import type { DrawingViewProps } from '../drawings/types';
import { FOV_DEG } from './camera';
import { Hud3D } from './Hud3D';
import { buildSceneModel, type SceneModel } from './model';
import { toggleLayer, type Layer3D, type Layers3D, type View3D } from './options';
import { usePalette, type Palette3D } from './palette';
import { BarLayer, CameraRig, ConcreteLayer, CutLayer, GhostLayer, Gizmo, LabelLayer, Lights, StmLayer, StrutLayer, ZoneLayer, type PickProps } from './parts';
import { canUseWebGL, diffScene, ghostChanges, layerHotkeys, pickLayersChanged, pileChips, type GhostDiff } from './scene';
import { getScene3DState, setLayers3D, setView3D, setWide3D, useScene3DState } from './state';
import { S3D, type Strings3D } from './strings';
import { Toolbar3D } from './Toolbar3D';
import './viewer3d.css';

export interface PileCapScene3DProps extends DrawingViewProps {
  /** Controlled layers (default: the view's own state, kept while the page is open). */
  layers?: Layers3D;
  onLayersChange?: (layers: Layers3D) => void;
}

const fsSupported = () => typeof document !== 'undefined' && !!document.fullscreenEnabled;

export function PileCapScene3D({ result, ghost = null, highlightPileId = null, onPileClick, layers: layersProp, onLayersChange }: PileCapScene3DProps) {
  const s = useStrings(S3D);
  const palette = usePalette();
  const st = useScene3DState();
  const cutState = useCuts();
  const rootRef = useRef<HTMLDivElement>(null);
  const descId = `v3d${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  const [hover, setHover] = useState<string | null>(null);
  const layers = layersProp ?? st.layers;
  const updateLayers = useCallback(
    (fn: (l: Layers3D) => Layers3D) => {
      const controlled = !!(layersProp && onLayersChange);
      const prev = controlled && layersProp ? layersProp : getScene3DState().layers;
      const next = fn(prev);
      // A pile or strut hidden under the pointer (X / B pressed while hovering) sends no pointer-out: drop the hover.
      if (pickLayersChanged(prev, next)) setHover(null);
      if (controlled) onLayersChange?.(next);
      else setLayers3D(next);
    },
    [layersProp, onLayersChange],
  );
  useHotkeys(layerHotkeys(updateLayers));

  // ── models (pure math on the engine result) ──
  const model = useMemo(() => buildSceneModel(result), [result]);
  const cuts = useMemo(() => (layers.cuts ? (buildSceneModel(result, cutState)?.cuts ?? null) : null), [result, cutState, layers.cuts]);
  const ghostModel = useMemo(() => (ghost && ghost.ok ? buildSceneModel(ghost) : null), [ghost]);
  const diff = useMemo(() => (model && ghostModel ? diffScene(model, ghostModel) : null), [model, ghostModel]);
  const changes = useMemo(() => (ghost ? ghostChanges(result, ghost, s) : []), [result, ghost, s]);
  const chips = useMemo(() => (model ? pileChips(model) : []), [model]);

  // ── interaction state ──
  const [activeView, setActiveView] = useState<View3D | null>(st.view);
  const [viewToken, setViewToken] = useState(0);
  const [fitToken, setFitToken] = useState(0);
  const [touched, setTouched] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [webgl] = useState(canUseWebGL);
  const [fullscreen, setFullscreen] = useState(false);
  const hoverId = hover && model?.piles.some((p) => p.id === hover) ? hover : null;

  useEffect(() => {
    const onChange = () => setFullscreen(!!rootRef.current && document.fullscreenElement === rootRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const pick = useMemo<PickProps>(() => ({ onPick: onPileClick, onHover: setHover }), [onPileClick]);

  const onView = (v: View3D) => {
    setView3D(v);
    setActiveView(v);
    setViewToken((t) => t + 1);
  };
  /** The user moved the camera away from the preset (orbit, pan, zoom, axis gizmo). */
  const onCameraLeave = () => {
    setActiveView(null);
    setTouched(true);
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void rootRef.current?.requestFullscreen?.().catch(() => undefined);
  };

  if (!model) {
    return (
      <div className="v3" data-invalid="">
        <p className="v3-empty" role="status">
          {s.invalid}
        </p>
      </div>
    );
  }

  const summary = s.model(fmtInt(model.L), fmtInt(model.B), fmtInt(model.H), model.piles.length, fmt(model.maxStrutRatio, 2));

  return (
    <div ref={rootRef} className="v3" data-an-wide={st.wide ? '' : undefined} data-fs={fullscreen ? '' : undefined}>
      <Toolbar3D
        s={s}
        layers={layers}
        onToggleLayer={(k: Layer3D) => updateLayers((l) => toggleLayer(l, k))}
        activeView={activeView}
        onView={onView}
        onFit={() => setFitToken((t) => t + 1)}
        wide={st.wide}
        onWide={() => setWide3D(!st.wide)}
        fullscreen={fsSupported() ? fullscreen : null}
        onFullscreen={toggleFullscreen}
        layersOpen={layersOpen}
        onLayersOpen={setLayersOpen}
      />
      <div
        className="v3-stage"
        role="region"
        aria-label={s.region}
        aria-describedby={descId}
        data-hover={hoverId && onPileClick ? '' : undefined}
        onPointerDown={() => {
          setTouched(true);
          setLayersOpen(false);
        }}
      >
        <p id={descId} className="sr-only">
          {summary}
          {highlightPileId ? ` ${s.marked(highlightPileId)}.` : ''}
        </p>
        {webgl ? (
          <Canvas
            className="v3-canvas"
            aria-hidden="true"
            frameloop="demand"
            dpr={[1, 2]}
            flat
            camera={{ fov: FOV_DEG, near: 0.01, far: 500, position: [4, 3, 6] }}
            gl={{ antialias: true, alpha: true }}
            onCreated={({ gl }) => {
              gl.localClippingEnabled = true;
              gl.toneMapping = NeutralToneMapping;
            }}
            onPointerMissed={(e) => {
              // a left click on empty space unmarks the pile (not the right click that starts a pan)
              if (e.type === 'click' && highlightPileId && onPileClick) onPileClick(highlightPileId);
            }}
            fallback={<p className="v3-empty">{s.noWebgl}</p>}
          >
            <Scene
              model={model}
              cuts={cuts}
              ghostModel={ghostModel}
              diff={diff}
              layers={layers}
              highlightId={highlightPileId}
              hoverId={hoverId}
              pick={pick}
              s={s}
              palette={palette}
            />
            <CameraRig
              bounds={model.bounds}
              view={st.view}
              viewToken={viewToken}
              fitToken={fitToken}
              autoFrame={activeView !== null}
              onUserStart={onCameraLeave}
            />
            <Gizmo palette={palette} onTurn={onCameraLeave} />
          </Canvas>
        ) : (
          <p className="v3-empty" role="status">
            {s.noWebgl}
          </p>
        )}
        <Hud3D
          s={s}
          chips={chips}
          highlightId={highlightPileId}
          onChip={onPileClick}
          onChipHover={setHover}
          ghost={ghostModel !== null}
          changes={changes}
          hint={webgl && !touched}
        />
      </div>
    </div>
  );
}

interface SceneProps {
  model: SceneModel;
  cuts: SceneModel['cuts'] | null;
  ghostModel: SceneModel | null;
  diff: GhostDiff | null;
  layers: Layers3D;
  highlightId: string | null;
  hoverId: string | null;
  pick: PickProps;
  s: Strings3D;
  palette: Palette3D;
}

/** Everything inside the canvas but the camera rig and the gizmo. */
function Scene({ model, cuts, ghostModel, diff, layers, highlightId, hoverId, pick, s, palette }: SceneProps) {
  return (
    <>
      <Lights palette={palette} />
      {layers.bottom && (
        <>
          <BarLayer group={model.bottomX} color={palette.bottom} />
          <BarLayer group={model.bottomY} color={palette.bottom} />
        </>
      )}
      {layers.burstL && <BarLayer group={model.burstX} color={palette.burstL} />}
      {layers.burstB && <BarLayer group={model.burstY} color={palette.burstB} />}
      {layers.concrete && <ConcreteLayer model={model} palette={palette} highlightId={highlightId} hoverId={hoverId} pick={pick} />}
      {layers.strut && <StrutLayer model={model} palette={palette} highlightId={highlightId} hoverId={hoverId} pick={pick} />}
      {layers.zone && model.zone && <ZoneLayer zone={model.zone} palette={palette} />}
      {layers.stm && <StmLayer model={model} palette={palette} highlightId={highlightId} />}
      {layers.cuts && cuts && <CutLayer cuts={cuts} palette={palette} />}
      <LabelLayer model={model} labels={layers.labels} highlightId={highlightId} hoverId={hoverId} s={s} />
      {ghostModel && diff && <GhostLayer ghost={ghostModel} diff={diff} layers={layers} palette={palette} />}
    </>
  );
}
