// One long size, measured across several rooms, checks all the short ones on its way.
import type { Plan, PlanCheck, Point } from './types.ts';
import { LIMITS } from './types.ts';
import { checkPlan, hasErrors } from './check.ts';
import { allIds, setHome, type Edit } from './edit.ts';
import { edgesOf, runsAlongX } from './outline.ts';
import { pushSideWith, pushWall } from './push.ts';
import { freeId } from './read.ts';
import { isTyped, moveSides, sidesOfWall, untrueSizes, type RoomSide } from './sides.ts';
import type { SizeName, TypedEdit } from './typed.ts';
import { axisOf, facesOn, nearestLine, wayOf, type Axis, type Stretch } from './way.ts';

export type CheckPart =
  | { kind: 'room'; room: string; size: SizeName; cm: number; mark: 'typed' | 'drawn' }
  /** How thick a wall is: a guess, until somebody types it while the card of this check is open. The file does not keep that mark.
   *  `between` are the two rooms, in the direction of the tape; the outside has no name: ''. */
  | { kind: 'wall'; between: [string, string]; cm: number; mark: 'typed' | 'guess' };

export interface CheckResult {
  /** From one end to the other. */
  parts: CheckPart[];
  plan: number;
  tape: number;
  /** tape - plan. Above 0: centimetres are missing in the plan. */
  off: number;
  /** Rounding alone can make so much: half a centimetre for every part and for the long size itself. */
  normal: number;
  state: 'same' | 'near' | 'short' | 'long';
  /** For short and long: places in `parts`, the one to measure first in front. */
  order: number[];
  why?: 'drawn' | 'wall' | 'longest';
  /** Who gets the rest. Only when one place is left to blame: the only room size on the way that was never typed; or, when all of them
   *  are typed, the only wall that is a guess, as long as it stays between 5 and 60 cm. */
  give?: { part: number; by: number };
}

/** A finger draws a line about so many centimetres beside the place that it means. */
const REACH = 30;
/** A wall that was only guessed is hardly wrong by more than this. */
const WALL_GUESS = 10;

/** The walls a drawn line means: both ends jump onto the wall faces. Null when it crosses no room. */
export function snapCheck(plan: Plan, a: Point, b: Point): { from: Point; to: Point } | null {
  const axis: Axis = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 0 : 1;
  return nearestLine(plan, axis, Math.round(a[1 - axis]), REACH, line => {
    const faces = facesOn(line), nearest = (v: number) => faces.reduce((best, face) => (Math.abs(face - v) < Math.abs(best - v) ? face : best), faces[0]);
    return faces.length ? [nearest(a[axis]), nearest(b[axis])] : null;
  });
}

export function addCheck(plan: Plan, { from, to }: { from: Point; to: Point }, cm: number): Edit {
  const id = freeId(allIds(plan), 'check');
  return { plan: { ...plan, checks: [...(plan.checks ?? []), { id, from, to, cm }] }, id, dropped: [] };
}
export function setCheck(plan: Plan, id: string, cm: number): Edit {
  return { plan: { ...plan, checks: plan.checks?.map(c => (c.id === id ? { ...c, cm } : c)) }, id, dropped: [] };
}

const checkOf = (plan: Plan, id: string): PlanCheck | undefined => plan.checks?.find(c => c.id === id);
const lengthOf = ({ from, to }: PlanCheck): number => Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]);
/** 1: the tape runs to the right or down. */
const directionOf = ({ from, to }: PlanCheck): 1 | -1 => (to[0] + to[1] > from[0] + from[1] ? 1 : -1);

/** The rooms and the walls between them, and what is behind both ends: piece(-1) and piece(count). `rooms`: all rooms from place i on, forwards or backwards. */
interface Pieces { count: number; piece: (i: number) => Stretch; rooms: (i: number, step: 1 | -1) => number[] }

function piecesOf(plan: Plan, check: PlanCheck): Pieces | null {
  const way = wayOf(plan, check);
  if (!way) return null;
  const pieces: Stretch[] = [];
  for (const s of way.over) {
    const last = pieces[pieces.length - 1];
    // two walls with open air between them are one part: nobody can hold a tape there
    if (last && last.cell < 0 && s.cell < 0) pieces[pieces.length - 1] = { cell: last.cell, lo: Math.min(last.lo, s.lo), hi: Math.max(last.hi, s.hi) }; else pieces.push(s);
  }
  return {
    count: pieces.length,
    piece: i => pieces[i] ?? way.beyond[i < 0 ? 0 : 1],
    rooms: (i, step) => (step > 0 ? [...pieces.slice(i), way.beyond[1]] : [...pieces.slice(0, i + 1), way.beyond[0]]).map(p => p.cell).filter(cell => cell >= 0),
  };
}

/** The side of a room where a piece of the way ends: `out` 1 is its right or lower end, -1 the other one. */
function sideAt(plan: Plan, check: PlanCheck, { cell, lo, hi }: Stretch, out: 1 | -1): RoomSide {
  const axis = axisOf(check), at = check.from[1 - axis], side = axis === 0 ? (out > 0 ? 'east' : 'west') : out > 0 ? 'south' : 'north';
  const edge = edgesOf(plan.rooms[cell].corners).find(e => e.side === side && e.line === (out > 0 ? hi : lo) && e.lo <= at && at < e.hi)!;
  return { room: cell, edge: edge.index };
}

/** Do typed sides lead from one of these two sides of a room to the other? Then the way between them is known, too. */
function isKnown(plan: Plan, from: RoomSide, to: RoomSide): boolean {
  const room = plan.rooms[from.room], n = room.corners.length, reached = [from.edge];
  for (const side of reached) for (const step of [1, n - 1]) {
    const next = (side + 2 * step) % n;
    if (isTyped(room, (side + step) % n) && !reached.includes(next)) reached.push(next);
  }
  return reached.includes(to.edge);
}

