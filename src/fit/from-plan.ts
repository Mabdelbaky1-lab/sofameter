// Makes the question "will it get in?" out of a plan of the planner. A plan shows openings in walls; what counts for a sofa
// is the clear way: less the frame, less the door leaf that stands open, half of a wide sliding door, and nothing where a toilet
// stands. What nobody has measured is guessed on the careful side, and every guess is reported.
import { usualClear } from '../plan/typed.ts';
import type { Layout, Plan, PlanDoor, Seat } from './plan-grid.ts';
import { NOTHING, WALL, isOutdoor, layoutOf, mergeCells, seatOpening } from './plan-grid.ts';
import type { FloorPart, Piece, Pose, Problem, Rect } from './types.ts';
import { POSES } from './types.ts';

/** What is usual, in centimetres. The sources are in solver.md. */
export const USUAL = {
  /** Taken from the opening in the wall by the frame, both sides together. */
  frame: 8,
  /** Thickness of a door leaf. It stands open at a right angle, beside the way. */
  leaf: 4,
  /** Taken from the height of the opening by the frame. */
  head: 4,
  /** From this width on a door on hinges has two leaves, as in the planner. */
  twoLeaves: 120,
  /** Outside, on top of the longest side of the piece: room for the people who carry it. */
  carriers: 50,
  railing: 10,
  openSky: 1000,
};

export interface Carry {
  /** Id of the door through which the piece comes in, and id of the room it goes to. */
  frontDoor: string;
  room: string;
  piece: Piece;
  /** All three if left out. */
  poses?: Pose[];
  /**
   * What is known about single doors, by id. clearWidth is measured at the narrowest place while the door is open: from the
   * open leaf to the frame opposite, or from frame to frame when the leaf is taken off.
   */
  doors?: Record<string, { clearWidth?: number; leafOff?: boolean }>;
  /** Free space in front of the front door: along the wall and away from it. */
  outside?: { width?: number; depth?: number };
  /** Height of the piece when its legs are taken off. */
  heightWithoutLegs?: number;
}

/** What the answer counts on. Doors are given by their id, lengths in centimetres. */
export type Assumption =
  | { code: 'clear-way'; door: string; width?: number; height: number }  // nobody measured this door; no width: only the height is a guess
  | { code: 'half-open'; door: string; width: number; height: number }   // the same for a sliding door with two panels
  | { code: 'both-leaves'; door: string }                                // both leaves are open
  | { code: 'leaf-off'; door: string }                                   // the leaf is taken off its hinges
  | { code: 'narrower-than-measured'; door: string; width: number }      // the opening in the plan is less wide than what was typed
  | { code: 'side-doors-open'; doors: string[] }                         // doors that do not lie on the way
  | { code: 'side-doors-shut'; doors: string[] }
  | { code: 'space-outside'; width: number; depth: number }              // free floor in front of the front door
  | { code: 'legs-off'; height: number }
  | { code: 'way-cleared' };                                             // loose furniture is moved aside

export type PlanFault = 'unknown-door' | 'unknown-room' | 'door-off-wall' | 'door-inside';

