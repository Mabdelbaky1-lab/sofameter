// How a sink, a toilet, a shower or a bath is turned, and where the glass of a shower stands. No three.js in here:
// the 3D picture and the walker use the same numbers.
import type { Rect, Side } from '../plan/types.ts';
import type { Fixture, Home, Vec2 } from '../plan/home.ts';

/** The middle of the back on the plan, the size as seen from the front, and the rotation in degrees (0 = front faces south). */
export function fixtureFrame(f: Fixture): { back: Vec2; width: number; depth: number; rotationY: number } {
  const [x0, y0, x1, y1] = f.rect, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = x1 - x0, d = y1 - y0;
  switch (f.back) {
    case 'north': return { back: [cx, y0], width: w, depth: d, rotationY: 0 };
    case 'west': return { back: [x0, cy], width: d, depth: w, rotationY: 90 };
    case 'south': return { back: [cx, y1], width: w, depth: d, rotationY: 180 };
    case 'east': return { back: [x1, cy], width: d, depth: w, rotationY: 270 };
  }
}

const SIDES: readonly Side[] = ['north', 'east', 'south', 'west'];
const opposite: Record<Side, Side> = { north: 'south', south: 'north', east: 'west', west: 'east' };
/** The side at the left of somebody who stands in front and looks at the back. */
const leftOf: Record<Side, Side> = { north: 'west', west: 'south', south: 'east', east: 'north' };
const GLASS = 0.01;
const ENTRANCE = 0.56;
export const SCREEN_HEIGHT = 2;

const range = ({ rect: [x0, y0, x1, y1] }: Fixture, side: Side): Vec2 => (side === 'north' || side === 'south' ? [x0, x1] : [y0, y1]);
/** A strip along a side, from `near` to `far` outside the fixture. */
const strip = ({ rect: [x0, y0, x1, y1] }: Fixture, side: Side, lo: number, hi: number, near: number, far: number): Rect =>
  side === 'north' ? [lo, y0 - far, hi, y0 - near] : side === 'south' ? [lo, y1 + near, hi, y1 + far] : side === 'west' ? [x0 - far, lo, x0 - near, hi] : [x1 + near, lo, x1 + far, hi];
const besideMiddle = (f: Fixture, side: Side): Rect => { const [lo, hi] = range(f, side), middle = (lo + hi) / 2; return strip(f, side, middle - 0.05, middle + 0.05, 0.01, 0.08); };

/** The sides that stand against a wall. A wall with a window in it counts, unless something has to hang on it. */
function walledSides(home: Home, f: Fixture, toHang = false): Side[] {
  const { solids, blocks } = home.structure, walls = toHang ? solids : [...solids, ...blocks.filter(b => b.kind === 'sill').map(b => b.rect)];
  return SIDES.filter(side => { const s = besideMiddle(f, side); return walls.some(r => r[0] < s[2] && r[2] > s[0] && r[1] < s[3] && r[3] > s[1]); });
}

/** Points in the walls around a fixture, one for every side that stands against one. */
export const pointsInWalls = (home: Home, f: Fixture): Vec2[] => walledSides(home, f).map(side => middleOf(besideMiddle(f, side)));
const middleOf = ([x0, y0, x1, y1]: Rect): Vec2 => [(x0 + x1) / 2, (y0 + y1) / 2];

/** Where the pipe of a shower hangs: 0 = on the wall at its left, 1 = at its right, 2 = behind it. And a point in that wall. */
export function pipeOf(home: Home, f: Fixture): { place: number; point: Vec2 } {
  const walls = walledSides(home, f, true), left = leftOf[f.back], sides = [left, opposite[left], f.back], found = sides.findIndex(side => walls.includes(side)), place = found < 0 ? 2 : found;
  return { place, point: middleOf(besideMiddle(f, sides[place])) };
}

/** Glass panes on the sides of a shower that have no wall. The front keeps an entrance. */
export function showerScreens(home: Home, f: Fixture): Rect[] {
  if (f.kind !== 'shower') return [];
  const walls = walledSides(home, f), front = opposite[f.back];
  const free = SIDES.filter(s => s !== f.back && s !== front && !walls.includes(s)), panes = free.map(s => strip(f, s, ...range(f, s), -GLASS, 0));
  if (!walls.includes(front)) {
    const [lo, hi] = range(f, front), pane = hi - lo - ENTRANCE;
    // the front pane meets the side pane at the open corner
    if (pane >= 0.12) panes.push(free[0] === 'east' || free[0] === 'south' ? strip(f, front, hi - pane, hi, -GLASS, 0) : strip(f, front, lo, lo + pane, -GLASS, 0));
  }
  return panes;
}
