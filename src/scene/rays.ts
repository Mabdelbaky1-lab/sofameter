// Where the light of the sky comes from in each picture of a sum, and how much of it reaches the floor of a home. With this the simple
// light of a moving picture is as bright as the soft light at rest, in a wide hall as well as in a cupboard. No drawing happens here.
import type { Vec3 } from '../design/types.ts';
import type { Room } from '../plan/home.ts';
import type { Rect } from '../plan/types.ts';

/** Pictures in a whole sum. */
export const FULL = 64;

/** Numbers that are spread evenly, however many of them are used. */
export function halton(index: number, base: number): number {
  let part = 1, sum = 0;
  for (let i = index; i > 0; i = Math.floor(i / base)) { part /= base; sum += part * (i % base); }
  return sum;
}

/** The ray of the sky in picture number `index` (0, 1, 2 …). `strength`: of a sky with the strength 1. `spares`: walls do not stop it. */
export function skyRay(index: number, inside: boolean): { way: Vec3; strength: number; spares: boolean } {
  const n = index + 1, round = halton(n, 13) * Math.PI * 2, part = halton(n, 11);
  // outside it comes from above, in a room walls, floor and ceiling give some back as well
  const y = inside ? 1 - 2 * part : 0.06 + 0.94 * part, flat = Math.sqrt(1 - y * y), x = flat * Math.cos(round), z = flat * Math.sin(round);
  if (!inside) return { way: [x, y, z], strength: 1, spares: false };
  // a room without a window would be black if walls stopped all of this light, and a ceiling would show the shadows of single rays
  return { way: [x, y, z], strength: (y > 0 ? 0.8 + 0.42 * y : 1.2 - 0.25 * y) * Math.max(0.35, 1 + 0.26 * z + 0.12 * x), spares: y < 0 || n % 3 !== 0 };
}

const RAYS = { outside: Array.from({ length: FULL }, (_, i) => skyRay(i, false)), inside: Array.from({ length: FULL }, (_, i) => skyRay(i, true)) };

/** A piece of a wall: its place, and from which height to which it goes. */
export interface Piece { rect: Rect; from: number; to: number }

/** A place that light falls on, in metres, and the way it looks. */
export interface Spot { at: Vec3; out: Vec3 }

/** The mean light of the sky at these places between walls, for a sky with the strength 1. The ground under a free sky gets about a half
 *  of it. Floors and ceilings stop nothing. `every`: with every second, fourth … ray of a sum it is less exact, but faster. */
export function openness(spots: readonly Spot[], walls: readonly Piece[], inside: boolean, every = 1): number {
  let sum = 0;
  for (let i = 0; i < FULL; i += every) {
    const { way, strength, spares } = RAYS[inside ? 'inside' : 'outside'][i]!;
    for (const { at, out } of spots) {
      const light = way[0] * out[0] + way[1] * out[1] + way[2] * out[2];
      if (light > 0 && (spares || !walls.some(wall => stops(wall, at, way)))) sum += light * strength;
    }
  }
  return spots.length ? (sum * every) / FULL / spots.length : 0;
}

/** How much light of the sky reaches the floor, the walls and the ceiling of a room, on average. */
export interface Reach { floor: number; wall: number; ceiling: number }

/** A few places on each piece of a floor or a wall, every second ray and only the walls within so many metres have to do for a whole room.
 *  A large home has hundreds of these places. */
const ON_FLOOR = [[0.15, 0.3], [0.7, 0.15], [0.5, 0.5], [0.3, 0.85], [0.85, 0.7]] as const, ON_WALL = [[0.3, 0.3], [0.7, 0.7]] as const, EVERY = 2, NEAR = 4;
/** The share of the light that is gone when furniture covers the whole floor. */
const HELD = { outside: { floor: 0.3, wall: 0 }, inside: { floor: 0.5, wall: 0.85 } };

/** The mean light at places that look the same way. With every second ray it is a little too high or too low, just as much as at a place
 *  without walls, so this can be put right. */
function meanLight(spots: readonly Spot[], walls: readonly Piece[], inside: boolean): number {
  const free: Spot[] = [{ at: [0, 0, 0], out: spots[0]!.out }];
  return (openness(spots, walls, inside, EVERY) * openness(free, [], inside)) / openness(free, [], inside, EVERY);
}
/** Nothing stops the light that a ceiling gets from below, see Shell. */
const FROM_BELOW = openness([{ at: [0, 0, 0], out: [0, -1, 0] }], [], true);

/** `covered`: how much of the floor of the home stands full, 0 to 1. */
export function reachOf(room: Pick<Room, 'rects' | 'walls' | 'bounds'>, walls: readonly Piece[], covered: number, inside: boolean): Reach {
  const [left, top, right, bottom] = room.bounds, near = walls.filter(({ rect: [x0, z0, x1, z1] }) => x1 > left - NEAR && x0 < right + NEAR && z1 > top - NEAR && z0 < bottom + NEAR);
  let floor = 0, area = 0, wall = 0, length = 0;
  for (const [x0, z0, x1, z1] of room.rects) {
    const size = (x1 - x0) * (z1 - z0);
    floor += size * meanLight(ON_FLOOR.map(([u, v]) => ({ at: [x0 + (x1 - x0) * u, 0.02, z0 + (z1 - z0) * v], out: [0, 1, 0] })), near, inside);
    area += size;
  }
  for (const { a, b, inward: [ix, iz], height, length: long } of room.walls) {
    wall += long * meanLight(ON_WALL.map(([u, v]) => ({ at: [a[0] + (b[0] - a[0]) * u + ix * 0.02, height * v, a[1] + (b[1] - a[1]) * u + iz * 0.02], out: [ix, 0, iz] })), near, inside);
    length += long;
  }
  const held = HELD[inside ? 'inside' : 'outside'], rest = (share: number): number => Math.max(0.2, 1 - share * covered);
  // a balcony has no walls
  return { floor: (floor / area) * rest(held.floor), ceiling: inside ? FROM_BELOW : 0, wall: (length ? wall / length : floor / area) * rest(held.wall) };
}

/** Under the free sky, where nothing stands in the way. */
export const FREE: Reach = (floor => ({ floor, wall: floor / 2, ceiling: 0 }))(openness([{ at: [0, 0, 0], out: [0, 1, 0] }], [], false));

/** The mean of some rooms. The large ones count more. Without any room there is only the mat. */
export function meanOf(rooms: readonly { reach: Reach; area: number }[]): Reach {
  if (!rooms.length) return FREE;
  const area = rooms.reduce((sum, r) => sum + r.area, 0) || 1, mean = (k: keyof Reach): number => rooms.reduce((sum, r) => sum + r.reach[k] * r.area, 0) / area;
  return { floor: mean('floor'), wall: mean('wall'), ceiling: mean('ceiling') };
}

/** Does this wall stop light that comes to a place from the direction `way`? */
function stops({ rect, from, to }: Piece, at: Vec3, way: Vec3): boolean {
  let near = 0, far = Infinity;
  for (let k = 0; k < 3; k++) {
    const low = k === 1 ? from : rect[k ? 1 : 0], high = k === 1 ? to : rect[k ? 3 : 2], p = at[k]!, d = way[k]!;
    if (Math.abs(d) < 1e-9) { if (p <= low || p >= high) return false; continue; }
    const s = (low - p) / d, t = (high - p) / d;
    near = Math.max(near, Math.min(s, t)); far = Math.min(far, Math.max(s, t));
    if (far <= near) return false;
  }
  return true;
}
