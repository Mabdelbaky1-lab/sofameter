// Will it get in? The answer for one Problem: how much room is left at the tightest place, the way as a film, and where it
// is tight. "Passes" is certain within the model: the search proves that there is a way, and the route that is shown is
// checked once more on its own, exactly and with everything between its positions. The number comes from this check.
import { before, held, layersOf, tipped } from './layers.ts';
import { COMFORT, between, film, firstRoute, gettingFurther, rulesFor, smooth, tipPlace, workOf } from './route.ts';
import type { Layer } from './search.ts';
import { Search, grown } from './search.ts';
import type { FloorPart, Pose, Position, Problem, Rect } from './types.ts';
import type { Half } from './walls.ts';
import { roomLeft } from './walls.ts';

export type Verdict = 'passes' | 'tight' | 'stuck' | 'unknown';
export type Code =
  // unknown
  | 'bad-input' | 'too-large' | 'no-start' | 'no-goal' | 'too-complex' | 'stopped'
  // stuck, and there is no number: no door leads there, it is too tall, or it is so long that even a board would not get through
  | 'no-way' | 'too-tall' | 'too-long'
  // stuck, and the number may be too careful: with so many centimetres less it gets in, perhaps with fewer
  | 'at-most';

export interface NarrowPlace extends Position {
  /** Name of the floor rectangle that is narrow here, or too low. */
  name?: string;
  spare: number;
  /** It is the height that is missing here, not the width. */
  low?: true;
  /** This is the room for tipping it over. `pose` is how it is held afterwards. */
  tipping?: true;
}

export interface Answer {
  verdict: Verdict;
  code?: Code;
  /** What is left beside the piece on this route. Whole centimetres, rounded down. Negative: missing. null: there is no such number (see `code`). */
  spare: number | null;
  /** Positions to be played one after the other. When it is stuck, the last one is where the real piece stops. */
  route: Position[];
  /**
   * At most three, the tightest first. With 'too-tall' the first one is the place that is lowest, and places that are too
   * narrow as well come after it.
   */
  narrow: NarrowPlace[];
  /** The first place where the real piece gets stuck, and what is missing there. A tighter one may come later on the way. */
  stuckAt?: NarrowPlace;
  /** The ways to hold it, in the order in which they are needed. */
  poses: Pose[];
}

export interface Options {
  /** Is told now and then how far the search is, from 0 to 1. */
  onProgress?: (done: number) => void;
  /** Is asked now and then. True ends the search with the code 'stopped'. */
  shouldStop?: () => boolean;
  /** Take the way with the most room, even if the piece is tipped over without need. Only to compare `spare` with other programs. */
  widest?: boolean;
}

export { COMFORT };
/** Places with less room than this are worth a look. */
const NARROW = 30;
/** With fewer ways to hold it there may be a way that is less work: the search takes the first one that it finds. */
const FEWER: Pose[][] = [['flat', 'back'], ['flat', 'end']];
/** With so many centimetres to spare, or missing, one more or less is worth no second question. */
const CLOSE = 10;
/** Only then the widest way is given up for another one. */
const CLEARLY_LESS = 0.75;
/**
 * Larger questions are refused. The tiles limit time and memory: `tiles` for one size, `tilesToDecide` for the two sizes that
 * decide about the verdict (does it get in at all, and is it comfortable?), `tilesToBeSure` for all that is asked a second time.
 */
export const LIMITS = {
  parts: 1000, walls: 5000, far: 10_000, side: 1000, tiles: 60_000, tilesToDecide: 400_000, tilesToBeSure: 1_000_000,
};

export function solve(problem: Problem, options: Options = {}): Answer {
  const run = steps(problem, options.widest);
  for (;;) {
    const step = run.next();
    if (step.done) return step.value;
    options.onProgress?.(step.value);
    if (options.shouldStop?.()) return nothing('unknown', 'stopped');
  }
}

const nothing = (verdict: Verdict, code: Code): Answer => ({ verdict, code, spare: null, route: [], narrow: [], poses: [] });

