import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homeOf } from '../plan/derive.ts';
import { box, fixture, plan, room } from '../plan/testing.ts';
import type { PlanFixture } from '../plan/types.ts';
import { showerScreens } from './fixtures.ts';

/** The glass in front of a shower at the south wall of a bathroom of 160 by 220 cm, from left to right in centimetres. */
const glass = (width: number, ...others: PlanFixture[]): number[][] => {
  const home = homeOf(plan({ rooms: [room('bath', box(0, 0, 160, 220))], fixtures: [fixture('rain', 'shower', [0, 130], [width, 90], 'south'), ...others] }));
  return showerScreens(home, home.fixtures.find(f => f.id === 'rain')!).filter(([x0, , x1]) => x1 - x0 > 0.02).map(([x0, , x1]) => [Math.round(x0 * 100), Math.round(x1 * 100)]);
};

test('the glass of a shower leaves the entrance open where somebody can step in: not behind the toilet, not behind the basin', () => {
  const toilet = (x: number, y = 60) => fixture('wc', 'toilet', [x, y], [40, 68], 'north'), basin = (width: number) => fixture('basin', 'basin', [0, 80], [width, 48], 'west');
  assert.deepEqual(glass(160), [[0, 104]], 'nothing stands in front');
  assert.deepEqual(glass(160, toilet(0)), [[0, 104]], 'the toilet is in nobody\'s way');
  assert.deepEqual(glass(160, toilet(120, 0)), [[0, 104]], 'it stands further away');
  assert.deepEqual(glass(160, toilet(120)), [[0, 64], [120, 160]], 'the entrance moves beside it');
  assert.deepEqual(glass(160, toilet(120), basin(70)), [[0, 70], [126, 160]], 'the way between both is narrower than the entrance');
  // at an open side the glass goes around the corner, and the entrance is at the wall
  assert.deepEqual(glass(100), [[56, 100]]);
  assert.deepEqual(glass(100, toilet(0)), [[0, 40]], 'nobody needs a strip of 4 cm at the corner');
  assert.deepEqual(glass(60, toilet(0)), [], 'a small shower is open at the front');
});
