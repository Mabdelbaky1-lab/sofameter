// Four corners of two equal halls: the longest piece that gets round, in whole centimetres, without the 5 cm for hands. It is the larger of
// 2.828 x hall - 2 x depth and the hall itself. (The second one is exactly 162.8 cm: 162 gets round, 163 does not.)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { solve } from '../../src/fit/solve.ts';
import { corner } from './homes.ts';

test('the longest piece round a corner of two equal halls', () => {
  for (const [hall, depth, longest] of [[120, 70, 199], [100, 60, 162], [110, 85, 141], [90, 85, 90]]) {
    const gets = (length: number) => (solve(corner(hall, { length, depth, height: 70 })).spare ?? -1) >= 0;
    assert.deepEqual([gets(longest), gets(longest + 1)], [true, false], `hall ${hall}, depth ${depth}`);
  }
});
