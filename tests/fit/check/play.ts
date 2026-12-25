// play.ts: plays a route and looks whether the piece really stays on the floor. It shares nothing with the solver but the
// types, and it looks in another way than the judge in the solver's tests (that one compares areas).
//
// The test. A turned rectangle lies on the floor if and only if (1) each of its four sides runs over floor rectangles from one
// end to the other, and (2) no piece of wall lies inside it, like a pillar. Both can be calculated without any grid.
//
// Two things are looked at:
//   the size that is promised (the piece made longer and wider by the spare that was said) at places that are at most a tenth
//     of a centimetre apart, measured at the corner that moves most;
//   everything in between: a rectangle that is bigger by as much as the corners can move until the next place. For this the
//     size is a tenth of a centimetre smaller than promised.
import type { Pose, Position, Problem, Rect } from '../../../src/fit/types.ts';

type Point = [x: number, y: number];
/** Rounding: a hundred-thousandth of a centimetre is forgiven. */
const EPS = 1e-5;
/** How far a corner moves from one place to the next, in centimetres. */
const STEP = 0.1;

/** A floor, prepared for many questions. */
interface Ground { rects: Rect[]; walls: Point[] }

function ground(rects: Rect[]): Ground {
  const lines = (k: 0 | 1) => [...new Set(rects.flatMap((r) => [r[k], r[k + 2]]))].sort((a, b) => a - b), xs = lines(0), ys = lines(1);
  // the middle of every field between the lines that no rectangle covers; what lies outside of all lines is found by (1)
  const walls: Point[] = [];
  for (let i = 1; i < xs.length; i++) for (let j = 1; j < ys.length; j++) {
    const x = (xs[i - 1] + xs[i]) / 2, y = (ys[j - 1] + ys[j]) / 2;
    if (!rects.some((r) => r[0] < x && x < r[2] && r[1] < y && y < r[3])) walls.push([x, y]);
  }
  return { rects, walls };
}

const cornersOf = ({ x, y, angle }: Position, along: number, across: number): Point[] => {
  const t = (angle * Math.PI) / 180, ux = (Math.cos(t) * along) / 2, uy = (Math.sin(t) * along) / 2, vx = (-Math.sin(t) * across) / 2, vy = (Math.cos(t) * across) / 2;
  return [[x + ux + vx, y + uy + vy], [x - ux + vx, y - uy + vy], [x - ux - vx, y - uy - vy], [x + ux - vx, y + uy - vy]];
};

/** Does the way from p to q run over the rectangles without a gap? */
function sideLies(rects: Rect[], p: Point, q: Point): boolean {
  const parts: [number, number][] = [], long = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  for (const r of rects) {
    let from = 0, to = 1;
    for (const k of [0, 1] as const) {
      const d = q[k] - p[k], low = r[k] - EPS - p[k], high = r[k + 2] + EPS - p[k];
      if (Math.abs(d) < 1e-12) { if (low > 0 || high < 0) to = -1; } else { from = Math.max(from, Math.min(low / d, high / d)); to = Math.min(to, Math.max(low / d, high / d)); }
    }
    if (from <= to) parts.push([from, to]);
  }
  parts.sort((a, b) => a[0] - b[0]);
  let reached = 0;
  for (const [from, to] of parts) { if (from > reached + EPS / long) return false; reached = Math.max(reached, to); }
  return reached >= 1 - EPS / long;
}

/** Does the turned rectangle lie on the floor? */
export function lies({ rects, walls }: Ground, at: Position, along: number, across: number): boolean {
  const c = cornersOf(at, along, across), reach = Math.hypot(along, across) / 2 + 1;
  const near = rects.filter((r) => r[0] <= at.x + reach && r[2] >= at.x - reach && r[1] <= at.y + reach && r[3] >= at.y - reach);
  if (!c.every((p, i) => sideLies(near, p, c[(i + 1) % 4]))) return false;
  const t = (at.angle * Math.PI) / 180, cos = Math.cos(t), sin = Math.sin(t);
  return !walls.some(([x, y]) => {
    const dx = x - at.x, dy = y - at.y;
    return Math.abs(dx * cos + dy * sin) < along / 2 - EPS && Math.abs(dy * cos - dx * sin) < across / 2 - EPS;
  });
}

