// The way as plain numbers, before any picture: how fast the film runs, where its tight places are, what room it takes.
import { filmOf, type Picture } from '../fit/film.ts';
import { held, tipped } from '../fit/layers.ts';
import { between, tipPlace } from '../fit/route.ts';
import type { Answer, NarrowPlace } from '../fit/solve.ts';
import type { Piece, Pose, Position } from '../fit/types.ts';
import type { Home } from '../plan/home.ts';

/** Centimetres around a tight place in which the film runs at half its speed. */
const SLOW = 40;
/** Seconds between two places at which the speed is looked at. */
const TICK = 0.02;
/** From so many degrees on, somebody would say that it is being turned. */
const TURNED = 30;
/** Seconds for which it is told how the piece is held at the beginning. */
const FIRST = 1.5;

export interface Way {
  seconds: number;
  at(second: number): Picture;
  /** The seconds at which the piece is at its stops. */
  stops: number[];
  /** The seconds at which it is at a tight place, in this order. When it gets stuck the last one is the end. */
  marks: { at: number; place: NarrowPlace }[];
  /** Where it is held in another way (`pose`) or turned, from one second to the other. */
  moves: { from: number; to: number; at: [number, number]; pose?: Pose }[];
  /** The piece does not move, it jumps from stop to stop. */
  jumps?: boolean;
}

/** Null: there is no way to show. `even`: at the same speed all the time. */
export function wayOf({ route, narrow, stuckAt }: Answer, piece: Piece, even = false): Way | null {
  const film = filmOf(route, piece);
  if (!film) return null;
  const stops = route.map((_, i) => filmOf(route.slice(0, i + 1), piece)!.seconds);
  const marks = narrow.filter(place => place.spare >= 0).flatMap(place => {
    const at = secondOf(place, route, stops);
    return at === null ? [] : [{ at, place }];
  });
  if (stuckAt) marks.push({ at: film.seconds, place: stuckAt });
  marks.sort((a, b) => a.at - b.at);
  const moves = movesOn(route, stops, !!stuckAt);
  if (even) return { seconds: film.seconds, at: film.at, stops, marks, moves };

  const tight = marks.map(({ at }) => film.at(at)), shown = [0];
  const slower = (second: number): number => { const { x, y } = film.at(second); return tight.some(at => Math.hypot(at.x - x, at.y - y) < SLOW) ? 2 : 1; };
  const ticks = Math.ceil(film.seconds / TICK), tick = film.seconds / Math.max(1, ticks);
  for (let k = 0; k < ticks; k++) shown.push(shown[k] + tick * slower((k + 0.5) * tick));
  const seconds = shown[ticks];
  /** From a second of the calculated film to the second at which it is shown. */
  const when = (second: number): number => shown[Math.min(ticks, Math.round(second / Math.max(tick, 1e-9)))];
  const at = (second: number): Picture => {
    const now = Math.min(seconds, Math.max(0, second)), k = Math.max(1, shown.findIndex(end => end >= now));
    return film.at(ticks ? (k - 1 + (now - shown[k - 1]) / (shown[k] - shown[k - 1])) * tick : 0);
  };
  return {
    seconds, at, stops: stops.map(when), marks: marks.map(mark => ({ ...mark, at: when(mark.at) })),
    moves: moves.map(move => ({ ...move, from: when(move.from), to: when(move.to) })),
  };
}

/** The same way for people who want less movement: at the same seconds, but the piece jumps from stop to stop. */
export const inSteps = (way: Way): Way => ({ ...way, jumps: true, at: second => way.at(Math.max(0, ...way.stops.filter(stop => stop <= second))) });

/** That it is put down at the end needs no word, and where it gets stuck nobody should do what was tried last. */
function movesOn(route: readonly Position[], stops: readonly number[], stuck: boolean): Way['moves'] {
  const turn = (i: number): number => (route[i].pose === route[i - 1].pose ? route[i].angle - route[i - 1].angle : 0), end = route.length - 1;
  // the calculation goes round a corner in many small steps, for everybody else this is one turn
  const told = [...route.keys()].filter(i => i === 0 || i === end || turn(i) * turn(i + 1) <= 0);
  return told.flatMap((i, k) => {
    const { x, y, angle, pose } = route[i];
    if (!i) return pose === 'flat' ? [] : [{ from: 0, to: Math.min(FIRST, stops[1] ?? 0), at: [x, y], pose }];
    const before = told[k - 1], last = route[before], about = { from: stops[before], to: stops[i], at: [last.x, last.y] as [number, number] };
    if (i === end && (stuck || last.pose !== pose && pose === 'flat')) return [];
    if (last.pose !== pose) return [{ ...about, pose }];
    return Math.abs(angle - last.angle) < TURNED ? [] : [about];
  });
}

