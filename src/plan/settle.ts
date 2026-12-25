// What happens to furniture and paint when the plan changes. Nothing is ever deleted here: a sofa whose room is
// gone stays where it was and is reported, so that the app can offer to bring it inside.
import type { Point, Rect } from './types.ts';
import type { Home, Room, Vec2, WallFace } from './home.ts';
import { roomAt } from './derive.ts';
import { followRoom, shiftInside } from './follow.ts';
import { rectsIn } from './outline.ts';

/** Anything with a size that stands, hangs or lies in a home. Metres; rotation in degrees, 0 = front faces south. */
export interface Thing {
  id: string;
  /** The middle of the floor area and the lower edge. For things on a wall: the middle of the back. For things on the ceiling: the top. */
  position: [number, number, number];
  rotationY: number;
  size: [number, number, number];
}
export type Stand = 'floor' | 'wall' | 'ceiling';

export interface Settled<T> {
  /** In the same order. Things that did not move are the same objects as before. */
  items: T[];
  moved: string[];
  /** Things that now stand in a wall or in no room at all. */
  misfits: string[];
}

const FOLLOW = { reach: 0.35, touch: 0.08 };
const turn = (degrees: number): Vec2 => [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
const tidy = (v: number): number => Math.round(v * 1e4) / 1e4 || 0;

/** The space a thing takes on the floor plan: the box around it when it stands at an angle. */
export function footprint(t: Thing, stand: Stand): Rect {
  const [s, c] = turn(t.rotationY), [w, , d] = t.size;
  const hx = (Math.abs(c) * w + Math.abs(s) * d) / 2, hy = (Math.abs(s) * w + Math.abs(c) * d) / 2;
  const front = stand === 'wall' ? d / 2 : 0;
  const x = t.position[0] + s * front, y = t.position[2] + c * front;
  return [x - hx, y - hy, x + hx, y + hy];
}

/** The room a thing is in. For things on a wall: the room they look into. */
export function roomOf(t: Thing, stand: Stand, home: Home): Room | null {
  const [s, c] = turn(t.rotationY), front = stand === 'wall' ? 0.05 : 0;
  return roomAt(home, t.position[0] + s * front, t.position[2] + c * front);
}

const spaces = new WeakMap<Home, Map<string, Rect[]>>();
/** The largest rectangles of the open space a room belongs to: the room itself, and all rooms that are open to it. */
export function spaceOf(home: Home, room: Room): Rect[] {
  let known = spaces.get(home);
  if (!known) { known = new Map(); spaces.set(home, known); }
  const found = known.get(room.id);
  if (found) return found;
  const group = [room];
  for (const a of group) for (const b of home.rooms) if (!group.includes(b) && touching(a.polygon, b.polygon)) group.push(b);
  const rects = rectsIn(group.map(r => r.polygon));
  for (const r of group) known.set(r.id, rects);
  return rects;
}

/** Do two outlines share a piece of a side? */
function touching(a: Vec2[], b: Vec2[]): boolean {
  return a.some((p, i) => {
    const q = a[(i + 1) % a.length], k = p[0] === q[0] ? 0 : 1, o = 1 - k;
    return b.some((r, j) => {
      const s = b[(j + 1) % b.length];
      return r[k] === p[k] && s[k] === p[k] && Math.min(Math.max(p[o], q[o]), Math.max(r[o], s[o])) - Math.max(Math.min(p[o], q[o]), Math.min(r[o], s[o])) > 1e-6;
    });
  });
}

/** The wall a thing hangs on, or null. */
export function wallOf(t: Thing, room: Room): WallFace | null {
  const [s, c] = turn(t.rotationY);
  let best: WallFace | null = null, nearest = 0.2;
  for (const face of room.walls) {
    if (face.inward[0] * s + face.inward[1] * c < 0.9) continue;
    const dx = t.position[0] - face.a[0], dy = t.position[2] - face.a[1];
    const ux = (face.b[0] - face.a[0]) / face.length, uy = (face.b[1] - face.a[1]) / face.length;
    const along = dx * ux + dy * uy, away = Math.abs(dx * face.inward[0] + dy * face.inward[1]);
    if (along > -0.1 && along < face.length + 0.1 && away < nearest) { nearest = away; best = face; }
  }
  return best;
}

const sameOutline = (a: Vec2[], b: Vec2[]): boolean => a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]);
const fits = (box: Rect, rects: Rect[]): boolean => { const s = shiftInside(box, [], rects); return s !== null && Math.hypot(s[0], s[1]) < 0.03; };

/** Lets the furniture follow a changed plan: things at a wall stay at that wall, things that touch them come along. */
export function settle<T extends Thing>(items: readonly T[], before: Home, after: Home, standOf: (item: T) => Stand): Settled<T> {
  const next = items.slice() as T[];
  const moved: string[] = [], misfits: string[] = [];
  const homes = items.map(t => roomOf(t, standOf(t), before));

  for (const old of before.rooms) {
    const room = after.roomsById.get(old.id);
    const mine = items.flatMap((_, i) => (homes[i] === old ? [i] : []));
    if (!mine.length) continue;
    if (!room) { for (const i of mine) if (!roomOf(items[i], standOf(items[i]), after)) misfits.push(items[i].id); continue; }
    if (sameOutline(old.polygon, room.polygon) && old.ceiling === room.ceiling && old.floorLevel === room.floorLevel && sameWalls(old, room)) continue;

    const boxes = mine.map(i => footprint(items[i], standOf(items[i])));
    const shifts = followRoom(boxes, old.polygon, room.polygon, FOLLOW);
    mine.forEach((i, k) => {
      const item = items[i], stand = standOf(item), box = boxes[k];
      let [dx, dy] = shifts[k];
      if (stand === 'wall') { const s = windowShift(item, old, before, after); if (s) [dx, dy] = keepAcross(item, [dx, dy], s); }
      const placed: Rect = [box[0] + dx, box[1] + dy, box[2] + dx, box[3] + dy];
      // things that already stuck out of the room before are left as they are
      const inside = fits(box, spaceOf(before, old));
      const fix: Point | null = shiftInside(placed, [], spaceOf(after, room));
      if (inside && fix) { dx += fix[0]; dy += fix[1]; }
      const position: Thing['position'] = [tidy(item.position[0] + dx), item.position[1], tidy(item.position[2] + dy)];
      position[1] = tidy(height(item, stand, old, room));
      const here = { ...item, position };
      if ((inside && !fix) || !roomOf(here, stand, after)) misfits.push(item.id);
      if (position.some((v, a) => Math.abs(v - item.position[a]) > 1e-4)) { next[i] = here; moved.push(item.id); }
    });
  }
  return { items: next, moved, misfits };
}

