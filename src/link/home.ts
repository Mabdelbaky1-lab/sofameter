// The whole home as one row of numbers and texts. The same lines write and read, see coder.ts.
//
// What goes through here is the plan file as an object (what writeHome makes and readHome takes), so a home from a link
// is checked by the same strict reader as a home from a file. Ids are not in the link; the reader makes new ones.
import type { Coder } from './coder.ts';
import { DOORS, FIXTURES, ITEMS, MATERIALS, PARTS, PATTERNS, SIDES, TIMES, USES } from './lists.ts';

type XY = readonly number[];
export interface LinkRoom { id: string; use: string; name?: string; ceiling?: number; corners: XY[]; typed?: number[] }
export interface LinkDoor { id: string; kind: string; from: XY; to: XY; height: number; hinge?: string; opens?: string; clearWidth?: number }
export interface LinkWindow { id: string; from: XY; to: XY; sill: number; top: number }
export interface LinkFixture { id: string; kind: string; corner: XY; size: XY; back: string }
export interface LinkCheck { id: string; from: XY; to: XY; cm: number }
export type LinkPaint = string | { material: string; color?: string; roughness?: number; metalness?: number; relief?: number; opacity?: number; size?: number; turn?: number; joint?: number; jointColor?: string; pattern?: string; picture?: string; pictureWidth?: number };
export type LinkLamp = false | { on: boolean; power: number; kelvin: number };
export interface LinkItem { item: string; at: XY; turn?: number; up?: number; size?: XY; name?: string; price?: number; notes?: string; locked?: boolean; paint?: Record<string, LinkPaint>; lamp?: LinkLamp; model?: string }
export type LinkLight = string | { time: string; exposure: number; sunFrom: number; sunHeight: number; sun: number; sky: number; lamps: boolean; lampLevel: number };
export interface LinkDesign { name?: string; light?: LinkLight; openDoors?: string[]; paint?: Record<string, LinkPaint>; furniture?: LinkItem[]; currency?: string }
export interface LinkFile {
  format: string; version: number; unit?: string; name: string; ceiling: number; walls: { outer: number; inner: number };
  rooms: LinkRoom[]; doors: LinkDoor[]; windows: LinkWindow[]; fixtures: LinkFixture[]; checks?: LinkCheck[]; start?: { at: XY; look: number };
  designs?: LinkDesign[]; pictures?: Record<string, string>;
}

/** Bit n of the number is set when value n is there. */
const mask = (...there: boolean[]): number => there.reduce((sum, yes, i) => sum + (yes ? 2 ** i : 0), 0);
const has = (bits: number, i: number): boolean => Math.floor(bits / 2 ** i) % 2 === 1;
/** Leaves out what is not there, so that the result equals the file. */
const only = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;

