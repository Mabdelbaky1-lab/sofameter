// Where a new room, a door or a window goes, and how far an opening is away from the corner of its room. All in plan centimetres.
import { checkPlan, hasErrors } from '../../plan/check.ts';
import { homeOf } from '../../plan/derive.ts';
import { addDoor, addRoom, addWindow, rectCorners, type Edit, type Spot } from '../../plan/edit.ts';
import { edgesOf, outlineBounds } from '../../plan/outline.ts';
import { pickPlan, wallSpot } from '../../plan/snap.ts';
import { hasWalls, isOutdoor, type Plan, type PlanDoor, type Point, type Rect, type RoomUse } from '../../plan/types.ts';
import type { Kind } from './kinds.ts';

/** The place for a first room: the dashed one on the empty mat. */
export const FIRST_ROOM: Rect = [0, 0, 400, 300];

/** Beside the last room, on the first side with room for it: right, below, left, above. */
export function placeForRoom(plan: Plan): Rect {
  const last = plan.rooms.at(-1), [, , width, length] = FIRST_ROOM;
  if (!last) return FIRST_ROOM;
  const gap = isOutdoor(last.use) ? plan.walls.outer : plan.walls.inner;
  const beside = ([x0, y0, x1, y1]: Rect): Rect[] =>
    ([[x1 + gap, y0], [x0, y1 + gap], [x0 - gap - width, y0], [x0, y0 - gap - length]] as Point[]).map(([x, y]) => [x, y, x + width, y + length]);
  const isFree = (rect: Rect): boolean => !hasErrors(checkPlan(addRoom(plan, { use: 'other', corners: rectCorners(rect) }).plan));
  return beside(outlineBounds(last.corners)).find(isFree) ?? beside(outlineBounds(plan.rooms.flatMap(r => r.corners)))[0];
}

export type OpeningKind = Exclude<Kind, 'room' | 'check'>;
/** How wide an opening is in the beginning. Where the wall is too short for that, the next one is tried. */
const WIDTHS: Record<OpeningKind, readonly number[]> = { door: [90, 80, 70, 60], window: [150, 120, 90, 60], opening: [120, 100, 80, 60] };

/** far: no wall is near. inside: a window needs a wall to the open air, and this one stands between two rooms. full: nothing fits there any more. */
export type NoPlace = 'far' | 'inside' | 'full';

/** A new opening slides this many centimetres along its wall to where it finds room. Further away nobody has pointed at. */
const SLIDES = 40;

export function placeFor(plan: Plan, kind: OpeningKind, at: Point, reach: number, slides = SLIDES): Spot | NoPlace {
  const spots = WIDTHS[kind].flatMap(width => wallSpot(plan, at, width, { reach, outside: kind === 'window' }) ?? []).filter(spot => awayFrom(spot, at).along <= slides);
  // the wall that was clicked counts, also when only a narrow one fits there and a wide one would go into the next wall
  const nearest = Math.min(...spots.map(spot => awayFrom(spot, at).all)), found = spots.find(spot => awayFrom(spot, at).all <= nearest + 5);
  if (found) return found;
  const walls: Plan = { ...plan, rooms: plan.rooms.filter(r => hasWalls(r.use)), doors: [], windows: [], fixtures: [] };
  if (pickPlan(walls, at, reach)?.kind !== 'wall') return 'far';
  return kind === 'window' && wallSpot(plan, at, 60, { reach }) ? 'inside' : 'full';
}

/** How far a point is away from an opening, and how much of that along the wall. */
function awayFrom({ from, to }: Spot, at: Point): { all: number; along: number } {
  const beyond = (axis: 0 | 1): number => Math.max(Math.min(from[axis], to[axis]) - at[axis], 0, at[axis] - Math.max(from[axis], to[axis]));
  return { all: Math.hypot(beyond(0), beyond(1)), along: beyond(from[1] === to[1] ? 0 : 1) };
}

/** Rooms that people walk through all day. An open door would be in the way there. */
const PASSAGES: readonly RoomUse[] = ['hall', 'entrance'];

/** The plan with a new door, window or opening there. */
export function withOpening(plan: Plan, kind: OpeningKind, spot: Spot): Edit {
  if (kind === 'window') return addWindow(plan, spot);
  if (kind === 'opening') return addDoor(plan, spot, { kind: 'open' });
  const rooms = spot.rooms.flatMap(id => plan.rooms.find(r => r.id === id) ?? []), beside = rooms.filter(r => !PASSAGES.includes(r.use));
  // the engine opens a door into the smaller room, and between a bedroom and the corridor that is the corridor
  if (rooms.length < 2 || beside.length !== 1) return addDoor(plan, spot);
  const axis = spot.from[1] === spot.to[1] ? 0 : 1, ways = ([['north', 'south'], ['west', 'east']] as const)[axis], box = outlineBounds(beside[0].corners);
  const atFrom = Math.abs(spot.from[axis] - box[axis]), atTo = Math.abs(spot.to[axis] - box[axis]), low = Math.min(atFrom, atTo), high = box[axis + 2] - box[axis] - Math.max(atFrom, atTo);
  // open, it leans against the wall that is nearer
  return addDoor(plan, spot, { opens: ways[rooms.indexOf(beside[0])], hinge: atFrom < atTo === low <= high ? 'from' : 'to' });
}

