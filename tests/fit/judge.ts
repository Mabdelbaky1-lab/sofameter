// A second opinion on a route, without any of the solver's geometry: it plays the film in small steps, cuts the turned
// rectangle into the pieces that lie on the floor, and compares the areas. Slow, simple, and on purpose written differently.
import type { Pose, Position, Problem, Rect } from '../../src/fit/types.ts';

type Point = [number, number];

/** The same area as the rectangles, but without overlaps. */
function apart(rects: readonly Rect[]): Rect[] {
  const ys = [...new Set(rects.flatMap(r => [r[1], r[3]]))].sort((a, b) => a - b), out: Rect[] = [];
  for (let j = 1; j < ys.length; j++) {
    const row = rects.filter(r => r[1] <= ys[j - 1] && r[3] >= ys[j]).sort((a, b) => a[0] - b[0]);
    let x = -Infinity;
    for (const r of row) { if (r[2] > x) out.push([Math.max(x, r[0]), ys[j - 1], r[2], ys[j]]); x = Math.max(x, r[2]); }
  }
  return out;
}

const corners = ({ x, y, angle }: Position, length: number, width: number): Point[] => {
  const t = angle * Math.PI / 180, cos = Math.cos(t), sin = Math.sin(t);
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [x + i * length / 2 * cos - j * width / 2 * sin, y + i * length / 2 * sin + j * width / 2 * cos]);
};

/** Keeps the part of a polygon on one side of a line along x or y. */
function cut(shape: Point[], axis: 0 | 1, at: number, keep: 1 | -1): Point[] {
  const out: Point[] = [];
  shape.forEach((p, i) => {
    const q = shape[(i + 1) % shape.length], a = (p[axis] - at) * keep, b = (q[axis] - at) * keep;
    if (a >= 0) out.push(p);
    if ((a > 0 && b < 0) || (a < 0 && b > 0)) { const t = a / (a - b); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  return out;
}
const area = (shape: Point[]) => Math.abs(shape.reduce((sum, p, i) => { const q = shape[(i + 1) % shape.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

/** How many square centimetres of the turned rectangle do not lie on the floor. */
function outside(floor: readonly Rect[], at: Position, length: number, width: number): number {
  const shape = corners(at, length, width), reach = Math.hypot(length, width) / 2;
  let on = 0;
  for (const r of floor) {
    if (r[0] > at.x + reach || r[2] < at.x - reach || r[1] > at.y + reach || r[3] < at.y - reach) continue;
    on += area(cut(cut(cut(cut(shape, 0, r[0], 1), 0, r[2], -1), 1, r[1], 1), 1, r[3], -1));
  }
  return length * width - on;
}

/** Everything that is wrong with a route for a piece that is `grow` centimetres longer and wider. Empty: it is fine. */
export function faults({ floor, start, goal, piece: { length: l, depth: d, height: h } }: Problem, route: readonly Position[], grow: number, whole = true): string[] {
  const shapes: Record<string, [number, number, number]> = {
    flat: [l, d, h], back: [l, h, d], end: [h, d, l],
    'back flat': [l, Math.hypot(d, h), Math.hypot(d, h)], 'end flat': [Math.hypot(l, h), d, Math.hypot(l, h)], 'back end': [Math.hypot(l, d), h, Math.hypot(l, d)],
  };
  const floors = new Map<string, Rect[]>(), bad: string[] = [];
  const check = (at: Position, shape: string, rects?: Rect[]) => {
    const [length, width, tall] = shapes[shape];
    if (!rects) { rects = floors.get(shape) ?? apart(floor.filter(part => part.top >= tall).map(part => part.rect)); floors.set(shape, rects); }
    const miss = outside(rects, at, length + grow, width + grow);
    if (miss > 1e-3) bad.push(`${shape} at ${at.x.toFixed(2)} ${at.y.toFixed(2)} ${at.angle.toFixed(2)}: ${miss.toFixed(4)} cm2 in the wall`);
  };
  if (!route.length) return ['no route'];
  check(route[0], route[0].pose, apart(start));
  check(route[0], route[0].pose);
  for (let i = 1; i < route.length; i++) {
    const p = route[i - 1], q = route[i];
    if (p.pose !== q.pose) {
      // tipped up from its back it stands across: the side "height" stays where it is
      const both = [p.pose, q.pose].sort().join(' '), turn = both === 'back end' ? (q.pose === 'end' ? 90 : -90) : 0;
      if (p.x !== q.x || p.y !== q.y || Math.abs(q.angle - p.angle - turn) > 1e-9) bad.push(`moves while it is tipped over, stop ${i}`);
      check(p.pose === 'end' ? q : p, both);
      check(p, p.pose);
      check(q, q.pose);
      continue;
    }
    const n = Math.ceil(Math.max(Math.hypot(q.x - p.x, q.y - p.y) / 0.5, Math.abs(q.angle - p.angle) / 0.25));
    for (let k = 1; k <= n; k++) check({ x: p.x + (q.x - p.x) * k / n, y: p.y + (q.y - p.y) * k / n, angle: p.angle + (q.angle - p.angle) * k / n, pose: p.pose as Pose }, p.pose);
  }
  const last = route[route.length - 1];
  if (whole) { if (last.pose !== 'flat') bad.push('does not end flat'); check(last, 'flat', apart(goal)); }
  return bad;
}
