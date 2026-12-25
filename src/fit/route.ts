// From the tiles that hold a way to a route that people would take: short, straight along walls, turning where there is
// room, tipping only where it helps, and never closer to a wall than needed. Every change is checked exactly before it is kept.
import { Heap } from './heap.ts';
import { before, quarter } from './layers.ts';
import type { Layer, Search, Sure, Tile } from './search.ts';
import { grown, quarterBetween } from './search.ts';
import type { Pose, Position, Rect } from './types.ts';
import type { Half, Place } from './walls.ts';
import { RAD, glides, roomLeft } from './walls.ts';

/**
 * From this many centimetres on it "passes", below that it is "tight": room for hands, packaging and door handles, both sides
 * together. Furniture shops ask for 5 to 10 cm: see solver.md.
 */
export const COMFORT = 5;

/** What things cost, in centimetres of walking. */
const COST = {
  /** every stop on the way */
  stop: 6,
  /** walking neither along x nor along y */
  slant: 15,
  /** tipping the piece over, also before it starts: this, and the diagonal that has to go round */
  tip: 150,
  /** starting or ending close to the border of the start or the goal */
  end: 40,
  /** a stretch on which the real piece gets stuck, for a piece that is too big anyway: as few of them as possible */
  squeeze: 200,
  /** carrying it askew: added for every centimetre at 45 degrees */
  skew: 0.6,
  /** added for every centimetre that it is carried tipped over: at least when it lies long and low, at most when it stands upright */
  lying: 0.1,
  upright: 1,
};

/**
 * How much harder a centimetre gets by walls that are close. With enough room (both sides together) nobody has to be careful.
 * That is always a little more than at the tightest place, so the route keeps away from walls wherever it can.
 * A place that is tight, and not comfortable, costs more, and one where the real piece does not fit at all costs most.
 */
const strainFor = (grow: number) => {
  const enough = Math.max(20, grow + 15), known = new Map<Layer, { half: Half; squares: Map<number, Rect[]> }>();
  return (l: Layer, at: Place): number => {
    let own = known.get(l);
    if (!own) known.set(l, own = { half: grown(l.size, 0), squares: new Map() });
    // the walls that are close enough to be felt somewhere in this square of the floor
    const i = Math.floor(at.x / 64), j = Math.floor(at.y / 64), key = 1000 * i + j;
    let near = own.squares.get(key);
    if (!near) {
      const far = Math.hypot(...own.half) + enough;
      near = l.walls.filter(w => w[0] < 64 * i + 64 + far && w[2] > 64 * i - far && w[1] < 64 * j + 64 + far && w[3] > 64 * j - far);
      own.squares.set(key, near);
    }
    const room = roomLeft(near, own.half, at);
    return (room >= enough ? 0 : 4 * ((enough - room) / enough) ** 2) + (room < 0 ? 20 : room < COMFORT ? 2 * (COMFORT - room) : 0);
  };
};
const awkward = ({ pose, tall, size }: Layer, angle: number) =>
  (pose === 'flat' ? 0 : clamp(tall / Math.max(...size) - 0.8, COST.lying, COST.upright)) + COST.skew * Math.abs(Math.sin(2 * angle * RAD));
/** Tipping it over at such a change of the pose, or before a start in this pose. */
const tipping = ({ role, pose, tall, size }: Layer) =>
  (role === 'change' ? COST.tip + tall : pose === 'flat' ? 0 : COST.tip + Math.hypot(tall, size[pose === 'back' ? 1 : 0]));

/**
 * Exact answers for a piece that is `grow` centimetres longer and wider. In a list of stops the pose tells how the piece
 * leaves the stop.
 */
