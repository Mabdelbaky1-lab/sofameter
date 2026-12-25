// Where a piece of furniture goes when a person points at a place, and what it gets in the way of. Pure functions.
import type { Rect } from '../plan/types.ts';
import type { Door, Fixture, Home, Room, WallFace } from '../plan/home.ts';
import { roomAt } from '../plan/derive.ts';
import { shiftInside } from '../plan/follow.ts';
import { footprint, roomOf, spaceOf, wallOf } from '../plan/settle.ts';
import { catalogById, standOf } from '../furniture/catalog.ts';
import { doorColliders, furnitureCollider, rectsOverlap, type Collider } from '../geometry/collision.ts';
import { slidingPanels } from '../geometry/doors.ts';
import { levels } from './file.ts';
import { tidyItem, type FurnitureItem } from './types.ts';

export interface PlaceOptions {
  /** The other pieces, to line up with and to stand on. */
  others?: readonly FurnitureItem[];
  /** Turns the back to a wall that is near. For pieces that are placed for the first time. */
  autoTurn?: boolean;
  /** Pull to walls and neighbours. On unless it is switched off. */
  snap?: boolean;
  /** Centimetres from one place to the next while it is dragged. Walls and neighbours still pull. 0 or missing: every centimetre. */
  step?: number;
}

/** Metres from which a piece jumps to a wall or to the side of its neighbour. */
const PULL = { wall: 0.14, neighbour: 0.07 };
/** Metres by which two things may reach into each other without being in each other's way. */
export const TOUCH = 0.03;

/** Moves a piece to the point (x, y) of the plan, as near as the walls allow. The result is tidy: whole centimetres. */
export function placeItem(item: FurnitureItem, x: number, y: number, home: Home, options: PlaceOptions = {}): FurnitureItem {
  const stand = standOf(item), def = catalogById.get(item.catalogId), { step } = options;
  if (step) [x, y] = [x, y].map(v => (Math.round((v * 100) / step) * step) / 100);
  if (stand === 'wall') return placeOnWall(item, x, y, home);
  const { floor, ceiling } = levels(home, x, y), room = roomAt(home, x, y);
  if (stand === 'ceiling') return tidyItem({ ...item, position: [x, ceiling, y] }, ceiling);
  let next: FurnitureItem = { ...item, position: [x, floor, y] };
  if (!room) return tidyItem(next, floor);

  if (options.autoTurn) {
    const wall = nearestFace([room], x, y);
    if (wall && wall.distance < item.size[2] / 2 + 0.45) next.rotationY = degreesTo(wall.face);
  }
  const box = footprint(next, 'floor'), space = spaceOf(home, room);
  let shift = shiftInside(box, [], space) ?? [0, 0];
  if (options.snap !== false && next.rotationY % 90 === 0) {
    const walls = [...home.structure.solids, ...home.rooms.flatMap(r => r.rails.map(l => l.rect))], mates = def?.solid ? neighbours(next, options.others ?? []) : [];
    const near = moved(box, shift), pulled = pull(near, walls, mates), fix = shiftInside(moved(near, pulled), [], space) ?? [0, 0];
    shift = [shift[0] + pulled[0] + fix[0], shift[1] + pulled[1] + fix[1]];
  }
  next = { ...next, position: [x + shift[0], floor, y + shift[1]] };
  if (def?.onTop) {
    const below = (options.others ?? []).filter(o => o.id !== item.id && catalogById.get(o.catalogId)?.tableTop && rectsOverlap(furnitureCollider(next), furnitureCollider(o), -0.05));
    next.position[1] = Math.max(floor, ...below.map(o => o.position[1] + o.size[1]));
  }
  return tidyItem(next, floor);
}

/** Hangs a piece on the wall nearest to a point, at the height it has now. */
function placeOnWall(item: FurnitureItem, x: number, y: number, home: Home): FurnitureItem {
  const near = nearestFace(home.rooms, x, y);
  if (!near) return tidyItem({ ...item, position: [x, item.position[1], y] });
  const { face, s } = near, half = item.size[0] / 2, floor = home.roomsById.get(face.room)!.floorLevel;
  const span = face.spans.reduce((best, [a, b]) => (Math.abs(s - Math.max(a, Math.min(b, s))) < Math.abs(s - Math.max(best[0], Math.min(best[1], s))) ? [a, b] : best), face.spans[0]);
  const along = span[1] - span[0] < item.size[0] ? (span[0] + span[1]) / 2 : Math.max(span[0] + half, Math.min(span[1] - half, s));
  const ux = (face.b[0] - face.a[0]) / face.length, uy = (face.b[1] - face.a[1]) / face.length;
  const height = Math.max(0, Math.min(face.height - item.size[1], item.position[1] - floor));
  return tidyItem({ ...item, rotationY: degreesTo(face), position: [face.a[0] + ux * along, floor + height, face.a[1] + uy * along] }, floor);
}