/** The same work in small steps, for a worker that wants to look for messages in between. Gives the progress from 0 to 1. */
export function* steps(problem: Problem, widest = false): Generator<number, Answer> {
  const fault = faultOf(problem);
  if (fault) return nothing('unknown', fault);
  let low = missingHeight(problem);
  if (low === Infinity) return nothing('stuck', 'no-way');
  // too low somewhere: look for the way as if everything were just high enough, and show it up to the place that is not
  const raised = (problem: Problem, by: number) => (by ? { ...problem, floor: problem.floor.map(part => ({ ...part, top: part.top + by })) } : problem);
  let way = yield* (widest ? widestWay(raised(problem, low)) : share(easiestWay(raised(problem, low)), 0, 0.9));
  if (typeof way === 'string') return nothing(way === 'no-way' ? 'stuck' : 'unknown', way);
  // Tipped over it may be stuck by far, and as it stands only by a little height. Then this is what helps to know.
  const missing = Math.max(low, -way.spare), flat: Problem = { ...problem, poses: ['flat'] }, more = widest ? low : missingHeight(flat);
  if (more > low && more < missing) {
    const upright = yield* share(widestWay(raised(flat, more)), 0.9, 1);
    if (typeof upright !== 'string' && -upright.spare < missing) { way = upright; low = more; }
  }

  if (way.real) way = yield* paced(furtherAlong(way, way.real), 0.95);
  const { spare, layers, code } = way, route = film(way.route), poses = Array.from(new Set(route.map(position => position.pose)));
  const { narrow, stuckAt, lowest } = tightPlaces(problem.floor, layers, route, spare, low > 0);
  if (lowest) {
    const tooNarrow = code === 'too-long' ? [] : narrow.filter(place => place.spare < 0).slice(0, 2);
    return { verdict: 'stuck', code: 'too-tall', spare: null, route: untilStuck(layersOf(problem), route, 0), narrow: [lowest, ...tooNarrow], stuckAt, poses };
  }
  if (code === 'too-long') return { verdict: 'stuck', code, spare: null, route: untilStuck(layers, route, 0), narrow: [stuckAt!], stuckAt, poses };
  const verdict = spare >= COMFORT ? 'passes' : spare >= 0 ? 'tight' : 'stuck';
  return { verdict, ...(code && { code }), spare, poses, route: spare < 0 ? untilStuck(layers, route, 0) : route, narrow, ...(stuckAt && { stuckAt }) };
}

/** Only this: does it get in with so many centimetres to spare? false also when it is too much work to find out. */
export function* fits(problem: Problem, spare: number): Generator<number, boolean> {
  if (faultOf(problem) || missingHeight(problem)) return false;
  return (yield* ask(new Search(layersOf(problem), spare), LIMITS.tilesToDecide, 0)) === true;
}

/** A way that was found, and the number that belongs to it. */
interface Way {
  spare: number;
  route: Position[];
  layers: Layer[];
  /** To compare it with other ways, in centimetres of walking. `rough` is what it was before it was made short and straight. */
  work: number;
  rough: number;
  code?: 'at-most' | 'too-long';
  /** The search that found no way for the real piece. */
  real?: Search;
}
const isWay = (way: Way | Code | false | undefined): way is Way => typeof way === 'object';

/**
 * The way that people would take. Nobody tips a piece over that passes comfortably as it stands, and nobody walks through the
 * whole home for a few centimetres more. When no way is comfortable, the one with the most room counts.
 */
function* easiestWay(problem: Problem): Generator<number, Way | Code> {
  const flat: Problem = { ...problem, poses: ['flat'] }, only = problem.poses.length === 1;
  const asItStands = !missingHeight(flat) && (yield* share(widestWay(flat), 0, only ? 0.7 : 0.3));
  let way: Way | Code | false = asItStands, asked = flat;
  if (!only && !(isWay(asItStands) && asItStands.spare >= COMFORT)) {
    const best = yield* share(widestWay(problem), 0.3, 0.7);
    if (!isWay(asItStands) || (isWay(best) && asItStands.spare < Math.min(COMFORT, best.spare))) { way = best; asked = problem; }
  }
  if (!isWay(way) || way.code === 'too-long') return way || 'too-complex';
  return yield* share(leastWork(asked, way), 0.7, 1);
}

