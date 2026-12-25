// Turns a plan into a home: wall bodies, wall faces with their openings, doors, windows, railings, start point.
//
// It never throws. A door that does not sit on a wall is left out, so a drawing with problems can still be shown;
// checkPlan() is what tells people about them.
import type { Plan, PlanDoor, Point, Rect, Side } from './types.ts';
import { hasWalls, isOutdoor } from './types.ts';
import { NOTHING, WALL, layoutOf, mergeCells, seatOpening, stepAt, traceCells, type Layout, type Seat } from './layout.ts';
import { edgesOf, insideOutline, inwardOf, largestRects, outlineArea, outlineBounds, runsAlongX, type Edge } from './outline.ts';
import { fixtureNames, roomName, type Lang } from './words.ts';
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

  const indoorCeilings = plan.rooms.filter(r => !isOutdoor(r.use)).map(r => r.ceiling ?? plan.ceiling);
  const height = indoorCeilings.length ? Math.max(...indoorCeilings) : plan.ceiling;

  const rooms = plan.rooms.map((_, i) => deriveRoom(plan, layout, i, openings));
  const doors = plan.doors.flatMap(d => { const seat = seats.get(d.id); return seat ? [deriveDoor(plan, d, seat)] : []; });
  const windows = plan.windows.flatMap(w => {
    const seat = seats.get(w.id);
    return seat ? [{ ...opened(plan, w.id, seat, 'window'), sill: m(w.sill), head: m(w.top) } satisfies Window] : [];
  });
  const fixtures = plan.fixtures.map((f): Fixture => {
    const r: Rect = [f.corner[0], f.corner[1], f.corner[0] + f.size[0], f.corner[1] + f.size[1]];
    const room = plan.rooms.find(p => insideOutline((r[0] + r[2]) / 2 + 0.25, (r[1] + r[3]) / 2 + 0.25, p.corners));
    return { id: f.id, kind: f.kind, names: both(l => fixtureNames[l][f.kind]), room: room?.id ?? '', rect: rect(r), back: f.back, height: m(BUILD.fixtureHeights[f.kind]) };
  });

  // wall bodies: full-height walls without the openings, plus the pieces above and below the openings
  const inOpening = markOpenings(layout, openings);
  const doorCells = markOpenings(layout, openings.filter(o => o.type === 'door'));
  const yardHeight = Math.min(height, Math.max(0, ...plan.rooms.filter(r => r.use === 'courtyard').map(r => r.ceiling ?? BUILD.yardWall)));
  const yard = mergeCells(layout, k => layout.cells[k] === WALL && layout.low[k] === 1 && !inOpening[k]).map(rect);
  const isLow = (seat: Seat) => layout.low[stepAt(layout.ys, seat.axis === 'x' ? seat.faceA : seat.s0) * layout.nx + stepAt(layout.xs, seat.axis === 'x' ? seat.s0 : seat.faceA)] === 1;
  const rings = traceCells(layout, k => layout.cells[k] === WALL && layout.low[k] === 0 && !inOpening[k])
    .map(r => ({ exterior: r.exterior.map(point), holes: r.holes.map(h => h.map(point)) }));
  const solids = mergeCells(layout, k => layout.cells[k] === WALL && !doorCells[k]).map(rect);
  const blocks: Block[] = [];
  for (const o of openings) {
    const body = rect(seatRect(o.seat));
    const top = isLow(o.seat) ? yardHeight : height;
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
    structure: { height: m(height), rings, blocks, solids, yard, yardHeight: m(yardHeight) },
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

/** What lies just outside a side of a room, piece by piece, measured from the start of the side. */
function beyond(layout: Layout, edge: Edge): { t0: number; t1: number; cell: number }[] {
  const { xs, ys, nx, ny, cells } = layout;
  const alongX = edge.dx !== 0;
  const lines = alongX ? xs : ys;
  // the wall is north of a room at smaller y, south of it at larger y, and so on
  const out = edge.side === 'north' || edge.side === 'west' ? edge.line - 1 : edge.line;
  const across = stepAt(alongX ? ys : xs, out);
  const pieces: { t0: number; t1: number; cell: number }[] = [];
  for (let k = stepAt(lines, edge.lo); k >= 0 && k + 1 < lines.length && lines[k] < edge.hi; k++) {
    const cell = across < 0 || (alongX ? across >= ny : across >= nx) ? NOTHING : alongX ? cells[across * nx + k] : cells[k * nx + across];
    const forward = edge.dx + edge.dy > 0;
    const t0 = forward ? lines[k] - edge.lo : edge.hi - lines[k + 1], t1 = forward ? lines[k + 1] - edge.lo : edge.hi - lines[k];
    pieces.push({ t0, t1, cell });
  }
  pieces.sort((p, q) => p.t0 - q.t0);
  // merge neighbours that show the same thing
  return pieces.reduce<typeof pieces>((list, p) => {
    const last = list[list.length - 1];
    if (last && last.cell === p.cell && last.t1 === p.t0) last.t1 = p.t1; else list.push({ ...p });
    return list;
  }, []);
}

function deriveRoom(plan: Plan, layout: Layout, index: number, openings: Opening[]): Room {
  const source = plan.rooms[index], corners = layout.outlines[index];
  const outdoor = isOutdoor(source.use);
  const ceiling = outdoor ? null : source.ceiling ?? plan.ceiling;
  const rects = largestRects(corners);
  const roomiest = rects.reduce<Rect | null>((best, r) => (!best || size(r) > size(best) ? r : best), null) ?? outlineBounds(corners);
  const edges = edgesOf(corners);
  const count: Partial<Record<Side, number>> = {};
  const nameOf = (side: Side): string => { const n = (count[side] = (count[side] ?? 0) + 1); return n === 1 ? side : `${side}-${n}`; };

  const walls: WallFace[] = [], rails: Rail[] = [];
  for (const edge of edges) {
    const name = nameOf(edge.side);
    const around = beyond(layout, edge);
    if (!hasWalls(source.use)) {
      around.filter(p => p.cell === NOTHING).forEach((p, k) => rails.push(deriveRail(source.id, source.use === 'balcony', name, k, edge, p.t0, p.t1)));
      continue;
    }
    const spans = around.filter(p => p.cell === WALL).map(p => [m(p.t0), m(p.t1)] as [number, number]);
    if (!spans.length) continue;
    walls.push({
      id: `${source.id}.wall.${name}`, room: source.id, side: edge.side, edge: edge.index,
      a: point(edge.a), b: point(edge.b), length: m(edge.length), height: m(ceiling ?? (around.some(p => p.cell === WALL && !lowBeside(layout, edge, p.t0)) ? plan.ceiling : source.ceiling ?? BUILD.yardWall)), inward: [...inwardOf[edge.side]] as Vec2,
      spans, openings: openings.flatMap(o => onFace(o, edge)).sort((p, q) => p.s0 - q.s0),
    });
  }
  return {
    id: source.id, use: source.use, names: both(l => roomName(plan, source.id, l)), outdoor,
    polygon: corners.map(point), rects: rects.map(rect), area: outlineArea(corners) / 10_000, bounds: rect(outlineBounds(corners)),
    ceiling: ceiling === null ? null : m(ceiling), floorLevel: outdoor ? m(BUILD.outdoorFloor) : 0,
    labelRect: rect(roomiest), labelPos: [m((roomiest[0] + roomiest[2]) / 2), m((roomiest[1] + roomiest[3]) / 2)],
    walls, rails,
  };
}

/** Is the wall beside this side of a room one of the low ones around a courtyard? */
function lowBeside(layout: Layout, edge: Edge, t: number): boolean {
  const alongX = edge.dx !== 0, forward = edge.dx + edge.dy > 0, out = edge.side === 'north' || edge.side === 'west' ? edge.line - 1 : edge.line;
  const s = forward ? edge.lo + t : edge.hi - t - 1, i = stepAt(layout.xs, alongX ? s : out), j = stepAt(layout.ys, alongX ? out : s);
  return i >= 0 && j >= 0 && layout.low[j * layout.nx + i] === 1;
}

const size = (r: Rect): number => (r[2] - r[0]) * (r[3] - r[1]);

/** The part of an opening that shows on one side of a room, if any. */
function onFace(o: Opening, edge: Edge): WallOpening[] {
  const { seat } = o;
  const alongX = edge.dx !== 0;
  if ((seat.axis === 'x') !== alongX) return [];
  // the room lies beyond faceB when this is its north or west wall
  const face = edge.side === 'north' || edge.side === 'west' ? seat.faceB : seat.faceA;
  if (face !== edge.line || seat.s1 <= edge.lo || seat.s0 >= edge.hi) return [];
  const forward = edge.dx + edge.dy > 0;
  const lo = Math.max(seat.s0, edge.lo), hi = Math.min(seat.s1, edge.hi);
  return [{ id: o.id, type: o.type, s0: m(forward ? lo - edge.lo : edge.hi - hi), s1: m(forward ? hi - edge.lo : edge.hi - lo), z0: m(o.z0), z1: m(o.z1) }];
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

function opened(plan: Plan, id: string, seat: Seat, what: 'door' | 'window') {
  const rooms: [string | null, string | null] = [seat.sideA >= 0 ? plan.rooms[seat.sideA].id : null, seat.sideB >= 0 ? plan.rooms[seat.sideB].id : null];
  return {
    id, axis: seat.axis, faceA: m(seat.faceA), faceB: m(seat.faceB), s0: m(seat.s0), s1: m(seat.s1), width: m(seat.s1 - seat.s0), rooms,
    names: both(l => openingName(plan, rooms, what, l)),
  };
}

/** "Bedroom 1 door", "Front door", "Kitchen window": short names for buttons and prompts. */
function openingName(plan: Plan, rooms: [string | null, string | null], what: 'door' | 'window', lang: Lang): string {
  const known = rooms.filter((r): r is string => r !== null);
  if (what === 'door' && known.length < 2) return known.some(id => plan.rooms.find(r => r.id === id)!.use === 'courtyard') ? (lang === 'ar' ? 'باب الحوش' : 'Courtyard gate') : lang === 'ar' ? 'الباب الخارجي' : 'Outside door';
  // name the door after the more private room: nobody says "the hallway door"
  const rank = (id: string) => { const use = plan.rooms.find(r => r.id === id)!.use; return use === 'hall' ? 0 : use === 'living' ? 1 : isOutdoor(use) ? (what === 'door' ? 3 : -1) : 2; };
  const main = known.sort((a, b) => rank(b) - rank(a))[0];
  if (!main) return lang === 'ar' ? 'نافذة' : 'Window';
  const name = roomName(plan, main, lang);
  if (lang === 'ar') return `${what === 'door' ? 'باب' : 'نافذة'} ${name}`;
  return `${name} ${what}`;
}

function deriveDoor(plan: Plan, d: PlanDoor, seat: Seat): Door {
  const base = opened(plan, d.id, seat, 'door');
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
  // just inside the first outside door, looking into the home
  for (const d of plan.doors) {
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
