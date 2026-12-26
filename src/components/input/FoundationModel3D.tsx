/**
 * "Mô hình móng 3D" of the input page (user request 26/12/2026: "Thêm mô hình móng 3D thể hiện vị trí cột, cọc"):
 * the cap (translucent, so the piles under it stay visible), the column and the piles at the coordinates entered, each
 * pile labelled P1…Pn with its x, y. No reinforcement, no struts: those belong to the analysis page.
 * Built from the same scene model as the analysis 3D view (buildSceneModel of the live result), so the geometry is the
 * engine's. The pile under the pointer is shared with the plan and the coordinate table (hover sync).
 * Views 3D · Bằng · Đứng ease the camera (OrbitControls with damping, axis gizmo bottom-right).
 *
 * InputPage lazy-loads this module (three.js stays out of the input chunk).
 */
import { Edges } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Scan } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { NeutralToneMapping } from 'three';
// drops only three's THREE.Clock deprecation warning (R3F creates a Clock on every Canvas mount)
import '../../app/threeConsole';
import { useDesign } from '../../app/store';
import { fmtInt, NBSP } from '../../core/format';
import { useStrings } from '../../i18n';
import { Card, IconButton, NumText, Segmented } from '../../ui';
import { FOV_DEG } from '../viewer3d/camera';
import { DomLabel } from '../viewer3d/DomLabel';
import { buildSceneModel, type BoxSpec, type PileSpec, type SceneModel } from '../viewer3d/model';
import type { View3D } from '../viewer3d/options';
import { usePalette, type Palette3D } from '../viewer3d/palette';
import { CameraRig, Gizmo, Lights } from '../viewer3d/parts';
import { canUseWebGL } from '../viewer3d/scene';
import { S3D } from '../viewer3d/strings';
import '../viewer3d/viewer3d.css';
import { STRINGS } from './strings';

const VIEWS: readonly View3D[] = ['3d', 'top', 'front'];
const signed = (v: number) => `${v < -0.5 ? '−' : ''}${fmtInt(Math.abs(v))}`;

export interface FoundationModel3DProps {
  /** Pile under the pointer (shared with the plan and the coordinate table). */
  hover: string | null;
  onHover: (id: string | null) => void;
}