export function fromPlan(plan: Plan, carry: Carry): { problem: Problem; assumptions: Assumption[] } | { fault: PlanFault } {
  const layout = layoutOf(plan), goal = plan.rooms.findIndex(room => room.id === carry.room);
  if (goal < 0) return { fault: 'unknown-room' };
  if (!plan.doors.some(door => door.id === carry.frontDoor)) return { fault: 'unknown-door' };
  const doors = plan.doors.flatMap(door => {
    const seat = seatOpening(layout, door.from, door.to);
    return seat ? [doorway(door, seat, carry.doors?.[door.id])] : [];
  });
  const front = doors.find(door => door.id === carry.frontDoor);
  if (!front) return { fault: 'door-off-wall' };
  const outdoor = (room: number) => room === NOTHING || isOutdoor(plan.rooms[room].use);
  const outer = [NOTHING, ...front.sides].find(side => front.sides.includes(side) && outdoor(side));
  if (outer === undefined) return { fault: 'door-inside' };
  const entrance = front.sides[0] === outer ? front.sides[1] : front.sides[0];
  if (entrance === NOTHING) return { fault: 'door-off-wall' };

  // Doors on the way stand open. So do the others, for more room to turn, unless their leaf would stand in the way.
  const inner = doors.filter(door => door !== front && !door.sides.includes(NOTHING) && !door.sides.includes(outer));
  const joined = openPlan(layout).filter(pair => !pair.includes(outer));
  const between = roomsBetween([[NOTHING, entrance], ...joined, ...inner.map(door => door.sides)], goal, plan.rooms.length);
  const onTheWay = inner.filter(door => door.sides.every(side => between.has(side)));
  const beside = inner.filter(door => !onTheWay.includes(door) && door.sides.some(side => between.has(side)));
  const shut = beside.filter(door => door.leaves.length > 0 && between.has(door.leafRoom));
  const reached = reach(entrance, [...joined, ...inner.filter(door => !shut.includes(door)).map(door => door.sides)]);
  const open = [front, ...inner.filter(door => !shut.includes(door) && reached.has(door.sides[0]))];

  const fixtures = plan.fixtures.map(({ corner: [x, y], size: [w, d] }): Rect => [x, y, x + w, y + d]);
  const holes = [...fixtures, ...open.flatMap(door => door.leaves)];
  const floorOf = (rects: Rect[], top: number, name: string): FloorPart[] => without(rects, holes).map(rect => ({ rect, top, name }));
  const cellsOf = (room: number) => mergeCells(layout, k => layout.cells[k] === room);

  // in front of the front door, as far as there is no house and no balcony
  const { length, depth, height } = carry.piece, { axis, faceA, faceB, s0, s1, sideB } = front.seat;
  const enough = Math.ceil(Math.hypot(length, Math.max(depth, height)) / 10) * 10 + USUAL.carriers;
  const measuredWide = typed(carry.outside?.width), measuredDeep = typed(carry.outside?.depth);
  const wide = measuredWide ?? enough, deep = measuredDeep ?? enough, from = outer === sideB ? faceB : faceA - deep;
  const house = mergeCells(layout, k => layout.cells[k] === WALL || !outdoor(layout.cells[k]));
  const { railing } = USUAL, railed = ([x0, y0, x1, y1]: Rect): Rect => [x0 - railing, y0 - railing, x1 + railing, y1 + railing];
  const balconies = plan.rooms.flatMap((_, room) => (room !== outer && outdoor(room) ? cellsOf(room).map(railed) : []));
  const start = without([across(axis, (s0 + s1 - wide) / 2, (s0 + s1 + wide) / 2, from, from + deep)], [...house, ...balconies]);

  const lower = Math.min(height, typed(carry.heightWithoutLegs) ?? height), legsOff = lower < height;
  const ids = (list: Doorway[]) => list.map(door => door.id), ajar = beside.filter(door => !shut.includes(door));
  const assumptions: Assumption[] = [front, ...onTheWay].flatMap(door => door.guesses);
  if (ajar.length) assumptions.push({ code: 'side-doors-open', doors: ids(ajar) });
  if (shut.length) assumptions.push({ code: 'side-doors-shut', doors: ids(shut) });
  if (!measuredWide || !measuredDeep) assumptions.push({ code: 'space-outside', width: wide, depth: deep });
  if (legsOff) assumptions.push({ code: 'legs-off', height: lower });
  assumptions.push({ code: 'way-cleared' });
  return {
    problem: {
      id: `${carry.frontDoor} to ${carry.room}`,
      floor: [
        ...floorOf(start, plan.ceiling, 'outside'),
        ...Array.from(reached.add(goal)).flatMap(room => {
          const { id, ceiling = plan.ceiling } = plan.rooms[room];
          return floorOf(cellsOf(room), outdoor(room) ? USUAL.openSky : ceiling, `room:${id}`);
        }),
        ...open.map(({ id, way, top }) => ({ rect: way, top, name: `door:${id}` })),
      ],
      start, goal: cellsOf(goal),
      piece: { length, depth, height: lower }, poses: carry.poses ?? [...POSES],
    },
    assumptions,
  };
}

/** A door that stands open. */
interface Doorway {
  id: string;
  seat: Seat;
  /** The rooms on its two sides: positions in plan.rooms, or NOTHING. */
  sides: number[];
  /** The clear way through the wall, and its height. */
  way: Rect;
  top: number;
  /** The open leaves, and the room in which they stand. */
  leaves: Rect[];
  leafRoom: number;
  guesses: Assumption[];
}