/** Metres between two places that a new piece tries: along the walls, on the floor, and on the floor of a room that is nearly full. */
const TRY = { wall: 0.1, floor: 0.25, full: 0.05 };
/** What has no back stands in the middle of a room, as long as the middle is free. */
const NO_BACK = ['rug', 'coffee-table', 'coffee-table-round', 'dining-table', 'dining-table-round', 'island', 'outdoor-table'];

/** A new piece at a free place in a room: with its back in the middle of the longest free stretch of wall, otherwise free on the floor, as
 *  near to the middle of the room as it can. Small things come to a table, curtains to a window. When nothing is free, the piece comes to
 *  the middle of the room, and clashes() says what is in the way. */
export function placeNew(item: FurnitureItem, room: string, home: Home, others: readonly FurnitureItem[]): FurnitureItem {
  const chosen = home.roomsById.get(room), stand = standOf(item), [x, y] = chosen?.labelPos ?? home.center;
  // a balcony has a railing and no wall: what hangs on a wall goes to the nearest one of the home
  const place = chosen && stand === 'wall' && !nearestFace([chosen], x, y) ? home.roomsById.get(nearestFace(home.rooms, x, y)?.face.room ?? '') : chosen;
  const possible = (f: FurnitureItem) => !!inTheWay(f, others, home).next().done, good = (f: FurnitureItem) => possible(f) && !others.some(o => sameSpace(f, o));
  function* tries(r: Room): Generator<FurnitureItem | null | undefined> {
    if (catalogById.get(item.catalogId)?.onTop) yield others.filter(o => catalogById.get(o.catalogId)?.tableTop && roomOf(o, 'floor', home) === r).map(o => placeItem(item, o.position[0], o.position[2], home, { others, snap: false })).find(good);
    if (item.catalogId === 'curtain') yield r.walls.flatMap(w => w.openings.filter(o => o.type === 'window').map(o => backTo(item, w, (o.s0 + o.s1) / 2, home))).find(good);
    if (stand === 'ceiling' || NO_BACK.includes(item.catalogId)) yield onFloor(item, r, home, TRY.floor, good);
    if (stand !== 'ceiling') { yield atWall(item, r, home, (f, w, s) => good(f) && !covers(f, w, s)); yield atWall(item, r, home, possible); }
    if (stand !== 'wall') { yield onFloor(item, r, home, TRY.floor, good); yield onFloor(item, r, home, TRY.full, possible); }
  }
  if (place) for (const found of tries(place)) if (found) return found;
  return placeItem(item, x, y, home, { others, autoTurn: true });
}

/** Do two pieces need the same space? Rugs are as good as flat, so they lie under everything, but not on each other. */
function sameSpace(a: FurnitureItem, b: FurnitureItem): boolean {
  const p = boxOf(a), q = boxOf(b), rugs = a.catalogId === 'rug' && b.catalogId === 'rug';
  return (rugs || (p.y0 < q.y1 - TOUCH && q.y0 < p.y1 - TOUCH)) && rectsOverlap(p, q);
}

/** Does a piece at a wall, its middle at s, stand or hang before a door or a window? */
const covers = (f: FurnitureItem, wall: WallFace, s: number): boolean =>
  wall.openings.some(o => s - f.size[0] / 2 < o.s1 && s + f.size[0] / 2 > o.s0 && f.position[1] < o.z1 - TOUCH && f.position[1] + f.size[1] > o.z0 + TOUCH);

/** A piece with its back to a wall, its middle at s. */
function backTo(item: FurnitureItem, wall: WallFace, s: number, home: Home): FurnitureItem {
  const from = standOf(item) === 'wall' ? 0.01 : item.size[2] / 2, at = [0, 1].map(k => wall.a[k] + ((wall.b[k] - wall.a[k]) / wall.length) * s + wall.inward[k] * from);
  return placeItem({ ...item, rotationY: degreesTo(wall) }, at[0], at[1], home, { snap: false });
}

/** The middle of the longest stretch of wall where a piece fits everywhere. */
function atWall(item: FurnitureItem, room: Room, home: Home, fits: (f: FurnitureItem, wall: WallFace, s: number) => boolean): FurnitureItem | null {
  let best: FurnitureItem[] = [];
  for (const wall of room.walls) for (const [a, b] of wall.spans) {
    const steps = Math.floor((b - a - item.size[0]) / 2 / TRY.wall + 1e-6);
    let free: FurnitureItem[] = [];
    for (let k = -steps; k <= steps; k++) {
      const s = (a + b) / 2 + k * TRY.wall, there = backTo(item, wall, s, home);
      if (fits(there, wall, s)) free.push(there); else free = [];
      if (free.length > best.length) best = free;
    }
  }
  return best[best.length >> 1] ?? null;
}

