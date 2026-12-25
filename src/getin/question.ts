// What stands between the page and the calculation: plain functions, without a browser, a worker or a picture.
import { fromPlan, USUAL, type Assumption, type Carry } from '../fit/from-plan.ts';
import { ideaSteps, type Idea } from '../fit/ideas.ts';
import { COMFORT, fits, steps, type Answer } from '../fit/solve.ts';
import type { FloorPart, Pose, Problem } from '../fit/types.ts';
import { roomLeft } from '../fit/walls.ts';
import type { Names } from '../fit/words.ts';
import type { Home } from '../plan/home.ts';
import { LIMITS, type Plan } from '../plan/types.ts';
import { roomName, type Lang } from '../plan/words.ts';
import { cm } from '../units.ts';
import type { GetInQuestion } from './types.ts';
import { taken } from './way.ts';

/** What the person chose in the card, besides the question. */
export interface Choice {
  /** The door through which the piece comes in. */
  door: string;
  /** It may not be tipped over. */
  upright: boolean;
  /** Free space in front of the door. A size that is missing was not measured. */
  outside: { width?: number; depth?: number };
  /** Its height without legs. */
  legs?: number;
  /** Doors that are lifted off their hinges. */
  leafOff: string[];
}

/** Something that can still help. Whatever an answer belongs to was calculated, not guessed. */
export type Help =
  | { kind: 'measure'; door: string }
  | { kind: 'idea'; idea: Idea; answer: Answer }
  | { kind: 'door'; door: string; answer: Answer };

/** What is asked: one way into the home, and the ways through its other doors, in case this one does not work. */
export interface Question { plan: Plan; carry: Carry; others: readonly Carry[] }

/**
 * One message while a question is worked on. `part` runs from 0 to 1 until the answer is there, and once more while help is looked for.
 * `finished` is the last one; it is false when the time was up before everything had been tried.
 */
export type Told = { part: number } | { answer: Answer } | { help: Help } | { finished: boolean };

/** Heavy or full of water: these may not be tipped over, unless somebody says that they may. */
const STAY_UPRIGHT = ['fridge', 'cooker', 'washing-machine'];

export const uprightAtFirst = (catalogId: string | null): boolean => STAY_UPRIGHT.includes(catalogId ?? '');

/** Are all three sizes typed? */
export const isComplete = ({ width, depth, height }: GetInQuestion['size']): boolean => width > 0 && depth > 0 && height > 0;

/** The question for the calculation. A clear width belongs to the door, so it comes from the plan; the rest belongs to this piece. */
export function carryOf(plan: Plan, { size, room }: GetInQuestion, { door, upright, outside, legs, leafOff }: Choice): Carry {
  const known = plan.doors.map(({ id, clearWidth }) => [id, { ...(clearWidth !== undefined && { clearWidth }), ...(leafOff.includes(id) && { leafOff: true }) }] as const);
  const onlyFlat: Pose[] = ['flat'];
  return {
    frontDoor: door, room, outside,
    piece: { length: Math.max(size.width, size.depth), depth: Math.min(size.width, size.depth), height: size.height },
    doors: Object.fromEntries(known.filter(([, about]) => Object.keys(about).length)),
    ...(upright && { poses: onlyFlat }),
    ...(legs !== undefined && legs < size.height && { heightWithoutLegs: legs }),
  };
}

/**
 * The names of all rooms and doors, as the page gives them, under the names that the calculation uses.
 * Two doors with the same name also say where they lead, because people have to know which one to measure.
 */
export function namesOf(plan: Plan, home: Home, lang: Lang): Names {
  const rooms = new Map(plan.rooms.map(({ id }) => [id, roomName(plan, id, lang)]));
  const doors = home.doors.map(({ id, names, rooms: joined }) => {
    const name = names[lang], alike = home.doors.filter(other => other.names[lang] === name).length > 1;
    const other = alike && joined.map(room => room && rooms.get(room)).find(room => room && !name.includes(room));
    return [`door:${id}`, other ? `${name} (${other})` : name];
  });
  return Object.fromEntries([...Array.from(rooms, ([id, name]) => [`room:${id}`, name]), ...doors]);
}

/** What is counted on at the doors with a leaf that can lie on the way, the front door first. A width is only there when nobody measured it. */
const leaves = (assumptions: readonly Assumption[]) => assumptions.flatMap(one => (one.code === 'clear-way' || one.code === 'half-open' ? [one] : []));

