// The drawing as a coarse grid.
//
// All walls run along x or y and all coordinates are whole numbers, so the plan can be cut along every
// coordinate that occurs in it. Inside one cell of that grid nothing changes: it is a room, a wall or nothing.
// Everything else (wall bodies, neighbours, overlaps, gaps) is read from this grid without any rounding.
import type { Plan, Point, Rect, RoomUse } from './types.ts';
import { LIMITS, hasWalls, isOutdoor } from './types.ts';
import { cleanOutline, edgesOf, insideOutline, isClockwise, outlineBounds, runsAlongX, tileOutline, type Edge } from './outline.ts';
import { facing } from './sides.ts';

/** Cell values. 0, 1, 2 … are positions in plan.rooms. */
export const NOTHING = -1;
export const WALL = -2;

export interface Overlap { a: number; b: number; area: Rect }

export interface Layout {
  xs: number[];
  ys: number[];
  /** Number of cells along x and y. */
  nx: number;
  ny: number;
  cells: Int16Array;
  /** 1 for walls that only a courtyard makes: they are lower than the walls of the house. */
  low: Uint8Array;
  overlaps: Overlap[];
  outlines: Point[][];
}

/** Where a door or window sits in its wall. */
export interface Seat {
  /** x: the wall runs along x (faces at y = faceA and faceB). y: it runs along y. */
  axis: 'x' | 'y';
  /** The two faces of the wall, faceA < faceB. */
  faceA: number;
  faceB: number;
  /** The opening along the wall, s0 < s1. */
  s0: number;
  s1: number;
  /** What lies beyond faceA and beyond faceB: a position in plan.rooms, or NOTHING. */
  sideA: number;
  sideB: number;
  /** The opening stands partly on a balcony or terrace and partly beside it. */
  halfOutside: boolean;
}
export type SeatProblem = 'opening-slanted' | 'opening-off-wall' | 'opening-past-end';

const cache = new WeakMap<Plan, Layout>();

export function layoutOf(plan: Plan): Layout {
  let layout = cache.get(plan);
  if (!layout) { layout = buildLayout(plan); cache.set(plan, layout); }
  return layout;
}

function buildLayout(plan: Plan): Layout {
  const outer = plan.walls.outer;
  const outlines = plan.rooms.map(r => cleanOutline(r.corners));
  const xSet = new Set<number>(), ySet = new Set<number>();
  plan.rooms.forEach((room, i) => {
    const grow = hasWalls(room.use) ? [-outer, 0, outer] : [0];
    for (const [x, y] of outlines[i]) for (const g of grow) { xSet.add(x + g); ySet.add(y + g); }
  });
  for (const o of [...plan.doors, ...plan.windows]) for (const [x, y] of [o.from, o.to]) { xSet.add(x); ySet.add(y); }
  const xs = Array.from(xSet).sort((a, b) => a - b), ys = Array.from(ySet).sort((a, b) => a - b);
  const nx = Math.max(0, xs.length - 1), ny = Math.max(0, ys.length - 1);
  const cells = new Int16Array(nx * ny).fill(NOTHING);
  const low = new Uint8Array(nx * ny);
  const column = new Map(xs.map((x, i) => [x, i])), row = new Map(ys.map((y, j) => [y, j]));
  const paint = ([x0, y0, x1, y1]: Rect, set: (index: number, i: number, j: number) => void) => {
    const i0 = column.get(x0)!, i1 = column.get(x1)!, j0 = row.get(y0)!, j1 = row.get(y1)!;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) set(j * nx + i, i, j);
  };

  // Walls first: every room that has them, grown by the thickness of the outer wall, and whatever lies between two rooms that face each other.
  // The house comes after its yards, because its walls are the higher ones …
  const tiles = outlines.map(tileOutline);
  const sides = plan.rooms.flatMap(({ use }, r) => edgesOf(outlines[r]).map(edge => ({ edge, use })));
  const pairs = sides.filter(p => p.edge.side === 'south' || p.edge.side === 'east').flatMap(p => sides.filter(q => facing(p.edge, q.edge)).map(q => [p, q]));
  for (const yard of [true, false]) {
    const mine = ({ use }: { use: RoomUse }) => hasWalls(use) && isOutdoor(use) === yard;
    const wall = (area: Rect) => paint(area, k => { cells[k] = WALL; low[k] = yard ? 1 : 0; });
    plan.rooms.forEach((room, r) => { if (mine(room)) for (const [x0, y0, x1, y1] of tiles[r]) wall([x0 - outer, y0 - outer, x1 + outer, y1 + outer]); });
    for (const pair of pairs) if (pair.some(mine)) wall(wallBetween(pair[0].edge, pair[1].edge, pair.filter(mine).map(s => s.edge), outer));
  }
  // … then the rooms are cut out of them. What is left between and around the rooms is wall.
  const found = new Map<string, Overlap>();
  plan.rooms.forEach((_, r) => {
    for (const tile of tiles[r]) paint(tile, (k, i, j) => {
      const other = cells[k];
      if (other >= 0 && other !== r) {
        const key = `${other}|${r}`, at = found.get(key);
        if (!at) found.set(key, { a: other, b: r, area: [xs[i], ys[j], xs[i + 1], ys[j + 1]] });
        else at.area = [Math.min(at.area[0], xs[i]), Math.min(at.area[1], ys[j]), Math.max(at.area[2], xs[i + 1]), Math.max(at.area[3], ys[j + 1])];
      }
      cells[k] = r;
    });
  });
  const layout: Layout = { xs, ys, nx, ny, cells, low, overlaps: Array.from(found.values()), outlines };
  closeCrossings(layout);
  return layout;
}

