// One side of a room gets a new place, and what stands behind it moves along as a whole. So a typed size finds its place in the plan
// without changing any other size.
import type { Plan, PlanRoom, Side } from './types.ts';
import { LIMITS, hasWalls } from './types.ts';
import { withRooms, type Edit } from './carry.ts';
import { cleanOutline, edgesOf, oppositeSide, runsAlongX, type Edge } from './outline.ts';
import { facing, moveSides, withOutline, type RoomSide } from './sides.ts';

export interface Push extends Edit {
  /** Rooms that moved along as a whole. All their sizes are as before. */
  moved: { room: string; by: number }[];
  /** Nothing was changed: the size would run into this room by so many centimetres. */
  hits?: { room: string; by: number };
  /** The room was open to another one at this side, and now a wall stands between them. */
  closes?: boolean;
}

/** What moves: one side of a room, or whole rooms, or both. Rooms are places in plan.rooms. `near`: the sides that stay when a wall gets another thickness. */
interface Moving { side?: RoomSide; whole: ReadonlySet<number>; near?: RoomSide[] }

/** Moves one side of a room, positive to the right or down. The rooms behind it move along; if they cannot, only the wall between changes. */
export function pushSide(plan: Plan, side: RoomSide, by: number): Push {
  const wall = edgesOf(plan.rooms[side.room].corners)[side.edge], heading = headingOf(wall.side, by), much = Math.abs(by);
  const together = { side, whole: roomsBehind(plan, [side]) }, alone = { side, whole: new Set<number>() };
  const [far, near] = [together, alone].map(moving => roomToMove(plan, moving, heading, much));
  if (far.amount >= much) return move(plan, together, runsAlongX(wall.side), by);
  if (near.amount < much) return blocked(plan, far.amount > near.amount ? far : near, much);
  return { ...move(plan, alone, runsAlongX(wall.side), by), closes: plan.rooms.some(r => edgesOf(r.corners).some(q => facing(wall, q) && q.line === wall.line)) };
}

/** The same, but the rooms `behind`, places in plan.rooms, have to move along, however far away they are. */
export function pushSideWith(plan: Plan, side: RoomSide, behind: number[], by: number): Push {
  return pushAll(plan, { side, whole: roomsBehind(plan, [side], behind) }, behind, edgesOf(plan.rooms[side.room].corners)[side.edge].side, by);
}

/**
 * Makes a straight wall thicker or thinner. `near` are its sides that stay, `behind` are rooms on the other side. These, everything else
 * behind the wall and what stands behind that move as a whole, positive to the right or down.
 */
export function pushWall(plan: Plan, near: RoomSide[], behind: number[], by: number): Push {
  return pushAll(plan, { whole: roomsBehind(plan, near, behind, true), near }, behind, edgesOf(plan.rooms[near[0].room].corners)[near[0].edge].side, by);
}

function pushAll(plan: Plan, moving: Moving, behind: number[], out: Side, by: number): Push {
  // a room that also stands in front of the wall could only move against itself
  const inBoth = behind.find(i => !moving.whole.has(i)), much = Math.abs(by), way = inBoth === undefined ? roomToMove(plan, moving, headingOf(out, by), much) : { amount: 0, room: inBoth };
  return way.amount >= much ? move(plan, moving, runsAlongX(out), by) : blocked(plan, way, much);
}

const blocked = (plan: Plan, { amount, room }: { amount: number; room: number }, much: number): Push =>
  ({ plan, dropped: [], moved: [], hits: { room: plan.rooms[room].id, by: much - amount } });

const headingOf = (side: Side, by: number): Side => (runsAlongX(side) ? (by > 0 ? 'south' : 'north') : by > 0 ? 'east' : 'west');

/**
 * The rooms behind the sides of a wall, and the rooms behind those: each one faces the one before it across no more than a wall, or touches
 * it without a wall. `also` are behind it in any case. `stay`: the sides themselves do not move, so what is open to them does not either.
 */
