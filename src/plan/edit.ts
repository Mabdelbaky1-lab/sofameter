// Everything an editor can do to a plan. Each function takes a plan and returns a new one; the old plan is never
// changed, so undo is a matter of keeping the old object.
//
// Doors, windows, fixtures and the start point follow the room or wall that is being changed. The functions do
// not check the result: pass it to checkPlan(), or to setPlan() of the store, which refuses a plan with errors.
import type { DoorKind, FixtureKind, Plan, PlanDoor, PlanFixture, PlanRoom, PlanWindow, Point, Rect, RoomUse, Side } from './types.ts';
import { emptyPlan } from './types.ts';
import { carryChecks, roomOfFixture, withChecks, withRooms, type Edit } from './carry.ts';
import { checkPlan, fixtureRect, hasErrors } from './check.ts';
import { shiftInside } from './follow.ts';
import { buildCells, layoutOf, seatOpening, traceCells } from './layout.ts';
import { cleanOutline, edgesOf, insideOutline, outlineBounds, runsAlongX, tileOutline } from './outline.ts';
import { pushSide } from './push.ts';
import { cleanText, freeId } from './read.ts';
import { heldBy, isTyped, moveSides, sidesOfWall, withOutline } from './sides.ts';

export type { Edit } from './carry.ts';

export const allIds = (plan: Plan): Set<string> => new Set([...plan.rooms, ...plan.doors, ...plan.windows, ...plan.fixtures, ...(plan.checks ?? [])].map(t => t.id));
const room = (plan: Plan, id: string): PlanRoom | undefined => plan.rooms.find(r => r.id === id);
const same = (plan: Plan): Edit => ({ plan, dropped: [] });
export const rectCorners = ([x0, y0, x1, y1]: Rect): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const shifted = (corners: Point[], dx: number, dy: number): Point[] => corners.map(([x, y]) => [x + dx, y + dy]);

// ---------- rooms ----------

export interface NewRoom { use: RoomUse; corners: Point[]; name?: string; ceiling?: number }

export function addRoom(plan: Plan, fresh: NewRoom): Edit {
  const id = freeId(allIds(plan), 'room');
  const added: PlanRoom = { id, use: fresh.use, corners: cleanOutline(fresh.corners) };
  const name = cleanText(fresh.name ?? '');
  if (name) added.name = name;
  if (fresh.ceiling !== undefined) added.ceiling = fresh.ceiling;
  return { ...withRooms(plan, [...plan.rooms, added], new Set()), id };
}

/** Name, use or ceiling. An empty name brings back the name of the use, `ceiling: null` the ceiling of the home. */
export function setRoom(plan: Plan, id: string, patch: { name?: string; use?: RoomUse; ceiling?: number | null }): Edit {
  const rooms = plan.rooms.map(r => {
    if (r.id !== id) return r;
    const next: PlanRoom = { ...r };
    if (patch.use) next.use = patch.use;
    if (patch.name !== undefined) { const name = cleanText(patch.name); if (name) next.name = name; else delete next.name; }
    if (patch.ceiling !== undefined) { if (patch.ceiling === null) delete next.ceiling; else next.ceiling = patch.ceiling; }
    return next;
  });
  return { ...withRooms(plan, rooms, new Set([id])), id };
}

/** Moves a room as it is, with its doors, windows and fixtures. */
export function moveRoom(plan: Plan, id: string, dx: number, dy: number): Edit {
  if (!dx && !dy) return same(plan);
  return { ...withRooms(plan, plan.rooms.map(r => (r.id === id ? { ...r, corners: shifted(r.corners, dx, dy) } : r)), new Set([id])), id };
}

/**
 * Moves one side of a room. The rooms on the other side of that wall follow, so the wall keeps its thickness;
 * `alone: true` moves only this room's side. The wall stops where it would make a room too small or hit another room,
 * and a wall that would change a typed size does not move at all: heldBy() says which size that is.
 * `edge` is the position in the room's outline (WallFace.edge, or the result of pickPlan). `by` is in centimetres
 * along x or y: positive is right or down.
 */
export function moveWall(plan: Plan, id: string, edge: number, by: number, alone = false): Edit {
  const at = { room: plan.rooms.findIndex(r => r.id === id), edge };
  if (!plan.rooms[at.room]?.corners[edge] || !by || heldBy(plan, id, edge, alone).length) return same(plan);
  const moving = alone ? [at] : sidesOfWall(plan, at);
  const touched = new Set(moving.map(m => plan.rooms[m.room].id));
  return { ...furthest(plan, by, amount => withRooms(plan, moveSides(plan.rooms, moving, amount), touched)), id };
}

