// How a walker gets from one place to another by himself: around the walls and around everything that stands on the floor. No three.js
// in here, so that a thousand ways can be tested without a browser.
import { distanceTo, doorColliders, stops, touches, type Collider } from '../geometry/collision.ts';
import { roomAt } from '../plan/derive.ts';
import type { Home, Vec2 } from '../plan/home.ts';

/** A grid for the search: the size of its squares in metres, and how wide the walker is on it. With some air beside him he walks a
 *  finer way; through a narrow gap he goes sideways, as people do. */
interface Search { cell: number; radius: (body: number) => number }
const AIRY: Search = { cell: 0.1, radius: body => body + 0.08 }, NARROW: Search = { cell: 0.025, radius: body => body }, SIDEWAYS: Search = { cell: 0.025, radius: body => body * 0.65 };
/** Nobody walks much further only to keep away from things. */
const DETOUR = 1.1;
/** Whoever points at something that is not free is brought to a place at most so many metres away. */
const BESIDE = 1;

const lengthOf = (way: readonly Vec2[]): number => way.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - way[i][0], z - way[i][1]), 0);

/** Closed doors open for somebody who comes, so a way goes through them. An open leaf stands in the way like a wall. */
export const openDoors = (home: Home): Collider[] => home.doors.flatMap(d => doorColliders(d, 1)).map(c => ({ ...c, loose: false }));

export class Ground {
  private home: Home;
  private radius: number;
  private solid: Collider[];
  private grids = new Map<Search, Grid>();

  /** `solid`: everything that stops the walker, `radius`: half his width. */
  constructor(home: Home, solid: readonly Collider[], radius: number) { this.home = home; this.radius = radius; this.solid = solid.filter(stops); }

  /** The corners of a short way, with both ends; null when there is none. */
  way(from: Vec2, to: Vec2): Vec2[] | null {
    const airy = this.find(from, to, AIRY);
    if (airy?.length === 2) return airy;
    const narrow = this.find(from, to, NARROW) ?? this.find(from, to, SIDEWAYS);
    return airy && (!narrow || lengthOf(airy) <= lengthOf(narrow) * DETOUR) ? airy : narrow;
  }

  /** The way to a point, or to the place beside it when nobody can stand there. */
  lead(from: Vec2, to: Vec2): Vec2[] | null {
    const way = this.way(from, to), beside = way ? null : this.nearest(from, to);
    return beside ? this.way(from, beside) : way;
  }

  private find(from: Vec2, to: Vec2, how: Search): Vec2[] | null {
    const radius = how.radius(this.radius);
    if (this.isClear(from, to, radius)) return [from, to];
    const path = this.gridOf(how).path(from, to);
    return path && this.pull([from, ...path, to], radius);
  }

  private gridOf(how: Search): Grid {
    const grid = this.grids.get(how) ?? new Grid(this.home, this.solid, how.radius(this.radius), how.cell);
    this.grids.set(how, grid);
    return grid;
  }

  /** The place in the same room that is nearest to a point and can be reached; null when there is none close by. */
  nearest(from: Vec2, to: Vec2): Vec2 | null {
    const room = roomAt(this.home, ...to);
    for (const how of room ? [NARROW, SIDEWAYS] : []) {
      const near = this.gridOf(how).reachable(from, to, BESIDE).find(p => roomAt(this.home, ...p) === room);
      if (near) return near;
    }
    return null;
  }

  private isClear(a: Vec2, b: Vec2, radius: number): boolean { return !this.solid.some(c => touches(a, b, radius, c)); }

  /** Pulls a way along a grid tight like a string: from every corner straight on to the last one in sight. */
  private pull(path: Vec2[], radius: number): Vec2[] {
    const tight = [path[0]];
    for (let i = 0; i < path.length - 1;) {
      let next = path.length - 1;
      while (next > i + 1 && !this.isClear(path[i], path[next], radius)) next--;
      tight.push(path[next]); i = next;
    }
    return tight;
  }
}

/** The floor as small squares, each of them free or not. */
class Grid {
  private wide: number;
  private deep: number;
  private x0: number;
  private z0: number;
  private closed: Uint8Array;
  private solid: readonly Collider[];
  private radius: number;
  private cell: number;

  constructor(home: Home, solid: readonly Collider[], radius: number, cell: number) {
    this.solid = solid; this.radius = radius; this.cell = cell;
    const all = [home.bounds, ...home.landings.map(l => l.rect)];
    this.x0 = Math.min(...all.map(r => r[0])); this.z0 = Math.min(...all.map(r => r[1]));
    this.wide = Math.ceil((Math.max(...all.map(r => r[2])) - this.x0) / cell); this.deep = Math.ceil((Math.max(...all.map(r => r[3])) - this.z0) / cell);
    this.closed = new Uint8Array(this.wide * this.deep);
    // a straight step between two free squares may still cut the round corner of something by this much
    const far = radius + (cell * cell) / (4 * radius);
    for (const c of solid) {
      const reach = Math.hypot(c.hx, c.hz) + far, [i0, j0] = this.at([c.cx - reach, c.cz - reach]), [i1, j1] = this.at([c.cx + reach, c.cz + reach]);
      for (let j = Math.max(0, j0); j <= Math.min(this.deep - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(this.wide - 1, i1); i++) {
        const [x, z] = this.middle(j * this.wide + i);
        if (distanceTo(x, z, c) < far) this.closed[j * this.wide + i] = 1;
      }
    }
  }

  private at([x, z]: Vec2): [number, number] { return [Math.floor((x - this.x0) / this.cell), Math.floor((z - this.z0) / this.cell)]; }
  private middle(index: number): Vec2 { const i = index % this.wide; return [this.x0 + (i + 0.5) * this.cell, this.z0 + ((index - i) / this.wide + 0.5) * this.cell]; }

  /** The free squares around a point that can be reached from it in a straight line. */
  private around(p: Vec2): number[] {
    const [i, j] = this.at(p), found: number[] = [];
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const index = (j + dj) * this.wide + i + di;
      if (i + di < 0 || j + dj < 0 || i + di >= this.wide || j + dj >= this.deep || this.closed[index]) continue;
      const to = this.middle(index);
      if (!this.solid.some(c => touches(p, to, this.radius, c))) found.push(index);
    }
    return found;
  }

