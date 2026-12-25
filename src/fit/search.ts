// Is there a way for the piece if everything about it were `grow` centimetres longer and wider?
//
// A position is a point with three numbers: x, y and the angle. Every pose is a layer of such points, and so is every
// change of the pose. This space is cut into tiles: a strip of y and a range of angles. Along x nothing has to be cut,
// because the free stretches of x can be calculated. For each x a tile knows two things:
//   sure   the piece is free here for every y and every angle of the tile (asked with a piece that is a little too big)
//   open   it is not certain that the piece is blocked for all of them    (asked with a piece that is a little too small)
// Sure stretches that touch each other form a region. When one region holds a start and a goal, there is a way, and the
// movement between the positions is covered too. If not, the search takes the chains from start to goal that need the
// fewest places which are open but not sure, cuts the tiles of these chains into four and looks again.
// When no chain is left, there is no way.
import type { Pose, Rect } from './types.ts';
import type { Half, Turned } from './walls.ts';
import { HAIR, RAD, freeStretches, openStretches, turned } from './walls.ts';

/** One rectangle that has to fit somewhere: a footprint, or the room for a change of the pose. */
export interface Layer {
  role: 'floor' | 'change' | 'start' | 'goal';
  /** How the piece is held. For a change: before it, and `to` after it. */
  pose: Pose; to?: Pose;
  size: readonly [length: number, width: number];
  /** How high the ceiling has to be. */
  tall: number;
  walls: Rect[];
  /** The same walls and once more cut the other way. */
  walls2: Rect[];
  bounds: Rect;
  /** Layers that can be entered from here without moving. */
  next: Layer[];
  /** The one of them in which the same place has an angle that is 90 degrees larger. */
  quarter?: Layer;
}

/** How much the angle grows from one layer to the other. */
export const quarterBetween = (from: Layer, to: Layer): number => (from.quarter === to ? 90 : to.quarter === from ? -90 : 0);

/** One strip of y and one range of angles in one layer. */
export interface Tile {
  layer: Layer; row: Row;
  y0: number; y1: number; t0: number; t1: number;
  /** As fine as it gets: what is not sure counts as blocked. */
  final: boolean;
  gaps: Gap[];
  near: Tile[];
  /** Replaced by four finer ones. */
  split: boolean;
}
/** A stretch of x that is open. */
export interface Gap {
  tile: Tile; x0: number; x1: number;
  sure: Sure[];
  /** Open gaps next to it that share no sure place with it. */
  doubtful: Gap[];
  /** Whether its regions know that something can still be found out here. */
  listed: boolean;
  there: number; back: number;
}
/** A part of a gap that is sure. */
export interface Sure {
  gap: Gap; x0: number; x1: number;
  /** Towards the one that stands for the whole region; only that one keeps the rest up to date. */
  up: Sure;
  start: boolean; goal: boolean; gaps: Gap[];
  there: number; back: number;
}
/** The walls that matter for a strip of y. */
interface Row { y: number; walls: Rect[]; walls2: Rect[] }

/** The first tiles: strips of 64 cm, and eight ranges of angles in half a turn. */
const ROW = 64, SLABS = 8, WIDE = 180 / SLABS;
/** A tile is cut in half up to twelve times each way, down to 0.016 cm and 0.0055 degrees. */
const FINE_Y = ROW / 2 ** 12, FINE_T = WIDE / 2 ** 12;
/** A piece that is made smaller never gets thinner than this. */
const THIN = 0.02;

export const grown = ([length, width]: Layer['size'], grow: number): Half =>
  [Math.max(THIN, length + grow) / 2, Math.max(THIN, width + grow) / 2];

function root(s: Sure): Sure {
  while (s.up !== s) { s.up = s.up.up; s = s.up; }
  return s;
}
const weight = (g: Gap): 0 | 1 => g.tile.final ? 0 : 1;
/** The region of a gap with a single sure part. */
const region = (g: Gap): Sure | null => g.sure.length === 1 ? root(g.sure[0]) : null;

export class Search {
  /** How many tiles were looked at. */
  painted = 0;
  starts: Gap[] = [];
  private goals: Gap[] = [];
  private found = false;
  private reached: Gap[] = [];
  private touched: { there: number; back: number }[] = [];
  readonly layers: Layer[];
  readonly grow: number;

