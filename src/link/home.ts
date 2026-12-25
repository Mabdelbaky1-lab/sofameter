// The whole home as one row of numbers and texts.
//
// What goes through here is the plan file as an object: what writeHome() writes and readHome() reads. So a home from a
// link is checked by the same strict reader as a home from a file, and nothing in here has to be believed. Ids are not
// in the link: things are numbered in their order. Notes, prices and own 3D models have no line here, so they stay behind.
//
// Every function writes and reads, see coder.ts. The order of the lines is the format: a link that somebody has sent
// opens only as long as the same things are coded one after the other, so nothing here may change places.
import type { Coder } from './coder.ts';
import { DOORS, FIXTURES, ITEMS, MATERIALS, PARTS, PATTERNS, SIDES, TIMES, USES } from './lists.ts';

type XY = readonly number[];
type Corner = [x: number, y: number];

interface LinkRoom { id: string; name?: string; use: string; corners: XY[]; ceiling?: number; typed?: number[] }
interface LinkDoor { id: string; kind: string; from: XY; to: XY; height: number; hinge?: string; opens?: string; clearWidth?: number }
interface LinkWindow { id: string; from: XY; to: XY; sill: number; top: number }
interface LinkFixture { id: string; kind: string; corner: XY; size: XY; back: string }
interface LinkCheck { id: string; from: XY; to: XY; cm: number }

/** A material as it is, or with changes. */
export type LinkPaint = string | Look;
interface Look {
  material: string; color?: string; roughness?: number; metalness?: number; relief?: number; opacity?: number;
  size?: number; turn?: number; joint?: number; jointColor?: string; pattern?: string;
}
type Paints = Record<string, LinkPaint>;

export interface LinkItem {
  item: string; at: XY; turn?: number; up?: number; size?: XY; name?: string; locked?: boolean;
  paint?: Paints; lamp?: false | { on: boolean; power: number; kelvin: number };
}
/** A time of day as it is, or with changes. */
export type LinkLight = string | {
  time: string; exposure: number; sunFrom: number; sunHeight: number; sun: number; sky: number; lamps: boolean; lampLevel: number;
};
interface LinkDesign { name?: string; light?: LinkLight; openDoors?: string[]; paint?: Paints; furniture?: LinkItem[] }

export interface LinkFile {
  format: string; version: number; unit?: string;
  name: string; ceiling: number; walls: { outer: number; inner: number };
  rooms: LinkRoom[]; doors: LinkDoor[]; windows: LinkWindow[]; fixtures: LinkFixture[]; checks?: LinkCheck[];
  start?: { at: XY; look: number };
  designs?: LinkDesign[];
}

/** The home with its first design. */
export function codeHome(c: Coder, home?: LinkFile): LinkFile {
  const design = home?.designs?.[0], isOpen = new Set(design?.openDoors);
  const name = c.text(home?.name) ?? '', ceiling = c.uint(home?.ceiling);
  const walls = { outer: c.uint(home?.walls.outer), inner: c.uint(home?.walls.inner) };
  const rooms = c.list(home?.rooms, (room, n) => codeRoom(c, `r${n}`, room));
  const doors = c.list(home?.doors.map(door => ({ ...door, open: isOpen.has(door.id) })), (door, n) => codeDoor(c, `d${n}`, door));
  const windows = c.list(home?.windows, (window, n) => codeWindow(c, `w${n}`, window));
  const fixtures = c.list(home?.fixtures, (fixture, n) => codeFixture(c, `f${n}`, fixture));
  const checks = c.list(home?.checks, (check, n) => codeCheck(c, `c${n}`, check));
  const start = ask(c, home, { there: h => !!h.start }).there ? { at: c.at(home?.start?.at), look: c.uint(home?.start?.look) } : undefined;

  const designName = c.text(design?.name), light = codeLight(c, home && (design?.light ?? 'day'));
  // "r1.wall.north" is the part "wall.north" of the owner "r1", and the owner stands in the link as a number
  const known = home ? ownersIn(home) : [], owners = ownersIn({ rooms, doors, windows, fixtures });
  const paint = codePaints(c, design?.paint, (key = 'building.') => {
    const dot = key.indexOf('.'), owner = c.uint(known.indexOf(key.slice(0, dot)));
    return `${owners[owner] ?? '?'}.${c.one(PARTS, key.slice(dot + 1))}`;
  });
  const furniture = c.list(design?.furniture, item => codeItem(c, item));

  const openDoors = doors.filter(door => door.open).map(door => door.id);
  return onlyWhatIsThere<LinkFile>({
    format: 'home-plan', version: 1, unit: 'cm', name, ceiling, walls,
    rooms, doors: doors.map(({ open: _, ...door }) => door), windows, fixtures, checks: checks.length ? checks : undefined, start,
    designs: [onlyWhatIsThere<LinkDesign>({ name: designName, light, openDoors: openDoors.length ? openDoors : undefined, paint, furniture })],
  });
}