/** Is there a way that is less work than the widest one and just as wide, or clearly less work and comfortable too? */
function* leastWork(problem: Problem, widest: Way): Generator<number, Way> {
  const enough = Math.min(COMFORT, widest.spare);
  const fewer = FEWER.filter(poses => poses.length < problem.poses.length && poses.every(pose => problem.poses.includes(pose)));
  let best: Way | undefined;
  const sets: [Pose[], number][] = [[problem.poses, enough], ...fewer.flatMap(poses => [[poses, widest.spare], [poses, enough]] as [Pose[], number][])];
  const done = new Set<Pose[]>();
  for (const [poses, size] of sets) {
    const asked = { ...problem, poses };
    if (done.has(poses) || missingHeight(asked)) continue;
    const layers = layersOf(asked), search = new Search(layers, size);
    const way = (yield* ask(search, LIMITS.tiles, 0.3)) && (yield* share(wayOf(search, layers, 1.2 * widest.rough), 0.3, 0.6));
    if (!isWay(way) || way.spare < size) continue;
    const asWide = way.spare >= widest.spare;
    if (asWide) done.add(poses);
    if (way.work < Math.min((asWide ? 1 : CLEARLY_LESS) * widest.work, best?.work ?? Infinity)) best = way;
  }
  if (!best || best.spare >= widest.spare) return best ? { ...best, code: widest.code, real: widest.real } : widest;
  // the most room that there is on this way: with nothing but the floor that it uses
  const { route, layers, work } = best, used = usedBy(problem.floor, layers, route);
  const own = { ...problem, floor: used, poses: Array.from(new Set(route.map(stop => stop.pose))) }, search = new Search(layersOf(own), enough);
  const wider = (yield* ask(search, LIMITS.tiles, 0.6)) && (yield* share(widestWay(own, search), 0.6, 1));
  if (!isWay(wider) || wider.spare < best.spare || wider.work > work / CLEARLY_LESS) return best;
  return { ...wider, layers, spare: measured(layers, wider.route, wider.spare) };
}

/** The largest size for which there is a way, and this way. `known` is a search that has found one. */
function* widestWay(problem: Problem, known?: Search): Generator<number, Way | Code> {
  const layers = layersOf(problem), { length, depth } = problem.piece;
  if (layers.some(layer => layer.walls2.length > LIMITS.walls)) return 'too-large';
  // Smaller than this there is nothing left of the piece. (Sides that are used up earlier, in another pose, count as paper-thin.)
  const least = 1 - Math.ceil(Math.min(length, depth));
  // `fits`: there is a way. `fails`: none was found. `never`: there is none for certain.
  let best = known, real: Search | undefined, fits = known?.grow ?? -Infinity, fails = Infinity, never = Infinity, asked = 0;
  const look = function* (size: number, limit: number): Generator<number, number> {
    const search = new Search(layers, size), open = Math.min(5, Math.log2(fails - fits));
    const found = yield* ask(search, limit, 0.9 * ++asked / (asked + open));
    if (found) { fits = size; best = search; } else { fails = size; if (found === false) never = size; if (size === 0) real = search; }
    return search.painted;
  };
  for (let size = known ? fits + 1 : 0, jump = 8; fails - fits > 1 && fails > least; jump *= 2) {
    yield* look(size, size === 0 || size === COMFORT ? LIMITS.tilesToDecide : LIMITS.tiles);
    size = fails === Infinity ? fits + jump : fits === -Infinity ? Math.max(least, fails - jump) : Math.floor((fits + fails) / 2);
  }
  // Where the work ran out there may be a way all the same. When every centimetre matters it is asked once more, with more patience.
  fails = never;
  for (let size = fits + 1, left = LIMITS.tilesToBeSure; Math.abs(fits) < CLOSE && fails - fits > 1 && left > 0; ) {
    left -= yield* look(size, Math.min(left, LIMITS.tilesToDecide));
    size = fails === Infinity ? fits + 8 : Math.floor((fits + fails) / 2);
  }
  let code: Way['code'];
  if (!best) {
    if (never > 0) return 'too-complex';
    // Even as thin as a board it does not get through. The way of a rod that gets shorter and shorter shows where it is stuck.
    code = 'too-long';
    const point = 1 - Math.ceil(Math.max(...layers.flatMap(layer => layer.size)));
    for (let size = least, jump = 8; !best && size > point; jump *= 2) {
      size = Math.max(point, size - jump);
      const search = new Search(layers, size);
      if (yield* ask(search, LIMITS.tiles, 0.9)) best = search;
    }
    if (!best) return 'no-way';
  } else if (fits < 0 && never > fits + 2 && (yield* ask(new Search(layers, fits + 2), LIMITS.tiles, 0.9)) !== false) {
    // The number of a piece that gets stuck should be certain within two centimetres.
    if (never > 0) return 'too-complex';
    code = 'at-most';
  }
  const way = yield* share(wayOf(best, layers), 0.9, 1);
  return way ? { ...way, code, real } : 'too-complex';
}