/** These doors, and the clear width that the answer counts on. */
export function doorsOnTheWay(plan: Plan, assumptions: readonly Assumption[]): { door: string; clear: number; measured: boolean }[] {
  return leaves(assumptions).map(({ door, width }) => ({ door, clear: width ?? plan.doors.find(({ id }) => id === door)!.clearWidth!, measured: width === undefined }));
}

const doorAt = (place: { name?: string } | undefined): string[] => (place?.name?.startsWith('door:') ? [place.name.slice('door:'.length)] : []);

/** The doors on the way that nobody measured, the tightest first. */
export function guessedOnTheWay(assumptions: readonly Assumption[], answer: Answer): string[] {
  const tight = [...answer.narrow, answer.stuckAt].flatMap(doorAt), rank = (door: string) => (tight.includes(door) ? tight.indexOf(door) : tight.length);
  const guessed = leaves(assumptions).filter(({ width }) => width !== undefined).map(({ door }) => door);
  return guessed.sort((a, b) => rank(a) - rank(b));
}

/** The door whose width decides: where the piece gets stuck, or else where it is tightest, or else the narrowest one. Undefined: there is no door with a leaf. */
export function doorThatMatters(plan: Plan, assumptions: readonly Assumption[], answer: Answer | null): string | undefined {
  const doors = doorsOnTheWay(plan, assumptions).sort((a, b) => a.clear - b.clear).map(({ door }) => door);
  return [answer?.stuckAt, ...answer?.narrow ?? []].flatMap(doorAt).find(door => doors.includes(door)) ?? doors[0];
}

/** Every ceiling and every door under which the piece comes on its way, and how high it reaches there. Where least is left above it comes first. */
function passedUnder({ floor, piece }: Problem, route: Answer['route']): { part: FloorPart; tall: number; up: boolean }[] {
  const passed = Array.from(taken(route, piece)).flatMap(({ size: [length, width], tall, at, tips = false }) => (
    floor.filter(({ rect }) => roomLeft([rect], [length / 2, width / 2], at) < 0).map(part => ({ part, tall, up: tips || at.pose === 'end' }))
  ));
  return passed.sort((a, b) => a.part.top - a.tall - (b.part.top - b.tall));
}

/**
 * The ceiling that comes closest to the piece while it stands on its end or is tipped over, or the one that stops it. `room` is null in front of the
 * front door. `stands`: on its end; a wardrobe never does, but tipping it over takes more height than it has. Null: no ceiling is that low, or it is
 * under the open sky.
 */
export function ceilingThatCounts(problem: Problem, { route, stuckAt }: Answer): { room: string | null; cm: number; stands: boolean } | null {
  const { floor, piece } = problem, isRoom = (part: FloorPart): boolean => !doorAt(part).length;
  const stopped = stuckAt?.low && floor.find(part => part.name === stuckAt.name && isRoom(part));
  const close = passedUnder(problem, route).find(({ part, tall, up }) => up && isRoom(part) && tall >= LIMITS.ceiling[0] && part.top < USUAL.openSky);
  const lowest = stopped || close?.part;
  if (!lowest) return null;
  const stands = piece.length >= piece.height && [...route, stuckAt].some(stop => stop?.pose === 'end');
  return { room: lowest.name?.startsWith('room:') ? lowest.name.slice('room:'.length) : null, cm: lowest.top, stands };
}

/** A door that is hardly higher than the piece, or a little too low for it. Both heights in centimetres. */
interface LowDoor { door: string; needs: number; height: number }

/**
 * The doors on whose height the answer hangs. Nobody types how high a door is inside its frame, so the card has to say what it counts on there.
 * A no hangs on it when a few centimetres of height are all that is missing.
 */
export function lowDoors(problem: Problem, { verdict, route, narrow: [tightest, ...others] }: Answer, assumptions: readonly Assumption[]): LowDoor[] {
  let doors: LowDoor[];
  if (verdict === 'stuck') {
    const [lowest] = tightest?.low && !others.length ? doorAt(tightest) : [];
    if (!lowest || -tightest.spare >= COMFORT) return [];
    const { top } = problem.floor.find(({ name }) => name === tightest.name)!, needs = Math.ceil(top - tightest.spare);
    // the way ends at the first door that is too low, and the ones behind it have to let the piece pass as well
    doors = [...leaves(assumptions), { door: lowest, height: top }].map(({ door, height }) => ({ door, needs, height }));
  } else doors = passedUnder(problem, route).flatMap(({ part, tall }) => doorAt(part).map(door => ({ door, needs: Math.ceil(tall), height: part.top })));
  return doors.filter(({ door, needs, height }, i) => height - needs < COMFORT && doors.findIndex(one => one.door === door) === i);
}