export function rulesFor(layers: readonly Layer[], grow: number) {
  const layer = (role: Layer['role'], pose: Pose, to?: Pose) => layers.find(l => l.role === role && l.pose === pose && l.to === to);
  const tip = (a: Pose, b: Pose) => layer('change', a, b) ?? layer('change', b, a);
  const free = (l: Layer | undefined, from: Place, to = from) => !!l && glides(l.walls, grown(l.size, grow), from, to);
  /** From p to q, held as in p all the way. */
  const moves = (p: Position, q: Position) => free(layer('floor', p.pose), p, before(p.pose, q));
  /** May the piece get from the pose `from` into the pose that it has at this place? */
  const tips = (from: Pose, at: Position) => free(tip(from, at.pose), tipPlace(from, at));
  const begins = (p: Position) => free(layer('start', p.pose), p) && free(layer('floor', p.pose), p);
  const arrives = (p: Position) => p.pose === 'flat' && free(layer('goal', 'flat'), p) && free(layer('floor', 'flat'), p);
  /** May the piece come from the stop p to the next one, or begin there? */
  const follows = (p: Position | undefined, q: Position) => (p ? moves(p, q) && (p.pose === q.pose || tips(p.pose, q)) : begins(q));
  /** May the piece be at stop i, coming from the stop before it? */
  const comes = (route: readonly Position[], i: number) => {
    const p = route[i - 1], q = route[i];
    return follows(p, q) && (i < route.length - 1 || arrives(q));
  };
  const all = (route: readonly Position[]) => route.length > 0 && route.every((_, i) => comes(route, i));
  return { layer, tip, moves, tips, begins, follows, comes, all };
}

/** The place of the rectangle that is needed for tipping. It lies as in the pose that is not "end". */
export const tipPlace = (from: Pose, at: Position): Position => (at.pose === 'end' ? before(from, at) : at);

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

/** The nearest angle to the given one that belongs to both tiles, as it is counted in q. Angles go on counting after half a turn. */
function sharedAngle(angle: number, p: Tile, q: Tile): number {
  const add = quarterBetween(p.layer, q.layer);
  angle += add;
  let best = Infinity;
  for (const turn of [-180, 0, 180]) {
    const low = Math.max(p.t0 + add, q.t0 + turn), high = Math.min(p.t1 + add, q.t1 + turn);
    if (low > high) continue;
    for (const half of [Math.floor((angle - low) / 180), Math.ceil((angle - high) / 180)]) {
      const near = clamp(angle, low + 180 * half, high + 180 * half);
      if (Math.abs(near - angle) < Math.abs(best - angle)) best = near;
    }
  }
  return best;
}

/** The best way to a sure place that is known so far. */
interface Node { at: Place; cost: number; from: Sure | null; settled: boolean }

/** The cheapest ways from the start through the sure places, up to the first goal if there is one. Pauses now and then. */
function* explore({ starts, grow }: Search): Generator<void, { nodes: Map<Sure, Node>; goal?: Sure }> {
  const nodes = new Map<Sure, Node>(), heap = new Heap<Sure>(), strain = strainFor(grow);
  const visit = (s: Sure, at: Place, cost: number, from: Sure | null) => {
    const old = nodes.get(s);
    if (old && old.cost <= cost) return;
    nodes.set(s, { at, cost, from, settled: false });
    heap.push(cost, s);
  };
  for (const { tile, sure } of starts) if (!tile.split) for (const s of sure) {
    visit(s, { x: (s.x0 + s.x1) / 2, y: (tile.y0 + tile.y1) / 2, angle: (tile.t0 + tile.t1) / 2 }, tipping(tile.layer), null);
  }
  let count = 0;
  for (let s = heap.pop(); s; s = heap.pop()) {
    if (++count % 2000 === 0) yield;
    const node = nodes.get(s)!, { tile } = s.gap, { at } = node;
    if (node.settled) continue;
    node.settled = true;
    if (tile.layer.role === 'goal') return { nodes, goal: s };
    for (const next of tile.near) if (!next.split) for (const gap of next.gaps) for (const q of gap.sure) {
      const low = Math.max(s.x0, q.x0), high = Math.min(s.x1, q.x1), inset = Math.min(10, (high - low) / 2), { layer } = next;
      if (low > high) continue;
      const x = clamp(at.x, low + inset, high - inset), y = clamp(at.y, Math.max(tile.y0, next.y0), Math.min(tile.y1, next.y1));
      const angle = sharedAngle(at.angle, tile, next), there = { x, y, angle }, turn = angle - at.angle - quarterBetween(tile.layer, layer);
      const far = Math.hypot(x - at.x, y - at.y, Math.hypot(...layer.size) / 2 * turn * RAD);
      const tip = layer.role === 'change' && tile.layer.role !== 'change' ? tipping(layer) : 0;
      const least = node.cost + 0.5 + tip + far, known = nodes.get(q);
      if (known && known.cost <= least) continue; // no need to look at the walls
      visit(q, there, least + far * (strain(layer, there) + awkward(layer, angle)), s);
    }
  }
  return { nodes };
}

