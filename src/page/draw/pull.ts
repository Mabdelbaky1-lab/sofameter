// What a rectangle, a wall or a room becomes while somebody pulls it: sizes in even steps, and sides that join other rooms.
import { moveWall } from '../../plan/edit.ts';
import { edgesOf, outlineBounds, runsAlongX, tileOutline } from '../../plan/outline.ts';
import { snapMove, snapRect, snapWall } from '../../plan/snap.ts';
import { LIMITS, isOutdoor, type Plan, type Point, type Rect } from '../../plan/types.ts';

export interface Steps {
  /** Sizes become a multiple of this. */
  step: number;
  /** So close another room attracts a side. */
  reach: number;
}

/**
 * The engine puts sides on a grid of the whole plan. Beside another room that makes sizes such as 3.85 m, so here the size itself goes in
 * even steps. Asked half a centimetre beside every line, the engine answers with a whole number only where another room attracts the side.
 */
const HALF = 0.5;
const isAttracted = (side: number): boolean => Number.isInteger(side);
const toStep = (cm: number, step: number): number => Math.round(cm / step) * step;

/**
 * A side of a room that comes close to another room goes one wall away from it. Rooms that touch are one open space, and with a finger
 * that would happen by accident. Whoever wants an open space makes an opening in the wall.
 * `high`: it is the right or the lower side. `range`: from where to where it runs. Null: no room is close.
 */
function besideWall(plan: Plan, axis: 0 | 1, high: boolean, line: number, range: Point, reach: number): number | null {
  const facing = ([['east', 'west'], ['south', 'north']] as const)[axis][high ? 1 : 0], out = high ? -1 : 1;
  for (const { corners, use } of plan.rooms) {
    const wall = isOutdoor(use) ? plan.walls.outer : plan.walls.inner;
    const near = edgesOf(corners).find(e => { const away = (line - e.line) * out; return e.side === facing && away >= -reach && away < wall && range[0] < e.hi && e.lo < range[1]; });
    if (near) return near.line + out * wall;
  }
  return null;
}

export function pulledRect(plan: Plan, from: Point, to: Point, { step, reach }: Steps): { rect: Rect; corner: Point; free: boolean; small: boolean } {
  const low = [0, 1].map(axis => Math.min(from[axis], to[axis])), high = [0, 1].map(axis => Math.max(from[axis], to[axis]));
  const found = snapRect(plan, [low[0] + HALF, low[1] + HALF, high[0] + HALF, high[1] + HALF], { grid: HALF, reach });
  const sides = ([0, 1] as const).map(axis => {
    const forward = to[axis] >= from[axis], side = (atHigh: boolean): number => { const line = found[atHigh ? axis + 2 : axis]; return besideWall(plan, axis, atHigh, line, [low[1 - axis], high[1 - axis]], reach) ?? line; };
    const start = side(!forward), end = side(forward), begin = isAttracted(start) ? start : toStep(start - HALF, 10);
    return { begin, forward, size: Math.abs(isAttracted(end) ? end - begin : toStep(end - HALF - begin, step)) };
  });
  const small = sides.every(s => s.size < LIMITS.roomSide);
  const [x, y] = sides.map(({ begin, forward, size }) => { const end = begin + (forward ? 1 : -1) * (small ? size : Math.max(size, LIMITS.roomSide)); return { lo: Math.min(begin, end), hi: Math.max(begin, end), end }; });
  const rect: Rect = [x.lo, y.lo, x.hi, y.hi];
  return { rect, corner: [x.end, y.end], free: isFree(plan, rect), small };
}

const isFree = (plan: Plan, [x0, y0, x1, y1]: Rect): boolean => !plan.rooms.some(r => tileOutline(r.corners).some(t => x0 < t[2] && x1 > t[0] && y0 < t[3] && y1 > t[1]));

/** How far a side of a room really moves when somebody pulls it by so many centimetres. */
export function pulledWall(plan: Plan, id: string, edge: number, by: number, { step, reach }: Steps): number {
  const edges = edgesOf(plan.rooms.find(r => r.id === id)!.corners), wall = edges[edge], beside = edges[(edge + 1) % edges.length], axis = runsAlongX(wall.side) ? 1 : 0;
  // the rooms behind the wall move with it, so they do not hold it where it is
  const along = [1, -1].flatMap(way => { const { rooms } = moveWall(plan, id, edge, way).plan; return plan.rooms.filter((r, i) => r.id !== id && rooms[i].corners.join() !== r.corners.join()); });
  const others: Plan = { ...plan, rooms: plan.rooms.filter(r => !along.includes(r)) }, found = snapWall(others, id, edge, by + HALF, { grid: HALF, reach });
  const stop = besideWall({ ...others, rooms: others.rooms.filter(r => r.id !== id) }, axis, wall.side === 'east' || wall.side === 'south', wall.line + found, [wall.lo, wall.hi], reach);
  if (stop !== null || isAttracted(found)) return (stop ?? wall.line + found) - wall.line;
  // the side beside it ends at this wall, and its other end stays
  const other = beside.lo === wall.line ? beside.hi : beside.lo;
  return other + toStep(wall.line + by - other, step) - wall.line;
}

/** Where a room goes when somebody moves it by so many centimetres. */
export function pulledRoom(plan: Plan, id: string, dx: number, dy: number, { step, reach }: Steps): Point {
  const box = outlineBounds(plan.rooms.find(r => r.id === id)!.corners), by = snapMove(plan, id, dx, dy, { grid: step, reach }), others: Plan = { ...plan, rooms: plan.rooms.filter(r => r.id !== id) };
  return ([0, 1] as const).map(axis => {
    const across = 1 - axis, range: Point = [box[across] + by[across], box[across + 2] + by[across]];
    const [low, high] = [false, true].map(atHigh => { const line = box[atHigh ? axis + 2 : axis] + by[axis]; return (besideWall(others, axis, atHigh, line, range, reach) ?? line) - line; });
    return by[axis] + (low || high);
  }) as Point;
}

/** A handle can be taken this many pixels around its middle, but not so far into a small room that nobody could move the room. */
const AROUND = 22;
/** Sides that are shorter than this on the screen have no handle. `px`: how many centimetres one pixel is. */
export const hasHandle = (cm: number, px: number): boolean => cm >= 34 * px;

/** The side of a room whose handle is at this point. */
export function handleAt(corners: Point[], [x, y]: Point, px: number): number | null {
  const edges = edgesOf(corners), around = AROUND * px;
  const near = edges.map(e => {
    const alongX = runsAlongX(e.side), out = ((alongX ? y : x) - e.line) * (e.side === 'south' || e.side === 'east' ? 1 : -1);
    const { lo, hi } = edges[(e.index + 1) % edges.length];
    return { index: e.index, along: Math.abs((alongX ? x : y) - (e.lo + e.hi) / 2), out, inside: Math.min(around, (hi - lo) / 3), length: e.length };
  }).filter(e => hasHandle(e.length, px) && e.along <= Math.min(around, e.length / 2) && e.out <= around && e.out >= -e.inside);
  return near.sort((p, q) => Math.hypot(p.along, p.out) - Math.hypot(q.along, q.out))[0]?.index ?? null;
}
