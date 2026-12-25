// Turns a plan into a home: wall bodies, wall faces with their openings, doors, windows, railings, start point.
//
// It never throws. A door that does not sit on a wall is left out, so a drawing with problems can still be shown;
// checkPlan() is what tells people about them.
import type { Plan, PlanDoor, Point, Rect, RoomUse, Side } from './types.ts';
import { hasWalls, isOutdoor } from './types.ts';
import { NOTHING, WALL, inYardWall, layoutOf, mergeCells, seatOpening, stepAt, traceCells, type Layout, type Seat } from './layout.ts';
import { edgesOf, insideOutline, inwardOf, largestRects, outlineArea, outlineBounds, runsAlongX, type Edge } from './outline.ts';
import { entryDoors } from './entry.ts';
import { fixtureNames, openingNames, roomName, type Lang } from './words.ts';
import type { Block, Door, Fixture, Home, Landing, Names, Rail, Room, Vec2, WallFace, WallOpening, Window } from './home.ts';

/** Heights and sizes that are the same in every home, in centimetres. They are not part of the plan. */
export const BUILD = {
  railing: 105,
  railingThickness: 8,
  outdoorFloor: -2,             // balconies lie a little lower
  threshold: 3,                 // thickness of the floor strip under a door
  wideDoor: 120,                // a door on hinges from this width on gets two leaves
  landing: 130,                 // depth of the floor in front of an outside door
  yardWall: 240,                // height of the wall around a courtyard, if the plan gives none
  aboveGate: 10,                // how much of that wall stays above a gate
  landingMargin: 35,            // how much wider than the door it is, on each side
  fixtureHeights: { toilet: 42, basin: 85, 'kitchen-sink': 90, shower: 6, bathtub: 56 },
} as const;

const cache = new WeakMap<Plan, Home>();

/** The home for a plan. The same plan object always gives the same home object, so calling it often costs nothing. */
export function homeOf(plan: Plan): Home {
  let home = cache.get(plan);
  if (!home) { home = derive(plan); cache.set(plan, home); }
  return home;
}

const m = (cm: number): number => cm / 100;
const point = ([x, y]: Point): Vec2 => [m(x), m(y)];
const rect = ([x0, y0, x1, y1]: Rect): Rect => [m(x0), m(y0), m(x1), m(y1)];
const both = (make: (lang: Lang) => string): Names => ({ en: make('en'), ar: make('ar') });

/** How high the walls are in the whole home, in centimetres: those of the house as high as its highest room, those around a yard no higher than that. */
export function wallHeights(plan: Plan): { house: number; yard: number } {
  const indoors = plan.rooms.filter(r => !isOutdoor(r.use)), yards = plan.rooms.filter(r => r.use === 'courtyard');
  const house = indoors.length ? Math.max(...indoors.map(r => r.ceiling ?? plan.ceiling)) : plan.ceiling;
  return { house, yard: Math.min(house, Math.max(0, ...yards.map(r => r.ceiling ?? BUILD.yardWall))) };
}

interface Opening { id: string; type: 'door' | 'window'; seat: Seat; z0: number; z1: number }