export interface Showing {
  /** Jumps there and stands still. */
  to(second: number): void;
  play(from: number): void;
  pause(): void;
  end(): void;
}
/** Hears where the film is after every picture, and when it came to its end by itself. */
export interface Listener { second(now: number): void; end(): void }

/** Runs through a way. `each` calls a step before every picture; that is only asked for while something moves, or once after a jump. */
export function run({ seconds }: Way, each: (step: (seconds: number) => void) => () => void, on: Listener): Showing {
  let now = 0, playing = false, drawing: (() => void) | null = null;
  const rest = (): void => { drawing?.(); drawing = null; };
  const step = (passed: number): void => {
    if (playing) now = Math.min(seconds, now + passed);
    on.second(now);
    if (playing && now < seconds) return;
    rest();
    if (playing) { playing = false; on.end(); }
  };
  const go = (second: number, moving: boolean): void => {
    now = Math.min(seconds, Math.max(0, second));
    playing = moving;
    drawing ??= each(step);
  };
  go(0, false);
  return { to: second => go(second, false), play: from => go(from, true), pause: () => { playing = false; }, end: rest };
}

/** When does the piece come through this place? Null: it never gets there. */
function secondOf(place: NarrowPlace, route: readonly Position[], stops: readonly number[]): number | null {
  for (let i = 0; i < route.length; i++) {
    const p = route[Math.max(0, i - 1)], q = route[i], from = stops[Math.max(0, i - 1)], to = stops[i];
    if (p.pose !== q.pose) {
      if (place.tipping && same(place, q)) return (from + to) / 2;
      continue;
    }
    if (place.pose !== q.pose) continue;
    const dx = q.x - p.x, dy = q.y - p.y, turn = q.angle - p.angle, all = dx * dx + dy * dy + turn * turn;
    const share = all ? Math.min(1, Math.max(0, ((place.x - p.x) * dx + (place.y - p.y) * dy + (place.angle - p.angle) * turn) / all)) : 0;
    if (same(place, between(p, q, share))) return from + (to - from) * share;
  }
  return null;
}
const same = (a: Position, b: Position): boolean => a.pose === b.pose && Math.hypot(a.x - b.x, a.y - b.y) < 1 && Math.abs(a.angle - b.angle) < 1;

/**
 * The room that the piece needs on its way, at least every ten centimetres or ten degrees: a rectangle on the floor, and how high it reaches.
 * `tips`: it is being tipped over there.
 */
export function* taken(route: readonly Position[], piece: Piece): Generator<{ size: [number, number]; tall: number; at: Position; tips?: true }> {
  for (const [i, stop] of route.entries()) {
    const last = route[i - 1] ?? stop, now = held(piece, stop.pose);
    if (last.pose === stop.pose) {
      const steps = Math.ceil(Math.max(Math.hypot(stop.x - last.x, stop.y - last.y), Math.abs(stop.angle - last.angle)) / 10);
      for (let k = 1; k < steps; k++) yield { ...now, at: between(last, stop, k / steps) };
    } else {
      const { size, tall } = tipped(piece).find(tip => [tip.from, tip.to].every(pose => pose === last.pose || pose === stop.pose))!;
      yield { size, tall, at: tipPlace(last.pose, stop), tips: true };
    }
    yield { ...now, at: stop };
  }
}

/** What the box covers when it is seen from above: the corners of this shape, one after the other. */
export function coverOf({ x, y, turned: [a, b, c, w] }: Picture, { length, height, depth }: Piece): [number, number][] {
  // the three sides of the box as they lie on the plan, all pointing down the page and sorted by their direction: walked there and back they go once around it
  const sides = [
    [length * (1 - 2 * (b * b + c * c)), length * 2 * (a * c - b * w)],
    [height * 2 * (a * b - c * w), height * 2 * (b * c + a * w)],
    [depth * 2 * (a * c + b * w), depth * (1 - 2 * (a * a + b * b))],
  ].map(([u, v]) => (v < 0 ? [-u, -v] : [u, v])).sort((p, q) => Math.atan2(p[1], p[0]) - Math.atan2(q[1], q[0]));
  let at: [number, number] = [x - sides.reduce((sum, [u]) => sum + u, 0) / 2, y - sides.reduce((sum, [, v]) => sum + v, 0) / 2];
  return [...sides, ...sides.map(([u, v]) => [-u, -v])].map(([u, v]) => (at = [at[0] + u, at[1] + v]));
}

/** Where the sign of a tight place stands: in the doorway, even when the middle of the piece is somewhere else. */
export function signAt({ x, y, name }: NarrowPlace, home: Home): [number, number] {
  const door = name?.startsWith('door:') ? home.doorsById.get(name.slice('door:'.length)) : undefined;
  if (!door) return [x, y];
  const along = (door.s0 + door.s1) * 50, across = (door.faceA + door.faceB) * 50;
  return door.axis === 'x' ? [along, across] : [across, along];
}