/** Where a room or an opening is. */
export function boxOf(plan: Plan, id: string): Rect | null {
  const room = plan.rooms.find(r => r.id === id), opening = [...plan.doors, ...plan.windows].find(o => o.id === id);
  return room ? outlineBounds(room.corners) : opening ? outlineBounds([opening.from, opening.to]) : null;
}

/** An opening on its wall, seen from the room in which somebody stands and measures. */
export interface Place {
  room: string;
  /** 0: the wall runs from left to right. 1: from top to bottom. */
  axis: 0 | 1;
  /** Where the face of the wall is, and 1 when the room lies below it or to the right of it. */
  face: number;
  into: 1 | -1;
  /** From one corner of the room to the other, and the opening between them. */
  lo: number;
  hi: number;
  s0: number;
  s1: number;
}

/** Null when there is no such opening. */
export function placeOn(plan: Plan, id: string): Place | null {
  const home = homeOf(plan), door = home.doorsById.get(id), opening = door ?? home.windowsById.get(id), drawn = [...plan.doors, ...plan.windows].find(o => o.id === id);
  if (!opening || !drawn) return null;
  // a door stands open in the room into which it opens. Outside there is no corner to measure from
  const wanted = door?.kind === 'swing' && door.swingTo > 0 ? 1 : 0, at = opening.rooms[wanted] ? wanted : 1 - wanted;
  const axis = opening.axis === 'x' ? 0 : 1, face = Math.round((at ? opening.faceB : opening.faceA) * 100), ends = [drawn.from[axis], drawn.to[axis]];
  const s0 = Math.min(...ends), s1 = Math.max(...ends), side = (['south', 'east'] as const)[axis], opposite = (['north', 'west'] as const)[axis];
  const room = plan.rooms.find(r => r.id === opening.rooms[at]), wall = room && edgesOf(room.corners).find(e => e.side === (at ? opposite : side) && e.line === face && e.lo <= s0 && s1 <= e.hi);
  return room && wall ? { room: room.id, axis, face, into: at ? 1 : -1, lo: wall.lo, hi: wall.hi, s0, s1 } : null;
}

/** lo: the upper or the left corner. */
export type Corner = 'lo' | 'hi';
export const nearCorner = ({ lo, hi, s0, s1 }: Place): Corner => (s0 - lo <= hi - s1 ? 'lo' : 'hi');
export const gapTo = ({ lo, hi, s0, s1 }: Place, corner: Corner): number => (corner === 'lo' ? s0 - lo : hi - s1);

/** Its ends with another distance from this corner. */
export function withGap({ lo, hi, s0, s1 }: Place, corner: Corner, gap: number): [number, number] {
  const width = s1 - s0, start = corner === 'lo' ? lo + gap : hi - gap - width;
  return [start, start + width];
}

/** Its ends with another width. The distance from this corner was measured, so it stays as long as the wall is long enough. */
export function withWidth({ lo, hi, s0, s1 }: Place, corner: Corner, width: number): [number, number] {
  const start = corner === 'lo' ? Math.min(s0, hi - width) : Math.max(s1 - width, lo);
  return [start, start + width];
}

/** For setDoor() and setWindow(). A door knows its hinges as "from" or "to", so these two never change places. */
export function endsAt({ from, to }: Pick<Spot, 'from' | 'to'>, s0: number, s1: number): Pick<Spot, 'from' | 'to'> {
  const axis = from[1] === to[1] ? 0 : 1, at = (s: number): Point => (axis === 0 ? [s, from[1]] : [from[0], s]);
  return from[axis] <= to[axis] ? { from: at(s0), to: at(s1) } : { from: at(s1), to: at(s0) };
}

const OPPOSITE = { north: 'south', south: 'north', east: 'west', west: 'east' } as const;
/** The next way in which a door can open. On hinges there are four, and each step changes either the hinges or the side. Two leaves have
 *  hinges at both ends. A sliding door goes to the one side or to the other one. */
export function nextWay({ kind, hinge, opens }: Pick<PlanDoor, 'kind' | 'hinge' | 'opens'>, leaves: 1 | 2): Pick<PlanDoor, 'hinge' | 'opens'> {
  const isFirst = opens === 'north' || opens === 'west', turnsHinge = kind === 'slide' || (leaves === 1 && (hinge === 'from') === isFirst);
  return turnsHinge ? { hinge: hinge === 'from' ? 'to' : 'from', opens } : { hinge, opens: OPPOSITE[opens] };
}