/**
 * Null when there is no such check, or when it does not run from wall to wall (a file can hold such a one: `check-off`).
 * `typedWalls`: the walls whose thickness was typed while the card is open, as places in `parts`.
 */
export function checkResult(plan: Plan, id: string, typedWalls: readonly number[] = []): CheckResult | null {
  const check = checkOf(plan, id), pieces = check && piecesOf(plan, check);
  if (!check || !pieces) return null;
  const name = (i: number): string => plan.rooms[pieces.piece(i).cell]?.id ?? '', isOuter = (i: number): boolean => !name(i) && (!name(i - 1) || !name(i + 1));
  const parts = Array.from({ length: pieces.count }, (_, i): CheckPart => {
    const piece = pieces.piece(i), cm = piece.hi - piece.lo;
    if (piece.cell >= 0) return { kind: 'room', room: name(i), size: axisOf(check) === 0 ? 'width' : 'length', cm, mark: isKnown(plan, sideAt(plan, check, piece, -1), sideAt(plan, check, piece, 1)) ? 'typed' : 'drawn' };
    // all walls around the home have one thickness: typed for one of them, it is typed for the other
    const typed = typedWalls.some(wall => wall === i || (isOuter(i) && isOuter(wall)));
    return { kind: 'wall', between: [name(i - 1), name(i + 1)], cm, mark: typed ? 'typed' : 'guess' };
  });

  const length = lengthOf(check), off = check.cm - length, normal = Math.floor((parts.length + 1) / 2);
  const result: CheckResult = { parts, plan: length, tape: check.cm, off, normal, state: off === 0 ? 'same' : Math.abs(off) <= normal ? 'near' : off > 0 ? 'short' : 'long', order: [] };
  if (result.state === 'same' || result.state === 'near') return result;

  const marked = (mark: CheckPart['mark'], kind: CheckPart['kind']): number[] => parts.flatMap((p, i) => (p.mark === mark && p.kind === kind ? [i] : []));
  const longest = (places: number[]): number[] => places.sort((p, q) => parts[q].cm - parts[p].cm);
  const drawn = longest(marked('drawn', 'room')), typed = longest(marked('typed', 'room')), guesses = marked('guess', 'wall');
  const inWalls = guesses.length > 0 && Math.abs(off) <= WALL_GUESS * guesses.length;
  result.order = [...drawn, ...(inWalls ? [...guesses, ...typed] : [...typed, ...guesses]), ...marked('typed', 'wall')];
  result.why = drawn.length ? 'drawn' : inWalls ? 'wall' : 'longest';
  const only = drawn.length ? drawn : guesses;
  if (only.length === 1 && withRest(plan, check, only[0], off)) result.give = { part: only[0], by: off };
  return result;
}

/** The plan after one part of the way got the rest. Null when that does not make plan and tape agree. */
function withRest(plan: Plan, check: PlanCheck, part: number, by: number): TypedEdit | null {
  const pieces = piecesOf(plan, check)!, piece = pieces.piece(part), agrees = (next: Plan): boolean => lengthOf(checkOf(next, check.id) ?? check) === check.cm && !hasErrors(checkPlan(next));
  if (piece.cell < 0) {
    const edit = typeWall(plan, check.id, part, piece.hi - piece.lo + by);
    return agrees(edit.plan) ? edit : null;
  }
  // like a typed size: the right or the lower wall moves, and the one at the other end when that is not possible
  for (const out of [1, -1] as const) {
    const side = sideAt(plan, check, piece, out), step = out === directionOf(check) ? 1 : -1;
    if (untrueSizes(plan, moveSides(plan.rooms, [side], by * out)).length) continue;
    const edit = pushSideWith(plan, side, pieces.rooms(part + step, step), by * out);
    if (agrees(edit.plan)) return edit;
  }
  return null;
}

/** Changes the one place that `give` names, so that plan and tape agree. A room size stays "only drawn". */
export function giveRest(plan: Plan, id: string, typedWalls: readonly number[] = []): TypedEdit {
  const give = checkResult(plan, id, typedWalls)?.give;
  return (give && withRest(plan, checkOf(plan, id)!, give.part, give.by)) || { plan, dropped: [], moved: [] };
}

/** Types how thick the wall at place `part` of a check is, 5 to 60 cm. Everything behind it, seen from `from`, moves along as a whole. */
export function typeWall(plan: Plan, id: string, part: number, cm: number): TypedEdit {
  const check = checkOf(plan, id), pieces = check && piecesOf(plan, check), unchanged: TypedEdit = { plan, dropped: [], moved: [] };
  if (!check || !pieces || !(part >= 0 && part < pieces.count) || cm < LIMITS.wall[0] || cm > LIMITS.wall[1]) return unchanged;
  const [before, wall, behind] = [part - 1, part, part + 1].map(pieces.piece), old = wall.hi - wall.lo, out = directionOf(check);
  if (wall.cell >= 0 || old === cm) return unchanged;
  if (before.cell < 0 || behind.cell < 0) return old === plan.walls.outer ? { ...setHome(plan, { outer: cm }), moved: [] } : unchanged;
  const stays = sideAt(plan, check, before, out), sideOfWall = edgesOf(plan.rooms[stays.room].corners)[stays.edge].side;
  const near = sidesOfWall(plan, stays).filter(s => edgesOf(plan.rooms[s.room].corners)[s.edge].side === sideOfWall);
  return pushWall(plan, near, pieces.rooms(part + 1, 1), (cm - old) * out);
}
