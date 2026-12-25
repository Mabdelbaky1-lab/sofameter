// The film in three dimensions: the box that is shown has to stay where the solver has checked that there is room.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { filmOf, type Picture } from '../../src/fit/film.ts';
import { held, tipped } from '../../src/fit/layers.ts';
import { tipPlace } from '../../src/fit/route.ts';
import { solve } from '../../src/fit/solve.ts';
import type { Piece, Pose, Position, Problem } from '../../src/fit/types.ts';

type Point = [x: number, y: number, up: number];
/** A point of the piece (along its length, its height and its depth) in the plan, and its height above the floor. */
function placed({ x, y, up, turned: [a, b, c, w] }: Picture, [l, h, d]: number[]): Point {
  // the usual formula: v + 2 w (q x v) + 2 q x (q x v)
  const cross = (p: number[], q: number[]) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const v = [l, h, d], one = cross([a, b, c], v), two = cross([a, b, c], one), [X, Y, Z] = v.map((side, k) => side + 2 * w * one[k] + 2 * two[k]);
  return [x + X, y + Z, up + Y];
}
const corners = (picture: Picture, { length, depth, height }: Piece): Point[] =>
  [-1, 1].flatMap(i => [-1, 1].flatMap(j => [-1, 1].map(k => placed(picture, [i * length / 2, j * height / 2, k * depth / 2]))));

test('as it stands, on its back, on its end: which side points where', () => {
  const piece = { length: 200, depth: 60, height: 220 }, side = (pose: Pose, angle: number, which: number[]) => {
    const [x, y, up] = placed({ ...filmOf([{ x: 0, y: 0, angle, pose }], piece)!.at(0), up: 0 }, which);
    return [x, y, up].map(v => Math.round(v * 1000) / 1000 + 0);
  };
  const LENGTH = [1, 0, 0], HEIGHT = [0, 1, 0], DEPTH = [0, 0, 1];
  // as it stands: the length to the right, the front downwards in the plan. A quarter turn: the length downwards in the plan
  assert.deepEqual([LENGTH, HEIGHT, DEPTH].map(which => side('flat', 0, which)), [[1, 0, 0], [0, 0, 1], [0, 1, 0]]);
  assert.deepEqual([LENGTH, HEIGHT, DEPTH].map(which => side('flat', 90, which)), [[0, 1, 0], [0, 0, 1], [-1, 0, 0]]);
  // on its back the front looks up, on its end the length does
  assert.deepEqual([LENGTH, HEIGHT, DEPTH].map(which => side('back', 0, which)), [[1, 0, 0], [0, -1, 0], [0, 0, 1]]);
  assert.deepEqual([LENGTH, HEIGHT, DEPTH].map(which => side('end', 0, which)), [[0, 0, 1], [-1, 0, 0], [0, 1, 0]]);
  assert.ok(Math.abs(filmOf([{ x: 0, y: 0, angle: 0, pose: 'end' }], piece)!.at(5).up - 100) < 1e-9);
  assert.equal(filmOf([], piece), undefined);
});

test('the box on the screen stays on the floor, inside the room that was checked, and never jumps', () => {
  const cases: { problem: Problem }[] = JSON.parse(readFileSync(new URL('./check/flats.json', import.meta.url), 'utf8'));
  let tips = 0, films = 0, pictures = 0;
  for (const { problem } of cases) {
    if (problem.poses.length < 3) continue;
    const { route } = solve(problem), { piece } = problem;
    if (new Set(route.map(stop => stop.pose)).size < 2) continue;
    const film = filmOf(route, piece)!, changes = tipped(piece);
    let i = 1, last: Point[] | undefined;
    for (let n = 0; n <= Math.ceil(film.seconds * 50); n++) {
      const picture = film.at(n / 50), box = corners(picture, piece);
      pictures++;
      assert.ok(Math.abs(Math.min(...box.map(([, , up]) => up))) < 1e-6, `${problem.id}: the lowest corner is on the floor`);
      assert.ok(!last || box.every(([x, y, up], k) => Math.hypot(x - last![k][0], y - last![k][1], up - last![k][2]) < 12), `${problem.id}: it jumps at ${n / 50}`);
      last = box;
      const inside = ([along, across]: readonly number[], tall: number, at: { x: number; y: number; angle: number }) => {
        const cos = Math.cos(at.angle * Math.PI / 180), sin = Math.sin(at.angle * Math.PI / 180);
        return box.every(([x, y, up]) => up < tall + 1e-6 && Math.abs((x - at.x) * cos + (y - at.y) * sin) < along / 2 + 1e-6
          && Math.abs((y - at.y) * cos - (x - at.x) * sin) < across / 2 + 1e-6);
      };
      /** Is this picture a moment between the stops i - 1 and i? */
      const belongs = (i: number): boolean => {
        const p = route[i - 1], q = route[i];
        if (p.pose !== q.pose) {
          const change = changes.find(({ from, to }) => (from === p.pose && to === q.pose) || (from === q.pose && to === p.pose))!;
          return inside(change.size, change.tall, tipPlace(p.pose, q));
        }
        // the direction as it is seen: along the length, or against the height when it stands on its end
        const [one, other] = p.pose === 'end' ? [box[2], box[0]] : [box[0], box[4]], { size, tall } = held(piece, p.pose);
        const seen = Math.atan2(other[1] - one[1], other[0] - one[0]) * 180 / Math.PI, far = Math.hypot(q.x - p.x, q.y - p.y), turn = q.angle - p.angle;
        const near = (angle: number) => seen + 360 * Math.round((angle - seen) / 360);
        const t = far > 1e-9 ? Math.hypot(picture.x - p.x, picture.y - p.y) / far : turn ? (near((p.angle + q.angle) / 2) - p.angle) / turn : 0;
        const at = { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, angle: p.angle + turn * t };
        return t > -1e-6 && t < 1 + 1e-6 && Math.abs(near(at.angle) - at.angle) < 1e-6 && inside(size, tall, at);
      };
      while (i < route.length && !belongs(i)) i++;
      assert.ok(i < route.length, `${problem.id}: after ${n / 50} s the box is not where the route says`);
    }
    tips += route.filter((q, k) => k > 0 && q.pose !== route[k - 1].pose).length;
    if (++films === 16) break;
  }
  assert.ok(films === 16 && tips > 20, `${films} films, ${tips} tips`);
  console.log(`# ${films} films, the piece is tipped over ${tips} times, ${pictures} pictures`);
});
