import '../testing.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partOf } from './near.ts';

test('a small room is shown whole, wherever something in it stands', () => {
  assert.deepEqual(partOf([100, 50, 420, 380], [110, 60]), [100, 50, 420, 380]);
});

test('of a large room the part around the new piece is shown, and nothing beside the room', () => {
  assert.deepEqual(partOf([0, 0, 1000, 700], [500, 300]), [275, 75, 725, 525]);
  assert.deepEqual(partOf([0, 0, 1000, 700], [980, 10]), [550, 0, 1000, 450], 'in the corner');
  assert.deepEqual(partOf([0, 0, 1000, 300], [20, 150]), [0, 0, 450, 300], 'a long and narrow one');
});