function derive(plan: Plan): Home {
  const layout = layoutOf(plan);
  const openings: Opening[] = [];
  const seats = new Map<string, Seat>();
  const take = (id: string, type: Opening['type'], from: Point, to: Point, z0: number, z1: number) => {
    const seat = seatOpening(layout, from, to);
    if (typeof seat === 'string') return;
    seats.set(id, seat); openings.push({ id, type, seat, z0, z1 });
  };
  for (const d of plan.doors) take(d.id, 'door', d.from, d.to, 0, d.height);
  for (const w of plan.windows) take(w.id, 'window', w.from, w.to, w.sill, w.top);

  const heights = wallHeights(plan);
  const rooms = plan.rooms.map((_, i) => deriveRoom(plan, layout, i, openings, heights));
  const names = { en: openingNames(plan, 'en'), ar: openingNames(plan, 'ar') };
  const doors = plan.doors.flatMap(d => { const seat = seats.get(d.id); return seat ? [deriveDoor(plan, d, seat, names)] : []; });
  const windows = plan.windows.flatMap(w => {
    const seat = seats.get(w.id);
    return seat ? [{ ...opened(plan, w.id, seat, names), sill: m(w.sill), head: m(w.top) } satisfies Window] : [];
  });
  const fixtures = plan.fixtures.map((f): Fixture => {
    const r: Rect = [f.corner[0], f.corner[1], f.corner[0] + f.size[0], f.corner[1] + f.size[1]];
    const room = plan.rooms.find(p => insideOutline((r[0] + r[2]) / 2 + 0.25, (r[1] + r[3]) / 2 + 0.25, p.corners));
    return { id: f.id, kind: f.kind, names: both(l => fixtureNames[l][f.kind]), room: room?.id ?? '', rect: rect(r), back: f.back, height: m(BUILD.fixtureHeights[f.kind]) };
  });

  // wall bodies: full-height walls without the openings, plus the pieces above and below the openings
  const inOpening = markOpenings(layout, openings);
  const doorCells = markOpenings(layout, openings.filter(o => o.type === 'door'));
  const yard = mergeCells(layout, k => layout.cells[k] === WALL && layout.low[k] === 1 && !inOpening[k]).map(rect);
  const rings = traceCells(layout, k => layout.cells[k] === WALL && layout.low[k] === 0 && !inOpening[k])
    .map(r => ({ exterior: r.exterior.map(point), holes: r.holes.map(h => h.map(point)) }));
  const solids = mergeCells(layout, k => layout.cells[k] === WALL && !doorCells[k]).map(rect);
  const blocks: Block[] = [];
  for (const o of openings) {
    const body = rect(seatRect(o.seat));
    const top = inYardWall(layout, o.seat) ? heights.yard : heights.house;
    if (o.z1 < top) blocks.push({ id: `${o.id}.lintel`, kind: 'lintel', rect: body, z0: m(o.z1), z1: m(top) });
    if (o.type === 'window' && o.z0 > 0) blocks.push({ id: `${o.id}.sill`, kind: 'sill', rect: body, z0: 0, z1: m(o.z0) });
    if (o.type === 'door') blocks.push({ id: `${o.id}.threshold`, kind: 'threshold', rect: body, z0: -m(BUILD.threshold), z1: 0 });
  }

  const landings = plan.doors.flatMap(d => {
    const seat = seats.get(d.id);
    return seat && (seat.sideA === NOTHING || seat.sideB === NOTHING) ? [deriveLanding(layout, d.id, seat)] : [];
  });

  const all: Rect[] = [
    ...(layout.nx && layout.ny ? [[m(layout.xs[0]), m(layout.ys[0]), m(layout.xs[layout.nx]), m(layout.ys[layout.ny])] as Rect] : []),
    ...rooms.flatMap(r => r.rails.map(rail => rail.rect)),
  ];
  const bounds: Rect = all.length
    ? [Math.min(...all.map(r => r[0])), Math.min(...all.map(r => r[1])), Math.max(...all.map(r => r[2])), Math.max(...all.map(r => r[3]))]
    : [0, 0, 5, 4];
  const sum = (outdoor: boolean) => rooms.filter(r => r.outdoor === outdoor).reduce((s, r) => s + r.area, 0);

  return {
    name: plan.name, ceiling: m(plan.ceiling), rooms, doors, windows, fixtures,
    structure: { height: m(heights.house), rings, blocks, solids, yard, yardHeight: m(heights.yard) },
    landings,
    start: deriveStart(plan, layout, seats),
    bounds,
    center: [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2],
    radius: Math.hypot(bounds[2] - bounds[0], bounds[3] - bounds[1]) / 2,
    area: { indoor: sum(false), outdoor: sum(true) },
    roomsById: new Map(rooms.map(r => [r.id, r])),
    doorsById: new Map(doors.map(d => [d.id, d])),
    windowsById: new Map(windows.map(w => [w.id, w])),
    facesById: new Map(rooms.flatMap(r => r.walls.map(w => [w.id, w] as const))),
  };
}

const seatRect = (s: Seat): Rect => (s.axis === 'x' ? [s.s0, s.faceA, s.s1, s.faceB] : [s.faceA, s.s0, s.faceB, s.s1]);

function markOpenings(layout: Layout, openings: Opening[]): Uint8Array {
  const marks = new Uint8Array(layout.cells.length);
  for (const { seat } of openings) {
    const [x0, y0, x1, y1] = seatRect(seat);
    const i0 = stepAt(layout.xs, x0), i1 = stepAt(layout.xs, x1 - 1), j0 = stepAt(layout.ys, y0), j1 = stepAt(layout.ys, y1 - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) marks[j * layout.nx + i] = 1;
  }
  return marks;
}

