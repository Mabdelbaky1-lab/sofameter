// The sides of the rooms: which of them make one straight wall, which lengths somebody typed, and what a moving wall does to both.
//
// A mark is the number of a side in PlanRoom.typed. Opposite sides of a rectangle are one size, so in a rectangle the mark stands at the
// smaller number and counts for both sides.
import type { Plan, PlanRoom, Point } from './types.ts';
import { LIMITS } from './types.ts';
import { cleanOutline, edgesOf, oppositeSide, runsAlongX, samePoint, type Edge } from './outline.ts';

/** One side of one room, both as places in their lists. */
export interface RoomSide { room: number; edge: number }

/** Two sides look at each other across no more than the thickest wall. */
export function facing(p: Edge, q: Edge): boolean {
  if (q.side !== oppositeSide[p.side] || p.lo >= q.hi || q.lo >= p.hi) return false;
  const gap = p.side === 'east' || p.side === 'south' ? q.line - p.line : p.line - q.line;
  return gap >= 0 && gap <= LIMITS.wall[1];
}

/** The whole straight wall: the given side, the sides that face it, the sides that face those, and so on. */
export function sidesOfWall(plan: Plan, { room, edge }: RoomSide): RoomSide[] {
  const all = plan.rooms.flatMap((r, i) => edgesOf(r.corners).map(e => ({ room: i, edge: e.index, e })));
  const found = all.filter(s => s.room === room && s.edge === edge);
  for (const s of found) for (const other of all) if (!found.includes(other) && facing(s.e, other.e)) found.push(other);
  return found.map(s => ({ room: s.room, edge: s.edge }));
}

/** Moves sides along x or y, positive to the right or down. The outlines keep all their corners, even when two of them meet. */
export function moveSides(rooms: PlanRoom[], sides: readonly RoomSide[], by: number): PlanRoom[] {
  return rooms.map((r, i) => {
    const mine = sides.filter(s => s.room === i);
    if (!mine.length) return r;
    const corners = r.corners.map(c => [...c] as Point), edges = edgesOf(r.corners);
    for (const { edge } of mine) for (const end of [edge, (edge + 1) % corners.length]) {
      const axis = runsAlongX(edges[edge].side) ? 1 : 0;
      corners[end][axis] = r.corners[end][axis] + by;
    }
    return { ...r, corners };
  });
}

// ---------- marks ----------

export interface TypedSize { room: string; side: number; cm: number }

/** The number at which the mark of a side stands. */
export const markOf = (corners: readonly Point[], side: number): number => (corners.length === 4 ? side % 2 : side);

const marksOf = ({ corners, typed = [] }: PlanRoom): number[] => Array.from(new Set(typed.map(side => markOf(corners, side))));
export const isTyped = (room: PlanRoom, side: number): boolean => marksOf(room).includes(markOf(room.corners, side));

/** The room with exactly these marks. Without any mark the field is left out, as in a file. */
export function withMarks(room: PlanRoom, sides: number[]): PlanRoom {
  const next: PlanRoom = { ...room, typed: marksOf({ ...room, typed: sides }).sort((a, b) => a - b) };
  if (!next.typed!.length) delete next.typed;
  return next;
}

/** Every typed size of the plan. */
export function typedSizes(plan: Plan): TypedSize[] {
  return plan.rooms.flatMap(r => { const edges = edgesOf(r.corners); return marksOf(r).filter(i => edges[i]).map(side => ({ room: r.id, side, cm: edges[side].length })); });
}

/** The room with another outline. A typed side stays typed when it still runs from the same corner to the same corner. */
export function withOutline(room: PlanRoom, corners: Point[]): PlanRoom {
  const typed = edgesOf(room.corners).filter(e => isTyped(room, e.index));
  return withMarks({ ...room, corners }, edgesOf(corners).filter(e => typed.some(t => samePoint(t.a, e.a) && samePoint(t.b, e.b))).map(e => e.index));
}

/** The typed sizes of a plan that would no longer be true if its rooms looked like this. The rooms come from moveSides(). */
export function untrueSizes(plan: Plan, rooms: PlanRoom[]): TypedSize[] {
  return typedSizes(plan).filter(({ room, side, cm }) => {
    const { corners } = rooms.find(r => r.id === room)!, now = edgesOf(corners)[side];
    return now.length !== cm || !edgesOf(cleanOutline(corners)).some(e => samePoint(e.a, now.a) && samePoint(e.b, now.b));
  });
}

/** The typed sizes that keep this wall where it is. Empty: it can be moved. `alone`: only the side of this room moves, not the whole wall. */
export function heldBy(plan: Plan, room: string, side: number, alone = false): TypedSize[] {
  const at = { room: plan.rooms.findIndex(r => r.id === room), edge: side };
  return plan.rooms[at.room]?.corners[side] ? untrueSizes(plan, moveSides(plan.rooms, alone ? [at] : sidesOfWall(plan, at), 1)) : [];
}
