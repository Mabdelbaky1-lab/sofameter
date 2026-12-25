// What stands around every place: the bar, the places, the windows, the strip that speaks, the hidden list and the picture.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeHome } from '../../../src/design/file.ts';
import { linkOf } from '../../../src/link/home-link.ts';
import { NAME } from '../../../src/name.ts';
import { say } from '../../../src/page/texts.ts';
import { openSample, SAMPLES } from '../../../src/samples/index.ts';
import { placeStill } from '../../../src/page/first/still.ts';
import { pause } from '../driver.mjs';
import { drawn } from '../walking.mjs';

const CTRL = 2, SHIFT = 8;
/** Without the marks around a name, which nobody sees and which keep the order right between two languages. */
const plain = words => words.replace(/[\u2066-\u2069]/g, '');

export default async function ({ part, open, screens, ready, server, work, DEVICES }) {
  const place = page => page.run(() => window.planner.page.getState().place);
  /** What a person can reach in a part of the page, by the name that a screen reader says. */
  const names = (page, inside) => page.run(s => [...document.querySelectorAll(`${s} button, ${s} a`)].filter(e => e.offsetWidth).map(e => e.getAttribute('aria-label') ?? e.textContent), inside);
  const focused = page => page.run(() => { const e = document.activeElement; return e.getAttribute('aria-label') ?? e.textContent; });
  const remove = page => page.run(() => { const s = window.planner.home.getState(); s.removeFurniture([s.design.furniture[0].id]); });

  await part('bar', 'the bar: whether the home is kept, one step back and forward, the light and the language', async () => {
    for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=courtyard', { lang }), pieces = () => page.state('design.furniture.length'), all = await pieces();
      const words = [NAME[lang], SAMPLES[0].names[lang], t('bar.undo'), t('bar.redo'), t('bar.evening'), t('bar.language'), t('bar.save'), t('bar.share')];
      assert.deepEqual(await names(page, '.top'), words);
      assert.equal(await page.run(() => document.querySelector('.state')), null, 'nothing is said about a home that nobody has changed');

      await remove(page); await page.kept();
      const step = t(`step.${await page.run(() => window.planner.home.getState().past.at(-1).name)}`);
      assert.equal((await names(page, '.top'))[2], t('bar.undo.step', { step }), 'the button says what it takes back');
      await page.clickOn('.top button', t('bar.undo.step', { step })); assert.equal(await pieces(), all);
      assert.equal((await names(page, '.top'))[3], t('bar.redo.step', { step }));
      await page.press('KeyZ', 'Z', CTRL + SHIFT); assert.equal(await pieces(), all - 1); await page.press('KeyZ', 'z', CTRL); assert.equal(await pieces(), all); await page.press('KeyY', 'y', CTRL); assert.equal(await pieces(), all - 1);

      const light = () => page.run(() => [document.documentElement.dataset.light, document.querySelector('meta[name=theme-color]').content, getComputedStyle(document.documentElement).getPropertyValue('--mat')]);
      assert.deepEqual(await light(), ['day', '#356B59', '#356B59']);
      await page.run(() => document.querySelector('.top button .lbl').closest('button').focus()); await page.press('Enter');
      assert.deepEqual(await light(), ['evening', '#043235', '#043235']); assert.equal(await focused(page), t('bar.day'), 'the keyboard stays on the button');
      await page.shot(`bar-1-${lang}-evening`);

      const other = lang === 'ar' ? 'en' : 'ar';
      await page.run(() => document.querySelector('.top .other').focus()); await page.press('Enter');
      assert.deepEqual(
        await page.run(() => [document.documentElement.lang, document.documentElement.dir, document.title]),
        [other, other === 'ar' ? 'rtl' : 'ltr', say(other, 'app.title')],
      );
      assert.equal(await focused(page), say(other, 'bar.language'));
      await page.done();
    }
  });

  await part('places', 'the places: with the mouse, with the keyboard, and pale as long as there is no room', async () => {
    const page = await open(), current = () => page.run(() => document.querySelector('.modes [aria-current]').textContent), t = key => say('en', key);
    assert.equal(await page.run(() => document.querySelector('.modes')), null, 'the first page has two buttons and no places');
    await page.run(() => { const { studio } = window.planner.view, lay = studio.setBigTape.bind(studio); window.tape = []; studio.setBigTape = on => { window.tape.push(on); lay(on); }; });
    await page.clickOn('button', t('first.draw')); assert.equal(await place(page), 'draw');
    assert.deepEqual(await page.run(() => [...document.querySelectorAll('.modes button')].map(e => e.getAttribute('aria-disabled'))), [null, 'true', 'true']);
    for (const words of ['mode.furnish', 'mode.walk']) {
      await page.run(() => { window.planner.page.setState({ message: null }); });
      await page.clickOn('.modes button', t(words));
      assert.equal(await page.said(), t('mode.first')); assert.equal(await place(page), 'draw');
    }
    await page.clickOn('.mark'); assert.equal(await place(page), 'first', 'the name of the tool leads back to the first page');
    assert.deepEqual(await page.run(() => window.tape), [false, true], 'the big tape measure belongs to the first page');

    await page.goto(`${server.url}?home=house`); await page.until(ready); await page.settled();
    assert.equal(await current(), t('mode.furnish'));
    for (const [words, name, mode] of [['mode.draw', 'draw', 'plan'], ['mode.walk', 'walk', 'walk'], ['mode.furnish', 'furnish', 'orbit']]) {
      await page.run(w => [...document.querySelectorAll('.modes button')].find(e => e.textContent === w).focus(), t(words)); await page.press('Enter');
      assert.deepEqual([await place(page), await current(), await page.run(() => window.planner.view.studio.mode)], [name, t(words), mode]);
      assert.equal(await focused(page), name === 'walk' ? t('a11y.walk') : t(words), 'the keyboard stays where it is, and for walking it goes into the picture');
    }
    await page.done();
  });

  await part('first', 'the first page: the home stands exactly where the still picture shows it, until somebody turns it', async () => {
    /** The edges of the home and of the part that the words leave free, and from where one looks. */
    const seen = async (page, lang) => {
      const { width, height, home: [left, top, right, bottom], azimuth, beside } = await page.run(() => {
        const { view: { studio }, home } = window.planner, { bounds: [x0, z0, x1, z1], structure } = home.getState().home;
        const corners = up => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => studio.toScreen(x, z, up)), floor = corners(0), xs = floor.map(p => p[0]), top = Math.min(...corners(structure.height).map(p => p[1]));
        return { width: window.innerWidth, height: window.innerHeight, home: [Math.min(...xs), top, Math.max(...xs), Math.max(...floor.map(p => p[1]))], azimuth: studio.camera().azimuth, beside: document.querySelector('.welcome').getBoundingClientRect().toJSON() };
      });
      const { insets } = placeStill(width, height, { ...beside, lang }), free = [insets.left, insets.top, width - insets.right, height - insets.bottom], words = JSON.stringify([[left, top, right, bottom], free].map(box => box.map(Math.round)));
      return { azimuth, words, inside: left > free[0] - 2 && top > free[1] - 2 && right < free[2] + 2 && bottom < free[3] + 2, share: Math.max((right - left) / (free[2] - free[0]), (bottom - top) / (free[3] - free[1])) };
    };
    const stands = async (page, lang, when) => { await page.settled(); const { inside, share, words } = await seen(page, lang); assert.ok(inside && share > 0.8, `${when}: home and free part ${words}`); };
    // with less movement no film starts, so nobody has to wait for its end
    for (const lang of ['en', 'ar']) for (const [device, view] of Object.entries(DEVICES)) { const page = await open('', { lang, ...view, calm: true }); await stands(page, lang, `${device}, ${lang}`); await page.done(); }
    for (const calm of [false, true]) {
      const page = await open('', { calm }); await page.until(() => window.planner.page.getState().still === 'gone', 3000);
      assert.equal(await page.run(() => document.querySelector('.still')), null, 'the still picture makes room for the live one'); await page.done();
    }

    const page = await open(), side = async () => (await seen(page, 'ar')).azimuth, resize = (width, height) => page.tell('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await resize(1920, 1080); await stands(page, 'en', 'a larger window');
    await page.clickOn('.top .other'); await stands(page, 'ar', 'the other language'); const before = await side();
    await page.drag([500, 900], [700, 900]); await page.settled(); const after = await side();
    assert.ok(Math.abs(after - before) > 10, 'somebody turns the home');
    await resize(1440, 900); await page.settled(); assert.ok(Math.abs((await side()) - after) < 0.5, 'then it stays turned');
    await page.clickOn('button', say('ar', 'first.walk')); await page.until(() => window.planner.page.getState().place === 'walk'); await page.clickOn('.mark'); await stands(page, 'ar', 'back on the first page');
    assert.ok(Math.abs((await side()) - before) < 0.5, 'back on the first page it is seen from its first side again');
    await page.done();
  });

  await part('windows', 'the windows: everything behind them rests, the home stands still, and the keyboard finds its way back', async () => {
    for (const device of ['desktop', 'phone']) {
      const page = await open('&home=courtyard', DEVICES[device]), t = key => say('en', key), dialog = () => page.run(() => document.querySelector('[role=dialog]')?.getAttribute('aria-label') ?? null);
      const where = async () => (await page.at(0, 0)).map(Math.round), home = await where();
      const inside = async name => {
        await page.until(n => document.querySelector('[role=dialog]')?.getAttribute('aria-label') === n, 5000, name); await page.settled();
        assert.ok(await page.run(() => document.querySelector('[role=dialog]').contains(document.activeElement)), `${name}: the keyboard is in the window`);
        assert.ok(await page.run(() => document.querySelector('.page').inert), `${name}: nothing behind it can be reached`);
        assert.deepEqual(await where(), home, `${device}, ${name}: the home stands still`);
      };
      const back = async button => {
        await page.until(() => !document.querySelector('[role=dialog]') && !document.querySelector('.page').inert); await page.settled();
        assert.equal(await page.run(() => document.activeElement.className), button, 'the keyboard is back at the button'); assert.deepEqual(await where(), home, `${device}: the home stands where it stood`);
      };
      const press = async (selector, words) => {
        await page.clickOn(selector, words);
        return page.run((s, w) => [...document.querySelectorAll(s)].find(e => e.textContent.includes(w) || e.getAttribute('aria-label')?.includes(w)).className, selector, words);
      };
      const share = device === 'phone' ? '.top .phone-only' : '.top .wide-only';

      let button = await press('.home', ''); await inside(t('bar.menu')); await page.press('Escape'); await back(button);
      button = await press(share, t('bar.share')); await inside(t('save.link.title')); await page.clickOn('[role=dialog] .ib', t('furnish.close')); await back(button);
      // from one window to the next, and the way back leads to the first button
      button = await press('.home', ''); await inside(t('bar.menu')); await page.clickOn('[role=dialog] button', t('menu.more')); await inside(t('menu.more'));
      await page.clickOn('[role=dialog] .tb', t('menu.more')); await inside(t('bar.menu')); await page.clickOn('[role=dialog] button', t('menu.about')); await inside(t('menu.about')); await page.press('Escape'); await back(button);
      if (device === 'desktop') {
        button = await press('.top button', t('bar.save')); await inside(t('save.title'));
        await page.press('KeyS', 's', CTRL); await page.press('KeyZ', 'z', CTRL); assert.equal(await dialog(), t('save.title'), 'the keys of the page rest, too');
        await page.click(200, 700); await back(button);
        await page.press('KeyS', 's', CTRL); await inside(t('save.title')); await page.press('Escape'); await page.until(() => !document.querySelector('[role=dialog]'));
        await page.clickOn('.mark'); await page.press('KeyS', 's', CTRL); await pause(100); assert.equal(await dialog(), null, 'the sample of the first page is nothing to save');
      }
      await page.done();
    }
  });

  await part('message', 'the strip that speaks: how long it stays, and what the keyboard does', async () => {
    // ten times faster than a real clock
    const page = await open('&home=courtyard', { before: () => { delete Navigator.prototype.serviceWorker; const wait = window.setTimeout; window.setTimeout = (run, ms = 0, ...more) => wait(run, ms / 10, ...more); } }), FAST = 10;
    await page.until(ready); await page.settled();
    const tell = (button, focus) => page.run((b, f) => {
      const undo = { key: 'bar.undo', run: () => { window.pressed = true; } };
      window.planner.page.setState({ message: { key: 'draw.removed', values: { name: 'Kitchen' }, tone: 'said', focus: f, ...(b ? { button: undo } : {}) } });
    }, button, focus);
    const seconds = async () => { const from = Date.now(); await page.until(() => !document.querySelector('.message'), 3000); return ((Date.now() - from) * FAST) / 1000; }, there = () => page.run(() => !!document.querySelector('.message'));
    const near = (value, wanted) => assert.ok(value > wanted - 0.7 && value < wanted + 2, `${value} seconds instead of ${wanted}`);
    await tell(false); near(await seconds(), 6);
    await tell(true); near(await seconds(), 10);

    await tell(true); const [x, y] = await page.find('.message'); await page.hover(x, y); await pause(1300); assert.ok(await there(), 'it stays under the pointer');
    await page.hover(700, 450); near(await seconds(), 10);

    // by keyboard: the button of the message is ready to be pressed, and afterwards everything is as before
    await page.run(() => document.querySelector('.top .other').focus()); await page.press('Tab');
    const before = await focused(page);
    await tell(true, true); await page.until(() => !!document.activeElement.closest('.message')); assert.equal(await focused(page), say('en', 'bar.undo')); await pause(1300); assert.ok(await there(), 'it stays as long as the keyboard is on it');
    await page.press('Enter'); await page.until(() => !document.querySelector('.message')); assert.ok(await page.run(() => window.pressed)); assert.equal(await focused(page), before);
    await tell(true, true); await page.until(() => !!document.activeElement.closest('.message')); await page.press('Escape'); await page.until(() => !document.querySelector('.message')); assert.equal(await focused(page), before);
    // a screen reader knows the places in which something is said
    assert.deepEqual(await page.run(() => ['status', 'alert'].map(role => document.querySelectorAll(`#root > [role=${role}]`).length > 0)), [true, true]);
    await page.done();
  });

  await part('list', 'the hidden list has every room and every piece, and Tab goes through the page in a sensible order', async () => {
    for (const lang of ['en', 'ar']) {
      const page = await open('&home=courtyard', { lang }), list = `section[aria-label="${say(lang, 'a11y.list')}"]`;
      const { rooms, pieces } = await page.run(() => { const { plan, design } = window.planner.home.getState(); return { rooms: plan.rooms.length, pieces: design.furniture.length }; }), entries = await names(page, list);
      assert.ok(entries.length >= rooms + pieces, `${entries.length} entries for ${rooms} rooms and ${pieces} pieces`); assert.ok(entries.every(words => words.length > 5), entries.join('\n'));

      // Tab through everything, from the top
      const order = [];
      await page.run(() => { document.querySelector('.mark').focus(); });
      for (let i = 0; i < 300; i++) {
        const [where, seen] = await page.run(l => {
          const e = document.activeElement, r = e.getBoundingClientRect();
          const inside = r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1;
          return [['.top', 'main', '.modes', '.scene', l].find(s => e.closest(s)) ?? e.tagName, r.width >= 24 && r.height >= 24 && inside];
        }, list);
        assert.ok(seen, `something in ${where} has the keyboard and cannot be seen`);
        if (order.at(-1) !== where) order.push(where);
        if (where === list) break;
        await page.press('Tab');
      }
      assert.deepEqual(order, ['.top', ...(order.includes('main') ? ['main'] : []), '.modes', '.scene', list]);
      await page.press('Enter');
      const id = await page.state('selection.id'); assert.ok(id, 'Enter selects');
      assert.deepEqual(await page.run(l => [...document.querySelectorAll(`${l} [aria-pressed=true]`)].length, list), 1);
      const distance = () => page.run(() => window.planner.view.studio.camera().distance), far = await distance();
      await page.press('KeyF', 'f'); await page.settled(); await pause(500); assert.ok(await distance() < far * 0.8, 'F brings it near'); await page.press('Escape'); assert.equal(await page.state('selection'), null, 'Esc lets it go');

      await page.clickOn('.modes button', say(lang, 'mode.walk')); await page.settled();
      const all = await page.run(l => window.planner.home.getState().home.rooms.map(r => r.names[l]), lang), leads = await names(page, list);
      assert.deepEqual(leads.map(words => all.find(name => plain(words).startsWith(plain(say(lang, 'a11y.goto', { name }))))), all, 'while somebody walks nothing can be selected, but every room can be reached');
      const here = () => page.run(() => window.planner.view.studio.walker().room), left = await here(), goal = await page.run(room => window.planner.home.getState().home.rooms.findIndex(r => r.id !== room), left);
      await page.run((l, i) => { document.querySelectorAll(`${l} button`)[i].focus(); }, list, goal); await page.press('Enter');
      await page.until(i => window.planner.view.studio.walker().room === window.planner.home.getState().home.rooms[i].id, 10000, goal); assert.notEqual(await here(), left);
      await page.done();
    }
  });

  await part('look', 'the picture hears the keyboard, and "Show all" brings the whole home back', async () => {
    const page = await open('&home=courtyard'), camera = () => page.run(() => window.planner.view.studio.camera());
    const all = () => page.run(() => !!document.querySelector('.all'));
    const ring = () => page.run(() => {
      const { canvas } = window.planner.view.studio;
      return getComputedStyle(canvas).outlineStyle !== 'none' || getComputedStyle(canvas.closest('.scene'), '::after').content !== 'none';
    });
    await page.click(1340, 800); assert.equal(await ring(), false, 'a mouse needs no frame around the picture');
    await page.run(() => { document.querySelector('.modes button:last-child').focus(); }); await page.press('Tab'); assert.equal(await ring(), true, 'the keyboard does');
    const a = await camera();
    await page.press('ArrowRight'); await page.press('ArrowUp'); const b = await camera(); assert.ok(b.azimuth > a.azimuth + 3 && b.elevation > a.elevation + 3, JSON.stringify([a, b]));
    assert.equal(await all(), false);
    for (let i = 0; i < 6; i++) await page.press('Equal', '=');
    await page.until(() => !!document.querySelector('.all')); assert.ok((await camera()).distance < a.distance * 0.6);
    await page.clickOn('.all'); await page.until(() => !document.querySelector('.all')); await page.settled();
    assert.ok(await page.run(() => document.activeElement === window.planner.view.studio.canvas), 'the keyboard goes on in the picture');
    await page.press('Minus', '-'); assert.ok((await camera()).distance > a.distance * 1.05); await page.press('Digit0', '0'); await page.settled(); assert.ok(Math.abs((await camera()).distance / a.distance - 1) < 0.05);
    const lamps = () => page.state('design.lighting.lamps'), were = await lamps(); await page.press('KeyL', 'l'); assert.equal(await lamps(), !were, 'L switches the lamps');
    await page.done();
  });

  await part('adding', 'the list of furniture: always there on a computer, behind a button on a phone, also on one that is held sideways', async () => {
    for (const lang of ['en', 'ar']) for (const [device, view] of Object.entries(DEVICES)) {
      const page = await open('&home=courtyard', { ...view, lang }), where = async () => (await page.at(0, 0)).map(Math.round), home = await where();
      const seen = () => page.run(() => {
        const shown = css => [...document.querySelectorAll(css)].some(e => e.checkVisibility({ visibilityProperty: true }));
        return { list: shown('.list, .picker'), button: shown('.add'), places: shown('.modes') };
      });
      const look = async (list, button, places) => { await page.settled(); assert.deepEqual(await seen(), { list, button, places }, `${device} ${lang}`); assert.deepEqual(await page.cramped(), []); };
      if (device === 'desktop') await look(true, false, true); else {
        await look(false, true, true);
        await page.clickOn('.add'); await look(true, false, device !== 'phone');
        // on a phone the list covers nearly everything. The home would only jump about behind it
        if (device === 'phone') assert.deepEqual(await where(), home, 'the home stands still');
        const corner = await page.run(l => {
          const [list, cross] = [':is(.list, .picker)', ':is(.list, .picker) .head .ib'].map(css => document.querySelector(css).getBoundingClientRect());
          return l === 'ar' ? cross.left - list.left : list.right - cross.right;
        }, lang);
        assert.ok(corner > 0 && corner < 8, `the cross stands in the corner, as in every card: ${corner}`);
        await page.shot(`adding-1-${device}-${lang}`);
        await page.press('Escape'); await look(false, true, true);
        // the engine of step 1 shows a home from another side when it gets another part of the window
        assert.deepEqual(await where(), home, 'the home is back where it stood');
        assert.ok(await page.run(() => document.activeElement.matches('.add')), 'the keyboard is back at the button');
        await page.clickOn('.add'); await page.clickOn(':is(.list, .picker) .head .ib', say(lang, 'furnish.close')); await look(false, true, true);
        await page.clickOn('.add');
      }
      // "Will it get in?" has the window for itself. A list that was open before is open again afterwards
      const ask = question => page.run(asked => { window.planner.page.setState({ question: asked }); }, question), size = { width: 0, depth: 0, height: 0 };
      await ask({ item: null, name: null, size, room: 'living' }); await look(false, false, true);
      await ask(null); await look(true, false, device !== 'phone');
      await page.done();
    }
  });

  await part('late', 'a 3D picture that cannot be downloaded: the page says so, the drawing stays, and it can be tried again', async () => {
    const page = await open('&home=courtyard', { before: () => { delete Navigator.prototype.serviceWorker; } }), t = key => say('en', key), stuck = () => page.run(() => window.planner.page.getState().picture);
    await page.tell('Network.setBlockedURLs', { urls: ['*studio-*.js'] });
    await page.goto(`${server.url}?home=courtyard`);
    await page.until(() => !!document.querySelector('[role=alert] .message'));
    assert.equal(await stuck(), 'failed'); assert.equal((await page.said()).replace(/\s*\n\s*/g, ' '), `${t('error.picture')} ${t('error.again')}`);
    assert.ok(await page.run(() => document.querySelector('.flat img').naturalWidth > 0), 'the drawing stays');
    await page.shot('late-1-failed');
    await page.tell('Network.setBlockedURLs', { urls: [] });
    page.problems.splice(0); // the download that failed
    await page.clickOn('.message button'); await page.until(ready);
    await page.done();
  });

  await part('tools', 'drawing, furnishing and the menus come after the first picture: whoever is faster waits for them, and a download that fails can be repeated', async () => {
    for (const lang of ['en', 'ar']) {
      const REST = /assets\/rest-[\w-]+\.js$/, page = await open('', { lang, hold: REST });
      await page.until(() => window.planner?.page.getState().still === 'gone', 20000);
      await page.clickOn('button', say(lang, 'first.draw')); await page.until(() => window.planner.page.getState().place === 'draw');
      assert.equal(await page.run(() => !!document.querySelector('main .sheet')), false);
      await page.until(words => { const e = document.querySelector('main .loading'); return e?.innerText === words && getComputedStyle(e).opacity === '1'; }, 5000, say(lang, 'load.home')); await page.tidy('waiting for the tools');
      await page.run(() => { window.planner.page.setState({ message: { key: 'error.storage', tone: 'wrong', stays: true } }); }); await page.tidy('waiting, and something is said'); await page.run(() => { window.planner.page.setState({ message: null }); });
      page.release(); await page.until(() => !!document.querySelector('main .sheet') && !document.querySelector('.loading')); await page.done();
    }

    // the connection is gone in the moment after the picture
    const page = await open('', { ...DEVICES.phone, prepare: p => p.tell('Network.setBlockedURLs', { urls: ['*/rest-*.js'] }) });
    await page.until(() => window.planner?.page.getState().still === 'gone', 20000); await page.settled(); assert.equal(await page.said(), '', 'nobody needs it yet');
    await page.clickOn('button', say('en', 'first.draw')); await page.until(words => document.querySelector('.message')?.innerText.includes(words), 5000, say('en', 'error.page')); await page.tidy('without the tools');
    await page.tell('Network.setBlockedURLs', { urls: [] });
    await page.clickOn('.message button', say('en', 'error.again')); await page.until(() => !!window.planner?.page.getState().rest, 20000);
    await page.clickOn('button', say('en', 'first.draw')); await page.until(() => !!document.querySelector('main .sheet'));
    page.problems.splice(0); await page.done();
  });

  await part('flat', 'a browser without 3D: the page says so, and the drawing can be used with the mouse and the keyboard', async () => {
    for (const lang of ['en', 'ar']) {
      const t = key => say(lang, key), page = await open('&home=courtyard', { lang, webgl: false });
      await page.until(() => !!document.querySelector('[role=alert] .message')); assert.equal(await page.said(), t('error.webgl'));
      assert.equal(await page.run(() => document.querySelector('.loading')), null, 'nobody waits for a picture that never comes');
      await page.shot(`flat-1-${lang}`);
      // the middle of the bedroom, found over the drawing itself
      const room = await page.run(() => {
        const { home } = window.planner.home.getState(), { id, bounds: [a, b, c, d] } = home.rooms.find(r => r.use === 'bedroom'), all = home.bounds;
        const box = document.querySelector('.flat').getBoundingClientRect();
        return { id, box: [box.width, box.height], share: [((a + c) / 2 - all[0]) / (all[2] - all[0]), ((b + d) / 2 - all[1]) / (all[3] - all[1])] };
      });
      assert.deepEqual(room.box, [1440, 900]);
      const drawn = await page.run(() => { const r = document.querySelector('.flat img').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
      await page.click(drawn[0] + drawn[2] * room.share[0], drawn[1] + drawn[3] * room.share[1]);
      assert.ok(await page.state('selection.id'), 'a click selects'); assert.equal(await page.run(() => document.querySelectorAll('.flat .picked').length), 2, 'and shows it');
      await page.press('Escape'); assert.equal(await page.state('selection'), null);
      const drawing = () => page.run(() => document.querySelector('.flat img').src), empty = await drawing();
      const tryOut = many => page.run(n => { const { home, page } = window.planner; page.setState({ tried: home.getState().design.furniture.slice(0, n).map(f => ({ ...f, position: [1, 0, 1] })) }); }, many);
      await tryOut(1); await page.settled(); assert.notEqual(await drawing(), empty, 'seats that are tried out stand in the drawing');
      await tryOut(0); await page.settled(); assert.equal(await drawing(), empty, 'and leave it as it was');
      // "Will it get in?" draws the way on a plan of its own. It gets the same place, and this one steps aside for it
      const [inPlace, clear, seen] = await page.run(() => {
        const way = document.createElement('div'), paper = document.querySelector('.flat img'), box = e => e.getBoundingClientRect(), look = () => getComputedStyle(paper).visibility;
        way.className = 'flat-way'; way.style.cssText = 'position: fixed; inset: var(--free)'; document.body.append(way);
        const free = box(way), old = box(paper), panels = [...document.querySelectorAll('[data-covers]')].map(box).filter(p => p.width && p.height), during = look();
        way.remove();
        return [
          free.left <= old.left + 1 && free.top <= old.top + 1 && free.right >= old.right - 1 && free.bottom >= old.bottom - 1,
          panels.length > 1 && panels.every(p => p.right <= free.left || p.left >= free.right || p.bottom <= free.top || p.top >= free.bottom), [during, look()],
        ];
      });
      assert.deepEqual([inPlace, clear, seen], [true, true, ['hidden', 'visible']]);
      for (const words of ['mode.draw', 'mode.furnish']) { await page.clickOn('.modes button', t(words)); assert.ok(await page.run(() => document.querySelector('.flat img').naturalWidth > 0), words); }
      await page.run(() => { window.planner.page.setState({ message: null }); }); await page.clickOn('.modes button', t('mode.walk')); assert.equal(await page.said(), t('error.webgl')); assert.equal(await place(page), 'furnish');
      await remove(page); await page.kept(); await page.reload();
      await page.until(() => !!document.querySelector('.flat img'));
      assert.equal(await page.state('design.furniture.length'), openSample('courtyard').designs[0].furniture.length - 1, 'the home is kept');
      await page.done();
    }
  });

  await part('shared', 'a home from a link: nothing can be changed, and "Make my own copy" makes it one\'s own', async () => {
    const file = openSample('studio'), { url } = await linkOf({ ...file, plan: { ...file.plan, name: 'Noor' } }, file.designs[0].id, server.url), hash = new URL(url).hash;
    for (const [device, view] of Object.entries({ ...DEVICES, large: { width: 1920, height: 1080 } })) for (const lang of ['en', 'ar']) {
      const t = key => say(lang, key), page = await open(hash, { ...view, lang });
      assert.equal(await place(page), 'look');
      const [free, bar] = await page.run(() => [parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--free')), document.querySelector('.slip').getBoundingClientRect().bottom]);
      assert.ok(free >= bar, `${device} ${lang}: the home stands under the bar, not in the gap between its two halves: ${free} and ${bar}`);
      assert.equal(await page.run(() => document.querySelector('.names bdi').textContent), 'Noor');
      // held sideways the bar has no room for these words. The note says the same
      assert.deepEqual(await page.run(() => [...document.querySelectorAll('.state')].filter(e => e.offsetWidth).map(e => e.textContent)), device === 'phone-sideways' ? [] : [t('shared.tag')]);
      assert.deepEqual(await names(page, '.modes'), [t('shared.above'), t('mode.walk')]);
      const before = await page.file(); await remove(page); assert.equal(await page.file(), before, 'nothing can be changed'); assert.equal(await page.said(), '');
      await page.shot(`shared-1-${device}-${lang}`);
      await page.clickOn('button', t('shared.copy')); await page.until(words => document.querySelector('.message')?.textContent.includes(words), 10000, t('save.file'));
      assert.equal(await place(page), 'furnish'); assert.equal(await page.run(() => location.hash), '', 'the address is short again');
      await remove(page); await page.kept(); await page.reload(); await page.until(ready); assert.equal(await page.state('plan.name'), 'Noor', 'it is there the next time'); assert.equal(await place(page), 'furnish');
      await page.done();
    }
    // a link that lost its end on the way
    const page = await open(hash.slice(0, -40), { prepare: () => undefined });
    await page.until(words => document.querySelector('.message')?.innerText === words, 20000, say('en', 'shared.broken')); assert.equal(await place(page), 'first'); await page.done();
  });

  await part('halves', 'what a link or a file needs does not arrive: the page says so, every change is kept all the same, and trying again helps', async () => {
    const block = files => p => p.tell('Network.setBlockedURLs', { urls: files }), t = key => say('en', key);
    const file = openSample('studio'), { url } = await linkOf({ ...file, plan: { ...file.plan, name: 'Noor' } }, file.designs[0].id, server.url), hash = new URL(url).hash;
    const page = await open(hash, { prepare: block(['*/home-link-*.js']) });
    await page.until(words => document.querySelector('.message')?.innerText.includes(words), 10000, t('error.page'));
    await page.until(() => window.planner.page.getState().still === 'gone', 20000); assert.equal(await place(page), 'first');
    await page.clickOn('button', t('first.draw')); await page.rename('My own'); assert.deepEqual(await page.stored('homes'), ['My own']);
    await block([])(page); await page.clickOn('.message button', t('error.again')); await page.until(() => window.planner?.page.getState().place === 'look', 20000); await page.until(() => document.querySelector('.names bdi').textContent === 'Noor');
    page.problems.splice(0); await page.done();

    // a file with a floor that the page does not know
    const moon = JSON.parse(writeHome({ ...file, plan: { ...file.plan, name: 'Moon' } })), path = join(work, 'moon.json'); moon.designs[0].paint = { [`${file.plan.rooms[0].id}.floor`]: { material: 'moon-dust' } }; await writeFile(path, JSON.stringify(moon));
    const other = await open('', { prepare: block(['*/change-*.js']) });
    await other.until(() => window.planner?.page.getState().still === 'gone', 20000); await other.drop(path);
    await other.until(words => document.querySelector('.message')?.innerText.includes(words), 10000, t('error.page')); assert.equal(await other.state('plan.name'), 'Moon'); await other.kept(); assert.deepEqual(await other.stored('homes'), ['Moon']);
    other.problems.splice(0); await other.done();
  });

  await part('leave', 'a change that was made just before somebody leaves is kept', async () => {
    const page = await open('&home=studio'), pieces = await page.state('design.furniture.length');
    await remove(page); await page.clickOn('.mark'); assert.equal(await place(page), 'first'); await pause(1200);
    await page.goto(server.url); await page.until(ready);
    assert.equal(await place(page), 'furnish', 'one\'s own home opens the next time'); assert.equal(await page.state('design.furniture.length'), pieces - 1);
    await page.done();
  });

  await part('narrow', 'tablets, phones and small windows, as with large text: nothing runs out, nothing lies over something else, a finger finds room', async () => {
    const mouse = [[1280, 720], [860, 700], [720, 450]], finger = [[1180, 820], [1024, 768], [768, 1024], [430, 932], [360, 640], [320, 568]], wrong = [];
    for (const lang of ['en', 'ar']) for (const [width, height] of [...mouse, ...finger]) {
      const page = await open('&home=courtyard', { width, height, lang, phone: finger.some(([w]) => w === width), calm: true });
      const look = async name => {
        await page.still(); await drawn(page);
        const found = await page.cramped(), room = await page.run(() => document.querySelector('.names')?.offsetWidth ?? Infinity);
        if (room < 80) found.push(`only ${room} pixels are left for the name of the home`);
        wrong.push(...found.map(what => `${width} × ${height} ${lang} ${name}: ${what}`));
        await page.shot(`narrow-${width}x${height}-${lang}-${name}`);
      };
      await page.rename({ en: 'The flat of my parents in Riyadh, second floor', ar: 'شقة الوالدين في الرياض، الدور الثاني' }[lang]);
      for (const name of ['furnish', 'draw', 'walk']) { await page.clickOn('.modes button', say(lang, `mode.${name}`)); await look(name); }
      for (const name of ['menu', 'more', 'save', 'share', 'about']) { await page.run(n => { window.planner.page.setState({ open: n }); }, name); await look(name); }
      await page.run(() => { window.planner.page.setState({ place: 'first', open: null }); }); await look('first');
      await page.done();
    }
    assert.deepEqual(wrong, []);
  }, 240000);

  await part('spoken', 'a screen reader finds a name for everything that can be used, in the language of the page, and all words can be read', async () => {
    const wrong = [];
    for (const lang of ['en', 'ar']) for (const device of ['desktop', 'phone']) for (const dark of [false, true]) {
      const page = await open('&home=courtyard', { ...DEVICES[device], lang, dark, calm: true });
      const look = async name => {
        await page.still(); await drawn(page);
        wrong.push(...[...(await page.unspoken()), ...(await page.faint())].map(what => `${device} ${lang} ${dark ? 'evening' : 'day'} ${name}: ${what}`));
      };
      for (const name of ['furnish', 'draw', 'walk']) { await page.clickOn('.modes button', say(lang, `mode.${name}`)); await look(name); }
      for (const name of ['menu', 'more', 'save', 'share', 'about']) { await page.run(n => { window.planner.page.setState({ open: n }); }, name); await look(name); }
      await page.run(() => { window.planner.page.setState({ place: 'first', open: null }); }); await look('first');
      await page.done();
    }
    assert.deepEqual(wrong, []);
  });

  await part('looks', 'the first screen in both languages, by day and in the evening, on a computer and on a phone', async () => {
    // with less movement the sofa waits in the gate, and that is the moment of the first picture
    for (const dark of [false, true]) await screens('01-first-visit', { address: '', dark, calm: true }, async (page, lang) => {
      await page.settled();
      assert.deepEqual(await page.run(() => { const { dir, dataset } = document.documentElement; return [dir, dataset.light]; }), [lang === 'ar' ? 'rtl' : 'ltr', dark ? 'evening' : 'day']);
    });
  }, 300000);

  await part('message-beside', 'a message lies over no list, no card and no small plan, and on a phone not over the piece that was just added', async () => {
    const wrong = [];
    for (const lang of ['en', 'ar']) {
      for (const [width, height] of [[860, 700], [1024, 768], [1280, 720], [1440, 900]]) {
        const page = await open('&home=courtyard', { width, height, lang, calm: true });
        const look = async (name, others) => {
          await page.run(() => { window.planner.page.setState({ message: { key: 'open.changed', values: { list: 'one two three four five six seven eight nine ten' }, tone: 'said', button: { key: 'bar.undo', run: () => undefined } } }); });
          await page.still();
          wrong.push(...(await page.run(css => {
            const told = document.querySelector('.told').getBoundingClientRect(), found = told.left < 0 || told.right > innerWidth ? ['the window'] : [];
            for (const other of document.querySelectorAll(css)) { const { left, top, right, bottom, width: w } = other.getBoundingClientRect(); if (w && left < told.right && right > told.left && top < told.bottom && bottom > told.top) found.push(other.className); }
            return found;
          }, others)).map(what => `${width} x ${height} ${lang} ${name}: ${what}`));
          await page.shot(`message-${width}x${height}-${lang}-${name}`);
          await page.run(() => { window.planner.page.setState({ message: null }); });
        };
        await page.clickOn('.modes button', say(lang, 'mode.furnish'));
        await page.run(() => { const { design, select } = window.planner.home.getState(); select({ kind: 'furniture', id: design.furniture.find(f => f.catalogId.startsWith('sofa')).id }); });
        await page.settled(); await look('furnish', '.list, .sheet.end, .modes');
        await page.clickOn('.modes button', say(lang, 'mode.walk')); await page.settled(); await look('walk', '.mini, .modes');
        await page.done();
      }
      const page = await open('&home=courtyard', { ...DEVICES.phone, lang, calm: true });
      await page.clickOn('.modes button', say(lang, 'mode.furnish')); await page.clickOn('.add'); await page.until(() => !!document.querySelector('.thing')); await page.clickOn('.thing'); await page.settled();
      assert.equal(await page.said(), say(lang, 'furnish.drag'));
      const over = await page.run(() => {
        const { view, home } = window.planner, { design, selection } = home.getState(), { position: [x, , z], size: [w, h, d] } = design.furniture.find(f => f.id === selection.id), told = document.querySelector('.told').getBoundingClientRect();
        const spots = [-1, 0, 1].flatMap(a => [-1, 0, 1].flatMap(b => [0, h * 100].map(up => view.studio.screenOf([(x + a * w / 2) * 100, (z + b * d / 2) * 100], up))));
        return spots.filter(at => at && at[0] > told.left && at[0] < told.right && at[1] > told.top && at[1] < told.bottom).length;
      });
      if (over) wrong.push(`phone ${lang}: over ${over} places of the piece`);
      await page.shot(`message-phone-${lang}`); await page.done();
    }
    assert.deepEqual(wrong, []);
  }, 240000);
}
