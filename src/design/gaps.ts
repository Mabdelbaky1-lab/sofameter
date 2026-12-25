// How much room is left beside a piece of furniture.
import type { Home } from '../plan/home.ts';
import type { Side } from '../plan/types.ts';
import type { FurnitureItem } from './types.ts';

export interface Gap {
  /** The side of the piece it starts at, on the plan. */
  side: Side;
  /** Plan centimetres. The line starts where the way is shortest: in the middle of the side when it is the same everywhere. */
  from: [number, number];
  to: [number, number];
  /** Whole centimetres, rounded down. */
  cm: number;
  /** What stands at the other end. */
  at: { kind: 'wall' | 'item' | 'fixture'; id: string | null };
}

/** The free way on all four sides, up to the next wall, fixture or piece: the shortest one over the whole width of that side, because
 *  the real piece touches there first. Rugs and what hangs above the piece do not count. A piece that is turned a little is measured from
 *  its outermost corners. */
export function gapsOf(item: FurnitureItem, items: readonly FurnitureItem[], home: Home): Gap[] {
  void item; void items; void home;
  return []; // STEP 1 ONLY
}
/** The two gaps the page shows: along the last movement; without one, the smaller pair. */
export function shownGaps(gaps: readonly Gap[], moved: 'x' | 'y' | null): Gap[] {
  void moved;
  return gaps.slice(0, 2); // STEP 1 ONLY
}
