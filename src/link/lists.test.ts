import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as lists from './lists.ts';
import { checkSum } from './text.ts';
import { DOOR_KINDS, FIXTURE_KINDS, ROOM_USES, SIDES } from '../plan/types.ts';
import { LIGHTING } from '../design/types.ts';
import { CATALOG, partsOf } from '../furniture/catalog.ts';
import { surfacesOf } from '../geometry/surfaces.ts';
import { MATERIALS } from '../materials/library.ts';
import { homeOf } from '../plan/derive.ts';
import { box, plan, room, twoRooms } from '../plan/testing.ts';
import { openSample, SAMPLES } from '../samples/index.ts';

/** How many names each list has, and the check sum of all of them in their order. */
const PINNED: Record<keyof typeof lists, [count: number, sum: number]> = {
  USES: [16, 0xb56fdf61],
  DOORS: [3, 0x4fd23801],
  FIXTURES: [5, 0xa21250c8],
  SIDES: [4, 0xec9f0d8a],
  TIMES: [3, 0x23b43066],
  PATTERNS: [4, 0x95d0fcc7],
  ITEMS: [54, 0x970c3193],
  MATERIALS: [52, 0xc9c05efc],
  PARTS: [49, 0x48f76827],
};

test('no name in a list ever moves: links that people have sent would show something else', () => {
  assert.deepEqual(Object.keys(PINNED).sort(), Object.keys(lists).sort());
  for (const [list, [count, sum]] of Object.entries(PINNED) as [keyof typeof lists, [number, number]][]) {
    const names: readonly string[] = lists[list];
    assert.equal(checkSum(new TextEncoder().encode(names.slice(0, count).join())), sum, `${list}: put the first ${count} names back as they were. New names go to the end.`);
    assert.equal(names.length, count, `${list} has new names at its end. That is fine: pin them too, with their new count and check sum.`);
    assert.equal(new Set(names).size, count, `${list}: a name stands there twice`);
  }
});

test('every kind of room, door, furniture, material and part has a place in the lists', () => {
  // a name without a place still works, but it is written out in every link
  const missing = (names: readonly string[], list: readonly string[]) => [...new Set(names)].filter(name => !list.includes(name));
  assert.deepEqual(missing(ROOM_USES, lists.USES), []);
  assert.deepEqual(missing(DOOR_KINDS, lists.DOORS), []);
  assert.deepEqual(missing(FIXTURE_KINDS, lists.FIXTURES), []);
  assert.deepEqual(missing(SIDES, lists.SIDES), []);
  assert.deepEqual(missing(Object.keys(LIGHTING), lists.TIMES), []);
  assert.deepEqual(missing(MATERIALS.flatMap(m => m.pattern ?? []), lists.PATTERNS), []);
  assert.deepEqual(missing(CATALOG.map(c => c.id), lists.ITEMS), []);
  assert.deepEqual(missing(MATERIALS.map(m => m.id), lists.MATERIALS), []);
  assert.deepEqual(missing(CATALOG.flatMap(partsOf), lists.PARTS), []);
  // from the third wall to the same side on, a wall is written out: only rooms with many corners have one
  const homes = [twoRooms(), plan({ rooms: [room('a', box(0, 0, 400, 300), { use: 'terrace' })] }), ...SAMPLES.map(s => openSample(s.id).plan)].map(homeOf);
  const parts = homes.flatMap(home => [...surfacesOf(home).values()].filter(s => s.editable).map(s => s.id.slice(s.id.indexOf('.') + 1)));
  assert.deepEqual(missing(parts.filter(part => !/-([3-9]|\d\d+)$/.test(part)), lists.PARTS), []);
});