export function codeHome(c: Coder, f?: LinkFile): LinkFile {
  const design = f?.designs?.[0], open = new Set(design?.openDoors), standing: string[] = [];
  const name = c.text(f?.name) ?? '';
  const ceiling = c.uint(f?.ceiling), walls = { outer: c.uint(f?.walls.outer), inner: c.uint(f?.walls.inner) };
  let n = 0;
  const rooms = c.list(f?.rooms, room => codeRoom(c, `r${++n}`, room));
  n = 0;
  const doors = c.list(f?.doors, door => {
    const id = `d${++n}`, kind = c.one(DOORS, door?.kind), swings = kind === 'swing';
    const bits = c.uint(door && mask(alongY(door), swings && door.hinge === 'to', swings && (door.opens === 'south' || door.opens === 'east'), open.has(door.id), door.clearWidth !== undefined));
    const line = codeLine(c, has(bits, 0), door), height = c.uint(door?.height);
    if (has(bits, 3)) standing.push(id);
    return only<LinkDoor>({ id, kind, ...line, height, hinge: swings ? (has(bits, 1) ? 'to' : 'from') : undefined, opens: swings ? (has(bits, 0) ? (has(bits, 2) ? 'east' : 'west') : (has(bits, 2) ? 'south' : 'north')) : undefined, clearWidth: has(bits, 4) ? c.uint(door?.clearWidth) : undefined });
  });
  n = 0;
  const windows = c.list(f?.windows, w => ({ id: `w${++n}`, ...codeLine(c, c.uint(w && mask(alongY(w))) === 1, w), sill: c.uint(w?.sill), top: c.uint(w?.top) }));
  n = 0;
  const fixtures = c.list(f?.fixtures, x => ({ id: `f${++n}`, kind: c.one(FIXTURES, x?.kind), corner: c.at(x?.corner), size: [c.uint(x?.size[0]), c.uint(x?.size[1])], back: c.one(SIDES, x?.back) }));
  n = 0;
  const checks = c.list(f?.checks, k => ({ id: `c${++n}`, from: c.at(k?.from), to: c.at(k?.to), cm: c.uint(k?.cm) }));
  const start = c.uint(f && mask(f.start !== undefined)) ? { at: c.at(f?.start?.at), look: c.uint(f?.start?.look) } : undefined;

  // owners of paint: 0 is the building, then rooms, doors, windows and fixtures in their order
  const owners = (file: { rooms: { id: string }[]; doors: { id: string }[]; windows: { id: string }[]; fixtures: { id: string }[] }) => ['building', ...[file.rooms, file.doors, file.windows, file.fixtures].flatMap(l => l.map(o => o.id))];
  const before = f ? owners(f) : [], after = owners({ rooms, doors, windows, fixtures });
  const designName = c.text(design?.name), light = codeLight(c, f && (design?.light ?? 'day'));
  const paint = codePaint(c, design?.paint, key => {
    const dot = key?.indexOf('.') ?? 0, owner = c.uint(key === undefined ? 0 : before.indexOf(key.slice(0, dot)));
    return `${after[owner] ?? '?'}.${c.one(PARTS, key?.slice(dot + 1))}`;
  });
  const furniture = c.list(design?.furniture, item => codeItem(c, item));
  return only<LinkFile>({
    format: 'home-plan', version: 1, unit: 'cm', name, ceiling, walls, rooms, doors, windows, fixtures, checks: checks.length ? checks : undefined, start,
    designs: [only<LinkDesign>({ name: designName, light, openDoors: standing.length ? standing : undefined, paint, furniture })],
  });
}

const alongY = (o: { from: XY; to: XY }): boolean => o.from[0] === o.to[0];

/** Two points on one line: the first one, and how far it goes. */
function codeLine(c: Coder, y: boolean, o?: { from: XY; to: XY }): { from: [number, number]; to: [number, number] } {
  const from = c.at(o?.from), way = c.int(o && (y ? o.to[1] - o.from[1] : o.to[0] - o.from[0]));
  return { from, to: y ? [from[0], from[1] + way] : [from[0] + way, from[1]] };
}

function codeRoom(c: Coder, id: string, room?: LinkRoom): LinkRoom {
  const use = c.one(USES, room?.use), typed = room?.typed ?? [];
  const bits = c.uint(room && mask(!!room.name, room.ceiling !== undefined, typed.length > 0, alongY({ from: room.corners[0], to: room.corners[1] })));
  const name = has(bits, 0) ? c.text(room?.name) : undefined, ceiling = has(bits, 1) ? c.uint(room?.ceiling) : undefined;
  // the sides run by turns along x and y; the last corner follows from the others
  const count = c.uint(room?.corners.length), first = c.at(room?.corners[0]), corners: [number, number][] = [first];
  for (let i = 1; i < count - 1; i++) {
    const axis = (i % 2 === 1) === has(bits, 3) ? 1 : 0, last = corners[i - 1], way = c.int(room && room.corners[i][axis] - room.corners[i - 1][axis]);
    corners.push(axis ? [last[0], last[1] + way] : [last[0] + way, last[1]]);
  }
  const last = corners[corners.length - 1];
  corners.push(has(bits, 3) ? [last[0], first[1]] : [first[0], last[1]]);
  const marks = has(bits, 2) ? c.uint(mask(...Array.from({ length: count }, (_, i) => typed.includes(i)))) : 0;
  return only<LinkRoom>({ id, name, use, corners, ceiling, typed: marks ? Array.from({ length: count }, (_, i) => i).filter(i => has(marks, i)) : undefined });
}

