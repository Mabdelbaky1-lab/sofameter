// When a room changes, the things in it should keep their place: a wardrobe stays at its wall, a chair stays
// at its table. This file works that out for one room at a time. The unit does not matter (the plan uses
// centimetres, furniture uses metres), so it serves fixtures and furniture alike.
import type { Point, Rect } from './types.ts';
import { edgesOf, largestRects, runsAlongX } from './outline.ts';

export interface FollowOptions {
  /** A thing this close to a wall belongs to that wall. */
  reach: number;
  /** Things this close to each other move together. */
  touch: number;
}

/** How far each side of the room moved, or null when the room got another shape. */
export function edgeShifts(before: Point[], after: Point[]): number[] | null {
  const n = before.length;
  if (n !== after.length) return null;
  const a = edgesOf(before), b = edgesOf(after);
  let best: number[] | null = null, bestSum = Infinity;
  // the outlines may start at different corners; a side may have shrunk to nothing
  for (let turn = 0; turn < n; turn++) {
    const partner = (i: number) => b[(i + turn) % n];
    if (!a.every((e, i) => partner(i).length === 0 || partner(i).side === e.side)) continue;
    const shifts = a.map((e, i) => partner(i).a[runsAlongX(e.side) ? 1 : 0] - e.line);
    const sum = shifts.reduce((s, v) => s + Math.abs(v), 0);
    if (sum < bestSum) { best = shifts; bestSum = sum; }
  }
  return best;
}

/** The shift [dx, dy] of every box when its room changes from one outline to another. */
export function followRoom(boxes: Rect[], before: Point[], after: Point[], { reach, touch }: FollowOptions): Point[] {
  const shifts = edgeShifts(before, after);
  const edges = edgesOf(before);
  const close = (p: Rect, q: Rect): boolean => p[0] - touch <= q[2] && q[0] - touch <= p[2] && p[1] - touch <= q[3] && q[1] - touch <= p[3];

  const along = (axis: 0 | 1): number[] => {
    if (!shifts) return boxes.map(() => 0);
    const sides = axis === 0 ? ['west', 'east'] : ['north', 'south'];
    const walls = edges.map((e, i) => ({ e, shift: shifts[i] })).filter(w => sides.includes(w.e.side));
    // the whole room moved: everything in it moves
    if (walls.every(w => Math.abs(w.shift - walls[0].shift) < 1e-9)) return boxes.map(() => walls[0].shift);
    const result: (number | null)[] = boxes.map(box => {
      let nearest = Infinity, shift: number | null = null;
      for (const w of walls) {
        const other = axis === 0 ? 1 : 0;
        if (box[other] >= w.e.hi || box[other + 2] <= w.e.lo) continue;
        const gap = w.e.side === sides[0] ? box[axis] - w.e.line : w.e.line - box[axis + 2];
        if (Math.abs(gap) <= reach && Math.abs(gap) < nearest) { nearest = Math.abs(gap); shift = w.shift; }
      }
      return shift;
    });
    // what touches a thing at a wall goes where that thing goes, step by step
    let front = result.flatMap((v, i) => (v === null ? [] : [i]));
    while (front.length) {
      const next: number[] = [];
      for (const i of front) boxes.forEach((box, j) => {
        if (result[j] === null && close(boxes[i], box)) { result[j] = result[i]; next.push(j); }
      });
      front = next;
    }
    return result.map(v => v ?? 0);
  };
  const dx = along(0), dy = along(1);
  return boxes.map((_, i) => [dx[i], dy[i]]);
}

/** The smallest shift that brings a box completely into the room, or null when it does not fit anywhere. */
export function shiftInside(box: Rect, room: Point[], rects: Rect[] = largestRects(room)): Point | null {
  const w = box[2] - box[0], d = box[3] - box[1], slack = 1e-6;
  let best: Point | null = null, bestLength = Infinity;
  for (const [x0, y0, x1, y1] of rects) {
    if (w > x1 - x0 + slack || d > y1 - y0 + slack) continue;
    const dx = Math.max(x0 - box[0], Math.min(0, x1 - box[2])), dy = Math.max(y0 - box[1], Math.min(0, y1 - box[3]));
    const length = Math.hypot(dx, dy);
    if (length < bestLength) { best = [dx || 0, dy || 0]; bestLength = length; }
  }
  return best;
}
