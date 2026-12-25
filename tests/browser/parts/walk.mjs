// Walking: with a mouse, with the keys, with the button for the thumb, with two thumbs, and with keys and mouse as in a game.
import assert from 'node:assert/strict';
import { say } from '../../../src/page/texts.ts';
import { pause } from '../driver.mjs';
import { has, leftOut } from '../joined.mjs';
import { apart, drawn, faceDoor, goes, seenFloor, stands, walker } from '../walking.mjs';

/** How many degrees somebody has turned to the right. */
const turned = (a, b) => ((b.look - a.look + 540) % 360) - 180;
/** Beside a sofa he stops where his shoulders have room. */
const leadsTo = (goal, there) => apart(goal, there) < 40;
const helps = (page, words) => page.until(w => (document.querySelector('.hint')?.innerText ?? null) === w, 5000, words);
const chooseWay = (page, walk) => page.run(change => { const { page: p } = window.planner; p.setState(s => ({ settings: { ...s.settings, walk: { ...s.settings.walk, ...change } } })); }, walk);

async function enter(open, options, address = '') {
  const page = await open(address, options), { lang = 'en' } = options;
  await (address ? page.clickOn('.modes button', say(lang, 'mode.walk')) : page.clickOn('button', say(lang, 'first.walk')));
  await page.until(() => window.planner.view.studio.mode === 'walk'); await drawn(page);
  return page;
}

/** Runs in the page: the ring on the floor, its middle and its size in pixels. */
const ring = () => { const spot = document.querySelector('.spot .line'); if (!spot) return null; const { left, top, width, height } = spot.getBoundingClientRect(); return { x: left + width / 2, y: top + height / 2, width, height }; };

