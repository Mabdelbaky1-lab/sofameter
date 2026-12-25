// Where light comes from after sunset. A lamp shines from its own shade. A room in which nobody has put a lamp yet is lit softly as well:
// people want to see their home in the evening before they have bought the last lamp.
import * as THREE from 'three';
import type { FurnitureItem, Vec3 } from '../design/types.ts';
import type { CatalogItem } from '../furniture/catalog.ts';
import { rectOf } from '../geometry/parts.ts';
import { roomAt } from '../plan/derive.ts';
import type { Door, Home, Room, Vec2 } from '../plan/home.ts';
import type { Rect } from '../plan/types.ts';

/** `power`: candela, before the slider for all lamps. `reach`: metres. */
export interface Lamp { room: Room | null; at: Vec3; color: THREE.Color; power: number; reach: number }

/** The strength 1 of the catalogue, in candela. */
const CANDELA = 5;
const SOFT = new THREE.Color('#ffd3a0'), LANTERN = new THREE.Color('#ffb772');
/** So high above the floor is the light of a room whose lamp cannot be seen, and so high is a lantern on a small table. */
const MIDDLE = 1.9, TABLE = 0.75;

/** `inside`: somebody walks through the home and sees its ceilings. */
export function lampsOf(home: Home, pieces: Iterable<{ item: FurnitureItem; def: CatalogItem }>, inside: boolean): Lamp[] {
  const lamps: Lamp[] = [], lit = new Set<Room>(), tables = new Map<Room, Vec3>();
  for (const { item: { position: [x, y, z], rotationY, size, light }, def } of pieces) {
    const room = roomAt(home, x, z), usual = def.light;
    if (room && def.id === 'coffee-table-round') tables.set(room, [x, y + TABLE, z]);
    if (!usual) continue;
    if (room) lit.add(room);
    if (light && !light.on) continue;
    const color = lampColor(light?.kelvin ?? usual.kelvin), power = (light?.intensity ?? usual.intensity) * CANDELA, turn = THREE.MathUtils.degToRad(rotationY), ahead = usual.z ?? 0;
    // nobody sees a lamp on the ceiling from outside. Its light would only make a bright spot where the ceiling is missing
    if (def.stand === 'ceiling' && !inside) lamps.push({ room, at: [x, MIDDLE, z], color, power: power * 1.3, reach: usual.reach * 1.1 });
    else lamps.push({ room, at: [x + Math.sin(turn) * ahead, y + (usual.y * size[1]) / def.size[1], z + Math.cos(turn) * ahead], color, power, reach: usual.reach });
  }
  for (const room of home.rooms) {
    if (lit.has(room)) continue;
    const [x, z] = room.labelPos;
    if (room.outdoor) lamps.push({ room, at: tables.get(room) ?? [x, TABLE, z], color: LANTERN, power: 1.3, reach: 3 });
    else lamps.push({ room, at: [x, inside ? (room.ceiling ?? MIDDLE) - 0.35 : MIDDLE, z], color: SOFT, power: THREE.MathUtils.clamp(room.area * 0.4, 3, 6), reach: THREE.MathUtils.clamp(Math.sqrt(room.area) * 1.4, 3.4, 5.4) });
  }
  return lamps;
}

// A large home has more lamps than a picture can show at the same time. The first ones of these two lists get the lights there are.

/** Seen from outside: every room is lit before one gets its second lamp, the large rooms first. */
export function roomByRoom(lamps: readonly Lamp[]): Lamp[] {
  const count = new Map<Room | null, number>(), turn = new Map<Lamp, number>();
  for (const lamp of [...lamps].sort((a, b) => b.power - a.power)) {
    turn.set(lamp, count.get(lamp.room) ?? 0);
    count.set(lamp.room, turn.get(lamp)! + 1);
  }
  return [...turn.keys()].sort((a, b) => turn.get(a)! - turn.get(b)! || (b.room?.area ?? 0) - (a.room?.area ?? 0));
}

/** For a walker: first the rooms he can look into, and there the nearest lamps. One in the next room would only shine through the wall. */
export function nearby(lamps: readonly Lamp[], home: Home, at: Vec2, isClosed: (door: Door) => boolean): Lamp[] {
  const seen = roomsInSight(home, at, isClosed), far = (lamp: Lamp) => Math.hypot(lamp.at[0] - at[0], lamp.at[2] - at[1]) + (lamp.room && seen.has(lamp.room) ? 0 : 1000);
  return [...lamps].sort((a, b) => far(a) - far(b));
}

/** Looks around in steps of 4 degrees, as far as the next wall or closed door. */
function roomsInSight(home: Home, at: Vec2, isClosed: (door: Door) => boolean): Set<Room> {
  const walls = [...home.structure.solids, ...home.doors.filter(isClosed).map(rectOf)], seen = new Set<Room>();
  for (let degrees = 0; degrees < 360; degrees += 4) {
    const angle = THREE.MathUtils.degToRad(degrees), way: Vec2 = [Math.cos(angle), Math.sin(angle)];
    const far = Math.min(...walls.map(rect => distance(rect, at, way)));
    for (const room of home.rooms) if (!seen.has(room) && room.rects.some(rect => distance(rect, at, way) < far)) seen.add(room);
  }
  return seen;
}

/** How far a rectangle lies in a direction (of length 1). Infinity when the way misses it. */
function distance([x0, y0, x1, y1]: Rect, [x, y]: Vec2, [dx, dy]: Vec2): number {
  const [ax, bx] = [(x0 - x) / dx, (x1 - x) / dx], [ay, by] = [(y0 - y) / dy, (y1 - y) / dy];
  const from = Math.max(Math.min(ax, bx), Math.min(ay, by), 0), to = Math.min(Math.max(ax, bx), Math.max(ay, by));
  return from < to ? from : Infinity;
}

/** The colour of a lamp from the number on its box. On walls that are warm themselves this light looks too red, so there is a little more
 *  green and blue in it. */
function lampColor(kelvin: number): THREE.Color {
  const t = THREE.MathUtils.clamp(kelvin, 1000, 12000) / 100;
  const r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332);
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  const [red, green, blue] = [r, g + 27, b + 35].map(v => THREE.MathUtils.clamp(v / 255, 0, 1));
  return new THREE.Color().setRGB(red, green, blue, THREE.SRGBColorSpace);
}
