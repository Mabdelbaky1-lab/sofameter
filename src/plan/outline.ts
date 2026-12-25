// Room outlines: polygons whose sides all run along x or y. Whole numbers in, whole numbers out.
import type { Point, Rect, Side } from './types.ts';

export const samePoint = (a: Point, b: Point): boolean => a[0] === b[0] && a[1] === b[1];

/** Twice the area; positive when the corners run clockwise on the drawing (y points down). */
function doubleArea(corners: Point[]): number {
  let sum = 0;
  corners.forEach(([x, y], i) => {
    const [nx, ny] = corners[(i + 1) % corners.length];
    sum += x * ny - nx * y;
  });
  return sum;
}

export const outlineArea = (corners: Point[]): number => Math.abs(doubleArea(corners)) / 2;
export const isClockwise = (corners: Point[]): boolean => doubleArea(corners) > 0;

export function outlineBounds(corners: readonly Point[]): Rect {
  const xs = corners.map(c => c[0]), ys = corners.map(c => c[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** The first side that runs neither along x nor along y, or null. */
export function slantedEdge(corners: Point[]): [Point, Point] | null {
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i], b = corners[(i + 1) % corners.length];
    if (a[0] !== b[0] && a[1] !== b[1]) return [a, b];
  }
  return null;
}

/** Drops repeated corners and corners in the middle of a straight side, and makes the outline run clockwise. */
export function cleanOutline(corners: Point[]): Point[] {
  let pts = corners.map(c => [c[0], c[1]] as Point);
  for (let changed = true; changed && pts.length > 2;) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[(i + pts.length - 1) % pts.length], here = pts[i], next = pts[(i + 1) % pts.length];
      const straight = (prev[0] === here[0] && here[0] === next[0]) || (prev[1] === here[1] && here[1] === next[1]);
      if (samePoint(here, next) || straight) { pts.splice(i, 1); changed = true; break; }
    }
  }
  if (doubleArea(pts) < 0) pts = [pts[0], ...pts.slice(1).reverse()];
  return pts;
}

/** True when two sides that are not neighbours meet. Expects a clean, right-angled outline. */
export function crossesItself(corners: Point[]): boolean {
  const n = corners.length;
  const box = (i: number): Rect => {
    const a = corners[i], b = corners[(i + 1) % n];
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  };
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // neighbours across the end of the list
      const p = box(i), q = box(j);
      if (p[0] <= q[2] && q[0] <= p[2] && p[1] <= q[3] && q[1] <= p[3]) return true;
    }
  }
  return false;
}

export function insideOutline(x: number, y: number, corners: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const [xi, yi] = corners[i], [xj, yj] = corners[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const sorted = (values: number[]): number[] => Array.from(new Set(values)).sort((a, b) => a - b);

/** Every rectangle inside the outline that cannot grow in any direction. They overlap each other. */
export const largestRects = (corners: Point[]): Rect[] => rectsIn([corners]);

/** The same for several outlines that touch each other, taken as one space. */
export function rectsIn(outlines: readonly Point[][]): Rect[] {
  const all = outlines.flat(), xs = sorted(all.map(c => c[0])), ys = sorted(all.map(c => c[1]));
  const nx = xs.length - 1, ny = ys.length - 1;
  const free = (i: number, j: number): boolean => {
    const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
    return outlines.some(corners => insideOutline(x, y, corners));
  };
  const grid = Array.from({ length: nx }, (_, i) => Array.from({ length: ny }, (_, j) => free(i, j)));
  const columnFree = (i: number, j0: number, j1: number): boolean => {
    if (i < 0 || i >= nx) return false;
    for (let j = j0; j <= j1; j++) if (!grid[i][j]) return false;
    return true;
  };
  const rowFree = (j: number, i0: number, i1: number): boolean => {
    if (j < 0 || j >= ny) return false;
    for (let i = i0; i <= i1; i++) if (!grid[i][j]) return false;
    return true;
  };
  const out: Rect[] = [];
  for (let j0 = 0; j0 < ny; j0++) for (let j1 = j0; j1 < ny; j1++) {
    // widest runs of columns that are free from row j0 to row j1
    for (let i = 0; i < nx; i++) {
      if (!columnFree(i, j0, j1)) continue;
      let end = i;
      while (columnFree(end + 1, j0, j1)) end++;
      if (!rowFree(j0 - 1, i, end) && !rowFree(j1 + 1, i, end)) out.push([xs[i], ys[j0], xs[end + 1], ys[j1 + 1]]);
      i = end;
    }
  }
  return out;
}

/** The outline cut into rectangles that do not overlap: one row of the outline's own grid at a time. */
export function tileOutline(corners: Point[]): Rect[] {
  const xs = sorted(corners.map(c => c[0])), ys = sorted(corners.map(c => c[1]));
  const out: Rect[] = [];
  for (let j = 0; j + 1 < ys.length; j++) {
    const y = (ys[j] + ys[j + 1]) / 2;
    for (let i = 0; i + 1 < xs.length; i++) {
      if (!insideOutline((xs[i] + xs[i + 1]) / 2, y, corners)) continue;
      const start = i;
      while (i + 2 < xs.length && insideOutline((xs[i + 1] + xs[i + 2]) / 2, y, corners)) i++;
      out.push([xs[start], ys[j], xs[i + 1], ys[j + 1]]);
    }
  }
  return out;
}

export interface Edge {
  index: number;
  a: Point;
  b: Point;
  /** The side of the room this wall is on: the top wall is the north wall. */
  side: Side;
  /** Direction from a to b. */
  dx: number;
  dy: number;
  length: number;
  /** x of a wall that runs along y, y of a wall that runs along x. */
  line: number;
  lo: number;
  hi: number;
}

/** The sides of a clean, clockwise outline. */
export function edgesOf(corners: Point[]): Edge[] {
  return corners.map((a, index) => {
    const b = corners[(index + 1) % corners.length];
    const dx = Math.sign(b[0] - a[0]), dy = Math.sign(b[1] - a[1]);
    const side: Side = dx > 0 ? 'north' : dy > 0 ? 'east' : dx < 0 ? 'south' : 'west';
    const alongX = dx !== 0;
    return {
      index, a, b, side, dx, dy,
      length: Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]),
      line: alongX ? a[1] : a[0],
      lo: alongX ? Math.min(a[0], b[0]) : Math.min(a[1], b[1]),
      hi: alongX ? Math.max(a[0], b[0]) : Math.max(a[1], b[1]),
    };
  });
}

/** Points from a wall into its room. */
export const inwardOf: Record<Side, Point> = { north: [0, 1], east: [-1, 0], south: [0, -1], west: [1, 0] };
export const oppositeSide: Record<Side, Side> = { north: 'south', east: 'west', south: 'north', west: 'east' };
export const runsAlongX = (side: Side): boolean => side === 'north' || side === 'south';