  constructor(layers: Layer[], grow: number) { this.layers = layers; this.grow = grow; }

  /** True: there is a way for certain. False: there is none, or it has less than about 0.05 cm of room. Pauses now and then. */
  * run(): Generator<void, boolean> {
    yield* this.begin();
    for (let pause = 0; !this.found;) {
      const fewest = this.spread('there', this.starts, Infinity);
      if (fewest === Infinity) return false;
      this.spread('back', this.goals, fewest);
      const onTheWay = this.reached;
      this.reached = [];
      for (const g of onTheWay) {
        if (weight(g) && !g.tile.split) this.cut(g);
        if (this.painted > pause) { pause = this.painted + 2000; yield; }
      }
    }
    return true;
  }

  /** The first tiles of all layers, and the exact ones at right angles. */
  private * begin(): Generator<void, void> {
    const stacks = new Map<Layer, Tile[][]>();
    for (const layer of this.layers) {
      const half = grown(layer.size, this.grow), rows: Row[] = [];
      const far = 1.5 * Math.hypot(...half); // more than the piece reaches at any angle, even when it is made bigger
      for (let y = Math.floor(layer.bounds[1] / ROW) * ROW; y < layer.bounds[3]; y += ROW) {
        const close = (w: Rect) => w[1] < y + ROW + far && w[3] > y - far;
        rows.push({ y, walls: layer.walls.filter(close), walls2: layer.walls2.filter(close) });
      }
      const own: Tile[][] = [];
      for (let i = 0; i < SLABS; i++) {
        const t0 = i * WIDE, t1 = t0 + WIDE, boxes = boxesFor(half, t0, t1);
        own.push(this.stack(rows.map(row => this.paint(layer, row, row.y, row.y + ROW, t0, t1, false, boxes))));
        yield;
      }
      for (const angle of [0, 90]) { own.push(this.exact(layer, rows, half, angle)); yield; }
      for (let i = 0; i < SLABS; i++) this.join(own[i], own[(i + 1) % SLABS]);
      const [flat, upright] = own.slice(SLABS);
      this.join(flat, own[0]); this.join(flat, own[SLABS - 1]);
      this.join(upright, own[SLABS / 2]); this.join(upright, own[SLABS / 2 - 1]);
      for (const other of layer.next) {
        // a quarter turn is half of the eight ranges, and one right angle becomes the other
        const crosswise = quarterBetween(layer, other) !== 0;
        stacks.get(other)?.forEach((stack, i) => this.join(own[!crosswise ? i : i < SLABS ? (i + SLABS / 2) % SLABS : 2 * SLABS + 1 - i], stack));
      }
      stacks.set(layer, own);
    }
  }

  /** At a right angle nothing changes between two heights at which the piece begins or stops to touch a wall. */
  private exact(layer: Layer, rows: Row[], half: Half, angle: number): Tile[] {
    const boxes = boxesFor(half, angle, angle), reach = boxes[0].ey;
    const tiles: (Tile | null)[] = [];
    for (const row of rows) {
      const lines = [row.y, row.y + ROW];
      for (const w of row.walls) for (const y of [w[1] - reach, w[3] + reach]) if (y > row.y && y < row.y + ROW) lines.push(y);
      lines.sort((a, b) => a - b);
      for (let k = 0; k < lines.length - 1; k++) {
        if (lines[k] === lines[k + 1]) continue;
        tiles.push(this.paint(layer, row, lines[k], lines[k], angle, angle, true, boxes));
        tiles.push(this.paint(layer, row, lines[k], lines[k + 1], angle, angle, true, boxes));
      }
    }
    return this.stack(tiles);
  }

  /** Links tiles that lie one below the other. */
  private stack(tiles: (Tile | null)[]): Tile[] {
    tiles.forEach((tile, k) => { const last = tiles[k - 1]; if (tile && last) this.link(last, tile); });
    return tiles.filter((tile): tile is Tile => tile !== null);
  }

