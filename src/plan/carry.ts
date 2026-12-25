// What follows a room when the plan changes: doors, windows, fixtures, the start point and the ends of long sizes keep their place on the
// wall or in the room.
import type { Plan, PlanCheck, PlanDoor, PlanFixture, PlanRoom, PlanWindow, Point, Rect, Side } from './types.ts';
import { fixtureRect } from './check.ts';
import { followRoom, shiftInside } from './follow.ts';
import { WALL, layoutOf, seatOpening, type Layout, type Seat } from './layout.ts';
import { edgesOf, insideOutline, runsAlongX, type Edge } from './outline.ts';
import { axisOf, nearestLine, stretchesOn, wayOf, type Axis, type Stretch } from './way.ts';

export interface Edit {
  plan: Plan;
  /** The thing that was added or changed. */
  id?: string;
  /** Doors, windows and long sizes that are gone, because their wall is gone or has become too short. */
  dropped: string[];
}

const FOLLOW = { reach: 35, touch: 5 };
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export const roomOfFixture = (plan: Plan, f: PlanFixture): PlanRoom | undefined => {
  const [x0, y0, x1, y1] = fixtureRect(f);
  return plan.rooms.find(r => insideOutline((x0 + x1) / 2 + 0.25, (y0 + y1) / 2 + 0.25, r.corners));
};

/** Puts new rooms into a plan and takes along what belongs to them. `touched` are the rooms being edited. */
export function withRooms(plan: Plan, rooms: PlanRoom[], touched: Set<string>): Edit {
  const before = new Map(plan.rooms.map(r => [r.id, r.corners]));
  const after = new Map(rooms.map(r => [r.id, r.corners]));
  const next: Plan = { ...plan, rooms };

  // fixtures and the start point keep their place in the room
  next.fixtures = plan.fixtures.map(f => {
    const home = roomOfFixture(plan, f), corners = home && after.get(home.id);
    if (!home || !corners || corners === home.corners || corners.length < 4) return f;
    const box = fixtureRect(f), [dx, dy] = followRoom([box], home.corners, corners, FOLLOW)[0];
    const fit = shiftInside([box[0] + dx, box[1] + dy, box[2] + dx, box[3] + dy], corners) ?? [0, 0];
    return { ...f, corner: [f.corner[0] + dx + fit[0], f.corner[1] + dy + fit[1]] };
  });
  if (plan.start) {
    const [x, y] = plan.start.at, home = plan.rooms.find(r => insideOutline(x + 0.5, y + 0.5, r.corners)), corners = home && after.get(home.id);
    if (home && !corners) delete next.start;
    else if (home && corners && corners !== home.corners && corners.length >= 4) {
      const box: Rect = [x - 25, y - 25, x + 25, y + 25], [dx, dy] = followRoom([box], home.corners, corners, { reach: 0, touch: 0 })[0];
      const fit = shiftInside([box[0] + dx, box[1] + dy, box[2] + dx, box[3] + dy], corners);
      if (fit) next.start = { ...plan.start, at: [x + dx + fit[0], y + dy + fit[1]] }; else delete next.start;
    }
  }

  // doors and windows keep their place on the wall
  const drawable = rooms.every(r => r.corners.length >= 4);
  if (!drawable) return { plan: next, dropped: [] };
  const walls: Plan = { ...next, doors: [], windows: [] }, oldLayout = layoutOf(plan), bare = layoutOf(walls);
  const dropped: string[] = [], taken: Seat[] = [];
  const carry = <T extends PlanDoor | PlanWindow>(o: T): T[] => {
    const seat = seatOpening(oldLayout, o.from, o.to);
    if (typeof seat === 'string') return [o];
    const place = newPlace(plan, seat, before, after, touched);
    const found = place && slide(bare, seat, place, rooms, plan, taken);
    if (!found) { dropped.push(o.id); return []; }
    taken.push(found);
    if (found.faceA === seat.faceA && found.faceB === seat.faceB && found.s0 === seat.s0) return [o];
    // an opening that was drawn on one face of the wall stays on that face
    const was = lineOf(o), line = was === seat.faceA ? found.faceA : was === seat.faceB ? found.faceB : found.line;
    const flipped = seat.axis === 'x' ? o.from[0] > o.to[0] : o.from[1] > o.to[1];
    const low: Point = seat.axis === 'x' ? [found.s0, line] : [line, found.s0], high: Point = seat.axis === 'x' ? [found.s1, line] : [line, found.s1];
    return [{ ...o, from: flipped ? high : low, to: flipped ? low : high }];
  };
  next.doors = plan.doors.flatMap(carry);
  next.windows = plan.windows.flatMap(carry);
  const { checks, dropped: lost } = carryChecks(plan, walls);
  return { plan: withChecks(next, checks), dropped: [...dropped, ...lost] };
}