/**
 * A gap between two rooms is one wall, however thin the outer walls are, up to the thickest wall there is. Where one of its owners ends, or a
 * little further on, the wall goes around the corner: as far as the outer wall of that room.
 */
function wallBetween(p: Edge, q: Edge, owners: Edge[], outer: number): Rect {
  const lo = Math.max(p.lo, q.lo), hi = Math.min(p.hi, q.hi);
  const from = Math.min(lo, ...owners.filter(e => e.lo > lo - outer).map(e => e.lo - outer)), to = Math.max(hi, ...owners.filter(e => e.hi < hi + outer).map(e => e.hi + outer));
  return runsAlongX(p.side) ? [from, p.line, to, q.line] : [p.line, from, q.line, to];
}

/** Where thick walls meet, a hole is left between their corners: a place with wall close by on all four sides. The walls of the house close it up to their own height. */
function closeCrossings({ xs, ys, nx, ny, cells, low }: Layout): void {
  // first between the walls of the house only, then between all walls
  for (const isLow of [0, 1]) {
    /** The places between two walls along one line of the grid. */
    const between = (lines: number[], count: number, index: (k: number) => number): number[] => {
      const out: number[] = [];
      let last = -1;
      for (let k = 0; k < count; k++) {
        if (cells[index(k)] !== WALL || low[index(k)] > isLow) continue;
        if (last >= 0 && lines[k] - lines[last + 1] <= LIMITS.wall[1]) for (let g = last + 1; g < k; g++) if (cells[index(g)] < 0) out.push(index(g));
        last = k;
      }
      return out;
    };
    const across = new Set(ys.slice(1).flatMap((_, j) => between(xs, nx, i => j * nx + i)));
    for (const k of xs.slice(1).flatMap((_, i) => between(ys, ny, j => j * nx + i))) if (across.has(k)) { cells[k] = WALL; low[k] = isLow; }
  }
}

/** The empty grid that a few rectangles make, for combining shapes. */
export function buildCells(rects: Rect[]): Pick<Layout, 'xs' | 'ys' | 'nx' | 'ny'> {
  const lines = (a: 0 | 1) => Array.from(new Set(rects.flatMap(r => [r[a], r[a + 2]]))).sort((p, q) => p - q);
  const xs = lines(0), ys = lines(1);
  return { xs, ys, nx: xs.length - 1, ny: ys.length - 1 };
}

