// Small helpers for the unit tests. Not part of the app.
import { readdirSync, readFileSync } from 'node:fs';
import type { Plan, PlanDoor, PlanFixture, PlanRoom, PlanWindow, Point, Rect } from './types.ts';
import { emptyPlan } from './types.ts';
import { NOTHING, layoutOf, seatOpening } from './layout.ts';
import { cleanOutline, edgesOf, outlineBounds, runsAlongX } from './outline.ts';
import { readPlan } from './read.ts';

export const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export const room = (id: string, corners: Point[], more: Partial<PlanRoom> = {}): PlanRoom => ({ id, use: 'other', corners, ...more });
export const door = (id: string, from: Point, to: Point, more: Partial<PlanDoor> = {}): PlanDoor =>
  ({ id, kind: 'swing', from, to, height: 210, hinge: 'from', opens: from[0] === to[0] ? 'west' : 'north', ...more });
export const window = (id: string, from: Point, to: Point, more: Partial<PlanWindow> = {}): PlanWindow => ({ id, from, to, sill: 90, top: 210, ...more });
export const plan = (parts: Partial<Plan>): Plan => ({ ...emptyPlan('Test'), ...parts });
export const fixture = (id: string, kind: PlanFixture['kind'], corner: Point, size: Point, back: PlanFixture['back']): PlanFixture => ({ id, kind, corner, size, back });

/** Two rooms side by side with a door between them, a front door and a window. The base of many tests. */
export const twoRooms = (): Plan => plan({
  walls: { outer: 25, inner: 10 },
  rooms: [room('left', box(0, 0, 300, 250), { use: 'kitchen' }), room('right', box(310, 0, 700, 250), { use: 'living' })],
  doors: [door('between', [310, 80], [310, 170], { opens: 'east' }), door('front', [600, 250], [500, 250])],
  windows: [window('view', [60, 0], [180, 0])],
});

/** The same numbers every time: tests must not depend on luck. */
export function dice(seed: number): (min: number, max: number) => number {
  let s = seed >>> 0;
  return (min, max) => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    const v = Math.imul(s ^ (s >>> 12), 0x297a2d39) >>> 0;
    return min + (v % (max - min + 1));
  };
}

/** Rooms from repeated cuts: a home that looks like a real one, with a door through every cut and windows around it. */
export function randomHome(seed: number): Plan {
  const roll = dice(seed);
  const outer = roll(10, 40), inner = roll(6, 20);
  const rooms: PlanRoom[] = [], doors: PlanDoor[] = [];
  const split = (r: Rect, depth: number): void => {
    const w = r[2] - r[0], h = r[3] - r[1], alongX = w > h;
    const length = alongX ? w : h;
    if (depth === 0 || length < 420) { rooms.push(room(`r${rooms.length + 1}`, box(...r), { use: roll(0, 5) === 0 ? 'hall' : 'bedroom' })); return; }
    const at = (alongX ? r[0] : r[1]) + roll(200, length - 200 - inner);
    split(alongX ? [r[0], r[1], at, r[3]] : [r[0], r[1], r[2], at], depth - 1);
    split(alongX ? [at + inner, r[1], r[2], r[3]] : [r[0], at + inner, r[2], r[3]], depth - 1);
  };
  const width = roll(600, 1500), depth = roll(500, 1200);
  split([0, 0, width, depth], roll(1, 4));
  const windows = rooms.filter(r => r.corners[0][1] === 0).map((r, i) => window(`w${i + 1}`, [r.corners[0][0] + 40, 0], [r.corners[0][0] + 140, 0]));
  rooms.forEach((a, i) => rooms.slice(i + 1).forEach(b => {
    // a door wherever two rooms share enough wall
    const [ax0, ay0] = a.corners[0], [ax1, ay1] = a.corners[2], [bx0, by0] = b.corners[0], [bx1, by1] = b.corners[2];
    const y0 = Math.max(ay0, by0), y1 = Math.min(ay1, by1), x0 = Math.max(ax0, bx0), x1 = Math.min(ax1, bx1);
    if (bx0 - ax1 === inner && y1 - y0 >= 100) doors.push(door(`d${doors.length + 1}`, [bx0, y0 + 5], [bx0, y0 + 90], { opens: 'east' }));
    else if (by0 - ay1 === inner && x1 - x0 >= 100) doors.push(door(`d${doors.length + 1}`, [x0 + 5, by0], [x0 + 90, by0], { opens: 'south' }));
  }));
  return plan({ walls: { outer, inner }, rooms, doors, windows });
}

/**
 * The same, and closer to what people draw: a corner of a room belongs to a small room or to nobody, some rooms have no wall between
 * them, there may be a walled yard or a balcony, and somebody has typed some of the sizes.
 */
