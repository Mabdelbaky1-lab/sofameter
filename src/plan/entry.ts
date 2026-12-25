// The doors through which something can be carried into the home, the most likely one first.
import type { Plan, PlanDoor } from './types.ts';
import { layoutOf, NOTHING, seatOpening } from './layout.ts';

export interface EntryDoor {
  id: string;
  /** The room the door leads into. */
  room: string;
  /** front: "Front door". gate: the gate of a courtyard. other: named after its room, for example "Kitchen to outside". */
  kind: 'front' | 'gate' | 'other';
}

/**
 * Doors with nothing beyond them come first: those whose clear width was measured, then the wider ones. After them come doors to a
 * terrace, to a courtyard that has no gate, and to a balcony. The front door is the widest one that leads straight into the house. What
 * was measured does not count for its name: a door must not get another name because somebody typed its clear width.
 */
export function entryDoors(plan: Plan): EntryDoor[] {
  const layout = layoutOf(plan), use = (room: number) => plan.rooms[room].use;
  const doors = plan.doors.flatMap(door => {
    const seat = seatOpening(layout, door.from, door.to);
    return typeof seat === 'string' ? [] : [{ door, sides: [seat.sideA, seat.sideB] }];
  });
  const gated = new Set(doors.filter(d => d.sides.includes(NOTHING)).flatMap(d => d.sides.filter(s => s !== NOTHING && use(s) === 'courtyard')));
  const width = ({ from, to }: PlanDoor) => Math.abs(from[0] - to[0]) + Math.abs(from[1] - to[1]);
  const open = (side: number) => (side === NOTHING ? 0 : use(side) === 'terrace' ? 1 : use(side) === 'courtyard' && !gated.has(side) ? 2 : use(side) === 'balcony' ? 3 : 9);
  const found = doors.flatMap(({ door, sides }) => {
    const [out, into] = open(sides[0]) <= open(sides[1]) ? sides : [sides[1], sides[0]];
    return open(out) < 9 && into !== NOTHING && open(into) !== open(out) ? [{ door, into, rank: open(out) }] : [];
  });
  found.sort((a, b) => a.rank - b.rank || Number(b.door.clearWidth !== undefined) - Number(a.door.clearWidth !== undefined) || width(b.door) - width(a.door));
  const front = found.filter(f => f.rank === 0 && use(f.into) !== 'courtyard')
    .sort((a, b) => width(b.door) - width(a.door) || plan.doors.indexOf(a.door) - plan.doors.indexOf(b.door))[0];
  return found.map(f => ({ id: f.door.id, room: plan.rooms[f.into].id, kind: f === front ? 'front' : f.rank === 0 && use(f.into) === 'courtyard' ? 'gate' : 'other' }));
}