/** Position of the grid step that contains the value, or -1 outside the grid. Between two steps the higher one wins. */
export function stepAt(lines: number[], value: number): number {
  if (lines.length < 2 || value < lines[0] || value >= lines[lines.length - 1]) return -1;
  let lo = 0, hi = lines.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (lines[mid] <= value) lo = mid; else hi = mid; }
  return lo;
}

export function cellAt(layout: Layout, x: number, y: number): number {
  const i = stepAt(layout.xs, x), j = stepAt(layout.ys, y);
  return i < 0 || j < 0 ? NOTHING : layout.cells[j * layout.nx + i];
}

/** Finds the wall under an opening, and what lies on both sides of it. */
export function seatOpening(layout: Layout, from: Point, to: Point): Seat | SeatProblem {
  const alongY = from[0] === to[0], alongX = from[1] === to[1];
  if (alongX === alongY) return 'opening-slanted';
  const axis = alongX ? 'x' : 'y';
  const line = alongX ? from[1] : from[0];
  const s0 = alongX ? Math.min(from[0], to[0]) : Math.min(from[1], to[1]);
  const s1 = alongX ? Math.max(from[0], to[0]) : Math.max(from[1], to[1]);
  // "across" goes through the wall, "along" follows it
  const across = alongX ? layout.ys : layout.xs, along = alongX ? layout.xs : layout.ys;
  const nAcross = across.length - 1;
  const cell = (a: number, s: number): number => {
    if (a < 0 || a >= nAcross || s < 0 || s >= along.length - 1) return NOTHING;
    return alongX ? layout.cells[a * layout.nx + s] : layout.cells[s * layout.nx + a];
  };
  const first = stepAt(along, s0), last = stepAt(along, s1 - 1);
  let run: [number, number] | null = null;
  let walls = 0, bad = false;
  const sidesA = new Map<number, number>(), sidesB = new Map<number, number>();
  for (let s = first < 0 ? 0 : first; s <= (last < 0 ? along.length - 2 : last); s++) {
    // the opening may lie on either face or anywhere inside the wall
    const above = stepAt(across, line), below = stepAt(across, line - 1);
    const start = above >= 0 && cell(above, s) === WALL ? above : below >= 0 && cell(below, s) === WALL ? below : -1;
    if (start < 0) { bad = true; continue; }
    walls++;
    let a0 = start, a1 = start;
    while (cell(a0 - 1, s) === WALL) a0--;
    while (cell(a1 + 1, s) === WALL) a1++;
    if (!run) run = [a0, a1]; else if (run[0] !== a0 || run[1] !== a1) bad = true;
    const width = Math.min(along[s + 1], s1) - Math.max(along[s], s0);
    const sideA = cell(a0 - 1, s), sideB = cell(a1 + 1, s);
    sidesA.set(sideA, (sidesA.get(sideA) ?? 0) + width);
    sidesB.set(sideB, (sidesB.get(sideB) ?? 0) + width);
  }
  if (!walls || !run) return 'opening-off-wall';
  if (bad || first < 0 || last < 0) return 'opening-past-end';
  // One side may show two rooms that are open to each other: the wider share counts.
  const widest = (sides: Map<number, number>): number => Array.from(sides).sort((p, q) => q[1] - p[1])[0][0];
  const mixed = (sides: Map<number, number>): boolean => sides.size > 1 && sides.has(NOTHING);
  return {
    axis, faceA: across[run[0]], faceB: across[run[1] + 1], s0, s1,
    sideA: widest(sidesA), sideB: widest(sidesB), halfOutside: mixed(sidesA) || mixed(sidesB),
  };
}

/** Does an opening sit in a wall that only a yard makes? */
export function inYardWall({ xs, ys, nx, low }: Layout, { axis, faceA, s0 }: Seat): boolean {
  const [x, y] = axis === 'x' ? [s0, faceA] : [faceA, s0];
  return low[stepAt(ys, y) * nx + stepAt(xs, x)] === 1;
}

