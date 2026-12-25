import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homeOf } from '../plan/derive.ts';
import type { Rect } from '../plan/types.ts';
import { SAMPLES, openSample } from '../samples/index.ts';
import { FREE, meanOf, openness, reachOf, skyRay, type Reach, type Spot } from './rays.ts';

const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} instead of ${b}`);
/** Four walls of 20 cm around a room. */
const walls = (width: number, depth: number, height: number) => ([[-0.2, -0.2, width + 0.2, 0], [-0.2, depth, width + 0.2, depth + 0.2], [-0.2, 0, 0, depth], [width, 0, width + 0.2, depth]] as Rect[]).map(rect => ({ rect, from: 0, to: height }));

test('the rays of the sky are spread evenly: from above over half a ball, inside a room over a whole one', () => {
  for (const inside of [false, true]) {
    const all = Array.from({ length: 640 }, (_, i) => skyRay(i, inside).way), mean = [0, 1, 2].map(k => all.reduce((sum, w) => sum + w[k]!, 0) / all.length);
    all.forEach(w => near(Math.hypot(...w), 1, 1e-9, 'length'));
    near(mean[0]!, 0, 0.02, 'x'); near(mean[2]!, 0, 0.02, 'z'); near(mean[1]!, inside ? 0 : 0.53, 0.02, 'height');
  }
});

test('the wider a room and the lower its walls, the more light of the sky reaches its floor', () => {
  const floor = (w: number, d: number): Spot[] => [{ at: [w / 2, 0.01, d / 2], out: [0, 1, 0] }];
  for (const inside of [false, true]) {
    const free = openness(floor(1, 1), [], inside), hall = openness(floor(8, 8), walls(8, 8, 3), inside), room = openness(floor(4, 4), walls(4, 4, 3), inside), cupboard = openness(floor(1, 1), walls(1, 1, 3), inside), low = openness(floor(4, 4), walls(4, 4, 0.34), inside);
    assert.ok(free > low && low > room && hall > room && room > cupboard, JSON.stringify({ free, low, hall, room, cupboard }));
    near(free, inside ? 0.27 : 0.51, 0.02, 'without walls');
    // inside, walls stop only every third ray, or a room without a window would be black
    if (inside) assert.ok(cupboard > free * 0.6, `${cupboard}`); else assert.ok(cupboard < free * 0.2, `${cupboard}`);
  }
});

test('light comes in through a window', () => {
  const [north, ...rest] = walls(4, 4, 3), middle: Spot[] = [{ at: [2, 0.01, 2], out: [0, 1, 0] }];
  assert.ok(openness(middle, [{ ...north!, to: 0.9 }, { ...north!, from: 2.2 }, ...rest], false) > openness(middle, [north!, ...rest], false));
});

test('floors, walls and ceilings of real homes: small rooms are darker from outside, and all of it takes little time', () => {
  for (const { id } of SAMPLES) {
    const home = homeOf(openSample(id).plan), pieces = home.structure.solids.map(rect => ({ rect, from: 0, to: 1.1 }));
    const reaches = () => home.rooms.map(room => ({ room, area: room.area, reach: reachOf(room, pieces, 0, false) }));
    // the best of three: other tests run at the same time
    const took = Math.min(...[1, 2, 3].map(() => { const start = performance.now(); reaches(); return performance.now() - start; }));
    assert.ok(took < 40, `${id}: ${took} ms`);
    const outside = reaches(), sorted = [...outside].filter(r => !r.room.outdoor).sort((a, b) => a.area - b.area), all = meanOf(outside);
    assert.ok(sorted[0]!.reach.floor < all.floor && sorted.at(-1)!.reach.floor > sorted[0]!.reach.floor, `${id}: ${sorted.map(r => r.reach.floor.toFixed(2))}`);
    for (const { room, reach } of outside) {
      const everywhere = room.rects.flatMap(([x0, y0, x1, y1]) => Array.from({ length: 25 }, (_, i): Spot => ({ at: [x0 + ((x1 - x0) * ((i % 5) + 0.5)) / 5, 0.02, y0 + ((y1 - y0) * (Math.floor(i / 5) + 0.5)) / 5], out: [0, 1, 0] })));
      if (room.rects.length === 1) near(reach.floor / openness(everywhere, pieces, false), 1, 0.12, `${id} ${room.id} beside a much finer sum`);
      assert.equal(reach.ceiling, 0, 'from outside no light comes from below');
      const { floor, wall, ceiling } = reachOf(room, pieces, 0, true);
      for (const v of [floor, wall, ceiling]) assert.ok(v > 0.1 && v < 0.35, `${id} ${room.id}: ${floor} ${wall} ${ceiling}`);
    }
  }
});

test('furniture holds light back from the walls and the floor, but not from the ceiling, which gets it from below', () => {
  const living = homeOf(openSample('courtyard').plan).rooms.find(r => r.id === 'living')!, empty = reachOf(living, [], 0, true), full = reachOf(living, [], 0.3, true), share = (k: keyof Reach) => full[k] / empty[k];
  assert.ok(share('ceiling') === 1 && share('wall') < 1 && share('floor') < 1, JSON.stringify({ empty, full }));
});

test('the mean of rooms counts the large ones more, and without any room the mat lies under the free sky', () => {
  const light = (v: number): Reach => ({ floor: v, wall: v, ceiling: v });
  assert.deepEqual(meanOf([{ reach: light(1), area: 3 }, { reach: light(5), area: 1 }]), light(2));
  assert.deepEqual(meanOf([]), FREE);
  assert.ok(Math.abs(FREE.floor - openness([{ at: [3, -0.12, 2], out: [0, 1, 0] }], [], false)) < 1e-9 && FREE.floor > 0.45 && FREE.floor < 0.6, `${FREE.floor}`);
});