/**
 * The way to a sure place. Each step stays inside one tile, so it is free for certain. It begins where the piece comes from a
 * tile of the start into a tile of the floor: there it is free in both.
 */
function wayTo(nodes: Map<Sure, Node>, last: Sure): Position[] {
  const way: Position[] = [];
  for (let k = last; k.gap.tile.layer.role !== 'start';) {
    const { at, from } = nodes.get(k)!;
    way.push({ ...at, pose: k.gap.tile.layer.pose });
    k = from!;
  }
  return way.reverse();
}

/** The cheapest way from a start to a goal through the sure places. */
export function* firstRoute(search: Search): Generator<void, Position[]> {
  const { nodes, goal } = yield* explore(search);
  return goal ? wayTo(nodes, goal) : [];
}

/**
 * A route for a smaller piece may lead through places that the real one could avoid. Then it would seem to get stuck too early.
 * This is the same route with another beginning: up to the last place that the real piece can reach, it goes there by a way of
 * its own. undefined: the route is good already. `real` is the search that found no way for the real piece.
 */
export function* gettingFurther(layers: readonly Layer[], route: readonly Position[], real: Search): Generator<void, Position[] | undefined> {
  const { nodes } = yield* explore(real), rows = new Map<string, Sure[]>(), rules = rulesFor(layers, 0);
  const key = (pose: Pose, y: number) => `${pose} ${Math.floor(y / 64)}`;
  for (const s of nodes.keys()) {
    const { layer, y0, y1 } = s.gap.tile;
    if (layer.role !== 'floor') continue;
    const name = key(layer.pose, (y0 + y1) / 2), row = rows.get(name);
    if (row) row.push(s); else rows.set(name, [s]);
  }
  const reached = ({ x, y, angle, pose }: Position) => rows.get(key(pose, y))?.find(({ x0, x1, gap: { tile } }) => {
    const turned = angle - 180 * Math.floor(angle / 180);
    return x >= x0 && x <= x1 && y >= tile.y0 && y <= tile.y1 && turned >= tile.t0 && turned <= tile.t1;
  });
  for (let i = route.length - 1; i > 0; i--) {
    const p = route[i - 1], q = before(p.pose, route[i]), n = Math.ceil(Math.max(1, Math.hypot(q.x - p.x, q.y - p.y) / 2, Math.abs(q.angle - p.angle)));
    for (let k = n; k >= 0; k--) {
      const at = between(p, q, k / n), place = reached(at);
      if (!place) continue;
      if (route.slice(0, i).every((stop, j) => rules.follows(route[j - 1], stop)) && rules.moves(p, at)) return undefined;
      // angles go on counting after half a turn: the rest of the route follows the new beginning
      const add = 180 * Math.round((nodes.get(place)!.at.angle - at.angle) / 180), go = (stop: Position) => ({ ...stop, angle: stop.angle + add });
      return [...wayTo(nodes, place), go(at), ...route.slice(i).map(go)];
    }
  }
  return undefined;
}

