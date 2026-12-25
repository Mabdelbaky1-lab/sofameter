import assert from 'node:assert/strict';
import { test } from 'node:test';
import { box, plan, room } from '../../plan/testing.ts';
import type { Plan, Point, Rect } from '../../plan/types.ts';
import { handleAt, pulledRect, pulledRoom, pulledWall } from './pull.ts';

const walls = { outer: 15, inner: 15 };
const one = (): Plan => plan({ walls, rooms: [room('a', box(0, 0, 403, 300))] });
const rect = (home: Plan, from: Point, to: Point, step = 10): Rect => pulledRect(home, from, to, { step, reach: 15 }).rect;

test('the size of a room grows in steps of ten centimetres, wherever it begins', () => {
  assert.deepEqual(rect(plan({ walls }), [3, 4], [352, 247]), [0, 0, 350, 250]);
  // beside another room it begins one wall away, and not on a round number
  assert.deepEqual(rect(one(), [425, 1], [774, 213]), [418, 0, 778, 210]);
  assert.deepEqual(rect(one(), [425, 1], [774, 213], 1), [418, 0, 774, 213], 'with Shift every centimetre counts');
});

test('it can be pulled in every direction', () => {
  assert.deepEqual(rect(plan({ walls }), [500, 500], [147, 262]), [150, 260, 500, 500]);
  const { corner } = pulledRect(plan({ walls }), [500, 100], [147, 262], { step: 10, reach: 15 });
  assert.deepEqual(corner, [150, 260], 'the corner at the pointer');
});

test('sides that come close to other rooms join them, or stand in line with them', () => {
  assert.deepEqual(rect(one(), [409, 8], [700, 291]), [418, 0, 698, 300]);
  assert.deepEqual(rect(one(), [100, 324], [395, 497]), [100, 315, 403, 495]);
});

test('two rooms that are drawn close to each other have a wall between them, also when the pointer was on the wall', () => {
  for (const x of [396, 403, 410, 418, 425]) assert.equal(rect(one(), [x, 0], [800, 300])[0], 418, `from ${x}`);
  for (const x of [396, 410, 425]) assert.equal(rect(one(), [800, 0], [x, 300])[0], 418, `to ${x}`);
  const yard = plan({ walls: { outer: 25, inner: 10 }, rooms: [room('y', box(0, 0, 400, 300), { use: 'courtyard' })] });
  for (const x of [390, 405, 430]) assert.equal(rect(yard, [x, 0], [800, 300])[0], 425, 'beside the courtyard it is the thick one');
});

test('no side becomes shorter than a room can be, as soon as one of them is long enough', () => {
  assert.deepEqual(rect(plan({ walls }), [0, 0], [300, 12]), [0, 0, 300, 60]);
  assert.deepEqual(rect(plan({ walls }), [0, 100], [300, 88]), [0, 40, 300, 100], 'it grows to the side where it was pulled');
  assert.deepEqual(pulledRect(plan({ walls }), [0, 0], [40, 30], { step: 10, reach: 15 }), { rect: [0, 0, 40, 30], corner: [40, 30], free: true, small: true });
});

test('it is known when it lies on another room', () => {
  const free = (from: Point, to: Point): boolean => pulledRect(one(), from, to, { step: 10, reach: 15 }).free;
  assert.equal(free([300, 200], [600, 500]), false);
  assert.equal(free([418, 0], [600, 300]), true);
  const corner = plan({ walls, rooms: [room('l', [[0, 0], [400, 0], [400, 100], [100, 100], [100, 400], [0, 400]])] });
  assert.equal(pulledRect(corner, [115, 115], [400, 400], { step: 10, reach: 15 }).free, true, 'in the corner of another one');
});

test('a wall is pulled in steps of its room, and joins other walls', () => {
  const home = plan({ walls, rooms: [room('a', box(0, 0, 403, 300)), room('b', box(0, 315, 350, 500))] });
  assert.equal(pulledWall(home, 'a', 1, 44, { step: 10, reach: 15 }), 47, 'to 4.50 m');
  assert.equal(pulledWall(home, 'a', 1, -60, { step: 10, reach: 15 }), -53, 'in line with the room below');
  assert.equal(pulledWall(home, 'a', 1, 44, { step: 1, reach: 15 }), 44);
  assert.equal(pulledWall(home, 'a', 3, 24, { step: 10, reach: 15 }), 23, 'to 3.80 m, from the left');
});

test('a wall between two rooms moves with both of them, by as little as ten centimetres', () => {
  const home = plan({ walls, rooms: [room('a', box(0, 0, 400, 300)), room('b', box(415, 0, 800, 300))] });
  for (const by of [10, 20, -10, 30]) assert.equal(pulledWall(home, 'a', 1, by + 2, { step: 10, reach: 15 }), by);
  assert.equal(pulledWall(home, 'b', 3, 12, { step: 10, reach: 15 }), 15, 'b was 3.85 m wide, and is 3.70 m now');
});

test('a room that is moved joins other rooms with a wall, too', () => {
  const home = plan({ walls, rooms: [room('a', box(0, 0, 400, 300)), room('b', box(600, 20, 800, 300))] });
  assert.deepEqual(pulledRoom(home, 'b', -195, -14, { step: 10, reach: 15 }), [-185, -20]);
  assert.deepEqual(pulledRoom(home, 'b', -204, -14, { step: 10, reach: 15 }), [-185, -20], 'not into the wall');
  assert.deepEqual(pulledRoom(home, 'b', 52, 197, { step: 10, reach: 15 }), [50, 200]);
});

test('handles are found with a finger, and leave room to take hold of a small room', () => {
  const home = box(0, 0, 400, 300);
  assert.equal(handleAt(home, [200, -30], 2), 0); assert.equal(handleAt(home, [430, 160], 2), 1); assert.equal(handleAt(home, [200, 270], 2), 2);
  assert.equal(handleAt(home, [120, 0], 2), null, 'beside the handle'); assert.equal(handleAt(home, [200, 150], 2), null);
  assert.equal(handleAt(box(0, 0, 100, 100), [50, 50], 2), null, 'the middle of a small room moves it');
  assert.equal(handleAt(box(0, 0, 100, 100), [50, 90], 2), 2);
  assert.equal(handleAt(box(0, 0, 60, 100), [30, 98], 2), null, 'a side that is shorter than its handle has none');
});
