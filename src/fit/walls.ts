// Boxes and walls seen from above. The rest of the solver only asks the questions answered here.
//
// Everything rests on one fact: for a fixed direction of the box, the places where its centre may not be because
// of one wall rectangle form a simple convex shape with at most eight sides. Its left and right border can be
// written down directly, so forbidden places need no trial and error.
import type { Rect } from './types.ts';

/** Half length, half width. The half length lies along the direction of the box. */
export type Half = readonly [number, number];
export interface Place { x: number; y: number; angle: number }

/**
 * Touching a wall is allowed. So that rounding cannot turn a touch into a collision, the search asks with half sizes that are
 * a hair smaller, …
 */
export const HAIR = 1e-7;
/** … and the exact check forgives a little more than that: a millionth of a centimetre. */
const TOUCH = 1e-6;
const FAR = 1e5;

/** Everything that is not covered by the rectangles, cut into rectangles: the walls around a floor. */
export function wallsAround(floor: readonly Rect[]): Rect[] {
  const lines = (a: 0 | 1) => Array.from(new Set([-FAR, FAR, ...floor.flatMap(r => [r[a], r[a + 2]])])).sort((p, q) => p - q);
  const xs = lines(0), ys = lines(1), nx = xs.length - 1, ny = ys.length - 1, wide = nx + 1;
  // how many rectangles lie on each cell: noted at their corners first, then added up along x and along y
  const cover = new Int32Array(wide * (ny + 1));
  for (const [x0, y0, x1, y1] of floor) {
    const i0 = xs.indexOf(x0), i1 = xs.indexOf(x1), j0 = ys.indexOf(y0) * wide, j1 = ys.indexOf(y1) * wide;
    cover[j0 + i0]++; cover[j0 + i1]--; cover[j1 + i0]--; cover[j1 + i1]++;
  }
  for (let k = 1; k < cover.length; k++) if (k % wide) cover[k] += cover[k - 1];
  for (let k = wide; k < cover.length; k++) cover[k] += cover[k - wide];
  // runs along x first, then equal runs below each other
  const walls: Rect[] = [];
  let above = new Map<string, Rect>();
  for (let j = 0; j < ny; j++) {
    const row = new Map<string, Rect>();
    for (let i = 0; i < nx; i++) {
      if (cover[j * wide + i]) continue;
      const from = i;
      while (i + 1 < nx && !cover[j * wide + i + 1]) i++;
      const key = `${from}|${i}`, wall = above.get(key) ?? [xs[from], ys[j], xs[i + 1], 0];
      wall[3] = ys[j + 1];
      if (!above.has(key)) walls.push(wall);
      row.set(key, wall);
    }
    above = row;
  }
  return walls;
}

/** The same walls cut the other way, into runs along y. What lies between two walls of one kind is covered by one of the other kind. */
export function wallsBothWays(floor: readonly Rect[]): Rect[] {
  const flip = ([a, b, c, d]: Rect): Rect => [b, a, d, c];
  const walls = wallsAround(floor), known = new Set(walls.map(String));
  return [...walls, ...wallsAround(floor.map(flip)).map(flip).filter(w => !known.has(String(w)))];
}

/** A box that is turned by some angle, seen from its centre. */
export interface Turned {
  /** How far it reaches to the right (and left), down (and up). */
  ex: number; ey: number;
  /** Height of the corner that lies farthest to the right, and how fast the right side recedes beyond and before it. */
  peak: number; beyond: number; before: number;
}

export function turned([a, b]: Half, angle: number): Turned {
  const [cos, sin] = direction(angle), c = Math.abs(cos), fast = sin / c, slow = c / sin;
  return {
    ex: a * c + b * sin, ey: a * sin + b * c,
    peak: cos < 0 ? b * c - a * sin : a * sin - b * c,
    beyond: cos < 0 ? slow : fast, before: cos < 0 ? fast : slow,
  };
}

/** Cosine and sine, exact for right angles. A box looks the same after half a turn, so the sine is never negative. */
export function direction(angle: number): [number, number] {
  const turn = ((angle % 180) + 180) % 180;
  return turn === 0 ? [1, 0] : turn === 90 ? [0, 1] : [Math.cos(turn * RAD), Math.sin(turn * RAD)];
}
export const RAD = Math.PI / 180;

/** How far the box reaches to the right somewhere between the heights h0 and h1. */
function reach(box: Turned, h0: number, h1: number): number {
  return h0 > box.peak ? box.ex - (h0 - box.peak) * box.beyond
    : h1 < box.peak ? box.ex - (box.peak - h1) * box.before
    : box.ex;
}

/**
 * The stretches of x between `left` and `right` where the centre of the box may be, for every y from y0 to y1:
 * [from, to, from, to, …].
 */
export function freeStretches(walls: readonly Rect[], box: Turned, y0: number, y1: number, left: number, right: number): number[] {
  count = 0;
  for (let k = 0; k < walls.length; k++) {
    const w = walls[k];
    if (y1 <= w[1] - box.ey || y0 >= w[3] + box.ey) continue;
    block(w[0] - reach(box, w[1] - y1, w[3] - y0), w[2] + reach(box, y0 - w[3], y1 - w[1]), left, right);
  }
  return unblocked(left, right);
}

/**
 * The stretches that are not certainly blocked: left out is only what one and the same wall blocks for every y from y0 to y1
 * and for both boxes. The forbidden places of one wall are convex, so then it also blocks everything in between.
 */
