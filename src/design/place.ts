// Where a piece of furniture goes when a person points at a place, and what it gets in the way of. Pure functions.
import type { Rect } from '../plan/types.ts';
import type { Door, Home, Room, WallFace } from '../plan/home.ts';
import { roomAt } from '../plan/derive.ts';
import { shiftInside } from '../plan/follow.ts';
import { footprint, roomOf, spaceOf, wallOf } from '../plan/settle.ts';
import { catalogById, standOf, type CatalogItem } from '../furniture/catalog.ts';
import { doorColliders, furnitureCollider, rectsOverlap, type Collider } from '../geometry/collision.ts';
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
const TOUCH = 0.03;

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
  const room = roomAt(home, x, y), near = nearestFace(room ? [room] : home.rooms, x, y);
  if (!near) return tidyItem({ ...item, position: [x, item.position[1], y] });
  const { face, s } = near, half = item.size[0] / 2, floor = home.roomsById.get(face.room)!.floorLevel;
  const span = face.spans.reduce((best, [a, b]) => (Math.abs(s - Math.max(a, Math.min(b, s))) < Math.abs(s - Math.max(best[0], Math.min(best[1], s))) ? [a, b] : best), face.spans[0]);
  const along = span[1] - span[0] < item.size[0] ? (span[0] + span[1]) / 2 : Math.max(span[0] + half, Math.min(span[1] - half, s));
  const ux = (face.b[0] - face.a[0]) / face.length, uy = (face.b[1] - face.a[1]) / face.length;
  const height = Math.max(0, Math.min(face.height - item.size[1], item.position[1] - floor));
  return tidyItem({ ...item, rotationY: degreesTo(face), position: [face.a[0] + ux * along, floor + height, face.a[1] + uy * along] }, floor);
}

/** A new piece at a free place in a room: with its back to a wall if it can, otherwise free on the floor. When nothing is free, it
 *  comes to the middle of the room, and clashes() says what is in the way. */
export function placeNew(item: FurnitureItem, room: string, home: Home, others: readonly FurnitureItem[]): FurnitureItem {
  const at = home.roomsById.get(room)?.labelPos ?? home.center;
  return placeItem(item, at[0], at[1], home, { others, autoTurn: true }); // STEP 1 ONLY: always the middle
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

const wallColliders = new WeakMap<Home, Collider[]>();
function wallsOf(home: Home): Collider[] {
  let list = wallColliders.get(home);
  if (!list) {
    const upright = (id: string, r: Rect, top: number): Collider => ({ id, kind: 'wall', cx: (r[0] + r[2]) / 2, cz: (r[1] + r[3]) / 2, hx: (r[2] - r[0]) / 2, hz: (r[3] - r[1]) / 2, angle: 0, y0: 0, y1: top });
    list = [...home.structure.solids.map((r, i) => upright(`wall-${i + 1}`, r, home.structure.height)), ...home.rooms.flatMap(r => r.rails.map(l => upright(l.id, l.rect, l.height)))];
    wallColliders.set(home, list);
  }
  return list;
}

/** The places that have to stay free around a door: the way of the leaf, the opening itself with a hand's breadth on both
 *  sides, and in the middle of the part that opens as much floor as a person needs to go through. */
export function doorNeeds(d: Door): Collider[] {
  const across = (s0: number, s1: number, reach: number): Collider => {
    const s = (s0 + s1) / 2, m = (d.faceA + d.faceB) / 2, along = (s1 - s0) / 2, deep = Math.abs(d.faceB - d.faceA) / 2 + reach;
    return { id: d.id, kind: 'door', cx: d.axis === 'x' ? s : m, cz: d.axis === 'x' ? m : s, hx: d.axis === 'x' ? along : deep, hz: d.axis === 'x' ? deep : along, angle: 0, y0: 0, y1: d.height };
  };
  const free = d.kind === 'slide' ? (d.s0 * 3 + d.s1) / 4 : (d.s0 + d.s1) / 2;
  return [...(d.kind === 'swing' ? [0.25, 0.5, 0.75, 1].flatMap(k => doorColliders(d, k)) : []), across(d.s0 + 0.05, d.s1 - 0.05, 0.25), across(free - PERSON / 2, free + PERSON / 2, 0.6)];
}
/** The room a person needs to go through a door, in metres. */
const PERSON = 0.5;

/** Everything a piece gets in the way of. An empty list means that it can stand there. */
export function clashes(item: FurnitureItem, items: readonly FurnitureItem[], home: Home): Clash[] {
  const stand = standOf(item), def = catalogById.get(item.catalogId), out: Clash[] = [];
  const room = roomOf(item, stand, home);
  if (!room || (stand === 'wall' && !wallOf(item, room))) return [{ kind: 'outside', id: '' }];
  if (stand === 'ceiling') return out;
  const me = furnitureCollider(item, stand === 'wall'), overlaps = (c: Collider) => me.y0 < c.y1 - TOUCH && me.y1 > c.y0 + TOUCH && rectsOverlap(me, c, -TOUCH);
  // rugs and lamps on a table may lie anywhere inside a room
  const wall = wallsOf(home).find(c => rectsOverlap(me, c, -TOUCH));
  if (wall) out.push({ kind: 'wall', id: wall.id });
  if (!def?.solid) return out;
  for (const f of home.fixtures) { const [x0, y0, x1, y1] = f.rect; if (overlaps({ id: f.id, kind: 'fixture', cx: (x0 + x1) / 2, cz: (y0 + y1) / 2, hx: (x1 - x0) / 2, hz: (y1 - y0) / 2, angle: 0, y0: 0, y1: f.height })) out.push({ kind: 'fixture', id: f.id }); }
  for (const o of items) {
    const other = catalogById.get(o.catalogId);
    if (o.id === item.id || !other?.solid || tucked(def, other) || tucked(other, def)) continue;
    if (overlaps(furnitureCollider(o, standOf(o) === 'wall'))) out.push({ kind: 'furniture', id: o.id });
  }
  for (const d of home.doors) if (me.y0 < d.height && doorNeeds(d).some(c => rectsOverlap(me, c, -TOUCH))) out.push({ kind: 'door', id: d.id });
  return out;
}

const tucked = (chair: CatalogItem, table: CatalogItem): boolean => chair.tucks === true && table.tableTop === true;

/** The pieces that stand in no room or stick into a wall, for example after a room was made smaller. */
export const strays = (items: readonly FurnitureItem[], home: Home): string[] =>
  items.filter(i => { const c = clashes({ ...i }, [], home); return c.some(k => k.kind === 'outside' || k.kind === 'wall'); }).map(i => i.id);