const lineOf = (o: PlanDoor | PlanWindow): number => (o.from[0] === o.to[0] ? o.from[0] : o.from[1]);

interface Place { room: string; side: Side; line: number; s0: number }

/** Where an opening should go: along with the edited room, or else with one of its other rooms. */
function newPlace(plan: Plan, seat: Seat, before: Map<string, Point[]>, after: Map<string, Point[]>, touched: Set<string>): Place | null {
  const sides: { index: number; side: Side; face: number }[] = [
    { index: seat.sideA, side: seat.axis === 'x' ? 'south' : 'east', face: seat.faceA },
    { index: seat.sideB, side: seat.axis === 'x' ? 'north' : 'west', face: seat.faceB },
  ];
  const known = sides.filter(s => s.index >= 0 && after.has(plan.rooms[s.index].id));
  known.sort((p, q) => Number(touched.has(plan.rooms[q.index].id)) - Number(touched.has(plan.rooms[p.index].id)));
  for (const { index, side, face } of known) {
    const id = plan.rooms[index].id, old = before.get(id)!, corners = after.get(id)!;
    const box: Rect = seat.axis === 'x' ? [seat.s0, face, seat.s1, face] : [face, seat.s0, face, seat.s1];
    // a window stays where it is when its wall gets longer, and moves when the whole room moves
    const [dx, dy] = old === corners ? [0, 0] : followRoom([box], old, corners, { reach: 0, touch: 0 })[0];
    return { room: id, side, line: face + (seat.axis === 'x' ? dy : dx), s0: seat.s0 + (seat.axis === 'x' ? dx : dy) };
  }
  return null;
}

/** The place on the wall for an opening that follows its room: where it was, or else the nearest free place, between the same rooms if possible. */
function slide(layout: Layout, old: Seat, place: Place, rooms: PlanRoom[], plan: Plan, taken: Seat[]): (Seat & { line: number }) | null {
  const width = old.s1 - old.s0;
  const wall = edgesOf(rooms.find(r => r.id === place.room)!.corners)
    .filter(e => e.side === place.side && e.length >= width && e.line === place.line)
    .sort((p, q) => Math.abs(clamp(place.s0, p.lo, p.hi - width) - place.s0) - Math.abs(clamp(place.s0, q.lo, q.hi - width) - place.s0));
  const names = (seat: Seat, list: PlanRoom[]) => [seat.sideA, seat.sideB].map(s => (s < 0 ? '' : list[s].id)).join('|');
  const wanted = names(old, plan.rooms);
  for (const e of wall) {
    const seats = freeSeats(layout, e, place.s0, width, taken);
    const best = seats[0]?.s0 === place.s0 ? seats[0] : seats.find(s => names(s, rooms) === wanted) ?? seats[0];
    if (best) return { ...best, line: e.line };
  }
  return null;
}

/** All places where an opening of this width fits on a side of a room, the nearest to `s0` first. */
export function freeSeats(layout: Layout, e: Edge, s0: number, width: number, taken: Seat[]): Seat[] {
  const alongX = runsAlongX(e.side);
  const stops = [s0, ...(alongX ? layout.xs : layout.ys), ...taken.flatMap(t => [t.s0, t.s1])];
  const starts = Array.from(new Set(stops.flatMap(s => [s, s - width]).map(s => clamp(s, e.lo, e.hi - width))));
  starts.sort((p, q) => Math.abs(p - s0) - Math.abs(q - s0));
  return starts.flatMap(s => {
    const seat = alongX ? seatOpening(layout, [s, e.line], [s + width, e.line]) : seatOpening(layout, [e.line, s], [e.line, s + width]);
    if (typeof seat === 'string' || seat.halfOutside) return [];
    const blocked = taken.some(t => t.axis === seat.axis && t.faceA < seat.faceB && seat.faceA < t.faceB && t.s0 < seat.s1 && seat.s0 < t.s1);
    return blocked ? [] : [seat];
  });
}

