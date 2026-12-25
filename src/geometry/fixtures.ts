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

const opposite: Record<Side, Side> = { north: 'south', south: 'north', east: 'west', west: 'east' };
const GLASS = 0.01;
const ENTRANCE = 0.56;
export const SCREEN_HEIGHT = 2;

/** Glass panes on the sides of a shower that have no wall. The front keeps an entrance. */
export function showerScreens(home: Home, f: Fixture): Rect[] {
  if (f.kind !== 'shower') return [];
  const [x0, y0, x1, y1] = f.rect;
  const strip = (side: Side, lo: number, hi: number, near: number, far: number): Rect =>
    side === 'north' ? [lo, y0 - far, hi, y0 - near] : side === 'south' ? [lo, y1 + near, hi, y1 + far] : side === 'west' ? [x0 - far, lo, x0 - near, hi] : [x1 + near, lo, x1 + far, hi];
  const range = (side: Side): Vec2 => (side === 'north' || side === 'south' ? [x0, x1] : [y0, y1]);
  const walled = (side: Side): boolean => {
    const [lo, hi] = range(side), middle = (lo + hi) / 2, s = strip(side, middle - 0.05, middle + 0.05, 0.01, 0.08);
    return home.structure.solids.some(r => r[0] < s[2] && r[2] > s[0] && r[1] < s[3] && r[3] > s[1]);
  };
  const front = opposite[f.back], sides = (['north', 'east', 'south', 'west'] as Side[]).filter(s => s !== f.back && s !== front);
  const free = sides.filter(s => !walled(s)), panes = free.map(s => strip(s, ...range(s), -GLASS, 0));
  if (!walled(front)) {
    const [lo, hi] = range(front), pane = hi - lo - ENTRANCE;
    // the front pane meets the side pane at the open corner
    if (pane >= 0.12) panes.push(free[0] === 'east' || free[0] === 'south' ? strip(front, hi - pane, hi, -GLASS, 0) : strip(front, lo, lo + pane, -GLASS, 0));
  }
  return panes;
}