/** The free place that is nearest to the middle of a room, lengthways or across. */
function onFloor(item: FurnitureItem, room: Room, home: Home, step: number, fits: (f: FurnitureItem) => boolean): FurnitureItem | null {
  const [mx, my] = room.labelPos;
  /** The two ends of a line, and between them every place that is a number of steps away from the middle. */
  const line = (from: number, to: number, middle: number): number[] => {
    const places = to < from ? [] : [from, to];
    for (let v = middle - Math.floor((middle - from) / step) * step; v < to; v += step) places.push(v);
    return places;
  };
  for (const turn of [0, 90]) {
    const turned = { ...item, rotationY: item.rotationY + turn }, [x0, y0, x1, y1] = footprint({ ...turned, position: [0, 0, 0] }, 'floor');
    const places = spaceOf(home, room).flatMap(s => line(s[0] - x0, s[2] - x1, mx).flatMap(x => line(s[1] - y0, s[3] - y1, my).map(y => ({ x, y, far: Math.hypot(x - mx, y - my) })))).filter(p => roomAt(home, p.x, p.y) === room);
    for (const { x, y } of places.sort((p, q) => p.far - q.far)) {
      const there = placeItem(turned, x, y, home, { snap: false });
      if (fits(there)) return there;
    }
  }
  return null;
}

/** The rotation that turns the back to a wall. */
export const degreesTo = (face: WallFace): number => (Math.round((Math.atan2(face.inward[0], face.inward[1]) * 180) / Math.PI) + 360) % 360;

/** The wall nearest to a point, how far away it is, and where along the wall that is. */
export function nearestFace(rooms: readonly Room[], x: number, y: number): { face: WallFace; distance: number; s: number } | null {
  let best: { face: WallFace; distance: number; s: number } | null = null;
  for (const room of rooms) for (const face of room.walls) for (const [t0, t1] of face.spans) {
    const ux = (face.b[0] - face.a[0]) / face.length, uy = (face.b[1] - face.a[1]) / face.length, dx = x - face.a[0], dy = y - face.a[1];
    const s = Math.max(t0, Math.min(t1, dx * ux + dy * uy)), distance = Math.hypot(dx - ux * s, dy - uy * s);
    if (!best || distance < best.distance - 1e-9) best = { face, distance, s };
  }
  return best;
}

const moved = (r: Rect, [dx, dy]: readonly number[]): Rect => [r[0] + dx, r[1] + dy, r[2] + dx, r[3] + dy];

function neighbours(item: FurnitureItem, others: readonly FurnitureItem[]): Rect[] {
  return others.filter(o => o.id !== item.id && o.rotationY % 90 === 0 && catalogById.get(o.catalogId)?.solid && standOf(o) === 'floor').map(o => footprint(o, 'floor'));
}

/** The small shift that makes a box touch a wall, or line up with a neighbour. */
function pull(box: Rect, walls: readonly Rect[], mates: readonly Rect[]): [number, number] {
  const shift: [number, number] = [0, 0];
  for (const k of [0, 1] as const) {
    const o = 1 - k, near: number[] = [];
    const beside = (r: Rect, slack: number) => box[o] < r[o + 2] + slack && box[o + 2] > r[o] - slack;
    for (const w of walls) if (beside(w, -0.02)) near.push(...[w[k] - box[k + 2], w[k + 2] - box[k]].filter(v => Math.abs(v) <= PULL.wall));
    // a wall is stronger than a neighbour
    if (!near.length) for (const m of mates) if (beside(m, 0.3)) near.push(...[m[k] - box[k + 2], m[k + 2] - box[k], m[k] - box[k], m[k + 2] - box[k + 2]].filter(v => Math.abs(v) <= PULL.neighbour));
    if (near.length) shift[k] = near.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
  }
  return shift;
}

export interface Clash { kind: 'wall' | 'fixture' | 'furniture' | 'door' | 'outside'; id: string }

/** A box that stands on the floor. */
export const upright = (id: string, kind: Collider['kind'], r: Rect, top: number): Collider =>
  ({ id, kind, cx: (r[0] + r[2]) / 2, cz: (r[1] + r[3]) / 2, hx: (r[2] - r[0]) / 2, hz: (r[3] - r[1]) / 2, angle: 0, y0: 0, y1: top });
export const fixtureBox = (f: Fixture): Collider => upright(f.id, 'fixture', f.rect, f.height);

/** The box of a piece where it stands, hangs on a wall or hangs from the ceiling. */
export function boxOf(item: FurnitureItem): Collider {
  const stand = standOf(item), box = furnitureCollider(item, stand === 'wall');
  return stand === 'ceiling' ? { ...box, y0: box.y0 - item.size[1], y1: box.y0 } : box;
}