export default function FoundationModel3D({ hover, onHover }: FoundationModel3DProps) {
  const s = useStrings(STRINGS);
  const s3 = useStrings(S3D);
  const palette = usePalette();
  const { result } = useDesign();
  const descId = `fm${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const model = useMemo(() => (result.ok ? buildSceneModel(result) : null), [result]);
  const [webgl] = useState(canUseWebGL);
  const [view, setView] = useState<View3D>('3d');
  const [atPreset, setAtPreset] = useState(true);
  const [viewToken, setViewToken] = useState(0);
  const [fitToken, setFitToken] = useState(0);
  const [touched, setTouched] = useState(false);

  const n = model?.piles.length ?? 0;
  const col = `${fmtInt(result.input.ac)}${NBSP}×${NBSP}${fmtInt(result.input.bc)}`;
  const dims = model ? `${fmtInt(model.L)} × ${fmtInt(model.B)} × ${fmtInt(model.H)}${NBSP}mm` : '';
  const hoverId = hover && model?.piles.some((p) => p.id === hover) ? hover : null;

  const onView = (v: View3D) => {
    setView(v);
    setAtPreset(true);
    setViewToken((t) => t + 1);
  };

  return (
    <Card
      className="ip-m3d"
      title={s.model3d}
      subtitle={model ? <NumText text={s.model3dSub(n, col)} /> : undefined}
      actions={
        model && webgl ? (
          <>
            <Segmented size="sm" ariaLabel={s.model3dViews} value={atPreset ? view : ('' as View3D)} options={VIEWS.map((v) => ({ value: v, label: s3.views[v] }))} onChange={onView} />
            <IconButton variant="ghost" size="sm" label={s.model3dFit} icon={<Scan size={14} strokeWidth={2} aria-hidden="true" />} onClick={() => setFitToken((t) => t + 1)} />
          </>
        ) : undefined
      }
      padded={false}
    >
      {!model ? (
        <p className="ip-m3d-empty" role="status">
          {s.model3dInvalid}
        </p>
      ) : !webgl ? (
        <p className="ip-m3d-empty" role="status">
          {s.model3dNoWebgl}
        </p>
      ) : (
        <div className="ip-m3d-stage v3" role="region" aria-label={s.model3d} aria-describedby={descId} onPointerDown={() => setTouched(true)}>
          <p id={descId} className="sr-only">
            {s.model3dAria(n, dims)}
          </p>
          <Canvas
            className="v3-canvas"
            aria-hidden="true"
            frameloop="demand"
            dpr={[1, 2]}
            flat
            camera={{ fov: FOV_DEG, near: 0.01, far: 500, position: [4, 3, 6] }}
            gl={{ antialias: true, alpha: true }}
            onCreated={({ gl }) => {
              gl.toneMapping = NeutralToneMapping;
            }}
          >
            <Lights palette={palette} />
            <Foundation model={model} palette={palette} hoverId={hoverId} onHover={onHover} colLabel={s.model3dColumn(col)} pileLabel={s.model3dPile} />
            <CameraRig
              bounds={model.bounds}
              view={view}
              viewToken={viewToken}
              fitToken={fitToken}
              autoFrame={atPreset}
              onUserStart={() => {
                setAtPreset(false);
                setTouched(true);
              }}
            />
            <Gizmo palette={palette} onTurn={() => setAtPreset(false)} />
          </Canvas>
          {!touched && (
            <p className="ip-m3d-hint" aria-hidden="true">
              {s.model3dHint}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

interface FoundationProps {
  model: SceneModel;
  palette: Palette3D;
  hoverId: string | null;
  onHover: (id: string | null) => void;
  colLabel: string;
  pileLabel: (x: string, y: string) => string;
}

/** Cap (translucent), column and piles (solid enough to read their positions through the cap), with labels. */
function Foundation({ model, palette, hoverId, onHover, colLabel, pileLabel }: FoundationProps) {
  const colTop: [number, number, number] = [model.column.center[0], model.column.center[1] + model.column.size[1] / 2 + 0.06, model.column.center[2]];
  return (
    <group>
      <Block box={model.cap} color={palette.concrete} edge={palette.edge} opacity={0.18} order={3} />
      <Block box={model.column} color={palette.concrete} edge={palette.edge} opacity={0.5} order={2} />
      {model.piles.map((p) => (
        <Pile key={p.id} pile={p} circular={model.circular} palette={palette} hot={p.id === hoverId} onHover={onHover} />
      ))}
      <DomLabel position={colTop} center className="v3-lbl ui-label3d ip-m3d-lbl" data={{ em: 'normal', st: 'col' }} parts={[{ text: colLabel }]} />
      {model.piles.map((p) => (
        <DomLabel
          key={`l${p.id}`}
          position={p.labelAt}
          center
          className="v3-lbl ui-label3d ip-m3d-lbl"
          data={{ em: p.id === hoverId ? 'hover' : 'normal', st: p.tension ? 'tension' : 'ok' }}
          parts={[{ text: '', className: 'dot' }, { tag: 'b', text: p.id }, { text: pileLabel(signed(p.x), signed(p.y)) }]}
        />
      ))}
    </group>
  );
}

function Block({ box, color, edge, opacity, order }: { box: BoxSpec; color: string; edge: string; opacity: number; order: number }) {
  return (
    <mesh position={box.center} renderOrder={order}>
      <boxGeometry args={box.size} />
      <meshStandardMaterial color={color} transparent opacity={opacity} depthWrite={false} roughness={0.9} metalness={0} />
      <Edges threshold={15} color={edge} />
    </mesh>
  );
}

function Pile({ pile, circular, palette, hot, onHover }: { pile: PileSpec; circular: boolean; palette: Palette3D; hot: boolean; onHover: (id: string | null) => void }) {
  const { center, size } = pile.box;
  const color = hot ? palette.accent : pile.tension ? palette.warn : palette.strut;
  return (
    <mesh
      position={center}
      renderOrder={1}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(pile.id);
      }}
      onPointerOut={() => onHover(null)}
    >
      {circular ? <cylinderGeometry args={[size[0] / 2, size[0] / 2, size[1], 40]} /> : <boxGeometry args={size} />}
      <meshStandardMaterial color={color} transparent opacity={hot ? 0.75 : 0.55} roughness={0.8} metalness={0} />
      <Edges threshold={15} color={hot ? palette.accent : palette.edge} />
    </mesh>
  );
}
