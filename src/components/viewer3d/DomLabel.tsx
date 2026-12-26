/**
 * Screen-space text label of a 3D point for the R3F scenes (analysis viewer and BIM viewport): a plain DOM element
 * appended next to the canvas and moved every rendered frame.
 *
 * Replaces drei <Html>, which mounts a separate React root per label and unmounts it synchronously from the canvas'
 * cleanup. Under React 19 that unmount runs inside the app's commit ("Attempted to synchronously unmount a root while
 * React was already rendering"), then fails with a removeChild NotFoundError when a 3D view with labels closes (tab
 * switch, route change). The labels are text only, so no React root is needed: the element and its text runs are
 * written directly (textContent, never HTML).
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { screenOf } from './camera';

/** One text run of a label. */
export interface LabelPart {
  text: string;
  tag?: 'b' | 'span';
  className?: string;
  /** Writes the braced subscripts of the text ("T_{in}") as <sub> elements. */
  rich?: boolean;
}

/** Appends `text` to `e`, "_{…}" runs as <sub> (text only, never HTML). */
function appendRich(e: HTMLElement, text: string) {
  const re = /_\{([^}]*)\}/g;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > at) e.appendChild(document.createTextNode(text.slice(at, m.index)));
    const sub = document.createElement('sub');
    sub.textContent = m[1];
    e.appendChild(sub);
    at = m.index + m[0].length;
  }
  if (at < text.length) e.appendChild(document.createTextNode(text.slice(at)));
}

export interface DomLabelProps {
  position: readonly [number, number, number];
  /** Class of the label box (styled by the viewer's CSS). */
  className: string;
  parts: readonly LabelPart[];
  /** Centres the box on the point (else its top-left corner sits on it; the CSS may offset it). */
  center?: boolean;
  /** z-index of the nearest and of the farthest label (drei Html's zIndexRange). */
  zIndexRange?: readonly [number, number];
  /** Class of the positioned wrapper. */
  wrapperClass?: string;
  /** data-* attributes of the box (e.g. { em: 'focus', st: 'ok' }). */
  data?: Readonly<Record<string, string>>;
}

const tmp = new THREE.Vector3();

/** Everything the label's DOM is built from (serialised: parts and data are new objects at each render). */
type Content = [className: string, wrapperClass: string, center: boolean, data: Readonly<Record<string, string>> | null, parts: readonly LabelPart[]];

/** Builds the positioned wrapper and the label box (text runs written with textContent). */
function buildLabel([className, wrapperClass, center, data, parts]: Content): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.className = wrapperClass;
  wrap.style.cssText = 'position:absolute;top:0;left:0;pointer-events:none;';
  const box = document.createElement('div');
  box.className = className;
  box.style.position = 'absolute';
  if (center) box.style.transform = 'translate3d(-50%,-50%,0)';
  if (data) for (const [k, v] of Object.entries(data)) box.dataset[k] = v;
  for (const p of parts) {
    const e = document.createElement(p.tag ?? 'span');
    if (p.rich) appendRich(e, p.text);
    else e.textContent = p.text;
    if (p.className) e.className = p.className;
    box.appendChild(e);
  }
  wrap.appendChild(box);
  return wrap;
}

export function DomLabel({ position, className, parts, center = false, zIndexRange = [30, 0], wrapperClass, data }: DomLabelProps) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const group = useRef<THREE.Group>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  /** Last placement, carried over when the content changes (the label is rebuilt) so it never blinks. */
  const placed = useRef({ display: 'none', transform: '', zIndex: '' });

  // Built next to the canvas (its parent is the positioned container R3F creates), rebuilt when the content changes,
  // removed with the scene.
  const content = JSON.stringify([className, wrapperClass ?? '', center, data ?? null, parts] satisfies Content);
  useLayoutEffect(() => {
    const target = gl.domElement.parentNode;
    if (!target) return;
    const wrap = buildLabel(JSON.parse(content) as Content);
    const p = placed.current;
    wrap.style.display = p.display;
    wrap.style.transform = p.transform;
    wrap.style.zIndex = p.zIndex;
    target.appendChild(wrap);
    wrapRef.current = wrap;
    invalidate();
    return () => {
      wrap.remove();
      if (wrapRef.current === wrap) wrapRef.current = null;
    };
  }, [gl, content, invalidate]);

  const [zNear, zFar] = zIndexRange;
  useFrame(() => {
    const g = group.current;
    const wrap = wrapRef.current;
    if (!g || !wrap) return;
    // useFrame runs before gl.render(), where three refreshes the world matrices: on the first frame after a label (or
    // a camera move) they are still stale (identity for a new group), so every label would project to the origin and,
    // with frameloop="demand", stay there until the next interaction. Refresh the label's and the camera's chain first.
    g.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    tmp.setFromMatrixPosition(g.matrixWorld).project(camera);
    const s = screenOf(tmp, size.width, size.height);
    const p = placed.current;
    if (s.visible) {
      p.display = '';
      p.transform = `translate3d(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px,0)`;
      p.zIndex = String(Math.round(zNear + (zFar - zNear) * s.depth));
    } else {
      p.display = 'none';
    }
    wrap.style.display = p.display;
    wrap.style.transform = p.transform;
    wrap.style.zIndex = p.zIndex;
  });

  return <group ref={group} position={position as [number, number, number]} />;
}