/** Works something out once for every home. */
function oncePerHome<T>(make: (home: Home) => T): (home: Home) => T {
  const known = new WeakMap<Home, T>();
  return home => { let found = known.get(home); if (found === undefined) known.set(home, found = make(home)); return found; };
}
/** The walls with their windows, and the railings. The openings of doors are free. */
export const wallsOf = oncePerHome((home): Collider[] =>
  [...home.structure.solids.map((r, i) => upright(`wall-${i + 1}`, 'wall', r, home.structure.height)), ...home.rooms.flatMap(r => r.rails.map(l => upright(l.id, 'rail', l.rect, l.height)))]);
const doorsOf = oncePerHome((home): Collider[][] => home.doors.map(doorNeeds));

/** The places that have to stay free around a door: the way of the leaf, the opening itself with a hand's breadth on both
 *  sides, and in the middle of the part that opens as much floor as a person needs to go through. */
export function doorNeeds(d: Door): Collider[] {
  const across = (s0: number, s1: number, reach: number): Collider => {
    const s = (s0 + s1) / 2, m = (d.faceA + d.faceB) / 2, along = (s1 - s0) / 2, deep = Math.abs(d.faceB - d.faceA) / 2 + reach;
    return { id: d.id, kind: 'door', cx: d.axis === 'x' ? s : m, cz: d.axis === 'x' ? m : s, hx: d.axis === 'x' ? along : deep, hz: d.axis === 'x' ? deep : along, angle: 0, y0: 0, y1: d.height };
  };
  const free = middleOfWay(d);
  return [...(d.kind === 'swing' ? [0.25, 0.5, 0.75, 1].flatMap(k => doorColliders(d, k)) : []), across(d.s0 + 0.05, d.s1 - 0.05, 0.25), across(free - PERSON / 2, free + PERSON / 2, 0.6)];
}
/** The room a person needs to go through a door, in metres. */
const PERSON = 0.5;

/** Where people go through a door, along the wall. An open sliding door leaves the part beside its panels. */
function middleOfWay(d: Door): number {
  if (d.kind !== 'slide') return (d.s0 + d.s1) / 2;
  const [[from, to]] = slidingPanels(d, 1);
  return d.hinge === 's0' ? (to + d.s1) / 2 : (d.s0 + from) / 2;
}

/** Everything a piece gets in the way of. An empty list means that it can stand there. */
export const clashes = (item: FurnitureItem, items: readonly FurnitureItem[], home: Home): Clash[] => [...inTheWay(item, items, home)];

/** One after the other, so that a search for a free place can stop at the first one. */
function* inTheWay(item: FurnitureItem, items: readonly FurnitureItem[], home: Home): Generator<Clash, void> {
  const stand = standOf(item), room = roomOf(item, stand, home);
  if (!room || (stand === 'wall' && !wallOf(item, room))) { yield { kind: 'outside', id: '' }; return; }
  if (stand === 'ceiling') return;
  const me = boxOf(item), overlaps = (c: Collider) => me.y0 < c.y1 - TOUCH && me.y1 > c.y0 + TOUCH && meet(me, c);
  // rugs and lamps on a table may lie anywhere inside a room
  const wall = wallsOf(home).find(c => meet(me, c));
  if (wall) yield { kind: 'wall', id: wall.id };
  if (!catalogById.get(item.catalogId)?.solid) return;
  for (const f of home.fixtures) if (overlaps(fixtureBox(f))) yield { kind: 'fixture', id: f.id };
  for (const o of items) if (o.id !== item.id && catalogById.get(o.catalogId)?.solid && !tucks(item, o) && overlaps(boxOf(o))) yield { kind: 'furniture', id: o.id };
  for (const needs of doorsOf(home)) if (me.y0 < needs[0].y1 && needs.some(c => meet(me, c))) yield { kind: 'door', id: needs[0].id };
}

/** Do two boxes overlap on the plan by more than a touch? Most of them are far apart, which is quick to see. */
function meet(a: Collider, b: Collider): boolean {
  const reach = a.hx + a.hz + b.hx + b.hz;
  return Math.abs(a.cx - b.cx) < reach && Math.abs(a.cz - b.cz) < reach && rectsOverlap(a, b, -TOUCH);
}

/** Are these two a chair and a table? Then one may stand under the other. */
export function tucks(a: FurnitureItem, b: FurnitureItem): boolean {
  const [p, q] = [a, b].map(i => catalogById.get(i.catalogId));
  return !!(p?.tucks && q?.tableTop) || !!(q?.tucks && p?.tableTop);
}

/** The pieces that stand in no room or stick into a wall, for example after a room was made smaller. */
export const strays = (items: readonly FurnitureItem[], home: Home): string[] =>
  items.filter(i => { const c = clashes({ ...i }, [], home); return c.some(k => k.kind === 'outside' || k.kind === 'wall'); }).map(i => i.id);
