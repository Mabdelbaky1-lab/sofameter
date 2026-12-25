// Everything an editor can do to a plan. Each function takes a plan and returns a new one; the old plan is never
// changed, so undo is a matter of keeping the old object.
//
// Doors, windows, fixtures and the start point follow the room or wall that is being changed. The functions do
// not check the result: pass it to checkPlan(), or to setPlan() of the store, which refuses a plan with errors.
import type { DoorKind, FixtureKind, Plan, PlanDoor, PlanFixture, PlanRoom, PlanWindow, Point, Rect, RoomUse, Side } from './types.ts';
import { LIMITS, emptyPlan } from './types.ts';
import { checkPlan, fixtureRect, hasErrors } from './check.ts';
import { buildCells, layoutOf, seatOpening, traceCells, type Layout, type Seat } from './layout.ts';
import { cleanOutline, edgesOf, insideOutline, oppositeSide, outlineBounds, runsAlongX, tileOutline, type Edge } from './outline.ts';
import { followRoom, shiftInside } from './follow.ts';
import { cleanText, freeId } from './read.ts';

export interface Edit {
  plan: Plan;
  /** The thing that was added or changed. */
  id?: string;
  /** Doors and windows that are gone, because their wall is gone or has become too short. */
  dropped: string[];
}

const FOLLOW = { reach: 35, touch: 5 };
const allIds = (plan: Plan): Set<string> => new Set([...plan.rooms, ...plan.doors, ...plan.windows, ...plan.fixtures].map(t => t.id));
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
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
 * `alone: true` moves only this room's side. The wall stops where it would make a room too small or hit another room.
 * `edge` is the position in the room's outline (WallFace.edge, or the result of pickPlan). `by` is in centimetres
 * along x or y: positive is right or down.
 */
export function moveWall(plan: Plan, id: string, edge: number, by: number, alone = false): Edit {
  const at = plan.rooms.findIndex(r => r.id === id);
  if (at < 0 || edge < 0 || edge >= plan.rooms[at].corners.length || !by) return same(plan);
  const moving = alone ? [{ room: at, edge }] : facingEdges(plan, at, edge);
  const touched = new Set(moving.map(m => plan.rooms[m.room].id));
  return { ...furthest(plan, by, amount => withRooms(plan, moveEdges(plan.rooms, moving, amount), touched)), id };
}

/** The whole straight wall: the given side, the sides that face it, the sides that face those, and so on. */
function facingEdges(plan: Plan, at: number, edge: number): { room: number; edge: number }[] {
  const all = plan.rooms.flatMap((r, i) => edgesOf(r.corners).map(e => ({ room: i, edge: e.index, e })));
  const first = all.find(s => s.room === at && s.edge === edge)!;
  const found = [first];
  for (let i = 0; i < found.length; i++) for (const other of all) {
    const p = found[i].e, q = other.e;
    if (found.includes(other) || q.side !== oppositeSide[p.side]) continue;
    const gap = p.side === 'east' || p.side === 'south' ? q.line - p.line : p.line - q.line;
    if (gap >= 0 && gap <= LIMITS.wall[1] && p.lo < q.hi && q.lo < p.hi) found.push(other);
  }
  return found.map(({ room: r, edge: e }) => ({ room: r, edge: e }));
}

function moveEdges(rooms: PlanRoom[], moving: { room: number; edge: number }[], by: number): PlanRoom[] {
  return rooms.map((r, i) => {
    const mine = moving.filter(m => m.room === i);
    if (!mine.length) return r;
    const corners = r.corners.map(c => [...c] as Point), edges = edgesOf(r.corners);
    for (const { edge } of mine) {
      const axis = runsAlongX(edges[edge].side) ? 1 : 0;
      const next = (edge + 1) % corners.length;
      corners[edge][axis] = r.corners[edge][axis] + by;
      corners[next][axis] = r.corners[next][axis] + by;
    }
    return { ...r, corners };
  });
}