/** What lies just outside a side of a room, measured from the start of the side. `low`: a wall that only a yard makes. */
interface Beyond { t0: number; t1: number; cell: number; low: boolean }

function beyond(layout: Layout, edge: Edge): Beyond[] {
  const { xs, ys, nx, ny, cells, low } = layout;
  const alongX = edge.dx !== 0;
  const lines = alongX ? xs : ys;
  // the wall is north of a room at smaller y, south of it at larger y, and so on
  const out = edge.side === 'north' || edge.side === 'west' ? edge.line - 1 : edge.line;
  const across = stepAt(alongX ? ys : xs, out);
  const pieces: Beyond[] = [];
  for (let k = stepAt(lines, edge.lo); k >= 0 && k + 1 < lines.length && lines[k] < edge.hi; k++) {
    const at = alongX ? across * nx + k : k * nx + across, outside = across < 0 || (alongX ? across >= ny : across >= nx);
    const forward = edge.dx + edge.dy > 0;
    const t0 = forward ? lines[k] - edge.lo : edge.hi - lines[k + 1], t1 = forward ? lines[k + 1] - edge.lo : edge.hi - lines[k];
    pieces.push({ t0, t1, cell: outside ? NOTHING : cells[at], low: !outside && cells[at] === WALL && low[at] === 1 });
  }
  pieces.sort((p, q) => p.t0 - q.t0);
  // merge neighbours that show the same thing
  return pieces.reduce<Beyond[]>((list, p) => {
    const last = list[list.length - 1];
    if (last && last.cell === p.cell && last.low === p.low && last.t1 === p.t0) last.t1 = p.t1; else list.push({ ...p });
    return list;
  }, []);
}

/** The walls along a side. A yard may stand partly beside the house and partly beside its own low wall: every height is a wall of its own. */
function wallsAlong(around: Beyond[], length: number): { t0: number; t1: number; low: boolean; spans: [number, number][] }[] {
  const walls: ReturnType<typeof wallsAlong> = [];
  for (const { t0, t1, cell, low } of around) {
    if (cell !== WALL) continue;
    const last = walls[walls.length - 1];
    if (last?.low === low) { last.spans.push([t0, t1]); continue; }
    if (last) last.t1 = t0;
    walls.push({ t0: last ? t0 : 0, t1: length, low, spans: [[t0, t1]] });
  }
  return walls;
}

function deriveRoom(plan: Plan, layout: Layout, index: number, openings: Opening[], heights: { house: number; yard: number }): Room {
  const source = plan.rooms[index], corners = layout.outlines[index];
  const outdoor = isOutdoor(source.use);
  const ceiling = outdoor ? null : source.ceiling ?? plan.ceiling;
  const rects = largestRects(corners);
  const roomiest = rects.reduce<Rect | null>((best, r) => (!best || size(r) > size(best) ? r : best), null) ?? outlineBounds(corners);
  const edges = edgesOf(corners);
  const count: Partial<Record<Side, number>> = {};
  const nameOf = (side: Side): string => { const n = (count[side] = (count[side] ?? 0) + 1); return n === 1 ? side : `${side}-${n}`; };
  const names = edges.map(e => nameOf(e.side));

  const walls: WallFace[] = [], rails: Rail[] = [];
  for (const edge of edges) {
    const name = names[edge.index];
    const around = beyond(layout, edge);
    if (!hasWalls(source.use)) {
      around.filter(p => p.cell === NOTHING).forEach((p, k) => rails.push(deriveRail(source.id, source.use === 'balcony', name, k, edge, p.t0, p.t1)));
      continue;
    }
    const parts = wallsAlong(around, edge.length), longest = Math.max(...parts.map(p => p.t1 - p.t0));
    // the longest part keeps the plain name; the others are counted after all sides, so that no other wall gets a new name because of them
    const main = parts.find(p => p.t1 - p.t0 === longest), at = (t: number): Point => [edge.a[0] + edge.dx * t, edge.a[1] + edge.dy * t];
    for (const part of parts) {
      walls.push({
        id: `${source.id}.wall.${part === main ? name : nameOf(edge.side)}`, room: source.id, side: edge.side, edge: edge.index,
        a: point(at(part.t0)), b: point(at(part.t1)), length: m(part.t1 - part.t0), height: m(ceiling ?? (part.low ? heights.yard : heights.house)), inward: [...inwardOf[edge.side]] as Vec2,
        spans: part.spans.map(([t0, t1]) => [m(t0 - part.t0), m(t1 - part.t0)]), openings: openings.flatMap(o => onFace(o, edge, part.t0, part.t1)).sort((p, q) => p.s0 - q.s0),
      });
    }
  }
  return {
    id: source.id, use: source.use, names: both(l => roomName(plan, source.id, l)), outdoor,
    polygon: corners.map(point), rects: rects.map(rect), area: outlineArea(corners) / 10_000, bounds: rect(outlineBounds(corners)),
    ceiling: ceiling === null ? null : m(ceiling), floorLevel: outdoor ? m(BUILD.outdoorFloor) : 0,
    labelRect: rect(roomiest), labelPos: [m((roomiest[0] + roomiest[2]) / 2), m((roomiest[1] + roomiest[3]) / 2)],
    walls, rails,
  };
}

