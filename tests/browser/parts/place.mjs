// The small place of tests/pages/example.tsx inside the real page: what a hand does to the picture, and homes that are removed.
import assert from 'node:assert/strict';
import { freshItem } from '../../../src/core/store.ts';
import { say } from '../../../src/page/texts.ts';
import { pause } from '../driver.mjs';

const CTRL = 2, t = (key, values) => say('en', key, values);
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** Two rooms side by side, with a wall of ten centimetres between them. */
const ROOMS = [{ id: 'left', use: 'kitchen', corners: box(0, 0, 300, 250) }, { id: 'right', use: 'living', corners: box(310, 0, 700, 250) }];
const SOFA = { ...freshItem('sofa-2'), id: 'sofa', position: [1.5, 0, 1.25] };

export default async function ({ part, open, trial, ready, DEVICES }) {
  let built = null;
  const openPlace = async options => {
    const page = await open('', options, await (built ??= trial('place')));
    page.show = (name = '', furniture = []) => page.run((rooms, n, pieces) => {
      const { getState } = window.planner.home, { plan, designs, pictures } = getState().homeFile();
      getState().openHome({ plan: { ...plan, name: n, rooms, doors: [], windows: [], fixtures: [], checks: [], start: undefined }, designs: [{ ...designs[0], surfaces: {}, furniture: pieces, openDoors: [] }], pictures });
    }, ROOMS, name, furniture);
    page.corner = id => page.run(i => window.planner.home.getState().plan.rooms.find(r => r.id === i).corners[0], id);
    page.steps = () => page.state('past.length');
    /** Two opposite corners of the home, in the window: they move when the camera does. */
    page.corners = async () => [...(await page.at(0, 0)), ...(await page.at(700, 250))].map(Math.round);
    page.title = () => page.run(() => document.querySelector('.names bdi').textContent);
    await page.show();
    // with walls of full height nobody sees the floor of a small room
    await page.run(() => { const { page } = window.planner; page.setState({ settings: { ...page.getState().settings, walls: 'low' } }); }); await page.settled();
    return page;
  };
  /** The room on the left is selected, and a sofa stands in the middle of it. */
  const withSofa = async page => {
    await page.show('', [SOFA]); await page.run(() => { window.planner.home.getState().select({ kind: 'surface', id: 'left.floor' }); }); await page.settled();
  };
  /** The mouse at a point of the plan. */
  const mouse = async (page, type, x, y) => { await page.mouse(type, ...(await page.at(x, y))); await pause(20); };
  const near = ([x, y], [a, b], why) => assert.ok(Math.hypot(x - a, y - b) <= 3, `${why}: ${x}, ${y} instead of ${a}, ${b}`);

  await part('hand', 'something is dragged: it is one step, the home stands still, and what does not work is said while it happens', async () => {
    for (const place of ['draw', 'furnish']) {
      const page = await openPlace();
      await page.clickOn('.modes button', t(`mode.${place}`)); await page.settled();
      await page.click(...(await page.at(150, 125))); await page.until(() => !!document.querySelector('.sheet')); await page.settled();
      assert.equal(await page.state('selection.id'), 'left.floor', 'a click selects');

      const corners = await page.corners();
      await page.drag(await page.at(150, 125), await page.at(90, 165)); await page.settled();
      near(await page.corner('left'), [-60, 40], `${place}: the room follows the pointer`); assert.equal(await page.steps(), 1); assert.deepEqual(await page.corners(), corners, 'the camera has not heard of it');
      await page.press('KeyZ', 'z', CTRL); assert.deepEqual(await page.corner('left'), [0, 0]); await page.settled();

      // over the other room and back again
      const held = () => page.run(() => window.planner.page.getState().held);
      await mouse(page, 'mousePressed', 150, 125); await mouse(page, 'mouseMoved', 120, 125); assert.ok(await held()); assert.equal(await page.said(), '');
      await mouse(page, 'mouseMoved', 260, 125); assert.match(await page.said(), new RegExp(t('error.plan'))); near(await page.corner('left'), [-30, 0], 'the last place where it can be');
      await mouse(page, 'mouseMoved', 110, 125); assert.equal(await page.said(), '', 'the words go with the trouble');
      await mouse(page, 'mouseReleased', 110, 125); near(await page.corner('left'), [-40, 0], 'where it was put down'); assert.equal(await held(), false); assert.equal(await page.steps(), 1);
      await page.press('KeyZ', 'z', CTRL); await page.settled();

      // Esc puts it back, and lets nothing else go
      await mouse(page, 'mousePressed', 150, 125); await mouse(page, 'mouseMoved', 90, 125); near(await page.corner('left'), [-60, 0], 'on its way');
      await page.press('Escape'); assert.deepEqual(await page.corner('left'), [0, 0]); assert.equal(await held(), false);
      await mouse(page, 'mouseMoved', 60, 125); await mouse(page, 'mouseReleased', 60, 125); assert.deepEqual(await page.corner('left'), [0, 0], 'the rest of this press is not heard');
      assert.deepEqual([await page.steps(), await page.state('future.length'), await page.state('selection.id')], [0, 0, 'left.floor']);

      // what the hand does not take belongs to the camera
      await page.drag(await page.at(500, 125), await page.at(450, 160)); await page.settled();
      assert.deepEqual([await page.corner('left'), await page.corner('right'), await page.steps()], [[0, 0], [310, 0], 0]); assert.notDeepEqual(await page.corners(), corners);

      // the room is also held by the sofa that stands in it
      await withSofa(page); await page.drag(await page.at(150, 125), await page.at(90, 165)); await page.settled(); near(await page.corner('left'), [-60, 40], `${place}: pressed on the sofa`);
      await page.done();
    }
  });

  await part('fingers', 'a finger drags what is selected, and a second finger puts it back and moves the camera', async () => {
    const page = await openPlace(DEVICES.phone), go = async (...points) => { await page.touch('touchMove', points); await pause(20); };
    // the sheet comes up under the finger that has just selected something, and what lies there now must not be pressed by the same tap
    await page.run(() => {
      const button = document.body.appendChild(document.createElement('button')); window.pressed = 0; button.onclick = () => { window.pressed++; };
      window.planner.view.studio.canvas.addEventListener('pointerup', ({ clientX: x, clientY: y }) => { button.style.cssText = `position: fixed; z-index: 99; left: ${x - 30}px; top: ${y - 30}px; width: 60px; height: 60px`; }, { once: true });
    });
    await page.tap(...(await page.at(150, 125))); await page.until(() => !!document.querySelector('.sheet')); await page.settled();
    assert.equal(await page.run(() => { document.querySelector('body > button').remove(); return window.pressed; }), 0, 'one tap, and two things were pressed');
    const [x, y] = await page.at(150, 125), [toX, toY] = await page.at(90, 165), corners = await page.corners();
    await page.touch('touchStart', [[x, y]]); await go([(x + toX) / 2, (y + toY) / 2]); await go([toX, toY]); await page.touch('touchEnd', []); await page.settled();
    near(await page.corner('left'), [-60, 40], 'the room follows the finger'); assert.equal(await page.steps(), 1); assert.deepEqual(await page.corners(), corners);
    await page.run(() => { window.planner.home.getState().undo(); }); await page.settled();

    await page.touch('touchStart', [[x, y]]); await go([(x + toX) / 2, (y + toY) / 2]); await go([toX, toY]); assert.notDeepEqual(await page.corner('left'), [0, 0]);
    await page.touch('touchStart', [[toX, toY, 0], [toX + 60, toY, 1]]); await pause(20); assert.deepEqual(await page.corner('left'), [0, 0], 'the second finger puts it back');
    for (let i = 1; i <= 6; i++) await go([toX - 6 * i, toY, 0], [toX + 60 + 6 * i, toY, 1]);
    await page.touch('touchEnd', []); await page.settled();
    const width = ([x0, , x1]) => x1 - x0, wide = width(await page.corners());
    assert.ok(wide > width(corners) * 1.5, `two fingers that move apart bring the home nearer: ${wide} pixels instead of ${width(corners)}`);
    assert.deepEqual([await page.corner('left'), await page.steps()], [[0, 0], 0]);

    // the room is also held by the sofa that stands in it
    await withSofa(page);
    const from = await page.at(150, 125), to = await page.at(90, 165);
    await page.touch('touchStart', [from]); await go([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]); await go(to); await page.touch('touchEnd', []); await page.settled(); near(await page.corner('left'), [-60, 40], 'pressed on the sofa');
    await page.done();
  });

  await part('paper', 'a browser without 3D: what is dragged stays under the pointer, because the drawing only makes room when it is put down', async () => {
    const page = await openPlace({ webgl: false });
    await page.clickOn('.modes button', t('mode.furnish'));
    await page.run(() => { window.planner.home.getState().select({ kind: 'surface', id: 'left.floor' }); }); await page.until(() => !!document.querySelector('.flat .picked'));
    /** Where the drawing lies, found from the outline of the selected room: the point 0, 0 of the plan, and the pixels of a centimetre. */
    const lies = () => page.run(() => {
      const [x0, y0, x1] = window.planner.home.getState().home.roomsById.get('left').bounds.map(v => v * 100), points = document.querySelector('.flat .picked').getAttribute('points').split(' ').map(p => p.split(',').map(Number));
      const left = Math.min(...points.map(p => p[0])), top = Math.min(...points.map(p => p[1])), scale = (Math.max(...points.map(p => p[0])) - left) / (x1 - x0);
      return [left - x0 * scale, top - y0 * scale, scale].map(v => Math.round(v * 100) / 100);
    });
    const [left, top, scale] = await lies(), go = async (type, x, y) => { await page.mouse(type, left + x * scale, top + y * scale); await pause(20); };
    await go('mousePressed', 150, 125);
    for (const [x, y] of [[120, 145], [60, 185], [-150, 325]]) {
      await go('mouseMoved', x, y);
      near(await page.corner('left'), [x - 150, y - 125], 'under the pointer'); assert.deepEqual(await lies(), [left, top, scale], 'the drawing stands still');
    }
    await go('mouseReleased', -150, 325); near(await page.corner('left'), [-300, 200], 'where it was put down'); assert.equal(await page.steps(), 1);
    assert.ok((await lies())[2] < scale, 'then the whole home is seen again, and there is room to go on');
    await page.done();
  });

  await part('typing', 'a size is typed: a click or a tap into the field, the number, Enter', async () => {
    for (const device of ['desktop', 'phone']) {
      const page = await openPlace(DEVICES[device]), wide = () => page.run(() => { const x = window.planner.home.getState().plan.rooms.find(r => r.id === 'left').corners.map(c => c[0]); return Math.max(...x) - Math.min(...x); });
      await withSofa(page);
      await page.typeSize(t('draw.width'), '2.70'); assert.deepEqual([await wide(), await page.steps()], [270, 1], device);
      await page.typeSize(t('draw.width'), '2.60'); assert.deepEqual([await wide(), await page.steps()], [260, 2], device);
      await page.done();
    }
  });

  await part('homes', 'a home is removed: "Undo" brings it back, and when the button is gone the home is forgotten', async () => {
    // ten times faster than a real clock
    const before = () => { delete Navigator.prototype.serviceWorker; const wait = window.setTimeout; window.setTimeout = (run, ms = 0, ...more) => wait(run, ms / 10, ...more); };
    const page = await openPlace({ before }), list = () => page.run(async () => (await window.homes.myHomes()).map(h => h.name));
    const removeOpen = async () => {
      const name = await page.title();
      await page.run((i, n) => window.homes.removeHome(i, n), await page.state('open.id'), name);
      await page.until(words => document.activeElement.closest('.message')?.innerText.includes(words), 5000, name);
    };
    await page.rename('First'); await page.show(); await page.rename('Second');
    assert.deepEqual(await list(), ['Second', 'First'], 'the last one stands on top');

    await removeOpen(); assert.match(await page.said(), new RegExp(`Second.*${t('bar.undo')}`, 's')); assert.equal(await page.title(), 'First', 'the next home is shown'); assert.deepEqual(await list(), ['First']);
    await page.press('Enter'); await page.until(() => document.querySelector('.names bdi').textContent === 'Second'); assert.deepEqual(await list(), ['Second', 'First']);
    const forgotten = async names => { for (const end = Date.now() + 5000; Date.now() < end; await pause(30)) if (String(await page.stored('homes')) === String(names)) return; assert.deepEqual(await page.stored('homes'), names); };
    await removeOpen(); assert.deepEqual(await page.stored('homes'), ['First', 'Second'], 'it can still be brought back'); await page.press('Escape'); await forgotten(['First']);

    // one after the other, and the page is closed while the button is still there
    await page.show(); await page.rename('Third');
    await removeOpen(); await removeOpen(); assert.deepEqual(await list(), []);
    assert.deepEqual([await page.run(() => window.planner.page.getState().place), await page.state('open.sample')], ['first', 'courtyard'], 'without a home of one\'s own the first page is left');
    await page.reload(); await page.until(ready); assert.deepEqual([await list(), await page.state('open.sample')], [[], 'courtyard']); await forgotten([]);

    // another tab goes on with a home that was removed here
    await page.show(); await page.rename('Shared');
    const other = await open('', { before, beside: page }, await built); await other.until(ready); assert.equal(await other.run(() => document.querySelector('.names bdi').textContent), 'Shared');
    await removeOpen(); await other.rename('Still used'); await page.press('Escape'); await pause(300);
    assert.deepEqual([await list(), await page.stored('homes')], [['Still used'], ['Still used']]);
    await other.done(); await page.done();
  });
}
