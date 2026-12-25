import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../testing.ts';
import type { Rect } from '../../plan/types.ts';
import { nameIn } from './names.ts';
import { wide } from './shapes.ts';

const LETTERS = { name: 21, area: 15.5 }, ON_PHONE = { name: 14, area: 12 };

test('a name stands in the middle of its room, and the area below it', () => {
  const at = nameIn([0, 0, 400, 300], 'Living room', '20.3 m²', LETTERS, [])!;
  assert.deepEqual([at.x, at.size, at.area, at.turned], [200, 21, true, false]);
  assert.ok(Math.abs(at.y - 21 * 0.35 - 150) < 0.01, 'its letters stand on the middle line');
});

test('a name gives way to an open door, but not farther than it has to', () => {
  const door: Rect = [160, 90, 300, 200], at = nameIn([0, 0, 400, 300], 'Kitchen', '10.5 m²', LETTERS, [door])!;
  const [w, h] = [wide('Kitchen') * at.size, at.size * 2.25];
  const lies: Rect = [at.x - w / 2, at.y - h / 2, at.x + w / 2, at.y + h / 2];
  assert.ok(lies[2] <= door[0] || lies[0] >= door[2] || lies[3] <= door[1] || lies[1] >= door[3], lies.join());
  assert.ok(Math.hypot(at.x - 200, at.y - 150) < 130);
});

test('a smaller name that stands straight is better than a large one on its side', () => {
  const at = nameIn([0, 0, 67, 90], 'Bathroom', '4.3 m²', ON_PHONE, [[0, 8, 30, 38]])!;
  assert.equal(at.turned, false); assert.ok(at.size < 14 && at.size > 12); assert.equal(at.area, true);
});

test('a name may lie over an open door, but a tape or a label would cut it in two: then it is left out', () => {
  const room: Rect = [0, 0, 60, 90], everything: Rect = [0, 0, 60, 90];
  assert.deepEqual([nameIn(room, 'Bathroom', '4.3 m²', ON_PHONE, [everything])?.turned, nameIn(room, 'Bathroom', '4.3 m²', ON_PHONE, [], [everything])], [false, null]);
  // wherever the tape lies, the name does not touch it
  for (let tape = 74; tape < 130; tape++) {
    const beside = nameIn([0, 0, 200, 90], 'Bathroom', '4.3 m²', ON_PHONE, [[0, 0, 200, 90]], [[tape, 0, 200, 90]])!;
    assert.ok(beside.turned || beside.x + (wide('Bathroom') * beside.size) / 2 <= tape - 4, `${tape}: ${beside.x}`);
  }
});

test('in a narrow corridor the name is turned, in a flat one it stands alone, in a tiny room it is smaller, and where it could not be read it is left out', () => {
  const corridor = nameIn([0, 0, 44, 300], 'Corridor', '4.0 m²', ON_PHONE, [])!, flat = nameIn([0, 0, 300, 26], 'Corridor', '4.0 m²', ON_PHONE, [])!;
  assert.deepEqual([corridor.turned, corridor.area, corridor.size], [true, true, 14]);
  assert.deepEqual([flat.turned, flat.area, flat.size], [false, false, 14]);
  const store = nameIn([0, 0, 52, 30], 'Storage', '1.4 m²', ON_PHONE, [])!;
  assert.ok(store.size < 14 && store.size >= 10); assert.equal(store.area, false);
  assert.equal(nameIn([0, 0, 20, 18], 'Storage', '0.4 m²', ON_PHONE, []), null);
});