const size = (r: Rect): number => (r[2] - r[0]) * (r[3] - r[1]);

/** The part of an opening that shows between two places of a side of a room, if any. */
function onFace(o: Opening, edge: Edge, t0: number, t1: number): WallOpening[] {
  const { seat } = o;
  const alongX = edge.dx !== 0;
  if ((seat.axis === 'x') !== alongX) return [];
  // the room lies beyond faceB when this is its north or west wall
  const face = edge.side === 'north' || edge.side === 'west' ? seat.faceB : seat.faceA;
  if (face !== edge.line) return [];
  const forward = edge.dx + edge.dy > 0;
  const s0 = Math.max(forward ? seat.s0 - edge.lo : edge.hi - seat.s1, t0), s1 = Math.min(forward ? seat.s1 - edge.lo : edge.hi - seat.s0, t1);
  return s0 < s1 ? [{ id: o.id, type: o.type, s0: m(s0 - t0), s1: m(s1 - t0), z0: m(o.z0), z1: m(o.z1) }] : [];
}

/** A strip just outside the edge of a balcony. It is a little longer than the edge, so that corners close. */
function deriveRail(room: string, visible: boolean, side: string, k: number, edge: Edge, t0: number, t1: number): Rail {
  const t = BUILD.railingThickness;
  const forward = edge.dx + edge.dy > 0;
  const lo = (forward ? edge.lo + t0 : edge.hi - t1), hi = (forward ? edge.lo + t1 : edge.hi - t0);
  // only the outer ends reach around the corner: where the edge goes on, the next thing is a wall
  const from = lo === edge.lo ? lo - t : lo, to = hi === edge.hi ? hi + t : hi;
  const box: Rect = edge.side === 'north' ? [from, edge.line - t, to, edge.line]
    : edge.side === 'south' ? [from, edge.line, to, edge.line + t]
    : edge.side === 'west' ? [edge.line - t, from, edge.line, to]
    : [edge.line, from, edge.line + t, to];
  return { id: `${room}.rail.${side}${k ? `.${k + 1}` : ''}`, rect: rect(box), height: m(BUILD.railing), visible };
}

type OpeningNames = Record<Lang, Map<string, string>>;

function opened(plan: Plan, id: string, seat: Seat, names: OpeningNames) {
  const rooms: [string | null, string | null] = [seat.sideA >= 0 ? plan.rooms[seat.sideA].id : null, seat.sideB >= 0 ? plan.rooms[seat.sideB].id : null];
  return {
    id, axis: seat.axis, faceA: m(seat.faceA), faceB: m(seat.faceB), s0: m(seat.s0), s1: m(seat.s1), width: m(seat.s1 - seat.s0), rooms,
    names: both(l => names[l].get(id)!),
  };
}

function deriveDoor(plan: Plan, d: PlanDoor, seat: Seat, names: OpeningNames): Door {
  const base = opened(plan, d.id, seat, names);
  // A direction along the wall means nothing. Then the door opens into a room, away from the outside.
  const fits = runsAlongX(d.opens) === (seat.axis === 'x');
  const swingTo = fits ? (d.opens === 'south' || d.opens === 'east' ? 1 : -1) : seat.sideB >= 0 ? 1 : -1;
  const fromEnd = seat.axis === 'x' ? d.from[0] <= d.to[0] : d.from[1] <= d.to[1];
  return {
    ...base, kind: d.kind, height: m(d.height),
    hinge: (d.hinge === 'from') === fromEnd ? 's0' : 's1', swingTo,
    leaves: d.kind === 'swing' && seat.s1 - seat.s0 >= BUILD.wideDoor ? 2 : 1,
    exterior: seat.sideA === NOTHING || seat.sideB === NOTHING,
  };
}

