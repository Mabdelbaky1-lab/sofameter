// The seats of a majlis along the walls of a room: how many metres, about how many people, and the pieces of furniture.
// Inside this file every length is whole centimetres along a wall, counted from the first point of the wall.
import { clashes, degreesTo, doorNeeds } from '../design/place.ts';
import { tidyItem, type FurnitureItem } from '../design/types.ts';
import { catalogById } from '../furniture/catalog.ts';
import type { Collider } from '../geometry/collision.ts';
import { roomAt } from '../plan/derive.ts';
import type { Home, Room, Vec2, WallFace } from '../plan/home.ts';
import { SIDES, type Rect, type Side } from '../plan/types.ts';
import { cm } from '../units.ts';

/** Whole centimetres: how deep and how high a seat is, and how much of its length one person takes. */
export interface SeatSize { depth: number; seat: number; person: number }
export interface Stretch {
  side: Side;
  /** Metres along the wall, with the corners. */
  length: number;
  people: number;
  /** The place for a sign with the length: at the back of the seat, in the middle between its corners. */
  at: Vec2;
}
/** One piece for each stretch. In a corner only one of the two pieces is whole, so together they are shorter than `metres`. */
export interface Seating { stretches: Stretch[]; metres: number; people: number; items: FurnitureItem[] }

type Span = [from: number, to: number];
interface Seat { face: WallFace; span: Span }

/** The frame of a door and a hand's breadth. */
const BESIDE_DOOR = 13;
/** Metres: glass that begins lower than this goes down to the floor. */
const FLOOR = 0.1;
/** The back is this much higher than the seat. */
const BACK = 42;
/** A sign stands this far away from the wall. */
const SIGN = 25;

export function seatsAlong(home: Home, room: string, walls: readonly Side[], { depth, seat: high, person }: SeatSize): Seating {
  const found = home.roomsById.get(room), seats = found ? seatsOf(home, found, walls, depth, person) : [];
  const between = new Map(seats.map(seat => [seat, beside(seat, seats, depth)[0]])), corners = (seat: Seat) => long(seat.span) - long(between.get(seat)!);
  const stretches = seats.map((seat): Stretch => {
    const [from, to] = between.get(seat)!;
    return { side: seat.face.side, length: long(seat.span) / 100, people: Math.floor((to - from) / person), at: pointAt(seat.face, (from + to) / 2, SIGN) };
  });
  // the piece with more corners keeps them, for example the middle one of three; then the longer one
  const inOrder = [...seats].sort((a, b) => corners(b) - corners(a) || long(b.span) - long(a.span));
  const items = seats.map((seat, i): FurnitureItem => {
    const [own] = beside(seat, inOrder.slice(0, inOrder.indexOf(seat)), depth), [x, y] = pointAt(seat.face, (own[0] + own[1]) / 2, depth / 2);
    return { id: `majlis-${i + 1}`, catalogId: 'majlis', position: [x, found!.floorLevel, y], rotationY: degreesTo(seat.face), size: [long(own) / 100, (high + BACK) / 100, depth / 100] };
  });
  return { stretches, metres: seats.reduce((sum, { span }) => sum + long(span), 0) / 100, people: stretches.reduce((sum, { people }) => sum + people, 0), items };
}

/**
 * The walls on which the most people can sit. A wall that only takes the corners away from the others is left out, and so is one at which the
 * kitchen or a bed stands, as long as there is another one: a sofa makes room for a majlis, a kitchen does not.
 */
export function usualWalls(home: Home, room: string, size: SeatSize, furniture: readonly FurnitureItem[] = []): Side[] {
  const people = (walls: Side[]): number => seatsAlong(home, room, walls, size).people;
  const staying = furniture.filter(({ catalogId }) => ['kitchen', 'beds'].includes(catalogById.get(catalogId)?.category ?? ''));
  const free = SIDES.filter(side => !seatsAlong(home, room, [side], size).items.some(seat => clashes(seat, staying, home).some(({ kind }) => kind === 'furniture')));
  return [...(free.some(side => people([side])) ? free : SIDES)].sort((a, b) => people([b]) - people([a]))
    .reduce<Side[]>((walls, side) => (people([...walls, side]) > people(walls) ? [...walls, side] : walls), []);
}

/** The seats that were put along the walls at an earlier time. Null as soon as somebody has moved, changed or added one of them. */
export function seatsThere(home: Home, room: string, furniture: readonly FurnitureItem[], person: number): { ids: string[]; walls: Side[]; depth: number; seat: number } | null {
  const seats = furniture.filter(({ catalogId, position: [x, , y] }) => catalogId === 'majlis' && roomAt(home, x, y)?.id === room);
  if (!seats.length) return null;
  const { floorLevel, walls: faces } = home.roomsById.get(room)!, [, height, deep] = seats[0].size, depth = cm(deep), seat = cm(height) - BACK;
  // the pieces stand in the order in which the walls were chosen
  const walls = [...new Set(seats.flatMap(({ rotationY }) => faces.find(face => degreesTo(face) === rotationY)?.side ?? []))];
  const { items } = seatsAlong(home, room, walls, { depth, seat, person });
  const places = (pieces: readonly FurnitureItem[]): string => JSON.stringify(pieces.map(({ position, rotationY, size }) => [position, rotationY, size]));
  return places(items.map(item => tidyItem(item, floorLevel))) === places(seats) ? { ids: seats.map(({ id }) => id), walls, depth, seat } : null;
}