const sameWalls = (a: Room, b: Room): boolean => JSON.stringify(a.walls) === JSON.stringify(b.walls);

function height(item: Thing, stand: Stand, old: Room, room: Room): number {
  const y = item.position[1], h = item.size[1];
  if (stand === 'ceiling') return room.ceiling === null || old.ceiling === null ? y : y - old.ceiling + room.ceiling;
  const moved = y + room.floorLevel - old.floorLevel;
  return stand === 'wall' && room.ceiling !== null && moved + h > room.ceiling ? Math.max(0, room.ceiling - h) : moved;
}

/** A curtain hangs at its window: it follows the window, not the wall. */
function windowShift(item: Thing, old: Room, before: Home, after: Home): Vec2 | null {
  const face = wallOf(item, old);
  if (!face) return null;
  const ux = (face.b[0] - face.a[0]) / face.length, uy = (face.b[1] - face.a[1]) / face.length;
  const along = (item.position[0] - face.a[0]) * ux + (item.position[2] - face.a[1]) * uy;
  const window = face.openings.find(o => o.type === 'window' && along > o.s0 && along < o.s1);
  const from = window && before.windowsById.get(window.id), to = window && after.windowsById.get(window.id);
  if (!from || !to || from.axis !== to.axis) return null;
  const by = (to.s0 + to.s1 - from.s0 - from.s1) / 2;
  return from.axis === 'x' ? [by, 0] : [0, by];
}

/** Takes the shift along the wall from the window, and the shift away from the wall from the wall itself. */
function keepAcross(item: Thing, wall: Point, window: Vec2): Point {
  return Math.abs(turn(item.rotationY)[0]) > 0.7 ? [wall[0], window[1]] : [window[0], wall[1]];
}

/** Moves things into the nearest room that has space for them. Things that fit nowhere stay where they are. */
export function bringInside<T extends Thing>(items: readonly T[], home: Home, standOf: (item: T) => Stand, ids: ReadonlySet<string>): T[] {
  return items.map(item => {
    const stand = standOf(item);
    if (!ids.has(item.id) || stand === 'wall') return item;
    const box = footprint(item, stand);
    let best: { room: Room; shift: Point; length: number } | null = null;
    for (const room of home.rooms) {
      const shift = shiftInside(box, [], spaceOf(home, room));
      if (!shift) continue;
      const length = Math.hypot(shift[0], shift[1]) + (room.outdoor ? 1000 : 0);
      if (!best || length < best.length) best = { room, shift, length };
    }
    if (!best) return item;
    const y = stand === 'ceiling' ? best.room.ceiling ?? home.ceiling : best.room.floorLevel;
    return { ...item, position: [tidy(item.position[0] + best.shift[0]), y, tidy(item.position[2] + best.shift[1])] };
  });
}

/**
 * Paint and materials are stored by the name of the surface ("living.wall.north"). When a room gets a new shape its
 * walls are counted anew, so every wall takes over the paint of the wall that was there before. Paint of things that
 * no longer exist is dropped.
 */
export function carryPaint<P>(paint: Record<string, P>, before: Home, after: Home): Record<string, P> {
  const next: Record<string, P> = {};
  const alive = (id: string) => after.roomsById.has(id) || after.doorsById.has(id) || after.windowsById.has(id) || after.fixtures.some(f => f.id === id);
  const known = (id: string) => before.roomsById.has(id) || before.doorsById.has(id) || before.windowsById.has(id) || before.fixtures.some(f => f.id === id);
  for (const [key, value] of Object.entries(paint)) {
    const owner = key.split('.')[0];
    if (before.facesById.has(key) || (known(owner) && !alive(owner))) continue;
    next[key] = value;
  }
  const line = (f: WallFace) => (f.inward[0] ? f.a[0] : f.a[1]);
  const range = (f: WallFace): Vec2 => (f.inward[0] ? [Math.min(f.a[1], f.b[1]), Math.max(f.a[1], f.b[1])] : [Math.min(f.a[0], f.b[0]), Math.max(f.a[0], f.b[0])]);
  for (const room of after.rooms) {
    const old = before.roomsById.get(room.id);
    if (!old) continue;
    for (const face of room.walls) {
      const alike = old.walls.filter(w => w.side === face.side);
      const [lo, hi] = range(face);
      const shared = (w: WallFace) => { const [a, b] = range(w); return Math.max(0, Math.min(hi, b) - Math.max(lo, a)); };
      const there = alike.filter(w => Math.abs(line(w) - line(face)) < 1e-6 && shared(w) > 0).sort((p, q) => shared(q) - shared(p))[0];
      const source = there ?? alike.find(w => w.id === face.id) ?? alike[0];
      if (source && Object.prototype.hasOwnProperty.call(paint, source.id)) next[face.id] = paint[source.id];
    }
  }
  return next;
}