export default async function ({ part, open, screens }) {
  await part('walk', 'walking with the mouse: a click on the floor goes there, a drag looks around, and a door opens with a click or with Enter', async () => {
    let gone = 0;
    for (const lang of ['en', 'ar']) {
      const page = await enter(open, { lang }), t = (key, values) => say(lang, key, values), before = await walker(page);
      assert.equal(await page.run(() => document.activeElement === window.planner.view.studio.canvas), true, 'the picture has the keyboard');
      assert.equal(await page.run(() => document.activeElement.matches(':focus-visible')), false, 'whoever came with the mouse sees no frame around the picture');
      await helps(page, t('walk.hint'));
      await page.tidy('walking');
      await page.run(() => { window.planner.page.setState({ message: { key: 'offline.ready', tone: 'said' } }); });
      await helps(page, ''); await page.tidy('walking with a message');
      await page.run(() => { window.planner.page.setState({ message: null }); }); await helps(page, t('walk.hint'));

      // the ring lies under the pointer, but only on the floor
      const goal = await page.run(seenFloor, 120, 420);
      assert.ok(goal, 'some floor can be seen');
      await page.hover(...goal.pixel); await drawn(page);
      const spot = await page.run(ring);
      assert.ok(spot && Math.hypot(spot.x - goal.pixel[0], spot.y - goal.pixel[1]) < 4 && spot.width > spot.height, `the ring lies under the pointer: ${JSON.stringify(spot)}`);
      await page.hover(720, 100); assert.equal(await page.run(ring), null, 'nobody walks to the ceiling');

      await page.click(...goal.pixel);
      const there = await stands(page);
      assert.ok(leadsTo(goal, there), `a click leads to ${goal.at}, not to ${there.at}`);
      gone += apart(before, there);
      assert.equal(await page.run(() => document.pointerLockElement), null, 'the mouse stays free');
      await helps(page, t('walk.keys'));

      // the picture goes along with the mouse, so the look goes the other way
      await page.drag([800, 420], [600, 460]);
      const around = await stands(page);
      assert.ok(turned(there, around) > 10 && turned(there, around) < 60, `turned by ${turned(there, around)} degrees`); assert.ok(apart(there, around) < 1, 'looking around is not walking');
      assert.ok(await page.run(() => window.planner.view.studio.player.pitch > 0.02), 'and up');

      // a door: with a click, and with Enter from the same place
      const door = await page.run(faceDoor); await drawn(page);
      const [x, y] = await page.run(() => { const box = window.planner.view.studio.canvas.getBoundingClientRect(); return [box.left + box.width / 2, box.top + box.height / 2]; });
      await page.click(x, y); await drawn(page);
      assert.deepEqual(await page.state('design.openDoors'), [door], 'a click opens the door');
      await page.press('Enter'); await drawn(page); assert.deepEqual(await page.state('design.openDoors'), [], 'Enter closes it');
      await page.press('Enter'); await drawn(page); assert.deepEqual(await page.state('design.openDoors'), [door], 'and opens it');

      // the keys: up walks, R goes back to the start. The words about them are not needed any more
      const from = await walker(page);
      await page.key('keyDown', 'ArrowDown'); await goes(page, from); await page.key('keyUp', 'ArrowDown');
      const back = await stands(page); await pause(150);
      assert.ok(apart(back, await walker(page)) < 1, 'nobody walks on when the key is let go');
      await helps(page, null);
      if (has('engine')) {
        await page.key('keyDown', 'ArrowRight'); await page.until(look => Math.abs(window.planner.view.studio.walker().look - look) > 10, 5000, back.look); await page.key('keyUp', 'ArrowRight');
        const after = await stands(page);
        assert.ok(turned(back, after) > 5 && apart(back, after) < 1, 'the arrow to the right turns to the right');
      }
      await page.press('KeyR'); assert.ok(apart(before, await stands(page)) < 1, 'R goes back to the start');

      // behind an open window nobody walks
      await page.clickOn('.home', ''); await page.until(() => window.planner.page.getState().open === 'menu');
      const waiting = await walker(page);
      await page.key('keyDown', 'KeyW'); await pause(200); await page.key('keyUp', 'KeyW');
      assert.ok(apart(waiting, await walker(page)) < 1, 'the keys belong to the window');
      await page.done();
    }
    return [`${(gone / 100).toFixed(1)} m with two clicks`, leftOut('engine')].filter(Boolean).join('; ');
  });

  await part('small-plan', 'the small plan shows the room, the place and the direction, and a click on another room goes there', async () => {
    /** Runs in the page: where a point of the plan is on the small plan. Taken from the drawing itself, not from the dot. */
    const onPlan = room => {
      const { home, view: { studio } } = window.planner, image = document.querySelector('.mini image'), { left, top, width, height } = image.getBoundingClientRect();
      const [x, y, w, h] = decodeURIComponent(image.getAttribute('href')).match(/viewBox="([^"]*)"/)[1].split(' ').map(Number);
      const at = room ? home.getState().home.roomsById.get(room).labelPos.map(v => v * 100) : studio.walker().at;
      return [left + ((at[0] - x) / w) * width, top + ((at[1] - y) / h) * height];
    };
    /** How much of the card the home fills from wall to wall, across and down. */
    const filled = () => {
      const { bounds: [x0, y0, x1, y1] } = window.planner.home.getState().home, { width, height } = document.querySelector('.mini .plan').getBoundingClientRect(), { a: scale } = document.querySelector('.mini svg').getScreenCTM();
      return [((x1 - x0) * 100 * scale) / width, ((y1 - y0) * 100 * scale) / height];
    };
    const dot = () => { const { left, top, width, height } = document.querySelector('.mini circle').getBoundingClientRect(); return [left + width / 2, top + height / 2]; };
    /** The yellow cone lies on the side of the walker where he looks: its middle, seen from him, in degrees from the north. */
    const cone = () => { const at = document.querySelector('.mini circle').getBoundingClientRect(), box = document.querySelector('.mini path').getBoundingClientRect(); return (Math.atan2((box.left + box.right - at.left - at.right) / 2, (at.top + at.bottom - box.top - box.bottom) / 2) * 180) / Math.PI; };
    for (const [lang, address, dark] of [['en', '', false], ['ar', '&home=house', true]]) {
      const page = await enter(open, { lang, dark }, address);
      const rooms = await page.run(l => window.planner.home.getState().home.rooms.map(r => ({ id: r.id, name: r.names[l], size: (r.bounds[2] - r.bounds[0]) * (r.bounds[3] - r.bounds[1]) })), lang);
      const knows = async words => {
        const now = await stands(page), [there, shown] = [await page.run(onPlan), await page.run(dot)];
        assert.equal(await page.run(() => document.querySelector('.mini .head').innerText.trim()), rooms.find(r => r.id === now.room).name, words);
        assert.ok(Math.hypot(there[0] - shown[0], there[1] - shown[1]) < 1.5, `${words}: the dot lies at ${shown}, the walker stands at ${there}`);
        const aside = Math.abs(((await page.run(cone)) - now.look + 540) % 360 - 180);
        assert.ok(aside < 25, `${words}: the cone is ${aside.toFixed()} degrees beside the look`);
        return now;
      };
      const first = await knows('at the start');
      const [across, down] = await page.run(filled);
      assert.ok(Math.max(across, down) > 0.9 && Math.min(across, down) > 0.8, `the home fills ${(across * 100).toFixed()} % and ${(down * 100).toFixed()} % of its card`);
      await page.drag([800, 420], [500, 420]); await knows('after a look around');
      for (const other of rooms.filter(r => r.id !== first.room).sort((a, b) => b.size - a.size).slice(0, 2)) {
        await page.click(...await page.run(onPlan, other.id));
        await page.until(id => window.planner.view.studio.walker().room === id, 15000, other.id);
        assert.equal((await knows(`after a click on ${other.name}`)).room, other.id);
      }
      // the same for somebody who does not see the plan
      await page.run(name => { [...document.querySelectorAll('section button.quiet')].find(b => b.textContent.includes(name)).focus(); }, rooms.find(r => r.id === first.room).name);
      await page.press('Enter'); await page.until(id => window.planner.view.studio.walker().room === id, 15000, first.room); await knows('from the hidden list');
      await page.run(() => { window.planner.page.setState(s => ({ settings: { ...s.settings, map: false } })); });
      assert.equal(await page.run(() => document.querySelector('.mini')), null, 'it can be switched off');
      await page.done();
    }
  });

  await part('hold', 'phone: the button walks as long as a thumb holds it, a second finger looks around, and a tap on the floor goes there', async () => {
    for (const lang of ['en', 'ar']) {
      const page = await enter(open, { width: 390, height: 844, scale: 2, phone: true, lang }), before = await walker(page);
      await helps(page, say(lang, 'walk.hint.touch'));
      await page.tidy('walking on a phone');
      await page.run(() => { window.planner.page.setState({ message: { key: 'offline.ready', tone: 'said' } }); });
      await helps(page, ''); await page.tidy('walking on a phone with a message');
      await page.run(() => { window.planner.page.setState({ message: null }); });
      const button = await page.find('.step', say(lang, 'walk.hold'));
      await page.touch('touchStart', [[...button, 1]]); await goes(page, before, 40);
      const walking = await walker(page);
      for (let i = 0; i <= 8; i++) { await page.touch(i ? 'touchMove' : 'touchStart', [[...button, 1], [200 - i * 10, 400, 2]]); await pause(16); }
      await goes(page, walking, 10);
      const both = await walker(page);
      assert.ok(turned(walking, both) > 8, `the second finger turned the look by ${turned(walking, both)} degrees`);
      await page.touch('touchEnd', []);
      const after = await stands(page); await pause(200);
      assert.ok(apart(after, await walker(page)) < 1, 'nobody walks on when the thumb is gone');
      await helps(page, null);

      await page.press('KeyR'); await stands(page);
      const goal = await page.run(seenFloor, 100, 420);
      assert.ok(goal, 'some floor can be seen');
      await page.tap(...goal.pixel);
      const there = await stands(page);
      assert.ok(leadsTo(goal, there), `a tap leads to ${goal.at}, not to ${there.at}`);

      // the keyboard of a tablet, or a switch: the button is held down like any key
      await page.press('KeyR'); const start = await stands(page);
      await page.run(() => { document.querySelector('.step').focus(); }); await page.key('keyDown', 'Space'); await goes(page, start); await page.key('keyUp', 'Space');
      const last = await stands(page); await pause(200); assert.ok(apart(last, await walker(page)) < 1);
      await page.done();
    }
  });

  await part('thumbs', 'two thumbs: the left one walks, the right one looks, and nothing goes on when they are gone', async () => {
    const page = await open('', { width: 390, height: 844, scale: 2, phone: true });
    await chooseWay(page, { way: 'thumbs' });
    await page.clickOn('button', say('en', 'first.walk')); await page.until(() => window.planner.view.studio.mode === 'walk'); await drawn(page);
    assert.equal(await page.find('.step'), null, 'nobody has to hold a button');
    const a = await walker(page);
    await page.touch('touchStart', [[90, 600, 1]]);
    for (let i = 1; i <= 6; i++) { await page.touch('touchMove', [[90, 600 - i * 10, 1]]); await pause(16); }
    await goes(page, a, 50);
    assert.ok(await page.find('.stick'), 'the stick is shown');
    const b = await walker(page);
    await page.touch('touchStart', [[90, 540, 1], [300, 500, 2]]);
    for (let i = 1; i <= 8; i++) { await page.touch('touchMove', [[90, 540, 1], [300 - i * 10, 500, 2]]); await pause(16); }
    await page.touch('touchEnd', []);
    const c = await stands(page); await pause(200); const d = await walker(page);
    assert.ok(turned(b, c) > 8, 'the right thumb looks'); assert.ok(apart(c, d) < 1 && Math.abs(turned(c, d)) < 0.1, 'nothing moves after the fingers are gone');
    assert.equal(await page.find('.stick'), null);
    const door = await page.run(faceDoor); await drawn(page);
    await page.tap(195, 422); await drawn(page); assert.deepEqual(await page.state('design.openDoors'), [door], 'a tap opens the door');
    await page.done();
  });

  await part('game', 'keys and mouse as in a game: only for those who choose it, and Esc lets the mouse go', async () => {
    const page = await enter(open, {}), captured = () => page.run(() => document.pointerLockElement === window.planner.view.studio.canvas);
    await page.click(720, 450); await stands(page); assert.equal(await captured(), false);
    assert.equal(await page.run(() => !!document.querySelector('.cross')), false);
    await chooseWay(page, { way: 'game', eye: 120, look: 2 });
    assert.equal(await page.run(() => window.planner.view.studio.player.settings.eyeHeight), 1.2, 'the settings reach the walker');
    await helps(page, say('en', 'walk.take')); assert.equal(await captured(), false, 'not before somebody clicks on the picture');
    await page.click(720, 450); await page.until(() => document.pointerLockElement === window.planner.view.studio.canvas);
    await helps(page, say('en', 'walk.leave')); assert.ok(await page.run(() => !!document.querySelector('.cross')));
    const before = await walker(page);
    await page.hover(760, 450); await page.hover(860, 450); await drawn(page);
    assert.ok(turned(before, await walker(page)) > 10, 'the mouse turns the head without a button');
    const door = await page.run(faceDoor); await drawn(page);
    await page.click(860, 450); await drawn(page); assert.deepEqual(await page.state('design.openDoors'), [door], 'a click opens the door in the middle, wherever the mouse is');
    await page.press('KeyE'); await drawn(page); assert.deepEqual(await page.state('design.openDoors'), [], 'and E closes it');
    await page.run(() => { document.exitPointerLock(); }); await page.until(() => !document.querySelector('.cross'));
    await helps(page, say('en', 'walk.take'));
    // whoever leaves the walk has the mouse back
    await page.click(720, 450); await page.until(() => !!document.pointerLockElement);
    await page.run(() => { document.querySelector('.modes button').click(); }); await page.until(() => !document.pointerLockElement);
    await page.done();
  });

  await part('leave-walk', 'whoever stops walking sees the room from above where he was', async () => {
    const page = await enter(open, {}, '&home=house');
    /** Runs in the page: what lies in the middle of the part of the window that the panels leave free, and how far away it is. */
    const above = () => {
      const { studio } = window.planner.view, [top, right, bottom, left] = document.documentElement.style.getPropertyValue('--free').split(' ').map(parseFloat);
      return { at: studio.floorPoint((left + innerWidth - right) / 2, (top + innerHeight - bottom) / 2), distance: studio.camera().distance };
    };
    const rooms = await page.run(() => window.planner.home.getState().home.rooms.map(({ id, bounds, labelPos }) => ({ id, bounds, labelPos })));
    const seen = [];
    for (const { id, bounds: [x0, y0, x1, y1] } of rooms.slice(0, 3)) {
      await page.run(r => { window.planner.view.studio.walkTo(r.labelPos); }, rooms.find(r => r.id === id)); await stands(page);
      await page.clickOn('.modes button', say('en', 'mode.furnish')); await page.settled();
      const { at: [x, y], distance } = await page.run(above);
      assert.ok(x > x0 - 1 && x < x1 + 1 && y > y0 - 1 && y < y1 + 1, `${id} lies between ${x0}, ${y0} and ${x1}, ${y1}, and the middle of the window shows ${x.toFixed(2)}, ${y.toFixed(2)}`);
      seen.push(distance);
      await page.clickOn('.modes button', say('en', 'mode.walk')); await page.until(() => window.planner.view.studio.mode === 'walk');
    }
    await page.done();
    return `${seen.map(cm => (cm / 100).toFixed(1)).join(', ')} m away`;
  });

  await part('walk-looks', 'the walk as in the design: both languages, by day and in the evening, on every device', async () => {
    /** The pictures of the design: where somebody stands and what he looks at, in centimetres, with a height at the end, and the pixel under his mouse. */
    const living = { from: [788, 168], to: [333, 263, 95], mouse: [1126, 675] }, yard = { from: [748, 723], to: [563, 253, 105], mouse: [962, 702] };
    const VIEWS = { desktop: { en: living, ar: yard }, phone: { en: { from: [723, 723], to: [623, 233, 100] }, ar: { from: [783, 183], to: [353, 253, 90] } }, 'phone-sideways': { en: living, ar: yard } };
    let count = 0;
    for (const dark of [false, true]) await screens('02-walking', { address: '&home=courtyard', devices: Object.keys(VIEWS), dark }, async (page, lang, device) => {
      await page.clickOn('.modes button', say(lang, 'mode.walk')); await page.until(() => window.planner.view.studio.mode === 'walk');
      const { from, to, mouse } = VIEWS[device][lang];
      await page.run((a, b) => {
        const { home, view: { studio } } = window.planner, { home: { doors }, design: { openDoors }, toggleDoor } = home.getState(), dx = b[0] - a[0], dy = b[1] - a[1];
        for (const { id } of doors) if (id !== 'd-front' && !openDoors.includes(id)) toggleDoor(id);
        Object.assign(studio.player, { x: a[0] / 100, z: a[1] / 100, yaw: Math.atan2(-dx, -dy), pitch: Math.atan2(b[2] - 160, Math.hypot(dx, dy)) });
        studio.wake();
      }, from, to);
      await drawn(page);
      if (device === 'desktop') await page.hover(...mouse);
      await page.tidy(`${device} ${lang}`); count++;
    });
    return `${count} screens`;
  }, 300000);

  await part('doors-open', 'doors open by themselves for somebody who comes near, and one that was closed by hand stays closed', async () => {
    if (!has('engine')) return leftOut('engine');
    const page = await enter(open, {}), door = await page.run(faceDoor), from = await walker(page);
    await drawn(page); assert.deepEqual(await page.state('design.openDoors'), []);
    await page.key('keyDown', 'ArrowUp'); await page.until(id => window.planner.home.getState().design.openDoors.includes(id), 10000, door); await page.key('keyUp', 'ArrowUp');
    await stands(page);
    await page.press('Enter'); await drawn(page); assert.deepEqual(await page.state('design.openDoors'), []);
    await page.key('keyDown', 'ArrowUp'); await pause(400); await page.key('keyUp', 'ArrowUp'); await stands(page);
    assert.deepEqual(await page.state('design.openDoors'), [], 'closed by hand, it stays closed'); assert.ok(apart(from, await walker(page)) < 120, 'and nobody walks through it');
    // from room to room, with one tap on the plan
    await page.press('KeyR'); await stands(page);
    await page.done();
  });
}