// ---------- long sizes ----------

/** What an end of a long size holds on to: the right or lower side of a room (`out` 1) or the opposite one; `over`: the other face of the wall behind this side. */
interface Hold { room: string; out: 1 | -1; line: number; over: boolean }

/** The plan with exactly these long sizes. Without any, the field is left out, as in a file. */
export function withChecks(plan: Plan, checks: PlanCheck[]): Plan {
  const next: Plan = { ...plan, checks };
  if (!checks.length) delete next.checks;
  return next;
}

/** The long sizes in a changed plan. Their ends go with their walls; one that has lost a wall is gone. */
export function carryChecks(plan: Plan, next: Plan): { checks: PlanCheck[]; dropped: string[] } {
  const dropped: string[] = [], index = new Map(next.rooms.map((r, i) => [r.id, i]));
  const checks = (plan.checks ?? []).flatMap((check): PlanCheck[] => {
    // one that did not lie on walls before stays as it is: only a person can say what it meant
    if (!wayOf(plan, check)) return [check];
    const axis = axisOf(check), at = check.from[1 - axis], line = stretchesOn(plan, axis, at), direction = Math.sign(check.to[axis] - check.from[axis]);
    const [first, last] = [check.from[axis], check.to[axis]].map(end => holdsAt(plan, line, end).filter(h => index.has(h.room)).map(h => ({ ...h, ...shiftOf(plan, next, h, axis, at) }))[0]);
    const place = (now: Stretch[], hold: Hold): number | null => {
      const i = now.findIndex(s => s.cell === index.get(hold.room) && (hold.out > 0 ? s.hi : s.lo) === hold.line), wall = now[i + hold.out];
      if (i < 0 || wall.cell >= 0) return null;
      return !hold.over ? hold.line : wall.cell === WALL ? (hold.out > 0 ? wall.hi : wall.lo) : null;
    };
    const found = first && last && nearestLine(next, axis, at + (Math.abs(first.beside) < Math.abs(last.beside) ? first.beside : last.beside), Infinity, now => {
      const p = place(now, first), q = place(now, last);
      return p !== null && q !== null && Math.sign(q - p) === direction ? [p, q] : null;
    });
    if (!found) { dropped.push(check.id); return []; }
    return [{ ...check, ...found }];
  });
  return { checks, dropped };
}

/** The room whose side this face is; and the room on the other side of the wall, for an outer face or when the first room is taken away. */
function holdsAt(plan: Plan, line: Stretch[], end: number): Hold[] {
  const i = line.findIndex(s => s.lo === end);
  const places: { at: number; out: 1 | -1; over: boolean }[] = [{ at: i - 1, out: 1, over: false }, { at: i, out: -1, over: false }];
  if (line[i - 1].cell === WALL) places.push({ at: i - 2, out: 1, over: true });
  if (line[i].cell === WALL) places.push({ at: i + 1, out: -1, over: true });
  return places.flatMap(({ at, out, over }) => { const s = line[at]; return s.cell >= 0 ? [{ room: plan.rooms[s.cell].id, out, over, line: out > 0 ? s.hi : s.lo }] : []; });
}

/** Where the side of a hold is now, and how far it went beside the line. */
function shiftOf(plan: Plan, next: Plan, { room, line }: Hold, axis: Axis, at: number): { line: number; beside: number } {
  const [old, now] = [plan, next].map(p => p.rooms.find(r => r.id === room)!.corners);
  if (old === now) return { line, beside: 0 };
  const shift = followRoom([axis === 0 ? [line, at, line, at + 1] : [at, line, at + 1, line]], old, now, { reach: 0, touch: 0 })[0];
  return { line: line + shift[axis], beside: shift[1 - axis] };
}