function roomsBehind(plan: Plan, sides: RoomSide[], also: number[] = [], stay = false): Set<number> {
  const edges = plan.rooms.map(r => edgesOf(r.corners)), start = sides.map(s => edges[s.room][s.edge]), out = start[0].side, found = new Set<number>();
  const collect = (from: Edge[], isBehind: (p: Edge, q: Edge) => boolean): void => edges.forEach((_, i) => { if (from.some(p => edges[i].some(q => facing(p, q) && isBehind(p, q)))) take(i); });
  const take = (i: number): void => {
    if (found.has(i) || sides.some(s => s.room === i)) return;
    found.add(i);
    collect(edges[i].filter(e => runsAlongX(e.side) === runsAlongX(out)), (p, q) => p.side === out || p.line === q.line);
  };
  collect(start, (p, q) => !stay || p.line !== q.line);
  also.forEach(take);
  return found;
}

/**
 * How far something can move before a room stands in the way, and which room that is. No wall gets thinner than the inner walls of the
 * plan, unless it is thinner already, and rooms that do not touch now never will. `much` is how far it should go.
 */
function roomToMove(plan: Plan, { side, whole, near = [] }: Moving, heading: Side, much: number): { amount: number; room: number } {
  const edges = plan.rooms.map(r => edgesOf(r.corners)), forward = heading === 'east' || heading === 'south', ahead = forward ? 1 : -1;
  const own = side && edges[side.room], wall = own?.[side!.edge], ends = own ? [side!.edge + own.length - 1, side!.edge + 1].map(i => own[i % own.length]) : [];
  // where the side goes out, the two sides next to it get longer, unless the corner between them points inwards
  const longer = wall?.side === heading ? ends.filter(e => (forward ? e.hi : e.lo) === wall.line) : [];
  let amount = Infinity, room = -1;
  const stop = (at: number, mover: number, stander: number) => { if (at < amount) { amount = at; room = stander === side?.room ? mover : stander; } };
  const against = (mover: number, p: Edge, stander: number, q: Edge): void => {
    if (q.side !== oppositeSide[p.side]) return;
    const walls = [mover, stander].some(i => hasWalls(plan.rooms[i].use)), apart = p.lo >= q.hi || q.lo >= p.hi;
    if (p.side === heading) {
      const gap = (q.line - p.line) * ahead, thinnest = !walls ? 0 : near.some(s => s.room === stander && s.edge === q.index) ? LIMITS.wall[0] : plan.walls.inner;
      if (!apart && gap >= 0) stop(Math.max(0, gap - thinnest), mover, stander);
    } else if (q.side === heading) {
      // leaving a room that was open to this one: what appears between them has to be a real wall, and another wall must not make a new one
      if (walls && !apart && p.line === q.line && (near.length || much < LIMITS.wall[0])) stop(0, mover, stander);
    } else if (walls && apart) {
      // beside each other: once they pass, there has to be a real wall between them
      const beside = p.side === 'south' || p.side === 'east' ? q.line - p.line : p.line - q.line, way = forward ? q.lo - p.hi : p.lo - q.hi;
      if (way >= 0 && beside >= 0 && beside < LIMITS.wall[0]) stop(way, mover, stander);
    }
  };
  edges.forEach((list, stander) => {
    if (whole.has(stander)) return;
    const standing = stander === side?.room ? list.filter(e => e !== wall && !ends.includes(e)) : list;
    for (const q of standing) {
      for (const mover of whole) for (const p of edges[mover]) against(mover, p, stander, q);
      if (side && stander !== side.room) for (const p of [wall!, ...longer]) against(side.room, p, stander, q);
    }
  });
  return { amount, room };
}

function move(plan: Plan, { side, whole }: Moving, downwards: boolean, by: number): Push {
  const [dx, dy] = downwards ? [0, by] : [by, 0];
  const rooms = moveSides(plan.rooms, side ? [side] : [], by).map((r, i): PlanRoom => {
    if (whole.has(i)) return { ...r, corners: r.corners.map(([x, y]) => [x + dx, y + dy]) };
    return i === side?.room ? withOutline(r, cleanOutline(r.corners)) : r;
  });
  const names = Array.from(whole).sort((a, b) => a - b).map(i => plan.rooms[i].id), moved = names.map(room => ({ room, by: Math.abs(by) }));
  const own = side && plan.rooms[side.room].id;
  return { ...withRooms(plan, rooms, new Set(own ? [...names, own] : names)), id: own, moved };
}