// ---------- the plan ----------

function codeRoom(c: Coder, id: string, room?: LinkRoom): LinkRoom {
  const use = c.one(USES, room?.use);
  const has = ask(c, room, {
    name: r => !!r.name,
    ceiling: r => r.ceiling !== undefined,
    typed: r => !!r.typed?.length,
    firstAlongY: r => alongY(r.corners[0], r.corners[1]),
  });
  const name = has.name ? c.text(room?.name) : undefined, ceiling = has.ceiling ? c.uint(room?.ceiling) : undefined;
  // the sides run along x and y by turns, so one number each is enough, and the last corner follows from the others
  const count = c.uint(room?.corners.length), corners: Corner[] = [c.at(room?.corners[0])];
  for (let i = 1; i < count - 1; i++) corners.push(codeStep(c, has.firstAlongY === (i % 2 === 1), corners[i - 1], room?.corners[i - 1], room?.corners[i]));
  const [first, last] = [corners[0], corners[corners.length - 1]];
  corners.push(has.firstAlongY ? [last[0], first[1]] : [first[0], last[1]]);
  // the sides whose length somebody has typed
  const typed = has.typed ? codeSome(c, count, room && (room.typed ?? [])) : [];
  return onlyWhatIsThere<LinkRoom>({ id, name, use, corners, ceiling, typed: typed.length ? typed : undefined });
}

function codeDoor(c: Coder, id: string, door?: LinkDoor & { open: boolean }): LinkDoor & { open: boolean } {
  const kind = c.one(DOORS, door?.kind);
  const is = ask(c, door, {
    alongY: d => alongY(d.from, d.to),
    hingeAtTo: d => d.hinge === 'to',
    southOrEast: d => d.opens === 'south' || d.opens === 'east',
    open: d => d.open,
    clearWidth: d => d.clearWidth !== undefined,
    // a door that opens along its own wall is a mistake, but one that the page only warns of
    opensAlongWall: d => d.opens !== undefined && alongY(d.from, d.to) === (d.opens === 'north' || d.opens === 'south'),
  });
  const line = codeLine(c, is.alongY, door), height = c.uint(door?.height), clearWidth = is.clearWidth ? c.uint(door?.clearWidth) : undefined;
  const opens = is.alongY === is.opensAlongWall ? (is.southOrEast ? 'south' : 'north') : (is.southOrEast ? 'east' : 'west');
  return onlyWhatIsThere({ id, kind, ...line, height, ...(kind === 'swing' && { hinge: is.hingeAtTo ? 'to' : 'from', opens }), clearWidth, open: is.open });
}

function codeWindow(c: Coder, id: string, window?: LinkWindow): LinkWindow {
  const is = ask(c, window, { alongY: w => alongY(w.from, w.to) });
  return { id, ...codeLine(c, is.alongY, window), sill: c.uint(window?.sill), top: c.uint(window?.top) };
}

const codeFixture = (c: Coder, id: string, fixture?: LinkFixture): LinkFixture => ({
  id, kind: c.one(FIXTURES, fixture?.kind), corner: c.at(fixture?.corner),
  size: [c.uint(fixture?.size[0]), c.uint(fixture?.size[1])], back: c.one(SIDES, fixture?.back),
});

const codeCheck = (c: Coder, id: string, check?: LinkCheck): LinkCheck =>
  ({ id, from: c.at(check?.from), to: c.at(check?.to), cm: c.uint(check?.cm) });

const alongY = (from: XY, to: XY): boolean => from[0] === to[0];

/** Two points on a line along x or y: the first one, and how far it goes. */
function codeLine(c: Coder, y: boolean, line?: { from: XY; to: XY }): { from: Corner; to: Corner } {
  const from = c.at(line?.from);
  return { from, to: codeStep(c, y, from, line?.from, line?.to) };
}

/** The next corner after `start`: only one of its two numbers changes. */
function codeStep(c: Coder, y: boolean, [startX, startY]: Corner, from?: XY, to?: XY): Corner {
  const way = c.int(from && to && (y ? to[1] - from[1] : to[0] - from[0]));
  return y ? [startX, startY + way] : [startX + way, startY];
}

// ---------- the design ----------

type Painted = Pick<LinkFile, 'rooms' | 'doors' | 'windows' | 'fixtures'>;
const ownersIn = ({ rooms, doors, windows, fixtures }: Painted): string[] => ['building', ...[rooms, doors, windows, fixtures].flatMap(all => all.map(({ id }) => id))];

function codePaints(c: Coder, paints: Paints | undefined, codeKey: (key?: string) => string): Paints | undefined {
  const all = c.list(Object.entries(paints ?? {}), (entry): [string, LinkPaint] => [codeKey(entry?.[0]), codePaint(c, entry?.[1])]);
  return all.length ? Object.fromEntries(all) : undefined;
}