/** The free stretches of the chosen walls, in the order in which the walls were chosen. */
function seatsOf(home: Home, room: Room, walls: readonly Side[], depth: number, person: number): Seat[] {
  const seats: Seat[] = [];
  for (const side of walls) for (const face of room.walls.filter(wall => wall.side === side)) {
    for (const span of freeSpans(home, room, face, depth)) {
      // two seats may share a corner of the room; anywhere else the one that was chosen first stays
      const parts = beside({ face, span }, seats.filter(other => !cornersOf(other).some(corner => cornersOf({ face, span }).includes(corner))), depth);
      seats.push(...parts.filter(part => long(part) >= person).map(part => ({ face, span: part })));
    }
  }
  // a seat that would lie completely in the corners of others is none
  for (const seat of [...seats].reverse()) if (!beside(seat, seats, depth).length) seats.splice(seats.indexOf(seat), 1);
  return seats;
}

/** Where a seat can stand along a wall: inside the room, beside the doors, and away from everything that is fixed to the floor. */
function freeSpans(home: Home, room: Room, face: WallFace, depth: number): Span[] {
  const wall = face.spans.map(([s0, s1]): Span => [cm(s0), cm(s1)]);
  const deepEnough = room.rects.map(rect => seenFrom(face, rect)).filter(({ away }) => away[0] <= 0 && away[1] >= depth);
  const tooNarrow = deepEnough.reduce((rest, { along }) => without(rest, along), wall);
  const openings = face.openings.filter(({ type, z0 }) => type === 'door' || z0 < FLOOR).map(({ s0, s1 }): Span => [cm(s0) - BESIDE_DOOR, cm(s1) + BESIDE_DOOR]);
  const fixed = [...home.fixtures.map(({ rect }) => rect), ...home.doors.flatMap(doorNeeds).map(boxAround)].flatMap(rect => reaching(face, rect, depth));
  return [...tooNarrow, ...openings, ...fixed].reduce(without, wall);
}

/** What is left of a seat when others stand in its corners. */
const beside = (seat: Seat, others: readonly Seat[], depth: number): Span[] =>
  others.filter(other => other !== seat).flatMap(other => reaching(seat.face, floorOf(other, depth), depth)).reduce(without, [seat.span]);

/** The corners of the room in which a seat begins or ends. */
const cornersOf = ({ face, span: [from, to] }: Seat): string[] => [...(from === 0 ? [face.a] : []), ...(to === cm(face.length) ? [face.b] : [])].map(String);

const long = ([from, to]: Span): number => to - from;

/** What is left of some spans when another one is taken away. */
export const without = (spans: Span[], [from, to]: Span): Span[] =>
  spans.flatMap(([a, b]) => ([[a, Math.min(b, from)], [Math.max(a, to), b]] as Span[]).filter(span => long(span) > 0));

/** The part of a wall in front of which a rectangle on the floor stands in the way of a seat. */
function reaching(face: WallFace, rect: Rect, depth: number): Span[] {
  const { along, away } = seenFrom(face, rect);
  return away[0] < depth && away[1] > 0 ? [along] : [];
}

/** Where a rectangle on the floor lies when a person looks at the wall. Rounded to the outside. */
function seenFrom({ a, b, length, inward }: WallFace, [x0, y0, x1, y1]: Rect): { along: Span; away: Span } {
  const measured = (x: number, y: number): Span => {
    const ends = [(x0 - a[0]) * x + (y0 - a[1]) * y, (x1 - a[0]) * x + (y1 - a[1]) * y].map(metres => metres * 100);
    return [Math.floor(Math.min(...ends) + 0.01), Math.ceil(Math.max(...ends) - 0.01)];
  };
  return { along: measured((b[0] - a[0]) / length, (b[1] - a[1]) / length), away: measured(...inward) };
}

/** The point of the plan so many centimetres along a wall and away from it, in metres. */
const pointAt = ({ a, b, length, inward }: WallFace, along: number, away: number): Vec2 =>
  [0, 1].map(k => a[k] + (((b[k] - a[k]) / length) * along + inward[k] * away) / 100) as Vec2;

function floorOf({ face, span: [from, to] }: Seat, depth: number): Rect {
  const [p, q] = [pointAt(face, from, 0), pointAt(face, to, depth)];
  return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])];
}

function boxAround({ cx, cz, hx, hz, angle }: Collider): Rect {
  const [c, s] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))], [x, y] = [hx * c + hz * s, hx * s + hz * c];
  return [cx - x, cz - y, cx + x, cz + y];
}
