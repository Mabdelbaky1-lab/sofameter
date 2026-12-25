// Helpers for a pointer on the drawing: what is under it, where a door would go, which size snaps where.
import type { Plan, Point, Rect } from './types.ts';
import { hasWalls, isOutdoor } from './types.ts';
import { freeSeats } from './carry.ts';
import { fixtureRect } from './check.ts';
import type { Spot } from './edit.ts';
import { layoutOf, seatOpening, type Seat } from './layout.ts';
import { edgesOf, insideOutline, outlineBounds, runsAlongX } from './outline.ts';
import { heldBy } from './sides.ts';

export type Picked =
  | { kind: 'door' | 'window' | 'fixture' | 'room'; id: string }
  /** One side of a room: pass id and edge to moveWall(). */
  | { kind: 'wall'; id: string; edge: number };

/** What is at a point of the drawing. `reach` is how close is close enough, in centimetres. */
export function pickPlan(plan: Plan, [x, y]: Point, reach = 10): Picked | null {
  const layout = layoutOf(plan);
  const within = ([x0, y0, x1, y1]: Rect, grow = 0) => x >= x0 - grow && x <= x1 + grow && y >= y0 - grow && y <= y1 + grow;
  for (const [kind, list] of [['door', plan.doors], ['window', plan.windows]] as const) for (const o of list) {
    const seat = seatOpening(layout, o.from, o.to);
    if (typeof seat === 'string') continue;
    if (within(seat.axis === 'x' ? [seat.s0, seat.faceA, seat.s1, seat.faceB] : [seat.faceA, seat.s0, seat.faceB, seat.s1], reach / 2)) return { kind, id: o.id };
  }
  const fixture = plan.fixtures.find(f => within(fixtureRect(f)));
  if (fixture) return { kind: 'fixture', id: fixture.id };
  let wall: Picked | null = null, nearest = reach;
  for (const room of plan.rooms) for (const e of edgesOf(room.corners)) {
    const alongX = runsAlongX(e.side), along = alongX ? x : y, away = Math.abs((alongX ? y : x) - e.line);
    if (along >= e.lo && along <= e.hi && away <= nearest) { nearest = away; wall = { kind: 'wall', id: room.id, edge: e.index }; }
  }
  if (wall) return wall;
  const room = plan.rooms.find(r => insideOutline(x, y, r.corners));
  return room ? { kind: 'room', id: room.id } : null;
}

/**
 * The place for a door or window nearest to a point, or null when no wall is within reach.
 * `outside` accepts only walls to the open air, as windows need them. `moving` is the opening that is being moved.
 */
export function wallSpot(plan: Plan, [x, y]: Point, width: number, options: { reach?: number; outside?: boolean; moving?: string } = {}): Spot | null {
  const { reach = 60, outside = false, moving } = options;
  const others: Plan = { ...plan, doors: plan.doors.filter(d => d.id !== moving), windows: plan.windows.filter(w => w.id !== moving) };
  const layout = layoutOf(others);
  const taken = [...others.doors, ...others.windows].map(o => seatOpening(layout, o.from, o.to)).filter((s): s is Seat => typeof s !== 'string');
  const outdoors = (side: number) => side < 0 || isOutdoor(plan.rooms[side].use);
  const walls = plan.rooms.filter(r => hasWalls(r.use)).flatMap(r => edgesOf(r.corners)).map(e => {
    const alongX = runsAlongX(e.side), along = alongX ? x : y;
    const beside = Math.max(e.lo - along, 0, along - e.hi);
    return { e, along, away: Math.hypot((alongX ? y : x) - e.line, beside) };
  }).filter(w => w.away <= reach && w.e.length >= width).sort((p, q) => p.away - q.away);
  for (const { e, along } of walls) {
    const seat = freeSeats(layout, e, Math.round(along - width / 2), width, taken).find(s => !outside || (outdoors(s.sideA) !== outdoors(s.sideB)));
    if (!seat) continue;
    const id = (side: number) => (side < 0 ? null : plan.rooms[side].id);
    const at = (s: number): Point => (seat.axis === 'x' ? [s, e.line] : [e.line, s]);
    return { from: at(seat.s0), to: at(seat.s1), rooms: [id(seat.sideA), id(seat.sideB)] };
  }
  return null;
}