/** Does it completely if that works, otherwise as far as it works. */
function furthest(plan: Plan, by: number, make: (amount: number) => Edit): Edit {
  const direction = Math.sign(by);
  const works = (amount: number): Edit | null => {
    const edit = make(amount);
    // a side that was pushed through the opposite side would turn the outline around
    if (!edit.plan.rooms.every((r, i) => sameTurns(plan.rooms[i].corners, r.corners))) return null;
    const next: Plan = { ...edit.plan, rooms: edit.plan.rooms.map((r, i) => (r === plan.rooms[i] ? r : { ...r, corners: cleanOutline(r.corners) })) };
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

/**
 * Sets the outer width (along x) and depth (along y) of a room, for people who type what they measured. The right
 * and the lower side move. The rooms behind them keep their size and shift along; if they cannot, they stay where they are.
 */
export function resizeRoom(plan: Plan, id: string, size: { width?: number; depth?: number }): Edit {
  let edit: Edit = { plan, id, dropped: [] };
  for (const [axis, wanted] of [[0, size.width], [1, size.depth]] as const) {
    const target = room(edit.plan, id);
    if (!target || wanted === undefined) continue;
    const box = outlineBounds(target.corners), by = wanted - (box[axis + 2] - box[axis]);
    if (!by) continue;
    const step = growRoom(edit.plan, id, axis, by);
    edit = { plan: step.plan, id, dropped: [...edit.dropped, ...step.dropped] };
  }
  return edit;
}

function growRoom(plan: Plan, id: string, axis: 0 | 1, by: number): Edit {
  const at = plan.rooms.findIndex(r => r.id === id), side: Side = axis === 0 ? 'east' : 'south';
  const far = outlineBounds(plan.rooms[at].corners)[axis + 2];
  const own = edgesOf(plan.rooms[at].corners).filter(e => e.side === side && e.line === far).map(e => ({ room: at, edge: e.index }));
  const grown = moveEdges(plan.rooms, own, by);
  // everything that stands behind the moving side, room by room
  const behind = new Set<number>();
  const collect = (edges: Edge[]) => {
    plan.rooms.forEach((r, i) => {
      if (i === at || behind.has(i)) return;
      const next = edgesOf(r.corners);
      const faces = edges.some(p => next.some(q => q.side === oppositeSide[side] && q.line >= p.line && q.line - p.line <= LIMITS.wall[1] && p.lo < q.hi && q.lo < p.hi));
      if (faces) { behind.add(i); collect(next.filter(e => e.side === side)); }
    });
  };
  const mine = edgesOf(plan.rooms[at].corners);
  collect(own.map(o => mine[o.edge]));
  const pushed = grown.map((r, i) => (behind.has(i) ? { ...r, corners: axis === 0 ? shifted(r.corners, by, 0) : shifted(r.corners, 0, by) } : r));
  const touched = new Set([id, ...Array.from(behind, i => plan.rooms[i].id)]);
  const together = withRooms(plan, pushed, touched), alone = withRooms(plan, grown, new Set([id]));
  return !hasErrors(checkPlan(together.plan)) ? together : !hasErrors(checkPlan(alone.plan)) ? alone : together;
}

/** Adds a rectangle to a room or cuts one out of it: this is how an L-shaped room is made. Null when nothing sensible is left. */
export function reshapeRoom(plan: Plan, id: string, rect: Rect, how: 'add' | 'cut'): Edit | null {
  const target = room(plan, id);
  if (!target) return null;
  const corners = combine(target.corners, rect, how);
  if (!corners) return null;
  return { ...withRooms(plan, plan.rooms.map(r => (r.id === id ? { ...r, corners } : r)), new Set([id])), id };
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

/** Removes rooms, doors, windows and fixtures. A room takes its doors, windows and fixtures with it. */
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
  const smaller: Plan = { ...plan, doors: plan.doors.filter(keep), windows: plan.windows.filter(keep), fixtures };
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

/** Moves a door or window to another place, as wallSpot() finds it. A door on another wall gets new hinges and a new direction. */
export function moveOpening(plan: Plan, id: string, spot: Spot): Edit {
  const door = plan.doors.find(d => d.id === id);
  if (!door) return setWindow(plan, id, { from: spot.from, to: spot.to });
  const alongX = spot.from[1] === spot.to[1], seat = seatOpening(layoutOf(plan), door.from, door.to);
  const joins = typeof seat === 'string' ? '' : [seat.sideA, seat.sideB].map(s => (s < 0 ? null : plan.rooms[s].id)).join('|');
  const sameWall = (door.from[1] === door.to[1]) === alongX && joins === spot.rooms.join('|');
  return setDoor(plan, id, { from: spot.from, to: spot.to, ...(sameWall ? {} : { hinge: cornerEnd(plan, spot), opens: roomSide(plan, spot) }) });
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
  return same({
    ...seated,
    name: patch.name === undefined ? plan.name : cleanText(patch.name),
    ceiling: patch.ceiling ?? plan.ceiling,
    walls: { outer: patch.outer ?? plan.walls.outer, inner: patch.inner ?? plan.walls.inner },
  });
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

// ---------- what follows a room ----------

const roomOfFixture = (plan: Plan, f: PlanFixture): PlanRoom | undefined => {
  const [x0, y0, x1, y1] = fixtureRect(f);
  return plan.rooms.find(r => insideOutline((x0 + x1) / 2 + 0.25, (y0 + y1) / 2 + 0.25, r.corners));
};

/** Puts new rooms into a plan and takes the doors, windows, fixtures and the start point along. `touched` are the rooms being edited. */
function withRooms(plan: Plan, rooms: PlanRoom[], touched: Set<string>): Edit {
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
  const oldLayout = layoutOf(plan), bare = layoutOf({ ...next, doors: [], windows: [] });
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
  return { plan: next, dropped };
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
