import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Rect } from '../fit/types.ts';
import { dice } from '../plan/testing.ts';
import { apart, type Post } from './apart.ts';

/** Pixels, as on a phone. */
const HIGH = 21, PHONE: Rect = [0, 0, 390, 664];
const post = (x: number, y: number, width = 58): Post => ({ foot: [x, y], width, height: 22 });
/** Where the signs are in the end: left, top, right, bottom. */
const signs = (posts: Post[], others: readonly Rect[] = [], frame = PHONE): Rect[] => apart(posts, HIGH, frame, others).map(({ right, up }, i) => {
  const { foot: [x, y], width, height } = posts[i];
  return [x + right - width / 2, y - HIGH - up - height, x + right + width / 2, y - HIGH - up];
});
/** The signs that nobody can read, because something else lies over them, or because they are not in the window. */
const unreadable = (all: Rect[], others: readonly Rect[] = [], [width, height] = [PHONE[2], PHONE[3]]): number[] => all.flatMap(([left, top, right, bottom], i) => (
  left < 0 || top < 0 || right > width || bottom > height
    || [...all.filter((_, other) => other !== i), ...others].some(([x0, y0, x1, y1]) => left < x1 && x0 < right && top < y1 && y0 < bottom) ? [i] : []
));

test('signs that do not touch each other stay where they are', () => {
  assert.deepEqual(apart([post(100, 200), post(160, 200), post(100, 230)], HIGH, PHONE, []), Array(3).fill({ right: 0, up: 0 }));
});

test('two signs over each other: the one in front stays, and the other one goes as little as possible', () => {
  // 4 pixels too close at the side, and 12 in height
  assert.deepEqual(apart([post(154, 200), post(100, 210)], HIGH, PHONE, []), [{ right: 5, up: 0 }, { right: 0, up: 0 }]);
  assert.deepEqual(apart([post(100, 210), post(46, 200)], HIGH, PHONE, []), [{ right: 0, up: 0 }, { right: -5, up: 0 }]);
  assert.deepEqual(apart([post(100, 200), post(139, 200)], HIGH, PHONE, []), [{ right: 0, up: 0 }, { right: 20, up: 0 }]);
  // aside it would leave its post
  assert.deepEqual(apart([post(102, 200), post(100, 210)], HIGH, PHONE, []), [{ right: 0, up: 13 }, { right: 0, up: 0 }]);
});

test('where the bar at the top is in the way, the sign hangs below its place', () => {
  const others: Rect[] = [[10, 10, 380, 58]];
  assert.deepEqual(apart([post(100, 95)], HIGH, PHONE, others), [{ right: 0, up: -64 }]);
  assert.deepEqual(signs([post(100, 95)], others), [[71, 116, 129, 138]]);
  // and the next one hangs below it
  assert.deepEqual(signs([post(100, 95), post(102, 90)], others), [[71, 116, 129, 138], [73, 139, 131, 161]]);
});

test('at the edge of the window the sign stays in the picture', () => {
  assert.deepEqual(apart([post(20, 200), post(372, 200)], HIGH, PHONE, []), [{ right: 10, up: 0 }, { right: -12, up: 0 }]);
});

test('a seat that lies under the card, or outside of the window, keeps its sign with it', () => {
  assert.deepEqual(apart([post(100, 210), post(100, 640), post(-40, 300)], HIGH, PHONE, [[0, 204, 390, 664]]), Array(3).fill({ right: 0, up: 0 }));
});

test('eight seats in one room on the smallest phone: every number can be read', () => {
  const small: Rect = [0, 0, 360, 640], others: Rect[] = [[10, 10, 350, 58], [0, 197, 360, 640]];
  const all = [post(141, 133, 55), post(163, 107), post(219, 136, 57), post(170, 153, 56), post(189, 151, 56), post(142, 152, 61), post(184, 101, 56), post(224, 117, 59)];
  assert.equal(unreadable(all.map(({ foot: [x, y], width }) => [x - width / 2, y - 43, x + width / 2, y - 21]), others, [360, 640]).length, 8);
  assert.deepEqual(unreadable(signs(all, others, small), others, [360, 640]), []);
});

test('a seat just below the upper edge of the card: its sign stands above the edge', () => {
  const card: Rect = [0, 204, 390, 664];
  assert.deepEqual(signs([post(218, 234)], [card]), [[189, 181, 247, 203]]);
  assert.deepEqual(unreadable(signs([post(218, 234), post(158, 223), post(200, 236)], [card]), [card]), []);
});

test('the one that finds no place left chooses first the next time', () => {
  // the same seats from another side: chosen from front to back, nothing in the window would be left for the first one here
  const others: Rect[] = [[10, 10, 380, 58], [0, 204, 390, 664]];
  const all = [post(181, 98, 55), post(220, 113), post(176, 156, 57), post(153, 119, 56), post(155, 133, 56), post(155, 99, 61), post(229, 130, 56), post(204, 161, 59)];
  assert.deepEqual(unreadable(signs(all, others), others), []);
});

test('without any free place the sign stays in the window and covers as little as possible', () => {
  // between the bar and the card there is room for the place, but not for its sign. Above the bar 10 of its 22 pixels are free
  assert.deepEqual(signs([post(100, 80)], [[0, 11, 390, 70], [0, 90, 390, 664]]), [[71, 1, 129, 23]]);
  // three signs for two free places
  const crowd = signs([post(100, 80), post(100, 81), post(100, 82)], [[0, 120, 390, 664]]);
  assert.deepEqual(crowd.filter(([left, top, right, bottom]) => left < 0 || top < 0 || right > 390 || bottom > 664), []);
});

test('in 500 heaps no sign lies over another one, and each one still stands on its post or hangs from it', () => {
  let moved = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const roll = dice(seed * 7919), posts = Array.from({ length: roll(2, 6) }, () => post(roll(120, 260), roll(130, 190), roll(48, 62))), steps = apart(posts, HIGH, PHONE, []);
    assert.deepEqual(unreadable(signs(posts)), [], `seed ${seed}`);
    steps.forEach(({ right, up }, i) => assert.ok(Math.abs(right) <= posts[i].width / 2 - 4 && (up >= 0 || up <= -(2 * HIGH + 22)), `seed ${seed}: ${right}, ${up}`));
    moved += steps.filter(({ right, up }) => right || up).length;
  }
  assert.ok(moved > 500, `only ${moved} had to move`);
});
