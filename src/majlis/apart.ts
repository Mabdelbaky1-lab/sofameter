// Keeps the signs with the metres apart: in a small window many of them stand close together, and every number has to be read.
import type { Rect } from '../fit/types.ts';

/** A sign on a post, in pixels of the window. */
export interface Post {
  /** The place that the sign speaks of. */
  foot: readonly [number, number];
  /** Of the sign. */
  width: number;
  height: number;
}
/** How far a sign goes from its usual place, the upper end of its post. */
export interface Step { right: number; up: number }

/** Pixels between two signs, and from the post to the end of its sign. */
const GAP = 1, RIM = 4;

const inside = ([a0, b0, a1, b1]: Rect, [x0, y0, x1, y1]: Rect): boolean => a0 >= x0 && b0 >= y0 && a1 <= x1 && b1 <= y1;
/** The pixels that two boxes have in common. */
const common = ([a0, b0, a1, b1]: Rect, [x0, y0, x1, y1]: Rect): number => (
  Math.max(0, Math.min(a1, x1) - Math.max(a0, x0)) * Math.max(0, Math.min(b1, y1) - Math.max(b0, y0))
);

/**
 * A place for each sign from which it covers no other one, as near to its usual place as possible. `high` is the usual length of a post,
 * `frame` the window, and `others` is what lies over the picture. Those in front choose first; where somebody finds no place any more,
 * all choose once again, and that one first.
 */
export function apart(posts: readonly Post[], high: number, frame: Rect, others: readonly Rect[]): Step[] {
  let order = [...posts].sort((a, b) => b.foot[1] - a.foot[1]);
  for (let tries = posts.length; ; tries--) {
    const steps = new Map<Post, Step>(), taken: Rect[] = [], left: Post[] = [];
    for (const post of order) {
      const { step, box, covers } = placeOf(post, high, frame, taken, others);
      steps.set(post, step);
      taken.push(box);
      if (covers) left.push(post);
    }
    if (!left.length || !tries) return posts.map(post => steps.get(post)!);
    order = [left[0], ...order.filter(post => post !== left[0])];
  }
}

/** The nearest free place for a sign: a little aside, on a longer post, or hanging below. If there is none, the one where it covers the least. */
function placeOf({ foot: [x, y], width, height }: Post, high: number, frame: Rect, taken: readonly Rect[], others: readonly Rect[]) {
  const at = ({ right, up }: Step): Rect => [x + right - width / 2, y - high - up - height, x + right + width / 2, y - high - up];
  const step = { right: 0, up: 0 }, usual = at(step), stays = { step, box: usual, covers: 0 }, foot: Rect = [x, y, x, y];
  // where the place itself is out of the window, its sign stays with it, and so does a sign that nobody can see under the card
  if (!inside(foot, frame)) return stays;
  const near = [...taken, ...others.filter(other => !inside(usual, other) || !inside(foot, other))];
  // a sign goes just beside one of these. The window is seen from inside, so its sides change places
  const edges = [...near, [frame[2], frame[3], frame[0], frame[1]]], hanging = -(2 * high + height);
  const ups = [0, hanging, ...edges.flatMap(([, top, , bottom]) => [usual[3] - top + GAP, usual[1] - bottom - GAP])].filter(up => up >= 0 || up <= hanging);
  const rights = [0, ...edges.flatMap(([left, , right]) => [left - usual[2] - GAP, right - usual[0] + GAP])].filter(right => Math.abs(right) <= width / 2 - RIM);
  const places = ups.flatMap(up => rights.map(right => ({ right, up }))).map(step => ({ step, box: at(step) })).filter(({ box }) => inside(box, frame));
  const judged = places.map(place => ({ ...place, covers: near.reduce((sum, other) => sum + common(place.box, other), 0), far: Math.hypot(place.step.right, place.step.up) }));
  return judged.sort((a, b) => a.covers - b.covers || a.far - b.far)[0] ?? stays;
}