/** A lower ceiling than the doors and windows under it is no plan. `room`: one with a ceiling of its own; without it, the ceiling of the home. */
export function lowestCeiling(plan: Plan, home: Home, room?: string): number {
  const own = new Set(plan.rooms.flatMap(({ id, ceiling }) => (ceiling === undefined ? [] : [id])));
  const under = home.rooms.filter(({ id, outdoor }) => !outdoor && (room ? id === room : !own.has(id)));
  return Math.max(LIMITS.ceiling[0], ...under.flatMap(({ walls }) => walls.flatMap(({ openings }) => openings.map(({ z1 }) => cm(z1)))));
}

/**
 * Where the card asks for the free space in front of the door. A smaller landing can turn a yes into a no, but never the other way round: where the
 * piece gets stuck anyway, help comes first. Where no way leads there at all the landing changes nothing.
 */
export function landingAt(answer: Answer | null, typed: boolean): 'answer' | 'help' | 'fold' {
  if (answer && !answer.narrow.length) return 'fold';
  if (typed && answer?.stuckAt?.name !== 'outside') return 'fold';
  return answer?.verdict === 'stuck' ? 'help' : 'answer';
}

/**
 * All the work for one question, in small steps: the answer, then, when it is stuck or tight, everything that can help, in the order in which
 * the page shows it. Every idea and every other door is solved like the question itself, so that its row can say what then happens.
 */
export function* search({ plan, carry, others }: Question): Generator<Told, void> {
  const made = fromPlan(plan, carry);
  if ('problem' in made) {
    const answer = yield* parts(steps(made.problem), 0, 1);
    yield { answer };
    if (answer.verdict === 'stuck' || answer.verdict === 'tight') yield* helpFor({ plan, carry, others }, made.assumptions, answer);
  }
  yield { finished: true };
}

function* helpFor({ plan, carry, others }: Question, assumptions: readonly Assumption[], answer: Answer): Generator<Told, void> {
  const guessed = guessedOnTheWay(assumptions, answer);
  if (guessed.length && (yield* parts(couldBeWider(plan, carry, guessed, answer), 0, 0.1))) yield { help: { kind: 'measure', door: guessed[0] } };

  const ideas = yield* parts(ideaSteps(plan, carry, answer), 0.1, 0.5), count = ideas.length + others.length;
  const solved = function* (ask: Carry, done: number): Generator<Told, Answer | undefined> {
    const made = fromPlan(plan, ask);
    return 'problem' in made ? yield* parts(steps(made.problem), 0.5 + done / count / 2, 0.5 + (done + 1) / count / 2) : undefined;
  };
  for (const [i, idea] of ideas.entries()) {
    const then = yield* solved(idea.carry, i);
    if (then?.verdict === 'passes' || then?.verdict === 'tight') yield { help: { kind: 'idea', idea, answer: then } };
  }
  for (const [i, other] of others.entries()) {
    const then = yield* solved(other, ideas.length + i);
    if (then) yield { help: { kind: 'door', door: other.frontDoor, answer: then } };
  }
}

/** Would the answer be better with doors as wide as their openings? A door is never wider than that, so if not, measuring it is lost time. */
function* couldBeWider(plan: Plan, carry: Carry, guessed: readonly string[], { spare }: Answer): Generator<number, boolean> {
  const widest = guessed.map(door => [door, { ...carry.doors?.[door], clearWidth: LIMITS.clearWidth[1] }] as const);
  const made = fromPlan(plan, { ...carry, doors: { ...carry.doors, ...Object.fromEntries(widest) } });
  return 'problem' in made && (yield* fits(made.problem, Math.max(0, (spare ?? -1) + 1)));
}

/** Runs one calculation and tells its progress as a share of the whole. It never goes back, even where the calculation finds more to do. */
function* parts<T>(run: Generator<number, T>, from: number, to: number): Generator<Told, T> {
  for (let step = run.next(), part = from; ; step = run.next()) {
    if (step.done) return step.value;
    yield { part: part = Math.max(part, from + (to - from) * step.value) };
  }
}