/** Cells merged into rectangles: runs along x first, then equal runs below each other. */
export function mergeCells(layout: Layout, wanted: (index: number) => boolean): Rect[] {
  const { xs, ys, nx, ny } = layout;
  const out: Rect[] = [];
  let open = new Map<string, Rect>();
  for (let j = 0; j < ny; j++) {
    const next = new Map<string, Rect>();
    for (let i = 0; i < nx; i++) {
      if (!wanted(j * nx + i)) continue;
      const start = i;
      while (i + 1 < nx && wanted(j * nx + i + 1)) i++;
      const key = `${start}|${i}`;
      const above = open.get(key);
      if (above) { above[3] = ys[j + 1]; next.set(key, above); }
      else { const rect: Rect = [xs[start], ys[j], xs[i + 1], ys[j + 1]]; out.push(rect); next.set(key, rect); }
    }
    open = next;
  }
  return out;
}

export interface CellRing { exterior: Point[]; holes: Point[][] }

/** The outlines of a group of cells. Exteriors run clockwise on the drawing, holes the other way. */
export function traceCells(layout: Pick<Layout, 'xs' | 'ys' | 'nx' | 'ny'>, wanted: (index: number) => boolean): CellRing[] {
  const { xs, ys, nx, ny } = layout;
  const at = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < nx && j < ny && wanted(j * nx + i);
  // Border pieces, directed so that the wanted cells lie on their right hand. Key: the grid point where they start.
  interface Piece { i: number; j: number; di: number; dj: number; used: boolean }
  const starts = new Map<number, Piece[]>();
  const pieces: Piece[] = [];
  const add = (i: number, j: number, di: number, dj: number) => {
    const piece: Piece = { i, j, di, dj, used: false };
    const key = j * (nx + 1) + i;
    pieces.push(piece);
    const list = starts.get(key);
    if (list) list.push(piece); else starts.set(key, [piece]);
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!at(i, j)) continue;
    if (!at(i, j - 1)) add(i, j, 1, 0);
    if (!at(i + 1, j)) add(i + 1, j, 0, 1);
    if (!at(i, j + 1)) add(i + 1, j + 1, -1, 0);
    if (!at(i - 1, j)) add(i, j + 1, 0, -1);
  }
  const loops: Point[][] = [];
  for (const first of pieces) {
    if (first.used) continue;
    const loop: Point[] = [];
    let piece: Piece | undefined = first;
    while (piece && !piece.used) {
      piece.used = true;
      loop.push([xs[piece.i], ys[piece.j]]);
      const here: Piece = piece;
      const options: Piece[] = starts.get((here.j + here.dj) * (nx + 1) + here.i + here.di) ?? [];
      // Where two cells only touch at a corner, two pieces start. The right turn follows the same cell,
      // so the cells stay two shapes.
      piece = options.length > 1 ? options.find(p => p.di === -here.dj && p.dj === here.di) : options[0];
    }
    loops.push(dropStraight(loop));
  }
  const rings: CellRing[] = [], holes: Point[][] = [];
  for (const loop of loops) if (isClockwise(loop)) rings.push({ exterior: loop, holes: [] }); else holes.push(loop);
  const sized = rings.map(ring => ({ ring, box: outlineBounds(ring.exterior) }));
  const size = (r: Rect): number => (r[2] - r[0]) * (r[3] - r[1]);
  for (const hole of holes) {
    // the smallest exterior around a point just beside the hole, which is inside the shape
    const [x, y] = hole[0], [nextX, nextY] = hole[1];
    const mx = (x + nextX) / 2 - Math.sign(nextY - y) * 0.25, my = (y + nextY) / 2 + Math.sign(nextX - x) * 0.25;
    const around = sized.filter(s => insideOutline(mx, my, s.ring.exterior)).sort((p, q) => size(p.box) - size(q.box))[0];
    if (around) around.ring.holes.push(hole);
  }
  return rings;
}

function dropStraight(loop: Point[]): Point[] {
  return loop.filter((p, i) => {
    const before = loop[(i + loop.length - 1) % loop.length], after = loop[(i + 1) % loop.length];
    return !((before[0] === p[0] && p[0] === after[0]) || (before[1] === p[1] && p[1] === after[1]));
  });
}