export interface SnapOptions {
  /** Sizes and positions become a multiple of this. */
  grid?: number;
  /** How far a side is attracted by other rooms. */
  reach?: number;
  /** The room that is being moved. */
  ignore?: string;
  /** The room being drawn is a balcony or terrace. */
  outdoor?: boolean;
}

const onGrid = (v: number, grid: number): number => (grid > 0 ? Math.round(v / grid) * grid : Math.round(v)) || 0;

/** Where one side of a rectangle is attracted to: in line with other rooms, one wall away from them, or touching them. */
function attractor(plan: Plan, axis: 0 | 1, high: boolean, value: number, range: Point, { reach = 15, ignore, outdoor = false }: SnapOptions): number | null {
  let best: number | null = null;
  const attempt = (line: number) => { if (Math.abs(line - value) <= reach && (best === null || Math.abs(line - value) < Math.abs(best - value))) best = line; };
  const sign = high ? -1 : 1;
  for (const room of plan.rooms) {
    if (room.id === ignore) continue;
    const gap = outdoor !== isOutdoor(room.use) ? plan.walls.outer : outdoor ? 0 : plan.walls.inner;
    for (const e of edgesOf(room.corners)) {
      if (runsAlongX(e.side) !== (axis === 1)) continue;
      const lowEdge = e.side === 'west' || e.side === 'north';
      if (lowEdge === high) { if (range[0] < e.hi && e.lo < range[1]) { attempt(e.line + sign * gap); if (outdoor === isOutdoor(room.use)) attempt(e.line); } }
      else attempt(e.line);
    }
  }
  return best;
}

/** A rectangle that is being drawn, with every side snapped to other rooms or to the grid. */
export function snapRect(plan: Plan, rect: Rect, options: SnapOptions = {}): Rect {
  const grid = options.grid ?? 10;
  const side = (axis: 0 | 1, high: boolean): number => {
    const value = rect[axis + (high ? 2 : 0)], range: Point = axis === 0 ? [rect[1], rect[3]] : [rect[0], rect[2]];
    return attractor(plan, axis, high, value, range, options) ?? onGrid(value, grid);
  };
  return [side(0, false), side(1, false), side(0, true), side(1, true)];
}

/** The shift for a room that is being moved, so that it lands next to or in line with other rooms, or on the grid. */
export function snapMove(plan: Plan, id: string, dx: number, dy: number, options: SnapOptions = {}): Point {
  const room = plan.rooms.find(r => r.id === id);
  if (!room) return [0, 0];
  const box = outlineBounds(room.corners), grid = options.grid ?? 10;
  const moved: Rect = [box[0] + dx, box[1] + dy, box[2] + dx, box[3] + dy];
  const settings = { ...options, ignore: id, outdoor: isOutdoor(room.use) };
  const along = (axis: 0 | 1, by: number): number => {
    const range: Point = axis === 0 ? [moved[1], moved[3]] : [moved[0], moved[2]];
    const found = [false, true].flatMap(high => {
      const value = moved[axis + (high ? 2 : 0)], line = attractor(plan, axis, high, value, range, settings);
      return line === null ? [] : [line - value];
    }).sort((p, q) => Math.abs(p) - Math.abs(q))[0];
    return found !== undefined ? Math.round(by + found) : onGrid(moved[axis], grid) - box[axis];
  };
  return [along(0, dx), along(1, dy)];
}

/** The shift for one side of a room that is being dragged. None for a wall that a typed size holds. */
export function snapWall(plan: Plan, id: string, edge: number, by: number, options: SnapOptions = {}): number {
  const room = plan.rooms.find(r => r.id === id), e = room && edgesOf(room.corners)[edge];
  if (!room || !e || heldBy(plan, id, edge).length) return 0;
  const high = e.side === 'east' || e.side === 'south';
  const found = attractor(plan, runsAlongX(e.side) ? 1 : 0, high, e.line + by, [e.lo, e.hi], { ...options, ignore: id, outdoor: isOutdoor(room.use) });
  return found !== null ? Math.round(found - e.line) : onGrid(e.line + by, options.grid ?? 10) - e.line;
}
