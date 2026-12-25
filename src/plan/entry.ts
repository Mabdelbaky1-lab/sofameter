// The doors through which something can be carried into the home, the most likely one first.
import type { Plan, PlanDoor, RoomUse } from './types.ts';
import { isOutdoor } from './types.ts';
import { layoutOf, NOTHING, seatOpening } from './layout.ts';

export interface EntryDoor {
  id: string;
  /** The room the door leads into. */
  room: string;
  /** front: "Front door". gate: the gate of a courtyard. other: named after its room, for example "Kitchen to outside". */
  kind: 'front' | 'gate' | 'other';
}

/** All doors that sit on a wall, each with the rooms on its two sides. */
const doorsOf = (plan: Plan): { door: PlanDoor; sides: number[] }[] => plan.doors.flatMap(door => {
  const seat = seatOpening(layoutOf(plan), door.from, door.to);
  return typeof seat === 'string' ? [] : [{ door, sides: [seat.sideA, seat.sideB] }];
});
const width = ({ from, to }: PlanDoor): number => Math.abs(from[0] - to[0]) + Math.abs(from[1] - to[1]);

/** Where a visitor stands first, the likelier room last. */
const HALLS: readonly RoomUse[] = ['hall', 'entrance'];

/**
 * Doors with nothing beyond them come first: those whose clear width was measured, then the wider ones. After them come doors to a
 * terrace, to a courtyard that has no gate, and to a balcony. The front door is the widest one that leads straight into the house, and
 * of two with the same width the one into the hall. What was measured does not count for its name: a door must not get another name
 * because somebody typed its clear width.
 */
export function entryDoors(plan: Plan): EntryDoor[] {
  const doors = doorsOf(plan), use = (room: number) => plan.rooms[room].use;
  const gated = new Set(doors.filter(d => d.sides.includes(NOTHING)).flatMap(d => d.sides.filter(s => s !== NOTHING && use(s) === 'courtyard')));
  const open = (side: number) => (side === NOTHING ? 0 : use(side) === 'terrace' ? 1 : use(side) === 'courtyard' && !gated.has(side) ? 2 : use(side) === 'balcony' ? 3 : 9);
  const found = doors.flatMap(({ door, sides }) => {
    const [out, into] = [...sides].sort((a, b) => open(a) - open(b));
    return open(out) < open(into) ? [{ door, into, rank: open(out) }] : [];
  });
  type Way = (typeof found)[number];
  const wider = (a: Way, b: Way) => width(b.door) - width(a.door) || HALLS.indexOf(use(b.into)) - HALLS.indexOf(use(a.into)) || plan.doors.indexOf(a.door) - plan.doors.indexOf(b.door);
  found.sort((a, b) => a.rank - b.rank || Number(b.door.clearWidth !== undefined) - Number(a.door.clearWidth !== undefined) || wider(a, b));
  const front = found.filter(f => f.rank === 0 && use(f.into) !== 'courtyard').sort(wider)[0];
  return found.map(f => ({ id: f.door.id, room: plan.rooms[f.into].id, kind: f === front ? 'front' : f.rank === 0 && use(f.into) === 'courtyard' ? 'gate' : 'other' }));
}

/**
 * The door that is called the front door: the one of that kind above. In a house that is only entered over a yard with a gate, it is the
 * door from the yard into the hall, and without a hall the widest one from the yard.
 */
export function frontDoor(plan: Plan): string | null {
  const entries = entryDoors(plan), front = entries.find(e => e.kind === 'front');
  if (front) return front.id;
  const yards = entries.filter(e => e.kind === 'gate').map(e => e.room);
  const found = doorsOf(plan).flatMap(({ door, sides }) => {
    const rooms = sides.filter(s => s !== NOTHING).map(s => plan.rooms[s]), into = rooms.find(r => !isOutdoor(r.use));
    return into && rooms.some(r => yards.includes(r.id)) ? [{ door, hall: HALLS.indexOf(into.use) }] : [];
  });
  return found.sort((a, b) => b.hall - a.hall || width(b.door) - width(a.door))[0]?.door.id ?? null;
}