/** Does it completely if that works, otherwise as far as it works. */
function furthest(plan: Plan, by: number, make: (amount: number) => Edit): Edit {
  const direction = Math.sign(by);
  const works = (amount: number): Edit | null => {
    const edit = make(amount);
    // a side that was pushed through the opposite side would turn the outline around
    if (!edit.plan.rooms.every((r, i) => sameTurns(plan.rooms[i].corners, r.corners) && keepsStep(plan.rooms[i], r))) return null;
    const next: Plan = { ...edit.plan, rooms: edit.plan.rooms.map((r, i) => (r === plan.rooms[i] ? r : withOutline(r, cleanOutline(r.corners)))) };
    return hasErrors(checkPlan(next)) ? null : { ...edit, plan: next };
  };
  const whole = works(by);
  if (whole) return whole;
  let good = 0, bad = Math.abs(by), best: Edit = same(plan);
  while (bad - good > 1) {
    const middle = Math.floor((good + bad) / 2), edit = works(middle * direction);
    if (edit) { good = middle; best = edit; } else bad = middle;
  }
  return best;
}

/** Every side still runs the same way, or has shrunk to nothing. */
function sameTurns(before: Point[], after: Point[]): boolean {
  if (before.length !== after.length) return true;
  return before.every((a, i) => {
    const j = (i + 1) % before.length, b = before[j], p = after[i], q = after[j];
    return Math.sign(b[0] - a[0]) * (q[0] - p[0]) >= 0 && Math.sign(b[1] - a[1]) * (q[1] - p[1]) >= 0;
  });
}

/** A typed side is not lost by dragging a wall until nothing is left of the step beside it: the step stays wide enough to be seen. */
function keepsStep(before: PlanRoom, after: PlanRoom): boolean {
  const old = edgesOf(before.corners), n = old.length, beside = (i: number) => [(i + n - 1) % n, (i + 1) % n].some(side => isTyped(before, side));
  return after === before || edgesOf(after.corners).every((step, i) => step.length >= Math.min(10, old[i].length) || !beside(i));
}

/**
 * Sets the outer width (along x) and depth (along y) of a room without marking them as typed. The right and the lower side move, and
 * the rooms behind them keep their size and shift along.
 */
export function resizeRoom(plan: Plan, id: string, size: { width?: number; depth?: number }): Edit {
  let edit: Edit = { plan, id, dropped: [] };
  for (const [side, axis, wanted] of [['east', 0, size.width], ['south', 1, size.depth]] as const) {
    const at = edit.plan.rooms.findIndex(r => r.id === id);
    if (at < 0 || wanted === undefined) continue;
    const { corners } = edit.plan.rooms[at], box = outlineBounds(corners), by = wanted - (box[axis + 2] - box[axis]);
    const far = edgesOf(corners).find(e => e.side === side && e.line === box[axis + 2]);
    if (!by || !far) continue;
    const step = pushSide(edit.plan, { room: at, edge: far.index }, by);
    edit = { plan: step.plan, id, dropped: [...edit.dropped, ...step.dropped] };
  }
  return edit;
}

/** Adds a rectangle to a room or cuts one out of it: this is how an L-shaped room is made. Sides that keep both corners stay typed. Null when nothing sensible is left. */
export function reshapeRoom(plan: Plan, id: string, rect: Rect, how: 'add' | 'cut'): Edit | null {
  const target = room(plan, id);
  if (!target) return null;
  const corners = combine(target.corners, rect, how);
  if (!corners) return null;
  return { ...withRooms(plan, plan.rooms.map(r => (r.id === id ? withOutline(r, corners) : r)), new Set([id])), id };
}

function combine(corners: Point[], rect: Rect, how: 'add' | 'cut'): Point[] | null {
  const grid = buildCells([...tileOutline(corners), rect]);
  const inside = (x: number, y: number) => insideOutline(x, y, corners);
  const inRect = (x: number, y: number) => x > rect[0] && x < rect[2] && y > rect[1] && y < rect[3];
  const rings = traceCells(grid, k => {
    const i = k % grid.nx, j = Math.floor(k / grid.nx);
    const x = (grid.xs[i] + grid.xs[i + 1]) / 2, y = (grid.ys[j] + grid.ys[j + 1]) / 2;
    return how === 'add' ? inside(x, y) || inRect(x, y) : inside(x, y) && !inRect(x, y);
  });
  // two separate pieces, or a ring around a hole, are not one room
  return rings.length === 1 && !rings[0].holes.length ? cleanOutline(rings[0].exterior) : null;
}

