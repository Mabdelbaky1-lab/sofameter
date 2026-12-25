// How high the walls stand in each way of looking at a home, so that every room can be seen from outside. No drawing happens here.
import type { WallPart } from '../geometry/parts.ts';
import type { Vec3 } from '../design/types.ts';
import type { Vec2 } from '../plan/home.ts';

/** What is left of a wall on the side of the viewer. */
export const LOW = 0.34;
/** Walls between rooms. The view from above cuts all walls here. */
export const INNER = 1.1;
/** A wall between rooms that hides the selected piece. */
export const HIDING = 0.3;
/** A wall changes when the camera has passed it by about three degrees, so that it does not flicker. */
const PASSED = 0.05;

/** Walls behind the home stay whole. Those on the side of the viewer, those between rooms and among these the ones that hide the selected
 *  piece are cut at these heights, in metres. */
export interface Sides { near: number; inner: number; hiding: number }
export const SIDES: Sides = { near: LOW, inner: INNER, hiding: HIDING };
/** "whole": as built. A number: everything cut at this height, in metres. */
export type Cut = 'whole' | number | Sides;

/** All heights that a part can get in one way of looking, so that both are ready before the camera turns. */
export function heightsOf(part: WallPart, cut: Cut): number[] {
  const heights = cut === 'whole' ? [part.height] : typeof cut === 'number' ? [cut] : part.out ? [part.height, cut.near] : [cut.inner, cut.hiding];
  return heights.map(h => Math.min(h, part.height));
}

/** The height of a part when the camera stands in the direction `towards` (level, length 1). `now`: the height it has. */
export function heightFrom(part: WallPart, cut: Cut, towards: Vec2, now: number, hides: boolean): number {
  const [first, second] = heightsOf(part, cut);
  if (typeof cut !== 'object') return first;
  if (!part.out) return hides ? second : first;
  const facing = part.out[0] * towards[0] + part.out[1] * towards[1];
  return facing > PASSED ? second : facing < -PASSED ? first : now === second ? second : first;
}

/** Does a part of the walls stand between the eye and one of the points? */
export function isBetween(part: WallPart, height: number, eye: Vec3, points: readonly Vec3[]): boolean {
  return points.some(point => part.blocks.some(({ rect: [x0, y0, x1, y1] }) => {
    let from = 0, to = 1;
    for (const [a, b, low, high] of [[eye[0], point[0], x0, x1], [eye[2], point[2], y0, y1], [eye[1], point[1], 0, height]]) {
      if (Math.abs(b - a) < 1e-9) { if (a <= low || a >= high) return false; continue; }
      const t0 = (low - a) / (b - a), t1 = (high - a) / (b - a);
      from = Math.max(from, Math.min(t0, t1)); to = Math.min(to, Math.max(t0, t1));
    }
    return to - from > 1e-6;
  }));
}