/** The way that a search has found, made short and straight, and measured. Nothing if it is too much work from the beginning. */
function* wayOf(search: Search, layers: Layer[], most = Infinity): Generator<number, Way | undefined> {
  const { grow } = search, first = yield* paced(firstRoute(search), 0.2), rough = workOf(layers, first, COMFORT);
  if (!first.length || rough > most) return undefined;
  const smoothed = yield* paced(smooth(layers, first, grow), 0.5);
  const route = rulesFor(layers, grow).all(smoothed) ? smoothed : first;
  return { spare: measured(layers, route, grow), route, layers, work: workOf(layers, route, COMFORT), rough };
}

/** The same way, but the real piece follows it as far as it can. */
function* furtherAlong(way: Way, real: Search): Generator<void, Way> {
  const { layers } = real, other = yield* gettingFurther(layers, way.route, real); // it may be held in more ways
  if (!other) return way;
  const route = yield* smooth(layers, other, way.spare);
  return rulesFor(layers, way.spare).all(route) ? { ...way, route, layers, spare: measured(layers, route, way.spare) } : way;
}

/** The exact check of a route: how many whole centimetres longer and wider may the piece be? `about` is where to begin. */
function measured(layers: Layer[], route: readonly Position[], about: number): number {
  const holds = (size: number) => rulesFor(layers, size).all(route), least = 1 - Math.ceil(Math.max(...layers.flatMap(layer => layer.size)));
  let spare = about;
  while (holds(spare + 1)) spare++;
  while (spare > least && !holds(spare)) spare--;
  return spare;
}

/** The parts of the floor over which the route leads, and what belongs to the same rooms. */
function usedBy(floor: readonly FloorPart[], layers: Layer[], route: readonly Position[]): FloorPart[] {
  const { layer, tip } = rulesFor(layers, 0), used = new Set<FloorPart>();
  const step = (where: Layer, at: Position) => { for (const part of under(floor, grown(where.size, 2), at)) used.add(part); };
  route.forEach((q, i) => {
    const p = route[i - 1], own = layer('floor', q.pose)!;
    step(own, q);
    if (!p) return;
    const end = before(p.pose, q), n = Math.ceil(Math.max(Math.hypot(q.x - p.x, q.y - p.y) / 5, Math.abs(end.angle - p.angle) / 2));
    for (let k = 1; k <= n; k++) step(layer('floor', p.pose)!, between(p, end, k / n));
    if (p.pose !== q.pose) step(tip(p.pose, q.pose)!, tipPlace(p.pose, q));
  });
  const names = new Set(Array.from(used, part => part.name).filter(name => name !== undefined));
  return floor.filter(part => used.has(part) || (part.name !== undefined && names.has(part.name)));
}