/** What it costs to come to stop i of a route from the one before it, and to begin or to end there. */
function costsFor(layers: readonly Layer[], grow: number): (route: readonly Position[], i: number) => number {
  const rules = rulesFor(layers, 0), strain = strainFor(grow), radius = Math.hypot(...layers[0].size) / 2;
  const walk = (p: Position, q: Position): number => {
    const dx = q.x - p.x, dy = q.y - p.y, turn = before(p.pose, q).angle - p.angle, far = Math.hypot(dx, dy, radius * turn * RAD), n = Math.ceil(far / 20);
    const floor = rules.layer('floor', p.pose)!;
    let sum = 0;
    for (let k = 0.5; k < n; k++) {
      const angle = p.angle + turn * k / n;
      sum += strain(floor, { x: p.x + dx * k / n, y: p.y + dy * k / n, angle }) + awkward(floor, angle);
    }
    return COST.stop + (Math.abs(dx) > 0.01 && Math.abs(dy) > 0.01 ? COST.slant : 0) + far * (1 + sum / Math.max(1, n))
      + (grow < 0 && !rules.moves(p, q) ? COST.squeeze : 0);
  };
  return (route, i) => {
    const p = route[i - 1], q = route[i], start = rules.layer('start', q.pose)!, tip = p && p.pose !== q.pose && rules.tip(p.pose, q.pose)!;
    return (p ? walk(p, q) : COST.end * strain(start, q) + tipping(start))
      + (tip ? tipping(tip) * (1 + strain(tip, tipPlace(p.pose, q))) : 0)
      + (i === route.length - 1 ? COST.end * strain(rules.layer('goal', 'flat')!, q) : 0);
  };
}

/** How much work a route is, to compare it with others: in centimetres of walking. */
export function workOf(layers: readonly Layer[], route: readonly Position[], grow: number): number {
  const cost = costsFor(layers, grow);
  return route.reduce((sum, _, i) => sum + cost(route, i), 0);
}