function codePaint(c: Coder, paint: Record<string, LinkPaint> | undefined, codeKey: (key?: string) => string): Record<string, LinkPaint> | undefined {
  // a surface with the person's own picture is left out: it gets its usual look
  const entries = Object.entries(paint ?? {}).filter(([, p]) => typeof p === 'string' || !p.picture);
  const all = c.list(entries, entry => {
    const key = codeKey(entry?.[0]), v = entry?.[1], p = typeof v === 'string' ? { material: v } : v, material = c.one(MATERIALS, p?.material);
    const b = c.uint(p && mask(...[p.color, p.roughness, p.metalness, p.relief, p.opacity, p.size, p.turn, p.joint, p.jointColor, p.pattern].map(x => x !== undefined)));
    if (!b) return [key, material] as [string, LinkPaint];
    return [key, only({
      material, color: has(b, 0) ? c.colour(p?.color) : undefined, roughness: has(b, 1) ? c.part(1000, p?.roughness) : undefined, metalness: has(b, 2) ? c.part(1000, p?.metalness) : undefined,
      relief: has(b, 3) ? c.part(1000, p?.relief) : undefined, opacity: has(b, 4) ? c.part(1000, p?.opacity) : undefined, size: has(b, 5) ? c.part(100, p?.size) : undefined, turn: has(b, 6) ? c.part(10, p?.turn) : undefined,
      joint: has(b, 7) ? c.part(100, p?.joint) : undefined, jointColor: has(b, 8) ? c.colour(p?.jointColor) : undefined, pattern: has(b, 9) ? c.one(PATTERNS, p?.pattern) : undefined,
    })] as [string, LinkPaint];
  });
  return all.length ? Object.fromEntries(all) : undefined;
}

function codeLight(c: Coder, light?: LinkLight): LinkLight {
  const own = typeof light === 'object' ? light : undefined, time = c.one(TIMES, own ? own.time : light as string | undefined);
  if (!c.uint(light === undefined ? undefined : mask(!!own))) return time;
  return {
    time, exposure: c.part(1000, own?.exposure), sunFrom: c.part(1000, own?.sunFrom), sunHeight: c.part(1000, own?.sunHeight), sun: c.part(1000, own?.sun), sky: c.part(1000, own?.sky),
    lamps: c.uint(own && mask(own.lamps)) === 1, lampLevel: c.part(1000, own?.lampLevel),
  };
}

/** Notes, prices and the person's own 3D model stay behind. */
function codeItem(c: Coder, v?: LinkItem): LinkItem {
  const item = c.one(ITEMS, v?.item);
  const b = c.uint(v && mask(!!v.turn, v.up !== undefined, !!v.size, !!v.name, !!v.locked, !!v.paint && Object.values(v.paint).some(p => typeof p === 'string' || !p.picture), v.lamp === false, typeof v.lamp === 'object'));
  const at = c.at(v?.at), lamp = typeof v?.lamp === 'object' ? v.lamp : undefined;
  return only<LinkItem>({
    item, at, turn: has(b, 0) ? c.uint(v?.turn) : undefined, up: has(b, 1) ? c.uint(v?.up) : undefined, size: has(b, 2) ? [c.uint(v?.size?.[0]), c.uint(v?.size?.[1]), c.uint(v?.size?.[2])] : undefined,
    name: has(b, 3) ? c.text(v?.name) : undefined, locked: has(b, 4) ? true : undefined, paint: has(b, 5) ? codePaint(c, v?.paint, key => c.one(PARTS, key)) : undefined,
    lamp: has(b, 6) ? false : has(b, 7) ? { on: c.uint(lamp && mask(lamp.on)) === 1, power: c.part(1000, lamp?.power), kelvin: c.uint(lamp?.kelvin) } : undefined,
  });
}