/** Runs something that pauses now and then, and tells the progress at every pause. */
function* paced<T>(run: Generator<void, T>, progress: number): Generator<number, T> {
  for (let step = run.next(); ; step = run.next()) {
    if (step.done) return step.value;
    yield progress;
  }
}

/** Runs a part of the work. Its progress is a share of the whole. */
function* share<T>(run: Generator<number, T>, from: number, to: number): Generator<number, T> {
  for (let step = run.next(); ; step = run.next()) {
    if (step.done) return step.value;
    yield from + (to - from) * step.value;
  }
}

/** One question to one search. undefined: it was too much work to find out. */
function* ask(search: Search, limit: number, progress: number): Generator<number, boolean | undefined> {
  const run = search.run();
  for (let step = run.next(); ; step = run.next()) {
    if (step.done) return step.value;
    if (search.painted > limit) return undefined;
    yield progress;
  }
}

/** Is something missing, or too much of it? */
function faultOf(problem: Problem): Code | undefined {
  if (!problem) return 'bad-input';
  const { floor, start, goal, piece, poses } = problem, lists = [floor, start, goal];
  if (!lists.every(Array.isArray) || !piece || !Array.isArray(poses) || !poses.includes('flat')) return 'bad-input';
  if (!poses.every(pose => pose === 'flat' || pose === 'back' || pose === 'end') || new Set(poses).size < poses.length) return 'bad-input';
  if (lists.some(list => list.length > LIMITS.parts)) return 'too-large';
  const sides = [piece.length, piece.depth, piece.height], rects = [...floor.map(part => part?.rect), ...start, ...goal];
  if (!sides.every(side => Number.isFinite(side) && side > 0)) return 'bad-input';
  if (!rects.every(r => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite) && r[0] < r[2] && r[1] < r[3])) return 'bad-input';
  if (!floor.every(part => typeof part.top === 'number' && part.top > 0)) return 'bad-input';
  if (sides.some(side => side > LIMITS.side) || rects.some(r => r.some(v => Math.abs(v) > LIMITS.far))) return 'too-large';
  const onFloor = (rects: Rect[]) => rects.some(r => floor.some(part => shared(part.rect, r)[0] > 0));
  return !onFloor(start) ? 'no-start' : !onFloor(goal) ? 'no-goal' : undefined;
}

/** The common part of two rectangles: its shorter and its longer side. Zero: they touch. Negative: they are apart. */
function shared(a: Rect, b: Rect): [least: number, most: number] {
  const x = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), y = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return [Math.min(x, y), Math.max(x, y)];
}

/**
 * By how much every ceiling and door head would have to be higher so that a piece without length and width gets from the start
 * to the goal. Zero: the heights are no problem. Infinity: start and goal are not connected at all.
 */
function missingHeight({ floor, start, goal, piece, poses }: Problem): number {
  const talls = new Map(poses.map(pose => [pose, held(piece, pose).tall]));
  const tips = tipped(piece).filter(tip => talls.has(tip.from) && talls.has(tip.to));
  const partsIn = (rects: Rect[]) => floor.map(part => rects.some(r => shared(part.rect, r)[0] > 0));
  const starts = partsIn(start), goals = partsIn(goal);
  const beside = floor.map(part => floor.flatMap((other, i) => {
    const [least, most] = shared(part.rect, other.rect);
    return least >= 0 && most > 0 ? [i] : [];
  }));
  const reachable = (extra: number): boolean => {
    const seen = new Set<string>(), found: [number, Pose][] = [];
    const enter = (i: number, pose: Pose) => {
      if (floor[i].top + extra < talls.get(pose)! || seen.has(i + pose)) return;
      seen.add(i + pose);
      found.push([i, pose]);
    };
    floor.forEach((_, i) => { if (starts[i]) for (const pose of poses) enter(i, pose); });
    for (const [i, pose] of found) { // the list grows on the way
      if (pose === 'flat' && goals[i]) return true;
      for (const k of beside[i]) enter(k, pose);
      for (const { from, to, tall } of tips) {
        if ((pose === from || pose === to) && floor[i].top + extra >= tall) enter(i, pose === from ? to : from);
      }
    }
    return false;
  };
  if (reachable(0)) return 0;
  if (!reachable(1e6)) return Infinity;
  const all = [...talls.values(), ...tips.map(tip => tip.tall)].flatMap(tall => floor.map(part => tall - part.top));
  const steps = Array.from(new Set(all.filter(missing => missing > 0))).sort((a, b) => a - b);
  let below = -1, enough = steps.length - 1;
  while (enough - below > 1) { const k = (below + enough) >> 1; if (reachable(steps[k] + 1e-9)) enough = k; else below = k; }
  return steps[enough] + 1e-9;
}