  /** The middles of all squares within `far` metres of `to` that can be reached from `from`, the nearest one first. */
  reachable(from: Vec2, to: Vec2, far: number): Vec2[] {
    const { wide, closed } = this, seen = new Uint8Array(closed.length), list = this.around(from), found: { at: Vec2; far: number }[] = [];
    for (const index of list) seen[index] = 1;
    for (let k = 0; k < list.length; k++) {
      const index = list[k], i = index % wide, at = this.middle(index), away = Math.hypot(at[0] - to[0], at[1] - to[1]);
      if (away <= far) found.push({ at, far: away });
      for (const [di, dj] of SIDES) {
        const next = index + dj * wide + di;
        if (i + di >= 0 && i + di < wide && next >= 0 && next < closed.length && !closed[next] && !seen[next]) { seen[next] = 1; list.push(next); }
      }
    }
    return found.sort((a, b) => a.far - b.far).map(f => f.at);
  }

  /** The shortest way over free squares, without the two ends. The squares that lie nearest to the goal are looked at first. */
  path(from: Vec2, to: Vec2): Vec2[] | null {
    const { wide, cell, closed } = this, ends = new Set(this.around(to)), length = new Float32Array(closed.length).fill(Infinity), before = new Int32Array(closed.length).fill(-1), open = new Pile();
    const left = (index: number): number => { const [x, z] = this.middle(index); return Math.hypot(x - to[0], z - to[1]); };
    if (!ends.size) return null;
    for (const index of this.around(from)) { const [x, z] = this.middle(index); length[index] = Math.hypot(x - from[0], z - from[1]); open.push(length[index] + left(index), index); }
    for (let index = open.pop(); index !== undefined; index = open.pop()) {
      if (ends.has(index)) { const path: Vec2[] = []; for (let i = index; i >= 0; i = before[i]) path.unshift(this.middle(i)); return path; }
      const here = length[index], i = index % wide, j = (index - i) / wide;
      for (const [di, dj] of STEPS) {
        const next = index + dj * wide + di;
        if (i + di < 0 || i + di >= wide || j + dj < 0 || j + dj >= this.deep || closed[next] || (di && dj && (closed[index + di] || closed[index + dj * wide]))) continue;
        const there = here + cell * (di && dj ? Math.SQRT2 : 1);
        if (there >= length[next] - 1e-5) continue;
        length[next] = there; before[next] = index; open.push(there + left(next), next);
      }
    }
    return null;
  }
}

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const, STEPS = [...SIDES, [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** Gives back what was put in with the smallest number first. */
class Pile {
  private items: { key: number; index: number }[] = [];

  push(key: number, index: number): void {
    const { items } = this;
    let i = items.length;
    for (; i > 0; ) { const up = (i - 1) >> 1; if (items[up].key <= key) break; items[i] = items[up]; i = up; }
    items[i] = { key, index };
  }

  pop(): number | undefined {
    const { items } = this, first = items[0], last = items.pop();
    if (!first || !last || !items.length) return first?.index;
    let i = 0;
    for (let next = 1; next < items.length; next = 2 * i + 1) {
      if (next + 1 < items.length && items[next + 1].key < items[next].key) next++;
      if (items[next].key >= last.key) break;
      items[i] = items[next]; i = next;
    }
    items[i] = last;
    return first.index;
  }
}

/** Metres per second in a second, up to full speed and down again. */
const PULL = 8;

/** Somebody who goes along a way by himself. */
export class Glide {
  at: Vec2;
  /** Metres of the way behind him. */
  gone = 0;
  readonly way: readonly Vec2[];
  readonly length: number;
  private speed: number;
  private pace = 0;
  private ends: number[] = [0];

  /** `speed`: metres per second. */
  constructor(way: readonly Vec2[], speed: number) {
    this.way = way; this.speed = speed; this.at = way[0];
    way.slice(1).forEach(([x, z], i) => this.ends.push(this.ends[i] + Math.hypot(x - way[i][0], z - way[i][1])));
    this.length = this.ends[this.ends.length - 1];
  }

  /** Goes on for `dt` seconds, but not further than `open` metres from the start. False: he has arrived. */
  step(dt: number, open: number): boolean {
    const end = Math.min(open, this.length), left = Math.max(0, end - this.gone);
    // as fast as he can still stop in time
    this.pace = Math.min(this.speed, this.pace + PULL * dt, Math.sqrt(2 * PULL * left));
    this.gone = Math.min(Math.max(end, this.gone), this.gone + Math.max(this.pace * dt, left < 0.004 ? left : 0));
    this.at = this.placeAt(this.gone);
    return this.gone < this.length;
  }

  /** The place after so many metres. */
  placeAt(gone: number): Vec2 {
    if (gone >= this.length) return this.way[this.way.length - 1];
    const i = this.ends.findIndex((end, k) => k > 0 && gone < end), [ax, az] = this.way[i - 1], [bx, bz] = this.way[i], share = (gone - this.ends[i - 1]) / (this.ends[i] - this.ends[i - 1]);
    return [ax + (bx - ax) * share, az + (bz - az) * share];
  }
}
