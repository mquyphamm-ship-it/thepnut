/**
 * Screen layout of the story labels of the load chapter (pure, px in canvas coordinates: x right, y down).
 *
 * Each label wants its default slot: centred, its bottom `offset` px above its anchor (the pointer then touches the
 * element). Labels are placed one after the other (the order is their priority: the selected one, then the beats as
 * they were told, so a new beat never moves a label already read). A label that would overlap a label already placed,
 * an overlay card over the canvas (chapter card, selection card, cut panel, legend, axis gizmo), the anchor of another
 * label (also of the labels still to come) or its own anchor is moved to the nearest free place — up, down, or sideways around what it hits — and stays
 * inside the canvas. A moved label is tied to its anchor by a leader (leaderOf). A label finds no place (it is hidden)
 * when the search runs out, when its anchor is off the canvas or under an overlay, or when it repeats a label of the
 * same beat whose anchor projects within a few px (the two struts or forces of a 2-pile cap seen from the side).
 * Labels keep last frame's place while it is free and not much worse than the best one, so they do not hop.
 */

/** Screen rectangle, px. */
export interface ScreenRect {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** A label on screen: its anchor (px), the size of its box (px), and its beat (labels of one beat may repeat). */
export interface LabelBox {
  x: number;
  y: number;
  w: number;
  h: number;
  group?: number;
}

/** Where a label goes: its offset from the default slot (px) and whether it is shown. */
export interface LabelSlot {
  dx: number;
  dy: number;
  shown: boolean;
}

export interface LayoutOptions {
  /** The canvas: every label stays inside it. */
  bounds: ScreenRect;
  /** Overlay cards over the canvas: no label goes under them, none points at an anchor under them. */
  obstacles?: readonly ScreenRect[];
  /**
   * Anchors no label may cover besides those of the labels themselves: the anchors of labels still to come (later
   * beats), so a label placed now leaves the point a later one will point at in view and never has to move for it.
   */
  anchors?: readonly (readonly [number, number])[];
  /** Gap between the default slot's bottom and the anchor, px (the pointer). */
  offset?: number;
  /** Clearance kept between a label and anything else, px. */
  gap?: number;
  /** Least distance from the canvas sides and bottom, px. */
  edge?: number;
  /** Least distance from the canvas top, px. */
  top?: number;
  /** Last frame's slots (same order): kept while free and not much worse than the best. */
  prev?: readonly (LabelSlot | null | undefined)[];
  /** Two labels of one beat whose anchors are this close (px, on both axes) are one label: the second is hidden. */
  duplicatePx?: number;
  /** Farthest a label moves from its default slot, px. */
  maxMove?: number;
}

const HIDDEN: LabelSlot = { dx: 0, dy: 0, shown: false };
/** Cost weights of a move: up is the natural place of a label, sideways and below come after. */
const UP = 1;
const DOWN = 1.35;
const SIDE = 1.15;
/** Cost of a leader that crosses a label already placed (or of a box over another label's leader). */
const CROSS = 160;
/** How much worse (cost) last frame's slot may be than the best before the label moves. */
const KEEP = 24;
/** Places tried per label before it gives up (hidden). */
const TRIES = 96;
/** Half-size of an anchor dot that labels keep clear of, px. */
const DOT = 3;

const fin = (v: number) => Number.isFinite(v);

const hit = (a: ScreenRect, o: ScreenRect, gap: number): boolean => a.l < o.r + gap && a.r > o.l - gap && a.t < o.b + gap && a.b > o.t - gap;

const inside = (x: number, y: number, o: ScreenRect, pad = 0): boolean => x >= o.l - pad && x <= o.r + pad && y >= o.t - pad && y <= o.b + pad;

/** The default slot of a label (centred, bottom `offset` px above the anchor), moved by (dx, dy). */
export function slotRect(box: LabelBox, dx: number, dy: number, offset = 8): ScreenRect {
  const l = box.x - box.w / 2 + dx;
  const b = box.y - offset + dy;
  return { l, t: b - box.h, r: l + box.w, b };
}

/** True when the segment a → b crosses the rectangle (Liang–Barsky). */
export function segmentHitsRect(ax: number, ay: number, bx: number, by: number, o: ScreenRect): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  return clip(-dx, ax - o.l) && clip(dx, o.r - ax) && clip(-dy, ay - o.t) && clip(dy, o.b - ay) && t0 <= t1;
}

/** Point of a rectangle nearest to (x, y): where a leader from the anchor meets the label box. */
const nearest = (x: number, y: number, o: ScreenRect): [number, number] => [Math.min(Math.max(x, o.l), o.r), Math.min(Math.max(y, o.t), o.b)];

