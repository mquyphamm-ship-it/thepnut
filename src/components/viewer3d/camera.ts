/**
 * Camera math of the 3D view (pure): preset view angles, framing a box, and the easing of view changes.
 * Spherical angles follow three.js Spherical / OrbitControls: offset = r·(sinφ·sinθ, cosφ, sinφ·cosθ) from the target.
 */
import type { V3 } from './model';
import type { View3D } from './options';

/** Vertical field of view, degrees (the 2-pile tool uses 30°). */
export const FOV_DEG = 30;
/** View change duration, ms (ease-out, no overshoot). */
export const TWEEN_MS = 400;

/**
 * 3D = the tool's iso angle (from the front-left, above) · Đứng = elevation on the XZ plane, seen from −y, x to the right ·
 * Cạnh = side elevation seen from +x, y to the right · Bằng = plan from above, x to the right, y up.
 */
export const VIEW_ANGLES: Record<View3D, { theta: number; phi: number }> = {
  '3d': { theta: -0.62, phi: 1.12 },
  front: { theta: 0, phi: Math.PI / 2 },
  side: { theta: Math.PI / 2, phi: Math.PI / 2 },
  top: { theta: 0, phi: 0.001 },
};

export function offsetFromSpherical(r: number, theta: number, phi: number): V3 {
  const s = Math.sin(phi);
  return [r * s * Math.sin(theta), r * Math.cos(phi), r * s * Math.cos(theta)];
}

export function sphericalFromOffset(o: V3): { r: number; theta: number; phi: number } {
  const r = Math.hypot(o[0], o[1], o[2]);
  if (!(r > 0)) return { r: 0, theta: 0, phi: Math.PI / 2 };
  return { r, theta: Math.atan2(o[0], o[2]), phi: Math.acos(Math.min(1, Math.max(-1, o[1] / r))) };
}

/** Camera axes for a view direction, as Object3D.lookAt builds them with up = +Y. */
export function cameraBasis(theta: number, phi: number): { right: V3; up: V3; back: V3 } {
  const back = offsetFromSpherical(1, theta, phi);
  const right: V3 = [Math.cos(theta), 0, -Math.sin(theta)];
  const up: V3 = [
    back[1] * right[2] - back[2] * right[1],
    back[2] * right[0] - back[0] * right[2],
    back[0] * right[1] - back[1] * right[0],
  ];
  return { right, up, back };
}

/**
 * Distance from `center` at which a perspective camera looking along (θ, φ) sees the whole box [min, max]
 * with a margin (1.08 = 8 % free on the tighter side).
 */
export function fitDistance(min: V3, max: V3, center: V3, theta: number, phi: number, fovDeg: number, aspect: number, margin = 1.08): number {
  const { right, up, back } = cameraBasis(theta, phi);
  const tanV = Math.tan((fovDeg * Math.PI) / 360) / margin;
  const tanH = tanV * (aspect > 0 && Number.isFinite(aspect) ? aspect : 1);
  let d = 0;
  for (const x of [min[0], max[0]]) {
    for (const y of [min[1], max[1]]) {
      for (const z of [min[2], max[2]]) {
        const rx = x - center[0];
        const ry = y - center[1];
        const rz = z - center[2];
        const dx = rx * right[0] + ry * right[1] + rz * right[2];
        const dy = rx * up[0] + ry * up[1] + rz * up[2];
        const dz = rx * back[0] + ry * back[1] + rz * back[2];
        d = Math.max(d, Math.abs(dx) / tanH + dz, Math.abs(dy) / tanV + dz);
      }
    }
  }
  return d > 0 && Number.isFinite(d) ? d : 1;
}

/** Ease-out cubic: fast start, gentle stop, never overshoots. */
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

/** Interpolates an angle along the shorter arc. */
export function lerpAngle(a: number, b: number, t: number): number {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}

/** Interpolates a distance geometrically (a zoom feels even at every scale). */
export function lerpDistance(a: number, b: number, t: number): number {
  if (!(a > 0) || !(b > 0)) return a + (b - a) * t;
  return a * Math.pow(b / a, t);
}

/**
 * Screen position (px from the top-left of a w × h viewport) of a point projected to normalised device coordinates,
 * its depth 0 (near plane) … 1 (far plane), and whether it is in front of the camera within the clip range.
 */
export function screenOf(ndc: { x: number; y: number; z: number }, w: number, h: number): { x: number; y: number; visible: boolean; depth: number } {
  const visible = Number.isFinite(ndc.x) && Number.isFinite(ndc.y) && ndc.z >= -1 && ndc.z <= 1;
  return { x: ((ndc.x + 1) / 2) * w, y: ((1 - ndc.y) / 2) * h, visible, depth: (ndc.z + 1) / 2 };
}
