import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wallsOf, type WallPart } from '../geometry/parts.ts';
import { homeOf } from '../plan/derive.ts';
import type { Vec2 } from '../plan/home.ts';
import { twoRooms } from '../plan/testing.ts';
import { SAMPLES, openSample } from '../samples/index.ts';
import { HIDING, INNER, LOW, SIDES, heightFrom, heightsOf, isBetween, type Cut } from './low.ts';

const from = (azimuth: number): Vec2 => [Math.sin((azimuth * Math.PI) / 180), Math.cos((azimuth * Math.PI) / 180)];
const partsOf = (id: string) => wallsOf(homeOf(openSample(id).plan)).parts;
const walk = (parts: readonly WallPart[], way: number[], cut: Cut = SIDES) => {
  const now = new Map(parts.map(p => [p.id, p.height]));
  return way.map(azimuth => { for (const p of parts) now.set(p.id, heightFrom(p, cut, from(azimuth), now.get(p.id)!, false)); return Object.fromEntries(now); });
};

test('walls on the side of the viewer are low, the others whole, and walls between rooms stand at 1.10 m', () => {
  const [seen] = walk(partsOf('courtyard'), [28]);
  assert.deepEqual([seen['outer north'], seen['outer west'], seen['outer south'], seen['outer east'], seen['yard south'], seen['yard east']], [3, 3, LOW, LOW, LOW, LOW]);
  assert.deepEqual([seen['courtyard living'], seen['bathroom bedroom']], [INNER, INNER]);
  const [behind] = walk(partsOf('courtyard'), [208]);
  assert.deepEqual([behind['outer north'], behind['outer west'], behind['outer south'], behind['outer east'], behind['yard south'], behind['yard east']], [LOW, LOW, 3, 3, 2.4, 2.4]);
});

const FILM = { near: 0.34, inner: 0.34, hiding: 0.34 };
test('in the film the walls between rooms are as low as those on the side of the viewer, and the ones behind the home stay whole', () => {
  const [seen] = walk(partsOf('courtyard'), [30], FILM);
  assert.deepEqual([seen['outer north'], seen['outer west'], seen['outer south'], seen['yard east'], seen['courtyard living'], seen['bathroom bedroom']], [3, 3, 0.34, 0.34, 0.34, 0.34]);
});

test('a wall changes three degrees after the camera has passed it, in both directions', () => {
  const parts = partsOf('courtyard'), west = (way: number[]) => walk(parts, way).map(seen => seen['outer west'] === LOW);
  // from the south the camera goes around to the west: at 0 degrees the west wall is seen from its end
  assert.deepEqual(west([10, 1, -1, -2, -4]), [false, false, false, false, true]);
  assert.deepEqual(west([-10, -1, 1, 2, 4]), [true, true, true, true, false]);
});

test('from every side, no more than two sides of a home are in the way, and they are low', () => {
  for (const { id } of SAMPLES) {
    const parts = partsOf(id).filter(p => p.out);
    for (let azimuth = 5; azimuth < 365; azimuth += 10) for (const p of parts) {
      const [seen] = walk(parts, [azimuth]), facing = p.out![0] * from(azimuth)[0] + p.out![1] * from(azimuth)[1];
      assert.equal(seen[p.id], facing > 0 ? Math.min(LOW, p.height) : p.height, `${id} ${p.id} from ${azimuth}`);
    }
  }
});

test('every height a wall can get is ready before the camera turns', () => {
  for (const cut of ['whole', SIDES, FILM, 1.1, 0.34] as const) for (const p of partsOf('studio')) for (let azimuth = 0; azimuth < 360; azimuth += 7) for (const hides of [true, false]) {
    assert.ok(heightsOf(p, cut).includes(heightFrom(p, cut, from(azimuth), heightsOf(p, cut)[0], hides)), `${p.id} ${cut} ${azimuth}`);
  }
});

test('a wall between rooms that hides the selected piece goes lower', () => {
  const parts = wallsOf(homeOf(twoRooms())).parts, between = parts.find(p => p.id === 'left right')!;
  // the eye stands in the east, 6 m high; a low table stands right behind the wall, another one far away from it
  const eye: [number, number, number] = [9, 6, 1.25];
  assert.equal(isBetween(between, INNER, eye, [[2.7, 0.3, 1.25]]), true);
  assert.equal(isBetween(between, INNER, eye, [[0.5, 0.3, 1.25]]), false);
  assert.equal(isBetween(between, INNER, eye, [[4, 0.3, 1.25]]), false, 'on the side of the viewer');
  assert.deepEqual([true, false].map(hides => heightFrom(between, SIDES, [1, 0], INNER, hides)), [HIDING, INNER]);
});