/** How a label is tied to its anchor (coordinates in the box: its top-left corner at 0, 0). */
export type LabelLink =
  /** The box still sits `offset` px above the anchor: its pointer, at x, touches the element. */
  | { kind: 'pointer'; x: number }
  /** Moved away: a leader from the anchor (x, y) to the nearest point of the box, length px, angle deg clockwise from +x. */
  | { kind: 'leader'; x: number; y: number; length: number; angle: number };

/** Least distance between the pointer and a corner of the box, px (the corner radius). */
const POINTER_INSET = 10;

/** The pointer or the leader of a label in its slot; null when it is hidden. */
export function labelLink(box: LabelBox, slot: LabelSlot, offset = 8): LabelLink | null {
  if (!slot.shown) return null;
  const R = slotRect(box, slot.dx, slot.dy, offset);
  const ax = box.x - R.l;
  // shifted sideways only, with the anchor still under the box: the pointer moves over the anchor
  if (Math.abs(slot.dy) < 0.5 && ax >= POINTER_INSET - 1e-6 && ax <= box.w - POINTER_INSET + 1e-6) return { kind: 'pointer', x: ax };
  const [px, py] = nearest(box.x, box.y, R);
  const vx = px - box.x;
  const vy = py - box.y;
  return { kind: 'leader', x: ax, y: box.y - R.t, length: Math.hypot(vx, vy), angle: (Math.atan2(vy, vx) * 180) / Math.PI };
}

interface Placed {
  rect: ScreenRect;
  ax: number;
  ay: number;
  /** End of its leader on its box (its anchor when it sits in its default slot). */
  lx: number;
  ly: number;
}

/**
 * Slots of the labels (same order as `boxes`, the order of priority). A null box (anchor off screen, nothing to
 * measure yet) gets a hidden slot and blocks nothing.
 */