/** The part of the route that a piece of this size can follow. */
function untilStuck(layers: Layer[], route: readonly Position[], size: number): Position[] {
  const rules = rulesFor(layers, size);
  if (!rules.begins(route[0])) return [route[0]];
  for (let i = 1; i < route.length; i++) {
    const p = route[i - 1], q = route[i], done = route.slice(0, i);
    if (p.pose !== q.pose) {
      if (!rules.tips(p.pose, q)) return done;
    } else if (!rules.moves(p, q)) {
      let free = 0, stuck = 1;
      while (stuck - free > 0.001) { const t = (free + stuck) / 2; if (rules.moves(p, between(p, q, t))) free = t; else stuck = t; }
      return free > 0 ? [...done, between(p, q, free)] : done;
    }
  }
  return route.slice();
}

/** The parts of the floor that lie under a piece. */
const under = (floor: readonly FloorPart[], half: Half, at: Position) => floor.filter(part => roomLeft([part.rect], half, at) < 0);

/** The places on the route where it is tightest, the lowest one if heights matter, and the first one where the real piece gets stuck. */
function tightPlaces(
  floor: readonly FloorPart[], layers: Layer[], route: readonly Position[], spare: number, heights: boolean,
): Pick<Answer, 'narrow' | 'stuckAt'> & { lowest?: NarrowPlace } {
  const { layer, tip } = rulesFor(layers, 0);
  const places: { at: Position; where: Layer; rect: Position; room: number; head?: FloorPart; missing: number }[] = [];
  const look = (where: Layer, at: Position, rect = at) => {
    const head = heights ? under(floor, grown(where.size, Math.min(0, spare) - 0.01), rect).sort((p, q) => p.top - q.top)[0] : undefined;
    const missing = head ? Math.max(0, Math.ceil(where.tall - head.top - 1e-6)) : 0;
    places.push({ at, where, rect, room: roomLeft(where.walls, grown(where.size, 0), rect), head, missing });
  };
  look(layer('start', route[0].pose)!, route[0]);
  for (let i = 1; i < route.length; i++) {
    const p = route[i - 1], q = route[i], n = Math.ceil(Math.max(Math.hypot(q.x - p.x, q.y - p.y) / 2, Math.abs(q.angle - p.angle)));
    if (p.pose !== q.pose) look(tip(p.pose, q.pose)!, q, tipPlace(p.pose, q));
    else for (let k = 1; k <= n; k++) look(layer('floor', q.pose)!, between(p, q, k / n));
  }
  look(layer('goal', 'flat')!, route[route.length - 1]);

  // Neighbouring places count as one until there is clearly more room in between. The middle of the tightest part is shown.
  const whole = (k: number) => Math.max(spare, Math.floor(places[k].room + 1e-5));
  const reach = (k: number, more: number, way: 1 | -1) => {
    let i = k;
    while (places[i + way]?.room < places[k].room + more) i += way;
    return i;
  };
  const show = (k: number): NarrowPlace => {
    const { role } = places[k].where, end = role === 'start' || role === 'goal'; // the landing or the room itself is that small
    const tightest = places.slice(end ? k : reach(k, 0.5, -1), end ? k + 1 : reach(k, 0.5, 1) + 1);
    const parts = tightest.map(({ where, rect }) => narrowPart(floor, where, rect, places[k].room));
    const best = parts.reduce((a, b) => (narrower(a, b) <= 0 ? a : b)), here = tightest.filter((_, i) => parts[i]?.part === best?.part);
    const { at, where } = here[here.length >> 1];
    return { ...at, name: best?.part.name, spare: whole(k), ...(where.role === 'change' && { tipping: true as const }) };
  };
  const narrow: NarrowPlace[] = [], seen = new Set<number>();
  for (const k of Array.from(places.keys()).sort((a, b) => whole(a) - whole(b) || a - b)) {
    if (narrow.length === 3 || (narrow.length > 0 && places[k].room > NARROW)) break;
    if (seen.has(k)) continue;
    let own = true;
    for (let i = reach(k, 8, -1); i <= reach(k, 8, 1); i++) { if (seen.has(i)) own = false; seen.add(i); }
    if (own) narrow.push(show(k));
  }
  narrow[0].spare = spare;

  const tooLow = (k: number): NarrowPlace => {
    const { at, where, head, missing } = places[k];
    return { ...at, name: head!.name, spare: -missing, low: true, ...(where.role === 'change' && { tipping: true as const }) };
  };
  const least = Math.max(...places.map(place => place.missing)), lowest = least > 0 ? tooLow(places.findIndex(place => place.missing === least)) : undefined;
  // the first place that is too tight or too low for the real piece, unless it does not even fit where it starts
  let stuck = places.findIndex((place, k) => whole(k) < 0 || place.missing > 0);
  if (stuck < 0) return { narrow };
  if (places[stuck].missing > 0) return { narrow, lowest, stuckAt: tooLow(stuck) };
  if (stuck > 0) for (let k = stuck; places[k]?.room < Math.min(0, places[stuck].room + 8); k++) if (whole(k) < whole(stuck)) stuck = k;
  return { narrow, lowest, stuckAt: show(stuck) };
}