// ---------- taking things away ----------

/** Removes rooms, doors, windows, fixtures and long sizes. A room takes what belongs to it along. */
export function remove(plan: Plan, ids: string[]): Edit {
  const gone = new Set(ids);
  const layout = layoutOf(plan);
  const inGoneRoom = (o: PlanDoor | PlanWindow): boolean => {
    const seat = seatOpening(layout, o.from, o.to);
    return typeof seat !== 'string' && [seat.sideA, seat.sideB].some(s => s >= 0 && gone.has(plan.rooms[s].id));
  };
  const dropped = [...plan.doors, ...plan.windows].filter(o => !gone.has(o.id) && inGoneRoom(o)).map(o => o.id);
  const keep = (t: { id: string }) => !gone.has(t.id) && !dropped.includes(t.id);
  const fixtures = plan.fixtures.filter(f => !gone.has(f.id) && !gone.has(roomOfFixture(plan, f)?.id ?? ''));
  const smaller: Plan = { ...plan, doors: plan.doors.filter(keep), windows: plan.windows.filter(keep), fixtures, checks: plan.checks?.filter(keep) };
  const edit = withRooms(smaller, plan.rooms.filter(r => !gone.has(r.id)), new Set());
  return { plan: edit.plan, dropped: [...dropped, ...edit.dropped] };
}

// ---------- doors and windows ----------

/** A place for a door or window, as wallSpot() finds it. */
export interface Spot {
  from: Point;
  to: Point;
  /** The two rooms it joins; null is the outside. The first is above or to the left of the wall. */
  rooms: [string | null, string | null];
}

export function addDoor(plan: Plan, spot: Spot, options: { kind?: DoorKind; height?: number; hinge?: 'from' | 'to'; opens?: Side } = {}): Edit {
  const id = freeId(allIds(plan), 'door');
  const door: PlanDoor = {
    id, kind: options.kind ?? 'swing', from: spot.from, to: spot.to, height: options.height ?? 210,
    hinge: options.hinge ?? cornerEnd(plan, spot), opens: options.opens ?? roomSide(plan, spot),
  };
  return { plan: { ...plan, doors: [...plan.doors, door] }, id, dropped: [] };
}

export function addWindow(plan: Plan, spot: Spot, options: { sill?: number; top?: number } = {}): Edit {
  const id = freeId(allIds(plan), 'window');
  const window: PlanWindow = { id, from: spot.from, to: spot.to, sill: options.sill ?? 90, top: options.top ?? 210 };
  return { plan: { ...plan, windows: [...plan.windows, window] }, id, dropped: [] };
}

/** Doors open into a room, away from the outside; between two rooms, into the smaller one. */
function roomSide(plan: Plan, spot: Spot): Side {
  const [first, second] = spot.rooms.map(id => (id ? room(plan, id) : undefined));
  const area = (r?: PlanRoom) => (r ? tileOutline(r.corners).reduce((s, t) => s + (t[2] - t[0]) * (t[3] - t[1]), 0) : Infinity);
  const intoFirst = area(first) <= area(second);
  return spot.from[1] === spot.to[1] ? (intoFirst ? 'north' : 'south') : intoFirst ? 'west' : 'east';
}

/** The hinges go to the end next to a corner of the room, so that the open door leans against a wall. */
function cornerEnd(plan: Plan, spot: Spot): 'from' | 'to' {
  const axis = spot.from[1] === spot.to[1] ? 0 : 1;
  const into = roomSide(plan, spot), id = into === 'north' || into === 'west' ? spot.rooms[0] : spot.rooms[1];
  const target = id ? room(plan, id) : undefined;
  if (!target) return 'from';
  const box = outlineBounds(target.corners);
  const low = Math.min(spot.from[axis], spot.to[axis]) - box[axis], high = box[axis + 2] - Math.max(spot.from[axis], spot.to[axis]);
  return (low <= high) === (spot.from[axis] <= spot.to[axis]) ? 'from' : 'to';
}