  /** One tile, or null if the piece is blocked everywhere in it. */
  private paint(
    layer: Layer, row: Row, y0: number, y1: number, t0: number, t1: number, final: boolean, [big, one, other]: Boxes,
  ): Tile | null {
    this.painted++;
    const [left, , right] = layer.bounds;
    const sure = freeStretches(row.walls, big, y0, y1, left, right);
    const open = final ? sure : openStretches(row.walls2, one, other, y0, y1, left, right);
    if (!open.length) return null;
    const tile: Tile = { layer, row, y0, y1, t0, t1, final, gaps: [], near: [], split: false };
    for (let m = 0, k = 0; m < open.length; m += 2) {
      const gap: Gap = { tile, x0: open[m], x1: open[m + 1], sure: [], doubtful: [], listed: false, there: Infinity, back: Infinity };
      for (; k < sure.length && sure[k] <= gap.x1; k += 2) {
        const s: Sure = {
          gap, x0: sure[k], x1: sure[k + 1], up: null!, start: layer.role === 'start', goal: layer.role === 'goal',
          gaps: [], there: Infinity, back: Infinity,
        };
        s.up = s;
        gap.sure.push(s);
      }
      if (gap.sure.length > 1) this.list(gap);
      if (layer.role === 'start') this.starts.push(gap);
      if (layer.role === 'goal') this.goals.push(gap);
      tile.gaps.push(gap);
    }
    return tile;
  }

  private list(g: Gap): void {
    if (g.listed) return;
    g.listed = true;
    for (const s of g.sure) root(s).gaps.push(g);
  }

  private link(a: Tile, b: Tile): void {
    a.near.push(b); b.near.push(a);
    for (const g of a.gaps) for (const h of b.gaps) {
      if (g.x0 > h.x1 || h.x0 > g.x1) continue;
      let sure = false;
      for (const p of g.sure) for (const q of h.sure) if (p.x0 <= q.x1 && q.x0 <= p.x1) { this.unite(p, q); sure = true; }
      if (sure) continue;
      g.doubtful.push(h); this.list(g);
      h.doubtful.push(g); this.list(h);
    }
  }

  private unite(p: Sure, q: Sure): void {
    let a = root(p), b = root(q);
    if (a === b) return;
    if (a.gaps.length < b.gaps.length) [a, b] = [b, a];
    b.up = a;
    a.start ||= b.start; a.goal ||= b.goal;
    for (const g of b.gaps) a.gaps.push(g);
    b.gaps = [];
    if (a.start && a.goal) this.found = true;
  }

  /** Links two stacks of tiles that lie side by side. Both are sorted by y. */
  private join(p: Tile[], q: Tile[]): void {
    let k = 0;
    for (const a of p) {
      while (k < q.length && q[k].y1 < a.y0) k++;
      for (let m = k; m < q.length && q[m].y0 <= a.y1; m++) if (touch(a, q[m])) this.link(a, q[m]);
    }
  }

  /** Replaces the tile of a doubtful gap by finer ones, cut along the angle, along y or both ways: whatever makes it doubtful. */
  private cut(gap: Gap): void {
    const { tile, x0, x1 } = gap, { layer, row, y0, y1, t0, t1 } = tile;
    const half = grown(layer.size, this.grow), y = (y0 + y1) / 2, t = (t0 + t1) / 2;
    const unsure = (top: number, bottom: number, [big, one, other]: Boxes) =>
      total(openStretches(row.walls2, one, other, top, bottom, x0, x1)) - total(freeStretches(row.walls, big, top, bottom, x0, x1));
    const byAngle = unsure(y, y, boxesFor(half, t0, t1)), byY = unsure(y0, y1, boxesFor(half, t, t));
    this.painted += 2;
    const cutAngle = t1 - t0 > FINE_T && 2 * byAngle >= byY, cutY = y1 - y0 > FINE_Y && 2 * byY >= byAngle;
    const final = !cutAngle && !cutY;
    tile.split = true;
    const before = tile.gaps.flatMap(g => g.sure), kids: Tile[] = [];
    for (const [from, to] of cutAngle ? [[t0, t], [t, t1]] : [[t0, t1]]) {
      const boxes = boxesFor(half, from, to);
      for (const [top, bottom] of cutY ? [[y0, y], [y, y1]] : [[y0, y1]]) {
        const kid = this.paint(layer, row, top, bottom, from, to, final, boxes);
        if (!kid) continue;
        // what was sure stays sure
        const after = kid.gaps.flatMap(g => g.sure);
        for (const p of before) for (const q of after) if (p.x0 <= q.x1 && q.x0 <= p.x1) this.unite(p, q);
        for (const other of kids) if (touch(kid, other)) this.link(kid, other);
        kids.push(kid);
      }
    }
    for (const other of tile.near) if (!other.split) for (const kid of kids) if (touch(kid, other)) this.link(kid, other);
  }