/** A part of the floor beside one of the closest walls, or even between two of them. */
interface NarrowPart { part: FloorPart; between: boolean }
/** Between two walls comes before beside one, a door with its lower head before a room, small before large. */
function narrower(a: NarrowPart | undefined, b: NarrowPart | undefined): number {
  if (!a || !b) return Number(!a) - Number(!b);
  const least = ({ rect: r }: FloorPart) => Math.min(r[2] - r[0], r[3] - r[1]), area = ({ rect: r }: FloorPart) => common(r, r);
  return Number(b.between) - Number(a.between) || a.part.top - b.part.top || least(a.part) - least(b.part) || area(a.part) - area(b.part);
}

/** The part of the floor that is narrow under the piece. */
function narrowPart(floor: readonly FloorPart[], { walls, size }: Layer, at: Position, room: number): NarrowPart | undefined {
  const close = walls.filter(wall => roomLeft([wall], grown(size, 0), at) < room + 1);
  // as large as it may be here, less a centimetre on every side: a part that is only touched does not count
  const parts = under(floor, grown(size, Math.min(0, room) - 2), at).filter(part => close.some(wall => shared(part.rect, wall)[0] >= 0));
  // when it has to stay inside the start or the goal, the floor beside them is as good as a wall
  const inside = parts.filter(({ rect }) => walls.reduce((left, wall) => left - common(rect, wall), common(rect, rect)) > 1e-6);
  return inside.map(part => {
    const beside = close.filter(wall => shared(part.rect, wall)[0] >= 0), r = part.rect;
    return { part, between: [0, 1].some(k => beside.some(wall => wall[k + 2] <= r[k]) && beside.some(wall => wall[k] >= r[k + 2])) };
  }).sort(narrower)[0];
}
/** The common area of two rectangles. */
function common(a: Rect, b: Rect): number {
  const [least, most] = shared(a, b);
  return least > 0 ? least * most : 0;
}
