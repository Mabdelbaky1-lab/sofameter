import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startIn } from './start.ts';
import { homeOf } from '../../../plan/derive.ts';
import { setStart } from '../../../plan/edit.ts';
import { box, door, plan, room, twoRooms } from '../../../plan/testing.ts';

test('somebody comes in through the door of the room and looks into it', () => {
  // the door between the two rooms stands in the wall at x = 300, 80 to 170 from the north
  assert.deepEqual(startIn(homeOf(twoRooms()), 'left'), { at: [240, 125], look: 270 }, 'to the west');
});

test('the front door comes before any other door', () => {
  assert.deepEqual(startIn(homeOf(twoRooms()), 'right'), { at: [550, 190], look: 0 }, 'to the north, 60 cm from the front door');
});

test('in a small room the step inside is smaller, and without a door it begins at the narrow side', () => {
  const small = plan({ rooms: [room('wc', box(0, 0, 90, 80), { use: 'bathroom' }), room('hall', box(100, 0, 300, 80), { use: 'hall' })], doors: [door('d', [100, 10], [100, 70], { opens: 'west' })] });
  assert.deepEqual(startIn(homeOf(small), 'wc'), { at: [45, 40], look: 270 });
  const shut = plan({ rooms: [room('long', box(0, 0, 200, 700), { use: 'hall' }), room('wide', box(300, 0, 900, 300), { use: 'living' })] });
  assert.deepEqual(startIn(homeOf(shut), 'long'), { at: [100, 60], look: 180 }, 'to the south'); assert.deepEqual(startIn(homeOf(shut), 'wide'), { at: [360, 150], look: 90 }, 'to the east');
});

test('a door into a narrow part of the room does not lead into the wall behind it', () => {
  // a passage 60 cm wide at the west side of a large room, with the door in its long wall
  const bent = plan({ rooms: [room('bent', [[0, 0], [60, 0], [60, 300], [500, 300], [500, 700], [0, 700]], { use: 'living' })], doors: [door('d', [60, 50], [60, 140], { opens: 'west' })] });
  const { at: [x, y] } = startIn(homeOf(bent), 'bent'); assert.ok(x > 0 && x < 500 && y > 0 && y < 700); assert.deepEqual(homeOf(setStart(bent, startIn(homeOf(bent), 'bent')).plan).start.position, [x / 100, y / 100]);
});

test('the walk then really starts there', () => {
  const before = twoRooms(), start = startIn(homeOf(before), 'left'), after = homeOf(setStart(before, start).plan);
  assert.deepEqual(after.start.position, [2.4, 1.25]); assert.equal(after.start.yaw, -270);
});
