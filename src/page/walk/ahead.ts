// The door that Enter opens and closes: the one in front of somebody who walks.
import type { Home, Vec2 } from '../../plan/home.ts';
import type { PageStudio } from '../../scene/page.ts';

export type Walker = NonNullable<ReturnType<PageStudio['walker']>>;

/** An arm and one step, in metres, and how far beside the middle of the view a door may be, in degrees. */
const REACH = 2.2, BESIDE = 35;
/** The places along a doorway that are looked at. A wide one may begin in front of him and end far beside him. */
const ALONG = [0.1, 0.3, 0.5, 0.7, 0.9];

export function doorAhead({ doors }: Pick<Home, 'doors'>, { at, look, room }: Walker): string | null {
  let found: string | null = null, closest = REACH;
  for (const { id, kind, axis, s0, s1, faceA, faceB, rooms } of doors) {
    // a wall is between him and the door of another room. On a threshold he is in no room at all
    if (kind === 'open' || (room && !rooms.includes(room))) continue;
    for (const share of ALONG) {
      const along = s0 + (s1 - s0) * share, middle = (faceA + faceB) / 2, [x, y]: Vec2 = axis === 'x' ? [along, middle] : [middle, along];
      const dx = x - at[0] / 100, dy = y - at[1] / 100, far = Math.hypot(dx, dy);
      const aside = Math.abs(((((Math.atan2(dx, -dy) * 180) / Math.PI - look) % 360) + 540) % 360 - 180);
      if (far < closest && aside < BESIDE) { found = id; closest = far; }
    }
  }
  return found;
}