export interface Played { faults: string[]; places: number }

/**
 * Plays the film for a piece that is `spare` centimetres longer and wider. `whole`: the route has to arrive; otherwise (when the
 * piece is stuck) it only has to be free as far as it goes.
 */
export function play({ floor, start, goal, piece: { length: l, depth: d, height: h } }: Problem, route: readonly Position[], spare: number, whole = true): Played {
  // along the way of the angle, across it, and how tall it is: written down from the model once more
  const shapes: Record<string, [along: number, across: number, tall: number]> = {
    flat: [l, d, h], back: [l, h, d], end: [h, d, l],
    'flat>back': [l, Math.sqrt(d * d + h * h), Math.sqrt(d * d + h * h)], 'flat>end': [Math.sqrt(l * l + h * h), d, Math.sqrt(l * l + h * h)],
    'back>end': [Math.sqrt(l * l + d * d), h, Math.sqrt(l * l + d * d)],
  };
  const grounds = new Map<string, Ground>(), faults: string[] = [];
  let places = 0;
  const groundFor = (shape: string) => {
    const tall = shapes[shape][2], g = grounds.get(shape) ?? ground(floor.filter((f) => f.top >= tall).map((f) => f.rect));
    grounds.set(shape, g);
    return g;
  };
  const look = (shape: string, at: Position, grow: number, on = groundFor(shape), what = 'on the floor') => {
    places++;
    if (!lies(on, at, shapes[shape][0] + grow, shapes[shape][1] + grow)) faults.push(`${shape} not ${what} at ${at.x.toFixed(3)} ${at.y.toFixed(3)} ${at.angle.toFixed(3)}`);
  };
  const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  if (!route.length) return { faults: ['there is no route'], places };
  look(route[0].pose, route[0], spare);
  look(route[0].pose, route[0], spare, ground(start), 'inside the start');
  for (let i = 1; i < route.length && faults.length < 5; i++) {
    const p = route[i - 1], q = route[i];
    if (p.pose === q.pose) {
      const [along, across] = shapes[p.pose], radius = Math.hypot(along + spare, across + spare) / 2, turn = q.angle - p.angle;
      const far = Math.hypot(q.x - p.x, q.y - p.y) + (radius * Math.abs(turn) * Math.PI) / 180, n = Math.max(1, Math.ceil(far / STEP));
      for (let k = 0; k <= 2 * n && faults.length < 5; k++) {
        const s = k / (2 * n), at: Position = { x: p.x + (q.x - p.x) * s, y: p.y + (q.y - p.y) * s, angle: p.angle + turn * s, pose: p.pose };
        // even: a place. odd: the middle between two places, for a rectangle that covers all that happens between them
        if (k % 2 === 0) look(p.pose, at, spare); else look(p.pose, at, spare - STEP + far / n);
      }
      continue;
    }
    // Tipped over on the spot. From "flat" the angle stays. Between "back" and "end" the side "height" stays where it is: 90 degrees.
    const order: Pose[] = ['flat', 'back', 'end'], up = order.indexOf(p.pose) < order.indexOf(q.pose), [a, b] = up ? [p, q] : [q, p];
    if (!same(p.x, q.x) || !same(p.y, q.y) || !same(b.angle - a.angle, a.pose === 'back' ? 90 : 0)) faults.push(`it moves while it is tipped over, stop ${i}`);
    look(p.pose, p, spare); look(q.pose, q, spare); look(`${a.pose}>${b.pose}`, a, spare);
  }
  const last = route[route.length - 1];
  if (whole) {
    if (last.pose !== 'flat') faults.push('it does not end as it stands');
    look('flat', { ...last, pose: 'flat' }, spare, ground(goal), 'inside the goal');
  }
  return { faults, places };
}