/** Fewer stops, straight lines, and room on both sides where there is room. Pauses now and then. */
export function* smooth(layers: readonly Layer[], first: readonly Position[], grow: number): Generator<void, Position[]> {
  const rules = rulesFor(layers, grow), radius = Math.hypot(...layers[0].size) / 2, costs = costsFor(layers, grow);
  const route = first.filter((p, i) => {
    const q = first[i - 1];
    return !q || p.pose !== q.pose || p.x !== q.x || p.y !== q.y || p.angle !== q.angle;
  });
  const cost = (i: number) => costs(route, i), known = route.map((_, i) => cost(i));

  /** Puts other stops in the place of some, if that is less work and allowed. */
  const replace = (i: number, count: number, stops: Position[]): boolean => {
    const oldEnd = Math.min(i + count, route.length - 1), now: number[] = [];
    let left = -0.01;
    for (let k = i; k <= oldEnd; k++) left += known[k];
    const old = route.splice(i, count, ...stops), end = Math.min(i + stops.length, route.length - 1);
    for (let k = i; k <= end && left > 0; k++) { now.push(cost(k)); left -= now[k - i]; }
    for (let k = i; k <= end && left > 0; k++) if (!rules.comes(route, k)) left = -1;
    if (left > 0) known.splice(i, oldEnd - i + 1, ...now);
    else route.splice(i, stops.length, ...old);
    return left > 0;
  };
  /** Moves one stop, or some in a row. */
  const attempt = (i: number, ...changes: Partial<Position>[]): boolean =>
    replace(i, changes.length, changes.map((change, k) => ({ ...route[i + k], ...change })));
  /** Leaves out stops: many at once first, single ones at the end. */
  const shorten = () => {
    for (let skip = route.length >> 1; skip >= 1; skip >>= 1) for (let i = 1; i + skip < route.length;) {
      if (replace(i, skip, [])) continue;
      if (skip === 1 && onLine(route[i - 1], route[i], route[i + 1])) {
        const [left] = route.splice(i, 1);
        if (rules.comes(route, i)) { known.splice(i, 2, cost(i)); continue; }
        route.splice(i, 0, left);
      }
      i++;
    }
  };
  /** A whole stretch may be carried like the one before or after it: then the piece is tipped over less often. */
  const hold = () => {
    for (let i = 0, end = 0; i < route.length; i = end) {
      while (route[end]?.pose === route[i].pose) end++;
      for (const other of [route[i - 1], route[end]]) {
        if (other && other.pose !== route[i].pose) attempt(i, ...route.slice(i, end).map(stop => before(other.pose, stop)));
      }
    }
  };
  /** Pushes the stops around, in smaller and smaller steps. */
  function* relax(): Generator<void, void> {
    for (let step = 32; step >= 0.5; step /= 2) for (let again = 0, better = true; better && again < 4; again++) {
      better = false;
      yield;
      for (let i = 0; i < route.length; i++) {
        const right = Math.round(route[i].angle / 90) * 90, turn = 1 / radius / RAD;
        const change = (...changes: Partial<Position>[]) => { if (attempt(i, ...changes)) better = true; };
        for (const other of [route[i - 1], route[i + 1]]) {
          if (!other) continue;
          if (other.pose !== route[i].pose) change(before(other.pose, route[i])); // to tip it over one stop later or earlier
          change({ x: other.x }); change({ y: other.y }); change({ angle: before(route[i].pose, other).angle });
        }
        change({ angle: right });
        for (const way of [step, -step]) {
          change({ x: route[i].x + way });
          change({ y: route[i].y + way });
          change({ angle: route[i].angle + way * turn });
          for (const other of [way, -way]) change({ x: route[i].x + way, y: route[i].y + other }); // out of a corner
        }
        // a stretch along a wall gets straight, or into the middle of a door, only if both of its ends change together
        const p = route[i], q = route[i + 1];
        if (!q) continue;
        const level = Math.abs(q.x - p.x) > Math.abs(q.y - p.y), add = quarter(p.pose, q.pose);
        const line = (share: number, by = 0) => (level ? { y: p.y + (q.y - p.y) * share + by } : { x: p.x + (q.x - p.x) * share + by });
        for (const by of [0, step, -step]) change(line(0.5, by), line(0.5, by));
        if (step < 8) continue;
        for (const angle of [right, Math.round(q.angle / 90) * 90 - add]) for (const share of [0, 0.5, 1]) {
          change({ ...line(share), angle }, { ...line(share), angle: angle + add });
        }
      }
    }
  }
  /**
   * Long stretches on which the piece turns get stops in between, so that the turn can go where there is room for it. And when it
   * begins at a tight place, it gets one more stop there: then the beginning can go where there is room, beside the way.
   */
  const loosen = () => {
    for (let i = route.length - 1; i > 0; i--) {
      const p = route[i - 1], q = before(p.pose, route[i]);
      if (Math.hypot(q.x - p.x, q.y - p.y) < 60 || Math.abs(q.angle - p.angle) < 2) continue;
      route.splice(i, 0, between(p, q, 1 / 3), between(p, q, 2 / 3));
      known.splice(i, 1, cost(i), cost(i + 1), cost(i + 2));
    }
    const { walls, size } = rules.layer('start', route[0].pose)!;
    if (roomLeft(walls, grown(size, 0), route[0]) >= COMFORT) return;
    route.unshift({ ...route[0] });
    known.splice(0, 1, cost(0), cost(1));
  };
  shorten(); hold(); yield* relax(); loosen(); yield* relax(); shorten(); hold(); yield* relax(); shorten();
  return route;
}

/** A place on the way from p to q, held as in p. */
export const between = (p: Position, q: Position, t: number): Position =>
  ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, angle: p.angle + (q.angle - p.angle) * t, pose: p.pose });

/** Does the stop s lie on the straight way from p to the next stop, as good as? */
function onLine(p: Position, s: Position, next: Position): boolean {
  const q = before(p.pose, next), dx = q.x - p.x, dy = q.y - p.y;
  const on = between(p, q, clamp(((s.x - p.x) * dx + (s.y - p.y) * dy) / (dx * dx + dy * dy || 1), 0, 1));
  return s.pose === p.pose && Math.hypot(s.x - on.x, s.y - on.y) < 1 && Math.abs(s.angle - on.angle) < 1;
}

/** The route as a film: where the pose changes, the same place comes twice, before and after. */
export const film = (route: readonly Position[]): Position[] =>
  route.flatMap((stop, i) => i > 0 && route[i - 1].pose !== stop.pose ? [before(route[i - 1].pose, stop), stop] : [stop]);