function doorway(door: PlanDoor, seat: Seat, known: { clearWidth?: number; leafOff?: boolean } = {}): Doorway {
  const { id, kind } = door, { axis, faceA, faceB, s0, s1, sideA, sideB } = seat, width = s1 - s0;
  const clearWidth = typed(known.clearWidth), leafOff = known.leafOff === true;
  const leaves = kind !== 'swing' || leafOff ? 0 : width >= USUAL.twoLeaves ? 2 : 1;
  const usual = kind === 'swing' && leafOff ? width - USUAL.frame : usualClear(kind, width);
  const clear = Math.max(1, Math.min(clearWidth ?? usual, width)), top = door.height - (kind === 'open' ? 0 : USUAL.head);

  // A single leaf takes its share on the side of the hinges, and so does the half of a sliding door that stays shut.
  const lost = width - clear, beyond = leaves === 1 || kind === 'slide' ? Math.min(USUAL.frame / 2, lost / 2) : lost / 2;
  const forward = axis === 'x' ? door.from[0] <= door.to[0] : door.from[1] <= door.to[1];   // the next lines as in derive.ts
  const hingeFirst = (door.hinge === 'from') === forward;
  const w0 = s0 + (hingeFirst ? lost - beyond : beyond), w1 = w0 + clear;
  const fits = (door.opens === 'north' || door.opens === 'south') === (axis === 'x');
  const towardsB = fits ? door.opens === 'south' || door.opens === 'east' : sideB !== NOTHING;
  const reach = width / leaves, near = towardsB ? faceB : faceA - reach;
  const first = across(axis, w0 - USUAL.leaf, w0, near, near + reach), last = across(axis, w1, w1 + USUAL.leaf, near, near + reach);

  const guesses: Assumption[] = [];
  // a narrow one has a single panel, which goes aside as a whole
  if (kind === 'slide' && width >= USUAL.twoLeaves && clearWidth === undefined) guesses.push({ code: 'half-open', door: id, width: clear, height: top });
  else if (kind !== 'open') guesses.push({ code: 'clear-way', door: id, width: clearWidth === undefined ? clear : undefined, height: top });
  if (clearWidth !== undefined && clearWidth > width) guesses.push({ code: 'narrower-than-measured', door: id, width });
  if (leaves === 2) guesses.push({ code: 'both-leaves', door: id });
  if (leafOff && kind === 'swing') guesses.push({ code: 'leaf-off', door: id });
  return {
    id, seat, sides: [sideA, sideB], way: across(axis, w0, w1, faceA, faceB), top, guesses,
    leaves: leaves === 2 ? [first, last] : leaves === 1 ? [hingeFirst ? first : last] : [], leafRoom: towardsB ? sideB : sideA,
  };
}

/** Everything that can be reached from one room, without stepping into another one. */
function reach(from: number, links: number[][], without?: number): Set<number> {
  const seen = new Set([from]);
  for (const room of seen) for (const [a, b] of links) { // the set grows on the way
    const next = a === room ? b : b === room ? a : room;
    if (next !== without) seen.add(next);
  }
  return seen;
}

/** The rooms between the front door and the goal: one way leads from them to the door and another one, through other rooms, to the goal. */
function roomsBetween(links: number[][], goal: number, count: number): Set<number> {
  const all = [NOTHING, ...Array(count).keys()];
  return new Set(all.filter(room => room === goal || (room !== NOTHING && all.every(other => {
    const seen = other === room ? undefined : reach(room, links, other);
    return !seen || seen.has(NOTHING) || seen.has(goal);
  }))));
}

/** Pairs of rooms without a wall between them. */
function openPlan({ nx, cells }: Layout): number[][] {
  const pairs = new Map<string, number[]>();
  cells.forEach((a, k) => {
    for (const b of [(k + 1) % nx ? cells[k + 1] : a, cells[k + nx] ?? a]) if (a >= 0 && b >= 0 && a !== b) pairs.set(`${a}|${b}`, [a, b]);
  });
  return Array.from(pairs.values());
}

/** A rectangle from its ends along a wall and across it. */
const across = (axis: 'x' | 'y', s0: number, s1: number, a0: number, a1: number): Rect =>
  (axis === 'x' ? [s0, a0, s1, a1] : [a0, s0, a1, s1]);

/** What is left of some rectangles, again as rectangles: above the hole, below it, and what is beside it. */
function without(rects: Rect[], holes: Rect[]): Rect[] {
  return holes.reduce((parts, [a0, b0, a1, b1]) => parts.flatMap(part => {
    const [x0, y0, x1, y1] = part, top = Math.max(y0, b0), bottom = Math.min(y1, b1);
    if (a0 >= x1 || a1 <= x0 || b0 >= y1 || b1 <= y0) return [part];
    return ([[x0, y0, x1, b0], [x0, b1, x1, y1], [x0, top, a0, bottom], [a1, top, x1, bottom]] as Rect[]).filter(r => r[0] < r[2] && r[1] < r[3]);
  }), rects);
}

/** A number that somebody typed. Nothing, zero and nonsense count as not measured. */
const typed = (value: number | undefined): number | undefined => (Number.isFinite(value) && value! > 0 ? value : undefined);