function deriveLanding(layout: Layout, id: string, seat: Seat): Landing {
  const outB = seat.sideB === NOTHING;            // the open air is beyond faceB
  const margin = BUILD.landingMargin, t = 10;
  const lo = seat.s0 - margin, hi = seat.s1 + margin;
  // as deep as there is room for: stop in front of the next wall or balcony
  const lines = seat.axis === 'x' ? layout.ys : layout.xs, along = seat.axis === 'x' ? layout.xs : layout.ys;
  const cell = (a: number, s: number) => (seat.axis === 'x' ? layout.cells[a * layout.nx + s] : layout.cells[s * layout.nx + a]);
  let depth: number = BUILD.landing;
  for (let s = 0; s + 1 < along.length; s++) {
    if (along[s + 1] <= seat.s0 || along[s] >= seat.s1) continue;
    for (let a = 0; a + 1 < lines.length; a++) {
      if (cell(a, s) === NOTHING) continue;
      if (outB && lines[a] >= seat.faceB) depth = Math.min(depth, lines[a] - seat.faceB);
      if (!outB && lines[a + 1] <= seat.faceA) depth = Math.min(depth, seat.faceA - lines[a + 1]);
    }
  }
  const near = outB ? seat.faceB : seat.faceA, far = outB ? near + depth : near - depth;
  const box = (s0: number, s1: number, a0: number, a1: number): Rect => {
    const [p, q] = [Math.min(a0, a1), Math.max(a0, a1)];
    return rect(seat.axis === 'x' ? [s0, p, s1, q] : [p, s0, q, s1]);
  };
  const step = outB ? t : -t;
  return {
    id: `${id}.landing`, rect: box(lo, hi, near, far),
    barriers: [box(lo - t, hi + t, far, far + step), box(lo - t, lo, near, far), box(hi, hi + t, near, far)],
  };
}

function deriveStart(plan: Plan, layout: Layout, seats: Map<string, Seat>): Home['start'] {
  const inRoom = (x: number, y: number) => plan.rooms.some((_, i) => insideOutline(x + 0.5, y + 0.5, layout.outlines[i]));
  if (plan.start && inRoom(plan.start.at[0], plan.start.at[1])) return { position: point(plan.start.at), yaw: -plan.start.look || 0 };
  // just inside the front door, otherwise inside the first door that leads outside, looking into the home
  const front = entryDoors(plan).find(e => e.kind === 'front')?.id;
  for (const d of [...plan.doors.filter(d => d.id === front), ...plan.doors]) {
    const seat = seats.get(d.id);
    if (!seat || (seat.sideA === NOTHING) === (seat.sideB === NOTHING)) continue;
    const intoB = seat.sideA === NOTHING, along = Math.round((seat.s0 + seat.s1) / 2), across = intoB ? seat.faceB + 60 : seat.faceA - 60;
    const at: Point = seat.axis === 'x' ? [along, across] : [across, along];
    if (inRoom(at[0], at[1])) return { position: point(at), yaw: seat.axis === 'x' ? (intoB ? 180 : 0) : intoB ? -90 : 90 };
  }
  // or the middle of the largest indoor room
  const sizes = plan.rooms.map((r, i) => (isOutdoor(r.use) ? 0 : outlineArea(layout.outlines[i])));
  const largest = sizes.indexOf(Math.max(...sizes));
  if (largest < 0) return { position: [2.5, 2], yaw: 0 };
  const best = largestRects(layout.outlines[largest]).sort((p, q) => size(q) - size(p))[0];
  return { position: best ? [m((best[0] + best[2]) / 2), m((best[1] + best[3]) / 2)] : [2.5, 2], yaw: 0 };
}

/** The room at a point of the drawing, in metres. */
export function roomAt(home: Home, x: number, y: number): Room | null {
  for (const r of home.rooms) {
    if (x < r.bounds[0] || x > r.bounds[2] || y < r.bounds[1] || y > r.bounds[3]) continue;
    if (insideOutline(x, y, r.polygon)) return r;
  }
  return null;
}
