import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../testing.ts';
import { moveWall } from '../../plan/edit.ts';
import type { FlatView } from '../flat.ts';
import { home, page, take, undo } from '../state.ts';
import { desk } from './desk.ts';
import { openHome, testPicture } from './testing.ts';
import { isWhole, showWhole, stayWhole, type Scene } from './whole.ts';

const EAST = 1, wider = (by: number): void => { take(moveWall(home.getState().plan, 'a', EAST, by)); };
const isNear = (seen: FlatView, wanted: FlatView): void => { for (const key of ['left', 'top', 'scale'] as const) assert.ok(Math.abs(seen[key] - wanted[key]) < 1e-6, `${key}: ${seen[key]} and not ${wanted[key]}`); };

test('a home that a typed size makes larger than the window is shown whole again, and so is one that comes back with undo', async () => {
  openHome([50, 50, 350, 250]); const from = testPicture(), stop = stayWhole(from.slides);
  wider(40); await from.later(); assert.equal(from.framed, 0, 'it still fits');
  wider(100); await from.later();
  assert.equal(from.flights, 1); assert.deepEqual(from.view(), { left: 160, top: 75, scale: 0.5 }); assert.equal(page.getState().held, false); assert.equal(desk.getState().goesBack, false);
  stop();
  openHome([50, 50, 350, 250]); const again = testPicture(), stopAgain = stayWhole(again.slides);
  desk.setState({ view: null }); wider(100); desk.setState({ view: again.view() }); undo(); await again.later(); assert.equal(again.flights, 0, 'a smaller one');
  home.getState().redo(); await again.later(); assert.equal(again.flights, 1);
  stopAgain();
});

test('it stays where it is when somebody has brought it near, holds something, or opens another one', async () => {
  openHome([-300, 50, 350, 250]); const near = testPicture(), stop = stayWhole(near.slides);
  wider(100); await near.later(); assert.equal(near.framed, 0);
  openHome([50, 50, 350, 250]); openHome([50, 50, 900, 250]); await near.later(); assert.equal(near.framed, 0, 'the page itself shows another home');
  openHome([50, 50, 350, 250]); page.setState({ held: true }); wider(100); await near.later(); assert.equal(near.framed, 0);
  page.setState({ held: false });
  stop();
});

test('until the flight begins every picture is the one that was there, although the page wants to show what was built', async () => {
  for (const pointer of [false, true]) {
    openHome([50, 50, 350, 250]); const from = testPicture(), { moveCamera, picture } = from.slides, last = from.view(), seen: FlatView[] = [];
    const cut = (): void => { if (!page.getState().held) void moveCamera({ at: [900, 0] }, 0); }, stop = desk.subscribe(d => { if (d.view && !from.flights) seen.push(d.view); });
    void showWhole({ ...from.slides, moveCamera: (to, seconds) => { if (seconds) seen.push(from.view()); return moveCamera(to, seconds); } });
    // what was built is selected with the same click, and its card opens one picture later, or three
    cut(); picture(pointer ? () => { picture(() => { picture(cut); }); } : cut);
    // a pointer is let go twice
    if (pointer) { await Promise.resolve(); page.setState({ held: false }); }
    await from.later(); stop();
    assert.equal(from.flights, 1); assert.ok(seen.length > 3); for (const view of seen) isNear(view, last);
    assert.deepEqual(from.view(), { left: 160, top: 75, scale: 0.5 }); assert.equal(page.getState().held, false);
  }
});

test('on a low phone the engine lets the home run under the panels, and there it counts as whole', async () => {
  // between the small window and the sheet 150 pixels are left, and the engine takes 240
  const low = testPicture(), scene: Scene = { ...low.slides, free: () => [10, 75, 390, 225] }, canSeeAll = (): boolean => isWhole(scene, home.getState().home, low.view());
  openHome([50, 10, 350, 290]); assert.equal(canSeeAll(), false);
  openHome([50, 40, 350, 260]); assert.equal(canSeeAll(), true);
  const stop = stayWhole(scene);
  wider(100); await low.later(); assert.equal(low.flights, 1, 'and is shown whole again after it has grown');
  stop();
});

test('only one way back at a time', async () => {
  openHome([50, 50, 350, 250]); const from = testPicture();
  void showWhole(from.slides); void showWhole(from.slides); await from.later();
  assert.equal(from.flights, 1);
});

test('a size that was far too large by mistake leaves no tiny home behind when it is corrected', async () => {
  openHome([50, 50, 3950, 250]); const from = testPicture(), stop = stayWhole(from.slides), far = { left: 0, top: 100, scale: 0.1 };
  desk.setState({ view: far }); wider(-1000); await from.later(); assert.equal(from.flights, 0, 'a little smaller is no reason to move the picture');
  openHome([50, 50, 3950, 250]); desk.setState({ view: far }); wider(-3400); await from.later(); assert.equal(from.flights, 1);
  // somebody has moved away from the home, to have more room around it
  openHome([50, 50, 750, 250]); desk.setState({ view: far }); wider(-100); await from.later(); assert.equal(from.flights, 1);
  stop();
});
