// Small helpers for the unit tests. Not part of the app.
import type { Plan, PlanDoor, PlanFixture, PlanRoom, PlanWindow, Point, Rect } from './types.ts';
import { emptyPlan } from './types.ts';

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
