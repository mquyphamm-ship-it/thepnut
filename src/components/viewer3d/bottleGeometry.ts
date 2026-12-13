/**
 * Bottle-shaped strut (tool 20/11, bottleW): an elliptical tube whose in-plane width w and out-of-plane width b
 * vary along the axis — from the C-C-T face (t = 0) through a bulge at mid-length to the C-C-C face (t = 1).
 * Local frame as CylinderGeometry: axis +Y (length L, centred), w along local X, b along local Z.
 * The pile-head end (t = 0) is at +L/2 so that the strut quaternion (+Y → top node → pile head) places it.
 */
import { BufferAttribute, BufferGeometry } from 'three';
import type { BottleProfile } from './model';

export function bottleWidths(p: BottleProfile, t: number): { w: number; b: number } {
  const s = Math.sin(Math.PI * t);
  return {
    w: p.w0 + (p.w1 - p.w0) * t + (p.wm - (p.w0 + p.w1) / 2) * s,
    b: p.b0 + (p.b1 - p.b0) * t + (p.bm - (p.b0 + p.b1) / 2) * s,
  };
}

export function createBottleGeometry(p: BottleProfile, length: number, rings = 32, sides = 28): BufferGeometry {
  const L = length > 0 && Number.isFinite(length) ? length : 1e-3;
  const pos = new Float32Array((rings + 1) * (sides + 1) * 3);
  let k = 0;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const y = L / 2 - t * L;
    const { w, b } = bottleWidths(p, t);
    const hw = Math.max(w, 1e-4) / 2;
    const hb = Math.max(b, 1e-4) / 2;
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      pos[k++] = Math.cos(a) * hw;
      pos[k++] = y;
      pos[k++] = Math.sin(a) * hb;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j;
      const b = a + sides + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