export function openStretches(
  walls: readonly Rect[], one: Turned, other: Turned, y0: number, y1: number, left: number, right: number,
): number[] {
  count = 0;
  const ey = Math.min(one.ey, other.ey);
  for (let k = 0; k < walls.length; k++) {
    const w = walls[k];
    if (y0 <= w[1] - ey || y1 >= w[3] + ey) continue;
    let near = Math.min(reach(one, w[1] - y0, w[3] - y0), reach(one, w[1] - y1, w[3] - y1));
    let far = Math.min(reach(one, y0 - w[3], y0 - w[1]), reach(one, y1 - w[3], y1 - w[1]));
    if (other !== one) {
      near = Math.min(near, reach(other, w[1] - y0, w[3] - y0), reach(other, w[1] - y1, w[3] - y1));
      far = Math.min(far, reach(other, y0 - w[3], y0 - w[1]), reach(other, y1 - w[3], y1 - w[1]));
    }
    block(w[0] - near, w[2] + far, left, right);
  }
  return unblocked(left, right);
}

/** Notes a blocked stretch, in order of the left ends. */
function block(from: number, to: number, left: number, right: number): void {
  if (from >= to || to <= left || from >= right) return;
  let at = count++;
  while (at > 0 && blocked[2 * at - 2] > from) { blocked[2 * at] = blocked[2 * at - 2]; blocked[2 * at + 1] = blocked[2 * at - 1]; at--; }
  blocked[2 * at] = from; blocked[2 * at + 1] = to;
}
function unblocked(left: number, right: number): number[] {
  const free: number[] = [];
  let x = left;
  for (let k = 0; k < count && x <= right; k++) {
    if (blocked[2 * k] >= x) free.push(x, blocked[2 * k]);
    x = Math.max(x, blocked[2 * k + 1]);
  }
  if (x <= right) free.push(x, right);
  return free;
}
let count = 0;
/** Room for the blocked stretches of one call. */
const blocked = new Float64Array(20_000);

/**
 * Can the box go from one place to the other in a straight line, turning evenly on the way, without cutting into a wall?
 * Exact for a move without turning. With turning, the box is made bigger by as much as its corners move,
 * and the move is halved until that is so little that it does not matter.
 */
export function glides(walls: readonly Rect[], half: Half, from: Place, to: Place): boolean {
  // only walls that the box can reach at some angle
  const far = Math.hypot(...half), x0 = Math.min(from.x, to.x) - far, x1 = Math.max(from.x, to.x) + far;
  const y0 = Math.min(from.y, to.y) - far, y1 = Math.max(from.y, to.y) + far;
  return passes(walls.filter(w => w[0] < x1 && w[2] > x0 && w[1] < y1 && w[3] > y0), half, from, to);
}
function passes(walls: readonly Rect[], [a, b]: Half, from: Place, to: Place): boolean {
  const turn = Math.abs(to.angle - from.angle) / 2 * RAD, sin = Math.sin(Math.min(turn, Math.PI / 2));
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, angle: (from.angle + to.angle) / 2 };
  if (!hits(walls, [a + b * sin, b + a * sin], middle.angle, from, to)) return true;
  if (sin * Math.max(a, b) < 0.002) return false;
  return passes(walls, [a, b], from, middle) && passes(walls, [a, b], middle, to);
}

/** Does the box touch the inside of a wall while its centre goes from one point to the other, always in the same direction? */
function hits(walls: readonly Rect[], [a, b]: Half, angle: number, from: Place, to: Place): boolean {
  const [cos, sin] = direction(angle), c = Math.abs(cos), ex = a * c + b * sin, ey = a * sin + b * c;
  const mx = to.x - from.x, my = to.y - from.y, mu = mx * cos + my * sin, mv = my * cos - mx * sin;
  for (let k = 0; k < walls.length; k++) {
    const w = walls[k], hx = (w[2] - w[0]) / 2, hy = (w[3] - w[1]) / 2;
    const x = from.x - (w[0] + w[2]) / 2, y = from.y - (w[1] + w[3]) / 2;
    // the box and the wall overlap as long as no side of either of them separates the two: four conditions on the time
    during[0] = 0; during[1] = 1;
    if (within(x, mx, hx + ex) && within(y, my, hy + ey)
      && within(x * cos + y * sin, mu, a + hx * c + hy * sin) && within(y * cos - x * sin, mv, b + hx * sin + hy * c)) return true;
  }
  return false;
}
/** Cuts the time down to the part where |at + speed * time| < limit. False when nothing is left. */
function within(at: number, speed: number, limit: number): boolean {
  limit -= TOUCH;
  if (speed === 0) return Math.abs(at) < limit;
  const p = (-limit - at) / speed, q = (limit - at) / speed;
  during[0] = Math.max(during[0], Math.min(p, q));
  during[1] = Math.min(during[1], Math.max(p, q));
  return during[0] < during[1];
}
const during = [0, 1];

/** By how much the box may become longer and wider at this place before it touches a wall. Negative: it already cuts into one. */
export function roomLeft(walls: readonly Rect[], [a, b]: Half, at: Place): number {
  const [cos, sin] = direction(at.angle), c = Math.abs(cos), ex = a * c + b * sin, ey = a * sin + b * c;
  let least = Infinity;
  for (let k = 0; k < walls.length; k++) {
    const w = walls[k], hx = (w[2] - w[0]) / 2, hy = (w[3] - w[1]) / 2;
    const x = at.x - (w[0] + w[2]) / 2, y = at.y - (w[1] + w[3]) / 2;
    const level = Math.max(Math.abs(x) - hx - ex, Math.abs(y) - hy - ey) / (c + sin);
    if (level >= least) continue;
    const gap = Math.max(level, Math.abs(x * cos + y * sin) - a - hx * c - hy * sin, Math.abs(y * cos - x * sin) - b - hx * sin - hy * c);
    if (gap < least) least = gap;
  }
  return 2 * least;
}