export function drawnHome(seed: number): Plan {
  const roll = dice(seed + 100_000), some = (percent: number): boolean => roll(1, 100) <= percent;
  const base = randomHome(seed), { outer, inner } = base.walls;
  const rooms: PlanRoom[] = base.rooms.flatMap(r => {
    const [x0, y0, x1, y1] = outlineBounds(r.corners), w = x1 - x0, h = y1 - y0;
    if (w < 300 || h < 300 || !some(50)) return [r];
    const cutX = x1 - roll(90, w - 150), cutY = y1 - roll(90, h - 150), left = some(50), top = some(50);
    const turned = (corners: Point[]): Point[] => cleanOutline(corners.map(([x, y]) => [left ? x0 + x1 - x : x, top ? y0 + y1 - y : y]));
    const big = { ...r, corners: turned([[x0, y0], [x1, y0], [x1, cutY], [cutX, cutY], [cutX, y1], [x0, y1]]) };
    const space = x1 - cutX - inner >= 60 && y1 - cutY - inner >= 60 && some(75);
    return space ? [big, room(`${r.id}b`, turned(box(cutX + inner, cutY + inner, x1, y1)), { use: 'bathroom' })] : [big];
  });
  // a side that goes over the wall to the next room: the two are open to each other
  for (const r of rooms) if (r.corners.length === 4 && some(25)) {
    const [x0, y0, x1, y1] = outlineBounds(r.corners), east = some(50);
    const meets = rooms.some(o => edgesOf(o.corners).some(e => (east ? e.side === 'west' && e.line === x1 + inner && e.lo < y1 && e.hi > y0 : e.side === 'north' && e.line === y1 + inner && e.lo < x1 && e.hi > x0)));
    if (meets) r.corners = east ? box(x0, y0, x1 + inner, y1) : box(x0, y0, x1, y1 + inner);
  }
  const [, , right, bottom] = outlineBounds(rooms.flatMap(r => r.corners));
  if (some(25)) rooms.push(room('yard', box(roll(0, 100), bottom + inner, right - roll(0, 100), bottom + inner + roll(200, 400)), { use: 'courtyard' }));
  if (some(15)) rooms.push(room('balcony', box(right + outer, roll(0, 100), right + outer + roll(100, 200), 100 + roll(150, 300)), { use: 'balcony' }));
  for (const r of rooms) {
    const typed = edgesOf(r.corners).slice(0, r.corners.length === 4 ? 2 : undefined).filter(() => some(40)).map(e => e.index);
    if (typed.length) r.typed = typed;
  }
  return withOpenings({ ...base, rooms, doors: [], windows: [] });
}

/** A door in every wall between two rooms, and in the outer walls a front door and windows, wherever there is enough wall. */
function withOpenings(home: Plan): Plan {
  const layout = layoutOf(home), doors: PlanDoor[] = [], windows: PlanWindow[] = [];
  for (const r of home.rooms) for (const e of edgesOf(r.corners)) {
    const alongX = runsAlongX(e.side), at = (s: number): Point => (alongX ? [s, e.line] : [e.line, s]), from = at(e.lo + 20), to = at(e.lo + 110);
    const seat = e.length < 130 ? 'too short' : seatOpening(layout, from, to);
    if (typeof seat === 'string' || seat.halfOutside) continue;
    if (seat.sideA !== NOTHING && seat.sideB !== NOTHING) { if (e.side === 'east' || e.side === 'south') doors.push(door(`d${doors.length + 1}`, from, to, { opens: alongX ? 'north' : 'west' })); }
    else if (doors.some(d => d.id === 'front') || r.use === 'courtyard' || r.use === 'balcony') { if (r.use !== 'balcony') windows.push(window(`w${windows.length + 1}`, from, to)); }
    else doors.push(door('front', from, to, { opens: alongX ? 'north' : 'west' }));
  }
  return { ...home, doors, windows };
}

const HOMES = new URL('../../tests/homes/', import.meta.url), ENDING = '.home.json';
/** The file of a home in tests/homes. */
export const homeText = (name: string): string => readFileSync(new URL(name + ENDING, HOMES), 'utf8');

/** All homes in tests/homes: ten as people in Riyadh have them, a new one, and one with every field of the file. All sizes are invented. */
export const realHomes = (): [name: string, home: Plan][] =>
  readdirSync(HOMES).filter(file => file.endsWith(ENDING)).sort().map(file => file.slice(0, -ENDING.length)).map(name => [name, readPlan(homeText(name)).plan!]);

/** Homes to try something on, each with its own dice: ten times the real ones, then as many random ones as asked for. Print `where` when a test fails. */
export function* someHomes(count: number): Generator<[where: string, home: Plan, roll: ReturnType<typeof dice>]> {
  for (const [name, home] of realHomes()) for (let round = 1; round <= 10; round++) yield [`${name}, round ${round}`, home, dice(round)];
  for (let seed = 1; seed <= count; seed++) yield [`seed ${seed}`, drawnHome(seed), dice(seed)];
}

/** The smallest distance between two rooms that face each other across a wall; null when they do not. */
export function gapBetween(a: PlanRoom, b: PlanRoom): number | null {
  let least: number | null = null;
  for (const [p, q] of [[a, b], [b, a]]) for (const e of edgesOf(p.corners)) for (const f of edgesOf(q.corners)) {
    const faces = (e.side === 'east' && f.side === 'west') || (e.side === 'south' && f.side === 'north');
    if (faces && e.lo < f.hi && f.lo < e.hi && f.line >= e.line) least = Math.min(least ?? Infinity, f.line - e.line);
  }
  return least;
}