/** The ends of a place in the order in which the door was drawn. Its hinges are at the first or at the second one, so they stay on their side. */
export function asDrawn(door: PlanDoor, { from, to }: Pick<Spot, 'from' | 'to'>): Pick<Spot, 'from' | 'to'> {
  const forward = (a: Point, b: Point): boolean => a[0] + a[1] < b[0] + b[1];
  return forward(door.from, door.to) === forward(from, to) ? { from, to } : { from: to, to: from };
}

/** Moves a door or window to another place, as wallSpot() finds it. A door on another wall gets new hinges and a new direction. */
export function moveOpening(plan: Plan, id: string, spot: Spot): Edit {
  const door = plan.doors.find(d => d.id === id);
  if (!door) return setWindow(plan, id, { from: spot.from, to: spot.to });
  const alongX = spot.from[1] === spot.to[1], seat = seatOpening(layoutOf(plan), door.from, door.to);
  const joins = typeof seat === 'string' ? '' : [seat.sideA, seat.sideB].map(s => (s < 0 ? null : plan.rooms[s].id)).join('|');
  const sameWall = (door.from[1] === door.to[1]) === alongX && joins === spot.rooms.join('|');
  return setDoor(plan, id, sameWall ? asDrawn(door, spot) : { from: spot.from, to: spot.to, hinge: cornerEnd(plan, spot), opens: roomSide(plan, spot) });
}

export type DoorPatch = Partial<Pick<PlanDoor, 'kind' | 'height' | 'hinge' | 'opens' | 'from' | 'to' | 'clearWidth'>>;
export type WindowPatch = Partial<Pick<PlanWindow, 'sill' | 'top' | 'from' | 'to'>>;

/** Changes a door. To move it, pass `from` and `to` of a Spot; a door that swings to a side that no longer fits is turned. */
export function setDoor(plan: Plan, id: string, patch: DoorPatch): Edit {
  const doors = plan.doors.map(d => {
    if (d.id !== id) return d;
    const next = { ...d, ...patch };
    const alongX = next.from[1] === next.to[1];
    if (runsAlongX(next.opens) !== alongX) next.opens = alongX ? 'north' : 'west';
    // a door that became narrower than what was measured has to be measured again
    if (next.clearWidth === undefined || next.clearWidth > Math.abs(next.to[0] - next.from[0]) + Math.abs(next.to[1] - next.from[1])) delete next.clearWidth;
    return next;
  });
  return { plan: { ...plan, doors }, id, dropped: [] };
}

export function setWindow(plan: Plan, id: string, patch: WindowPatch): Edit {
  return { plan: { ...plan, windows: plan.windows.map(w => (w.id === id ? { ...w, ...patch } : w)) }, id, dropped: [] };
}

// ---------- fixtures ----------

/** Usual sizes in centimetres: along the wall, and into the room. */
export const FIXTURE_SIZES: Record<FixtureKind, Point> = {
  toilet: [40, 68], basin: [60, 48], 'kitchen-sink': [80, 60], shower: [90, 90], bathtub: [170, 75],
};

/** The size on the drawing of a fixture that is `wide` along its wall. */
const turnedSize = ([wide, deep]: Point, back: Side): Point => (runsAlongX(back) ? [wide, deep] : [deep, wide]);

/** Puts a fixture at a point, against the nearest wall of the room there. */
export function addFixture(plan: Plan, kind: FixtureKind, at: Point): Edit {
  const id = freeId(allIds(plan), kind);
  const fixture: PlanFixture = { id, kind, back: 'north', size: FIXTURE_SIZES[kind], corner: at };
  return { plan: { ...plan, fixtures: [...plan.fixtures, standAt(plan, fixture, at)] }, id, dropped: [] };
}

/** Moves the middle of a fixture to a point. Near a wall it turns its back to that wall. */
export function moveFixture(plan: Plan, id: string, to: Point): Edit {
  return { plan: { ...plan, fixtures: plan.fixtures.map(f => (f.id === id ? standAt(plan, f, to) : f)) }, id, dropped: [] };
}