export function placeLabels(boxes: readonly (LabelBox | null)[], opts: LayoutOptions): LabelSlot[] {
  const offset = opts.offset ?? 8;
  const gap = opts.gap ?? 4;
  const edge = opts.edge ?? 4;
  const topPad = opts.top ?? 8;
  const dup = opts.duplicatePx ?? 16;
  const B = opts.bounds;
  const obstacles = opts.obstacles ?? [];
  const placed: Placed[] = [];
  const shownBoxes: LabelBox[] = [];

  return boxes.map((box, i) => {
    if (!box || ![box.x, box.y, box.w, box.h].every(fin) || !(box.w > 0) || !(box.h > 0)) return HIDDEN;
    // nothing to point at: an anchor off the canvas or under an overlay card
    if (!inside(box.x, box.y, B) || obstacles.some((o) => inside(box.x, box.y, o, 2))) return HIDDEN;
    // the same label again (one beat, anchors on top of each other)
    if (box.group !== undefined && shownBoxes.some((s) => s.group === box.group && Math.abs(s.x - box.x) < dup && Math.abs(s.y - box.y) < dup)) return HIDDEN;

    const maxMove = opts.maxMove ?? Math.max(160, 1.25 * box.w);
    const dot = (x: number, y: number): ScreenRect => ({ l: x - DOT, t: y - DOT, r: x + DOT, b: y + DOT });
    // anchors of the others (placed, still to come), but not those on its own (its own, a repeat of it)
    const others: (readonly [number, number])[] = [...boxes.map((o, j) => (o && j !== i ? ([o.x, o.y] as const) : null)).filter((o) => o !== null), ...(opts.anchors ?? [])];
    const dots = others.filter(([x, y]) => fin(x) && fin(y) && !(Math.abs(x - box.x) < dup && Math.abs(y - box.y) < dup)).map(([x, y]) => dot(x, y));
    // what this label must not cover: labels placed before it, overlays, the anchors of the others and its own
    const blockers: ScreenRect[] = [...placed.map((p) => p.rect), ...obstacles, ...dots, dot(box.x, box.y)];
    const fits = (R: ScreenRect) => R.l >= B.l + edge - 1e-6 && R.r <= B.r - edge + 1e-6 && R.t >= B.t + topPad - 1e-6 && R.b <= B.b - edge + 1e-6;
    const blockerOf = (R: ScreenRect) => blockers.find((o) => hit(R, o, gap)) ?? null;
    const crossings = (dx: number, dy: number): number => {
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
        // in its default slot: only its box can lie over another label's leader
        const R = slotRect(box, 0, 0, offset);
        return placed.filter((p) => segmentHitsRect(p.ax, p.ay, p.lx, p.ly, R)).length;
      }
      const R = slotRect(box, dx, dy, offset);
      const [px, py] = nearest(box.x, box.y, R);
      let n = 0;
      for (const p of placed) {
        if (segmentHitsRect(box.x, box.y, px, py, p.rect)) n++;
        if (segmentHitsRect(p.ax, p.ay, p.lx, p.ly, R)) n++;
      }
      return n;
    };
    const cost = (dx: number, dy: number) => (dy <= 0 ? -dy * UP : dy * DOWN) + Math.abs(dx) * SIDE + CROSS * crossings(dx, dy);
    const free = (dx: number, dy: number): boolean => {
      if (Math.hypot(dx, dy) > maxMove) return false;
      const R = slotRect(box, dx, dy, offset);
      return fits(R) && !blockerOf(R);
    };

    // best free place: a cheapest-first search over moves around whatever the label hits
    const queue: { dx: number; dy: number; c: number }[] = [];
    const seen = new Set<string>();
    const push = (dx: number, dy: number) => {
      const key = `${Math.round(dx)},${Math.round(dy)}`;
      if (seen.has(key) || Math.hypot(dx, dy) > maxMove) return;
      seen.add(key);
      queue.push({ dx, dy, c: cost(dx, dy) });
    };
    push(0, 0);
    // just below the anchor, so a label hemmed in from above finds it at once
    push(0, box.h + 2 * offset);
    let best: { dx: number; dy: number; c: number } | null = null;
    for (let n = 0; n < TRIES && queue.length; n++) {
      let k = 0;
      for (let j = 1; j < queue.length; j++) if (queue[j].c < queue[k].c) k = j;
      const c = queue.splice(k, 1)[0];
      const R = slotRect(box, c.dx, c.dy, offset);
      if (!fits(R)) {
        // back inside the canvas, keeping the other axis
        const sx = R.l < B.l + edge ? B.l + edge - R.l : R.r > B.r - edge ? B.r - edge - R.r : 0;
        const sy = R.t < B.t + topPad ? B.t + topPad - R.t : R.b > B.b - edge ? B.b - edge - R.b : 0;
        push(c.dx + sx, c.dy + sy);
        continue;
      }
      const o = blockerOf(R);
      if (!o) {
        best = c;
        break;
      }
      push(c.dx, c.dy + (o.t - gap - R.b)); // above it
      push(c.dx, c.dy + (o.b + gap - R.t)); // below it
      push(c.dx + (o.l - gap - R.r), c.dy); // left of it
      push(c.dx + (o.r + gap - R.l), c.dy); // right of it
    }
    let slot: LabelSlot = best ? { dx: best.dx, dy: best.dy, shown: true } : HIDDEN;
    // keep last frame's place while it is free and not much worse (or when the search found nothing better)
    const p = opts.prev?.[i];
    if (p && p.shown && (!best || Math.abs(p.dx - best.dx) > 0.5 || Math.abs(p.dy - best.dy) > 0.5) && free(p.dx, p.dy) && (!best || cost(p.dx, p.dy) <= best.c + KEEP)) {
      slot = { dx: p.dx, dy: p.dy, shown: true };
    }
    if (!slot.shown) return slot;
    const R = slotRect(box, slot.dx, slot.dy, offset);
    const moved = Math.abs(slot.dx) > 0.5 || Math.abs(slot.dy) > 0.5;
    const [lx, ly] = moved ? nearest(box.x, box.y, R) : [box.x, box.y];
    placed.push({ rect: R, ax: box.x, ay: box.y, lx, ly });
    shownBoxes.push(box);
    return slot;
  });
}

/** Screen bounds of projected points (px), null when none is given. */
export function screenSpan(points: readonly (readonly [number, number])[]): ScreenRect | null {
  if (!points.length) return null;
  let l = Infinity;
  let t = Infinity;
  let r = -Infinity;
  let b = -Infinity;
  for (const [x, y] of points) {
    l = Math.min(l, x);
    r = Math.max(r, x);
    t = Math.min(t, y);
    b = Math.max(b, y);
  }
  return { l, t, r, b };
}

/**
 * True when two anchors (three.js metres) line up with the eye within `maxAngle` rad: seen edge-on — the two struts
 * or the two force groups of a 2-pile cap from the side — their labels repeat each other at almost the same place
 * (perspective keeps them some px apart, too far for the screen test of placeLabels).
 */
export function edgeOn(a: readonly number[], b: readonly number[], eye: readonly number[], maxAngle = 0.2): boolean {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const m = [(a[0] + b[0]) / 2 - eye[0], (a[1] + b[1]) / 2 - eye[1], (a[2] + b[2]) / 2 - eye[2]];
  const ld = Math.hypot(d[0], d[1], d[2]);
  const lm = Math.hypot(m[0], m[1], m[2]);
  if (!(ld > 1e-9)) return true;
  if (!(lm > 1e-9)) return false;
  return Math.abs(d[0] * m[0] + d[1] * m[1] + d[2] * m[2]) / (ld * lm) >= Math.cos(maxAngle);
}
