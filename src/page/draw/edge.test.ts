import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../testing.ts';
import type { Point, Rect } from '../../plan/types.ts';
import type { Press } from '../pointer.ts';
import { page } from '../state.ts';
import { between, pushAt, slidingAlong } from './edge.ts';
import { openHome, testPicture, type TestPicture } from './testing.ts';

const PHONE: Rect = [0, 58, 390, 460];

test('near the edge the plan slides, and the nearer the faster', () => {
  const start: Point = [200, 250], at = (x: number, y: number): Point => pushAt([x, y], start, PHONE);
  assert.deepEqual(at(200, 250), [0, 0]); assert.deepEqual(at(350, 100), [0, 0]);
  assert.deepEqual(at(366, 250), [0, 0], 'here is the last wall of a home that fills the window');
  const [near] = at(372, 250), [nearer] = at(385, 250);
  assert.ok(near > 0 && nearer > near && nearer <= 1); assert.deepEqual(at(500, 250), [1, 0], 'over a panel it does not become faster');
  assert.ok(at(5, 250)[0] < 0 && at(200, 60)[1] < 0 && at(200, 455)[1] > 0);
});

test('whoever begins near the edge and pulls away from it does not move the plan', () => {
  const start: Point = [372, 250];
  assert.deepEqual(pushAt([372, 250], start, PHONE), [0, 0]); assert.deepEqual(pushAt([340, 300], start, PHONE), [0, 0]);
  assert.ok(pushAt([385, 250], start, PHONE)[0] > 0);
});

test('every panel belongs to the side where it leaves the most, and the small places at the lower edge do not cut the window in two', () => {
  const bar: Rect = [24, 20, 340, 72], sheet: Rect = [24, 88, 336, 640], places: Rect = [512, 812, 928, 876];
  assert.deepEqual(between([bar, sheet, places], 1440, 900), [336, 72, 1440, 812]);
  assert.deepEqual(between([[10, 10, 380, 58], [0, 460, 390, 781], [0, 781, 390, 844]], 390, 844), [0, 58, 390, 460]);
  assert.deepEqual(between([], 800, 600), [0, 0, 800, 600]);
});

const press = (x: number, y: number): Press => ({ x, y, point: [x, y], hit: null, touch: true, shift: false });

test('what is held goes on under a finger that rests at the edge, until it is let go', async () => {
  openHome([50, 50, 350, 250]); const seen: Point[] = [], from = testPicture();
  let ended = 0;
  const grip = slidingAlong({ moves: null, move: p => { seen.push([...p.point!] as Point); }, end: () => { ended++; }, cancel: () => undefined }, press(200, 150), from.slides);
  assert.equal(grip.moves, null);
  grip.move(press(398, 150)); for (let i = 0; i < 10; i++) from.next();
  assert.ok(from.at()[0] > 205 && from.at()[1] === 150, `the plan has slid to ${from.at().join()}`);
  assert.equal(seen.length, 11); assert.ok(seen.every(([x], i) => !i || x > seen[i - 1][0])); assert.equal(seen.at(-1)![0], Math.round(398 + from.at()[0] - 200));
  grip.move(press(200, 150)); const rests = from.at(); for (let i = 0; i < 5; i++) from.next();
  assert.deepEqual(from.at(), rests, 'away from the edge it stands still');
  grip.move(press(398, 150)); grip.end(press(398, 150)); const last = seen.length; await from.later();
  assert.equal(ended, 1); assert.equal(seen.length, last, 'nothing moves any more');
});

test('a home that was seen whole is shown whole again, and one that somebody has brought near stays where it is', async () => {
  const pull = async (home: Rect, far: number): Promise<TestPicture> => {
    openHome(home);
    const from = testPicture(), grip = slidingAlong({ move: () => undefined, end: () => undefined, cancel: () => undefined }, press(200, 150), from.slides);
    grip.move(press(far, 150)); from.next(); from.next(); grip.cancel();
    await from.later();
    return from;
  };
  const back = await pull([50, 50, 350, 250], 398);
  assert.equal(back.flights, 1); assert.deepEqual(back.view(), { left: 160, top: 75, scale: 0.5 }); assert.equal(page.getState().held, false);
  assert.equal((await pull([50, 50, 350, 250], 300)).framed, 0, 'the plan has not slid');
  assert.equal((await pull([-300, 50, 350, 250], 398)).framed, 0);
});

test('a pull that makes the home too large for the window ends with the whole home, too', async () => {
  openHome([50, 50, 350, 250]);
  const from = testPicture(), grip = slidingAlong({ move: () => undefined, end: () => { openHome([50, 50, 450, 250]); }, cancel: () => undefined }, press(200, 150), from.slides);
  grip.move(press(300, 150)); from.next(); grip.end(press(300, 150)); await from.later();
  assert.equal(from.flights, 1);
});