/** Turns a fixture by a quarter, clockwise. */
export function turnFixture(plan: Plan, id: string): Edit {
  const turn: Record<Side, Side> = { north: 'east', east: 'south', south: 'west', west: 'north' };
  const fixtures = plan.fixtures.map((f): PlanFixture => {
    if (f.id !== id) return f;
    const [w, d] = f.size, cx = f.corner[0] + w / 2, cy = f.corner[1] + d / 2;
    return { ...f, back: turn[f.back], size: [d, w], corner: [Math.round(cx - d / 2), Math.round(cy - w / 2)] };
  });
  return { plan: { ...plan, fixtures }, id, dropped: [] };
}

function standAt(plan: Plan, f: PlanFixture, [x, y]: Point): PlanFixture {
  const inside = plan.rooms.find(r => insideOutline(x + 0.5, y + 0.5, r.corners));
  const wide = runsAlongX(f.back) ? f.size[0] : f.size[1], deep = runsAlongX(f.back) ? f.size[1] : f.size[0];
  const centred = (back: Side): PlanFixture => {
    const size = turnedSize([wide, deep], back);
    return { ...f, back, size, corner: [Math.round(x - size[0] / 2), Math.round(y - size[1] / 2)] };
  };
  if (!inside) return centred(f.back);
  const walls = edgesOf(inside.corners).map(e => ({
    e, away: Math.abs((runsAlongX(e.side) ? y : x) - e.line),
    beside: runsAlongX(e.side) ? x >= e.lo && x <= e.hi : y >= e.lo && y <= e.hi,
  })).filter(w => w.beside).sort((p, q) => p.away - q.away);
  const wall = walls[0];
  const next = centred(wall && wall.away < deep / 2 + 40 ? wall.e.side : f.back);
  if (next.back === wall?.e.side) {
    const axis = runsAlongX(next.back) ? 1 : 0;
    next.corner[axis] = next.back === 'north' || next.back === 'west' ? wall.e.line : wall.e.line - next.size[axis];
  }
  const shift = shiftInside(fixtureRect(next), inside.corners);
  if (shift) next.corner = [next.corner[0] + shift[0], next.corner[1] + shift[1]];
  return next;
}

// ---------- the whole home ----------

/** What a new home starts with: one room with a door and a window, ready to be changed. */
export const newHomePlan = (): Plan => ({
  ...emptyPlan(),
  rooms: [{ id: 'room', use: 'living', corners: rectCorners([0, 0, 450, 380]) }],
  doors: [{ id: 'door', kind: 'swing', from: [330, 380], to: [420, 380], height: 210, hinge: 'to', opens: 'north' }],
  windows: [{ id: 'window', from: [140, 0], to: [310, 0], sill: 90, top: 220 }],
});

/** Name, ceiling height and wall thickness of the home. A new inner thickness counts for walls drawn from now on. */
export function setHome(plan: Plan, patch: { name?: string; ceiling?: number; outer?: number; inner?: number }): Edit {
  const seated = patch.outer === undefined ? plan : onFaces(plan);
  const next: Plan = {
    ...seated,
    name: patch.name === undefined ? plan.name : cleanText(patch.name),
    ceiling: patch.ceiling ?? plan.ceiling,
    walls: { outer: patch.outer ?? plan.walls.outer, inner: patch.inner ?? plan.walls.inner },
  };
  if (!plan.checks || next.walls.outer === plan.walls.outer) return same(next);
  const { checks, dropped } = carryChecks(plan, next);
  return { plan: withChecks(next, checks), dropped };
}

/** Where the walk starts, and the compass direction of the first look (0 = north, 90 = east). `null` starts at the door again. */
export function setStart(plan: Plan, start: { at: Point; look: number } | null): Edit {
  const next = { ...plan };
  if (start) next.start = { at: start.at, look: ((Math.round(start.look) % 360) + 360) % 360 }; else delete next.start;
  return same(next);
}

/** Moves the line of every door and window from inside the wall to the face of a room, so that the wall may change its thickness. */
function onFaces(plan: Plan): Plan {
  const layout = layoutOf(plan);
  const put = <T extends PlanDoor | PlanWindow>(o: T): T => {
    const seat = seatOpening(layout, o.from, o.to);
    if (typeof seat === 'string') return o;
    const line = seat.sideA >= 0 ? seat.faceA : seat.faceB, axis = seat.axis === 'x' ? 1 : 0;
    const from = [...o.from] as Point, to = [...o.to] as Point;
    from[axis] = line; to[axis] = line;
    return { ...o, from, to };
  };
  return { ...plan, doors: plan.doors.map(put), windows: plan.windows.map(put) };
}