  /**
   * Walks from the seeds through all open places and counts how many gaps on the way are not sure.
   * 'there' starts at the start and stops when it reaches a goal; 'back' comes from the goals and follows only the best chains.
   */
  private spread(key: 'there' | 'back', seeds: Gap[], limit: number): number {
    if (key === 'there') for (const p of this.touched.splice(0)) p.there = p.back = Infinity;
    this.reached = [];
    const target = key === 'there' ? 'goal' : 'start';
    let now: Gap[] = [], next: Gap[] = [], best = Infinity;
    const intoGap = (g: Gap, before: number) => {
      if (g.tile.split || before + weight(g) >= g[key] || (key === 'back' && g.there + before > limit)) return;
      g[key] = before + weight(g);
      this.touched.push(g); this.reached.push(g);
      (weight(g) ? next : now).push(g);
    };
    const intoRegion = (r: Sure, cost: number) => {
      if (cost >= r[key] || (key === 'back' && r.there + cost > limit)) return;
      r[key] = cost;
      this.touched.push(r);
      if (r[target]) best = cost;
      let n = 0;
      for (const g of r.gaps) {
        if (g.tile.split || (g.sure.length === 1 && g.doubtful.length === 0)) { g.listed = false; continue; }
        r.gaps[n++] = g;
        intoGap(g, cost);
      }
      r.gaps.length = n;
    };
    for (const g of seeds) if (!g.tile.split) {
      for (const s of g.sure) intoRegion(root(s), 0);
      intoGap(g, 0);
    }
    for (let cost = 0; now.length || next.length; cost++) {
      for (let k = 0; k < now.length; k++) {
        const g = now[k], own = region(g);
        if (g.tile.layer.role === target) best = cost;
        for (const s of g.sure) intoRegion(root(s), cost);
        // neighbours of the same region have nothing more to tell each other
        let n = 0;
        for (const h of g.doubtful) {
          if (h.tile.split || (own && region(h) === own)) continue;
          g.doubtful[n++] = h;
          intoGap(h, cost);
        }
        g.doubtful.length = n;
      }
      if (best < Infinity) return best;
      now = next; next = [];
    }
    return best;
  }
}

/** The length of all stretches together. */
const total = (stretches: number[]): number => stretches.reduce((sum, x, k) => k % 2 ? sum + x : sum - x, 0);

type Boxes = [big: Turned, one: Turned, other: Turned];
/**
 * The piece for a range of angles. `big` contains it at every angle between t0 and t1. The other two are a little too small,
 * one at each end of the range: a wall rectangle that touches both of them also touches the piece at every angle in between.
 * (Take the nearest corner of the wall. Seen along a side of the turned piece its distance is a mix of the distances seen
 * along the sides at both ends, and the shares add up to at most 1 / cos of half the range.)
 */
function boxesFor([a, b]: Half, t0: number, t1: number): Boxes {
  if (t0 === t1) { const same = turned([a - HAIR, b - HAIR], t0); return [same, same, same]; }
  const sin = Math.sin((t1 - t0) / 2 * RAD), cos = Math.cos((t1 - t0) / 2 * RAD);
  return [turned([a + b * sin, b + a * sin], (t0 + t1) / 2), turned([a * cos, b * cos], t0), turned([a * cos, b * cos], t1)];
}

/** Do two tiles share a side? The angle starts again after half a turn. */
function touch(p: Tile, q: Tile): boolean {
  const y = Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0);
  if (y < 0) return false;
  const add = quarterBetween(p.layer, q.layer), low = p.t0 + add, high = p.t1 + add;
  let t = Math.min(high, q.t1) - Math.max(low, q.t0);
  if (t < 0) t = Math.min(high, q.t1 + 180) - Math.max(low, q.t0 + 180);
  if (t < 0) t = Math.min(high + 180, q.t1) - Math.max(low + 180, q.t0);
  return t >= 0 && (y > 0 || t > 0 || (p.t0 === p.t1 && q.t0 === q.t1));
}