function codePaint(c: Coder, paint?: LinkPaint): LinkPaint {
  const look = typeof paint === 'string' ? { material: paint } : paint, material = c.one(MATERIALS, look?.material);
  const has = ask(c, look, {
    color: l => l.color !== undefined,
    roughness: l => l.roughness !== undefined,
    metalness: l => l.metalness !== undefined,
    relief: l => l.relief !== undefined,
    opacity: l => l.opacity !== undefined,
    size: l => l.size !== undefined,
    turn: l => l.turn !== undefined,
    joint: l => l.joint !== undefined,
    jointColor: l => l.jointColor !== undefined,
    pattern: l => l.pattern !== undefined,
  });
  if (!Object.values(has).includes(true)) return material;
  return onlyWhatIsThere<Look>({
    material,
    color: has.color ? c.colour(look?.color) : undefined,
    roughness: has.roughness ? c.part(1000, look?.roughness) : undefined,
    metalness: has.metalness ? c.part(1000, look?.metalness) : undefined,
    relief: has.relief ? c.part(1000, look?.relief) : undefined,
    opacity: has.opacity ? c.part(1000, look?.opacity) : undefined,
    size: has.size ? c.part(100, look?.size) : undefined,
    turn: has.turn ? c.part(10, look?.turn) : undefined,
    joint: has.joint ? c.part(100, look?.joint) : undefined,
    jointColor: has.jointColor ? c.colour(look?.jointColor) : undefined,
    pattern: has.pattern ? c.one(PATTERNS, look?.pattern) : undefined,
  });
}

function codeLight(c: Coder, light?: LinkLight): LinkLight {
  const own = typeof light === 'object' ? light : undefined, time = c.one(TIMES, typeof light === 'string' ? light : own?.time);
  if (!ask(c, light, { changed: () => !!own }).changed) return time;
  return {
    time,
    exposure: c.part(1000, own?.exposure),
    sunFrom: c.part(1000, own?.sunFrom),
    sunHeight: c.part(1000, own?.sunHeight),
    sun: c.part(1000, own?.sun),
    sky: c.part(1000, own?.sky),
    lamps: ask(c, own, { on: l => l.lamps }).on,
    lampLevel: c.part(1000, own?.lampLevel),
  };
}

function codeItem(c: Coder, item?: LinkItem): LinkItem {
  const what = c.one(ITEMS, item?.item), lamp = item?.lamp || undefined;
  const has = ask(c, item, {
    turn: i => !!i.turn,
    up: i => i.up !== undefined,
    size: i => !!i.size,
    name: i => !!i.name,
    locked: i => !!i.locked,
    paint: i => !!i.paint,
    lampOff: i => i.lamp === false,
    lamp: () => !!lamp,
  });
  return onlyWhatIsThere<LinkItem>({
    item: what, at: c.at(item?.at),
    turn: has.turn ? c.uint(item?.turn) : undefined,
    up: has.up ? c.uint(item?.up) : undefined,
    size: has.size ? [c.uint(item?.size?.[0]), c.uint(item?.size?.[1]), c.uint(item?.size?.[2])] : undefined,
    name: has.name ? c.text(item?.name) : undefined,
    locked: has.locked || undefined,
    paint: has.paint ? codePaints(c, item?.paint, key => c.one(PARTS, key)) : undefined,
    lamp: has.lampOff ? false : has.lamp ? { on: ask(c, lamp, { on: l => l.on }).on, power: c.part(1000, lamp?.power), kelvin: c.uint(lamp?.kelvin) } : undefined,
  });
}

// ---------- yes or no ----------

/** Yes or no to several questions about a value, as one number. The writer asks the value, the reader looks into the link. */
function ask<T, Q extends string>(c: Coder, value: T | undefined, questions: Record<Q, (value: T) => boolean>): Record<Q, boolean> {
  const all = Object.keys(questions) as Q[], numbers = all.map((_, i) => i);
  const yes = codeSome(c, all.length, value && numbers.filter(i => questions[all[i]](value)));
  return Object.fromEntries(all.map((question, i) => [question, yes.includes(i)])) as Record<Q, boolean>;
}

/** Some of the numbers from 0 to `count` - 1, as the bits of one number. */
function codeSome(c: Coder, count: number, some?: readonly number[]): number[] {
  const all = Array.from({ length: count }, (_, i) => i);
  const bits = c.uint(some && all.reduce((sum, i) => sum + (some.includes(i) ? 2 ** i : 0), 0));
  return all.filter(i => Math.floor(bits / 2 ** i) % 2 === 1);
}

/** Without the fields that are undefined, so that the result equals the file. */
const onlyWhatIsThere = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
