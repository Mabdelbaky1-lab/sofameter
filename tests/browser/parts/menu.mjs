// The menus and sheets: several homes, files, saving, "More" with all its pages, sharing, and the page for somebody who opens a link.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { KEYS } from '../../../src/core/keys.ts';
import { readHome, writeHome } from '../../../src/design/file.ts';
import { DESIGN_LIMITS, LIGHTING } from '../../../src/design/types.ts';
import { planDrawing } from '../../../src/export/drawing.ts';
import { furnitureList } from '../../../src/export/list.ts';
import { catalogById } from '../../../src/furniture/catalog.ts';
import { linkOf, openLink } from '../../../src/link/home-link.ts';
import { MAKER, PAGE, SOURCE } from '../../../src/name.ts';
import texts from '../../../src/page/texts.json' with { type: 'json' };
import { say } from '../../../src/page/texts.ts';
import { homeOf } from '../../../src/plan/derive.ts';
import { roomName } from '../../../src/plan/words.ts';
import { openSample, SAMPLES } from '../../../src/samples/index.ts';
import { cm, roomSize, squareMetres } from '../../../src/units.ts';
import { serve } from '../driver.mjs';

/** The home of the pictures in the design: one room that somebody has just drawn. */
const NEW_HOME = fileURLToPath(new URL('../../homes/my-new-home.home.json', import.meta.url));
const EVIL = '<img src=x onerror="window.hacked=1"><b>Room</b>';

export default async function ({ part, open, screens, ready, work, root, server, DEVICES }) {
  const place = page => page.run(() => window.planner.page.getState().place);
  /** The open home as a file would hold it: the names of pieces inside the page are new every time it is opened. */
  const inFile = async page => writeHome(JSON.parse(await page.file()));
  const title = page => page.run(() => document.querySelector('.names bdi').textContent);
  const remove = page => page.run(() => { const s = window.planner.home.getState(); s.removeFurniture([s.design.furniture[0].id]); });
  const quiet = async page => { await page.run(() => { window.planner.page.setState({ message: null }); }); await page.until(() => !document.querySelector('.message')); };
  /** Esc in the strip: somebody does not want the removed home back. */
  const letGo = async page => { await page.press('Escape'); await page.until(() => !document.querySelector('.message')); };
  const closed = page => page.until(() => !document.querySelector('[role=dialog]'));
  /** Opens a window from the bar, as somebody does, and waits for it. */
  const menu = async page => { await page.clickOn('.home'); await page.until(() => !!document.querySelector('[role=dialog]')); await page.still(); };
  const press = (page, words) => page.clickOn('[role=dialog] button', words);
  /** What the menu lists: the name and the small words behind it, what is open now, and what can be removed. */
  const listed = (page, lang = 'en') => page.run((...labels) => {
    const list = document.querySelector(`[role=dialog] ul[aria-label="${labels[0]}"]`), words = e => ({ name: e.querySelector('span:nth-child(2)').textContent, note: e.querySelector('small')?.textContent ?? '', open: e.getAttribute('aria-current') === 'true' });
    return [...list?.children ?? []].map(li => ({ ...words(li.querySelector('.row-b')), remove: li.querySelector('.ib')?.getAttribute('aria-label') ?? null }));
  }, say(lang, 'menu.homes'));
  const names = async (page, lang) => (await listed(page, lang)).map(h => h.name);
  const waitFor = (page, all, lang = 'en') => page.until((label, wanted) => JSON.stringify([...document.querySelector(`[role=dialog] ul[aria-label="${label}"]`)?.children ?? []].map(li => li.querySelector('.row-b span:nth-child(2)').textContent)) === wanted, 5000, say(lang, 'menu.homes'), JSON.stringify(all));
  /** Writes a file that somebody might open. */
  const paper = async (name, value) => { const file = join(work, name); await writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); return file; };
  const FILE = '[role=dialog] input[type=file]';
  /** Waits until the open window has this title. */
  const head = async (page, words) => { await page.until(w => document.querySelector('[role=dialog]')?.getAttribute('aria-label') === w, 5000, words); await page.still(); };
  /** From the bar to "More", and on through these rows. */
  const more = async (page, lang, ...rows) => { await menu(page); for (const row of ['menu.more', ...rows]) { await press(page, say(lang, row)); await page.still(); } };
  const back = page => page.clickOn('[role=dialog] .head .tb');
  const focused = page => page.run(() => document.activeElement.textContent || document.activeElement.getAttribute('aria-label'));
  /** One of two or three: what is chosen in the group with this name, and choosing something else. */
  const chosen = (page, group) => page.run(g => document.querySelector(`[role=dialog] [role=group][aria-label="${g}"] [aria-pressed=true]`)?.textContent ?? null, group);
  const choose = (page, group, words) => page.clickOn(`[role=dialog] [role=group][aria-label="${group}"] button`, words);
  const ticks = page => page.run(() => [...document.querySelectorAll('[role=dialog] .tick')].map(e => [e.textContent, e.querySelector('input').checked]));
  /** What the sliders say, by their names, and moving one with the keys. */
  const levels = page => page.run(() => Object.fromEntries([...document.querySelectorAll('[role=dialog] input[type=range]')].map(e => [e.getAttribute('aria-label'), e.getAttribute('aria-valuetext')])));
  /** The arrow key that makes a value larger: a slider begins where people begin to read. */
  const onward = lang => (lang === 'ar' ? 'ArrowLeft' : 'ArrowRight');
  const slide = async (page, name, key, times = 1) => {
    await page.run(n => { document.activeElement.blur(); document.querySelector(`[role=dialog] input[type=range][aria-label="${n}"]`).focus(); }, name);
    for (let i = 0; i < times; i++) await page.press(key);
  };
  const percent = (n, lang) => say(lang, 'unit.percent', { n });
  /** Where a point of the plan, in metres, lies in a browser without 3D. The drawing itself says which part of the plan it shows. */
  const inDrawing = (page, point) => page.run(([x, y]) => {
    const paper = document.querySelector('.flat img'), [x0, y0, wide] = /viewBox="([^"]*)"/.exec(decodeURIComponent(paper.src))[1].split(' ').map(Number), { left, top, width } = paper.getBoundingClientRect(), scale = width / wide;
    return [left + (x * 100 - x0) * scale, top + (y * 100 - y0) * scale];
  }, point);
  const setting = (page, name) => page.run(n => window.planner.page.getState().settings[n], name);
  /** What the page saves lands in a folder of its own. files() waits for this many and gives their names. Chrome puts an empty file under
   *  the last name before it moves the finished one there, so only files with something in them count. */
  const saves = async page => {
    const folder = await mkdtemp(join(work, 'saved-')); await page.downloads(folder);
    const files = async count => {
      for (const end = Date.now() + 20000; Date.now() < end; await new Promise(next => { setTimeout(next, 30); })) {
        const all = (await readdir(folder)).filter(f => !/^\.|\.crdownload$/.test(f)), sizes = await Promise.all(all.map(async f => (await stat(join(folder, f))).size));
        if (all.length >= count && sizes.every(Boolean)) return all.sort();
      }
      throw new Error(`fewer than ${count} files were saved`);
    };
    const bytes = name => readFile(join(folder, name)); return { files, bytes, text: async name => String(await bytes(name)) };
  };
  /** Words that look like one: the font of the titles has a narrow gap between them, and the page has to widen it. */
  const glued = page => page.run(() => [...document.querySelectorAll('[role=dialog] *, .sheet *')].filter(e => {
    const { fontFamily, wordSpacing } = getComputedStyle(e);
    return fontFamily.startsWith('"Reem Kufi"') && parseFloat(wordSpacing) === 0 && [...e.childNodes].some(n => n.nodeType === Node.TEXT_NODE && /\S\s\S/.test(n.data));
  }).map(e => e.textContent));
  /** Nothing is cut off, too small, too pale, glued together or without a name. */
  const sound = async (page, where) => {
    for (const [what, found] of [['cramped', await page.cramped()], ['faint', await page.faint()], ['unspoken', await page.unspoken()], ['glued', await glued(page)]]) assert.deepEqual(found, [], `${where}: ${what}`);
  };

  // --- several homes ----------------------------------------------------------------------------------------------------------

  await part('menu-homes', 'several homes side by side: open, rename, set the ceiling, begin anew, look at the samples', async () => {
    for (const device of ['desktop', 'phone']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=courtyard', { ...DEVICES[device], lang }), sample = SAMPLES[0].names[lang], own = t('home.mine'), noor = { en: 'Noor', ar: 'نور' }[lang];
      await menu(page);
      assert.deepEqual(await listed(page, lang), [], 'a sample is no home of one\'s own');
      assert.deepEqual(await page.run(() => { const row = document.querySelector('[role=dialog] [aria-current]'); return [row.querySelector('span').textContent, row.querySelector('small').textContent]; }), [sample, t('menu.sample.tag')]);
      // the bar of a phone has no room for the other language
      if (device === 'phone') for (const to of [{ en: 'ar', ar: 'en' }[lang], lang]) {
        await page.clickOn('[role=dialog] button.row-b[lang]'); await page.until(l => document.documentElement.lang === l, 5000, to); await page.settled();
        assert.deepEqual(await page.run(() => [document.documentElement.dir, document.querySelector('[role=dialog] [aria-current] span').textContent]), [{ en: 'ltr', ar: 'rtl' }[to], SAMPLES[0].names[to]]); await sound(page, `the menu, now ${to}`);
      }
      await press(page, sample); await closed(page); assert.equal(await page.state('open.sample'), 'courtyard', 'the row of the open home only closes the menu');

      // whoever changes a sample has a home of their own
      await remove(page); await page.kept(); await menu(page); await waitFor(page, [own], lang);
      assert.deepEqual(await listed(page, lang), [{ name: own, note: '', open: true, remove: `${t('menu.remove')}: \u2068${own}\u2069` }]);
      await press(page, t('menu.rename')); await page.until(() => document.activeElement.matches('[role=dialog] input[type=text]'));
      await page.type(`  ${noor}  `); await page.press('Enter');
      assert.equal(await title(page), noor); await waitFor(page, [noor], lang);
      assert.equal(await page.run(() => document.activeElement.textContent), t('menu.rename'), 'the keyboard is back at the row');
      // Esc takes back what was typed, and the menu stays
      await page.press('Enter'); await page.type('Something else'); await page.press('Escape');
      assert.equal(await title(page), noor); assert.ok(await page.run(() => !!document.querySelector('[role=dialog]')));
      await page.typeSize(t('menu.height'), '2.85'); assert.equal(await page.state('plan.ceiling'), 285);
      await page.shot(`menu-homes-1-${device}-${lang}`);

      // a second home. It is on the list as soon as something is drawn
      await press(page, t('menu.new')); await closed(page); assert.equal(await place(page), 'draw'); assert.equal(await page.state('plan.rooms.length'), 0); assert.equal(await title(page), own);
      await menu(page); await waitFor(page, [own, noor], lang); assert.equal((await listed(page, lang))[0].remove, null, 'nothing is drawn, so there is nothing to remove');
      await page.press('Escape'); await closed(page);
      await page.run(() => { const s = window.planner.home.getState(); s.setPlan({ ...s.plan, rooms: [{ id: 'a', use: 'living', corners: [[0, 0], [500, 0], [500, 400], [0, 400]] }] }); });
      await page.kept(); await menu(page); await waitFor(page, [own, noor], lang);
      assert.deepEqual((await listed(page, lang)).map(h => [h.open, !!h.remove]), [[true, true], [false, true]]);
      await press(page, noor); await closed(page); assert.equal(await title(page), noor); assert.equal(await page.state('plan.ceiling'), 285); assert.equal(await place(page), 'furnish');
      await menu(page); await waitFor(page, [noor, own], lang); await page.press('Escape'); await closed(page); // the open home comes first

      // the other samples have a page of their own, with a drawing of each
      await menu(page); await press(page, t('menu.samples.other'));
      await page.until(words => document.querySelector('[role=dialog]').getAttribute('aria-label') === words, 5000, t('menu.samples')); await page.settled();
      assert.deepEqual(await page.run(() => [...document.querySelectorAll('[role=dialog] .thumb')].map(e => [e.querySelector('b').textContent, e.querySelector('img').naturalWidth > 0])), SAMPLES.map(s => [s.names[lang], true]));
      assert.deepEqual([await page.cramped(), await page.unspoken(), await page.faint()], [[], [], []]);
      await page.shot(`menu-homes-2-samples-${device}-${lang}`);
      await page.clickOn('[role=dialog] .tb', t('menu.samples')); assert.equal(await page.run(() => document.activeElement.textContent), t('menu.samples.other'), 'back at the row that led there');
      await press(page, t('menu.samples.other')); await press(page, SAMPLES[2].names[lang]); await closed(page);
      assert.equal(await page.state('open.sample'), SAMPLES[2].id); assert.equal(await title(page), SAMPLES[2].names[lang]);
      await menu(page); await waitFor(page, [own, noor], lang); assert.deepEqual((await listed(page, lang)).map(h => h.open), [false, false], 'nothing was replaced');
      await page.done();
    }
  });

  await part('menu-remove', 'a removed home leaves the list at once and comes back with "Undo"; when that is gone, it is forgotten', async () => {
    for (const device of ['desktop', 'phone']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=studio', { ...DEVICES[device], lang }), pieces = await page.state('design.furniture.length');
      const bin = name => page.clickOn('[role=dialog] .ib', `${t('menu.remove')}: \u2068${name}\u2069`);
      const said = name => page.until(words => document.querySelector('.message p')?.textContent === words, 5000, t('menu.removed', { name }));
      await remove(page); await page.rename('First');
      await page.run(() => { window.planner.home.getState().openHome(window.planner.home.getState().homeFile()); window.planner.home.setState({ revision: 1 }); }); await page.rename('Second');
      await menu(page); await waitFor(page, ['Second', 'First'], lang);

      // one that is not open: the menu stays, the row is gone, and "Undo" has the keyboard
      await bin('First'); await said('First'); await waitFor(page, ['Second'], lang);
      assert.equal(await page.run(() => document.activeElement.textContent), t('bar.undo')); assert.deepEqual(await page.stored('homes'), ['First', 'Second'], 'it is not forgotten yet');
      const [strip, box] = await page.run(() => ['.message', '[role=dialog]'].map(css => { const r = document.querySelector(css).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
      assert.ok(strip[2] <= box[0] || strip[0] >= box[2] || strip[3] <= box[1] || strip[1] >= box[3], `${device}: the strip lies over the menu: ${strip} and ${box}`);
      await page.shot(`menu-remove-1-${device}-${lang}`);
      await page.clickOn('.message button', t('bar.undo')); await waitFor(page, ['Second', 'First'], lang);
      await bin('First'); await said('First'); await letGo(page); assert.deepEqual(await names(page, lang), ['Second'], 'Esc closes the strip and not the menu');
      await page.until(async () => { const db = await new Promise(done => { const r = indexedDB.open('home-plan'); r.onsuccess = () => done(r.result); }); const all = await new Promise(done => { const r = db.transaction('homes').objectStore('homes').getAll(); r.onsuccess = () => done(r.result); }); db.close(); return all.length === 1; });
      assert.deepEqual(await page.stored('homes'), ['Second']);

      // the open one: the first page comes, and "Undo" brings it back with its last change
      await remove(page); await bin('Second'); await said('Second'); await closed(page); assert.equal(await place(page), 'first');
      await page.clickOn('.message button', t('bar.undo')); await page.until(() => window.planner.page.getState().place === 'furnish');
      assert.equal(await title(page), 'Second'); assert.equal(await page.state('design.furniture.length'), pieces - 2);

      // a home that was drawn this very moment does not come back either
      await menu(page); await press(page, t('menu.new')); await closed(page); await page.run(() => { const s = window.planner.home.getState(); s.setPlan({ ...s.plan, name: 'Third', rooms: [{ id: 'a', use: 'living', corners: [[0, 0], [500, 0], [500, 400], [0, 400]] }] }); });
      await menu(page); await waitFor(page, ['Third', 'Second'], lang); await bin('Third'); await said('Third'); assert.equal(await title(page), 'Second', 'the next home opens'); await letGo(page);
      await page.until(async () => { const db = await new Promise(done => { const r = indexedDB.open('home-plan'); r.onsuccess = () => done(r.result); }); const all = await new Promise(done => { const r = db.transaction('homes').objectStore('homes').getAll(); r.onsuccess = () => done(r.result); }); db.close(); return all.length === 1; });
      await menu(page); assert.deepEqual(await names(page, lang), ['Second']); assert.deepEqual(await page.stored('homes'), ['Second']);
      await page.done();
    }
  });

  await part('menu-alike', 'homes with the same name can be told apart', async () => {
    const page = await open('&home=studio'); await remove(page); await page.kept();
    await page.run(() => { window.planner.home.getState().openHome(window.planner.home.getState().homeFile()); window.planner.home.setState({ revision: 1 }); }); await page.kept();
    await menu(page); await waitFor(page, [say('en', 'home.mine'), say('en', 'home.mine')]);
    // the list is complete in the moment the menu opens, so nothing jumps away under the pointer
    await page.press('Escape'); await closed(page);
    assert.equal(await page.run(async () => { document.querySelector('.home').click(); await null; return document.querySelectorAll('[role=dialog] li').length; }), 2);
    for (const { note } of await listed(page)) assert.match(note, /^\d{1,2} \w{3}.* \d{2}:\d{2}$/, 'when it was changed last');
    await page.done();
  });

  await part('menu-tabs', 'a home that is removed in one tab is gone, and what another tab goes on with stays', async () => {
    const one = await open('&home=studio', { width: 1000, height: 700 });
    await one.rename('Fifth');
    await one.run(() => { window.planner.home.getState().openHome(window.planner.home.getState().homeFile()); window.planner.home.setState({ revision: 1 }); }); await one.rename('Sixth');
    await one.run(() => {
      const c = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }), h = window.planner.home.getState(); c.getContext('2d').fillRect(0, 0, 8, 8);
      h.paintSurfaces([`${h.plan.rooms[0].id}.floor`], { materialId: 'custom-image', textureAssetId: h.addPicture(c.toDataURL('image/png')), textureSize: 1 });
    });
    await one.kept(); assert.equal((await one.stored('pictures')).length, 1);
    const two = await open('', { width: 1000, height: 700, beside: one }); await two.front();
    await menu(two); await waitFor(two, ['Sixth', 'Fifth']);
    await press(two, 'Fifth'); await closed(two); await menu(two); await waitFor(two, ['Fifth', 'Sixth']);
    await two.clickOn('[role=dialog] .ib', 'Sixth'); await two.until(() => !!document.querySelector('.message')); await letGo(two);
    await two.until(async () => { const db = await new Promise(done => { const r = indexedDB.open('home-plan'); r.onsuccess = () => done(r.result); }); const all = await new Promise(done => { const r = db.transaction('pictures').objectStore('pictures').getAll(); r.onsuccess = () => done(r.result); }); db.close(); return !all.length; });
    assert.deepEqual([await two.stored('homes'), (await two.stored('pictures')).length], [['Fifth'], 0], 'the home is gone, and its picture with it');
    await one.front(); await one.rename('Seventh');
    assert.deepEqual([await one.stored('homes'), (await one.stored('pictures')).length], [['Fifth', 'Seventh'], 1], 'whoever goes on with it keeps it, with its picture');
    await two.done(); await one.done();
  });

  // --- files ----------------------------------------------------------------------------------------------------------------------

  const room = { id: 'a', name: 'Room', use: 'living', corners: [[0, 0], [500, 0], [500, 400], [0, 400]] };
  const good = {
    format: 'home-plan', version: 1, unit: 'cm', name: 'From a friend', ceiling: 270, walls: { outer: 20, inner: 10 }, rooms: [room],
    doors: [{ id: 'd', kind: 'swing', from: [100, 400], to: [190, 400], height: 210, hinge: 'from', opens: 'north' }], windows: [], fixtures: [],
  };

  await part('menu-files', '"Open a plan file": a home of its own beside the open one; broken, huge, foreign, newer and dangerous files are refused in words', async () => {
    for (const device of ['desktop', 'phone']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=courtyard', { ...DEVICES[device], lang });
      await remove(page); const mine = await inFile(page); // changed a moment ago, and not kept yet
      await menu(page);
      assert.equal(await page.run(css => document.querySelector(css).accept, FILE), '', 'messengers give files other names, so every file can be chosen');
      await page.choose(FILE, await paper('PLAN-20261225-WA0004.txt', good)); await closed(page);
      assert.equal(await title(page), 'From a friend'); assert.equal(await place(page), 'furnish'); await page.kept();
      await menu(page); await waitFor(page, ['From a friend', t('home.mine')], lang); await press(page, t('home.mine')); await closed(page);
      assert.equal(await inFile(page), mine, 'the home that was open is still there, with its last change');

      const before = await inFile(page);
      for (const [name, value, words] of [
        ['broken.home.json', '{ "format": "home-plan", ', t('error.file')], ['holiday.jpg', '\xff\xd8\xff\xe0 no plan', t('error.file')], ['empty.home.json', '', t('error.file')], ['list.json', [1, 2, 3], t('error.file')],
        ['newer.home.json', { ...good, version: 9 }, t('error.newer')],
        ['proto.home.json', '{"format":"home-plan","version":1,"__proto__":{"rooms":[]},"rooms":{"length":1e9}}', t('error.file')],
        ['deep.home.json', '['.repeat(200000), t('error.file')],
      ]) {
        await quiet(page); await menu(page); await page.choose(FILE, await paper(name, value));
        await page.until(w => document.querySelector('[role=alert] .message p')?.textContent === w, 10000, words);
        assert.ok(await page.run(() => !!document.querySelector('[role=dialog]')), `${name}: the menu stays, to choose another file`);
        assert.equal(await inFile(page), before, `${name} changed the open home`);
        if (name === 'broken.home.json') await page.shot(`menu-files-1-${device}-${lang}`);
        await page.press('Escape'); await closed(page);
      }
      // a file of 61 million letters is not even read
      await quiet(page); await menu(page);
      await page.run(css => { const file = new File(['x'.repeat(61e6)], 'huge.home.json'), all = new DataTransfer(), input = document.querySelector(css); all.items.add(file); input.files = all.files; input.dispatchEvent(new Event('change', { bubbles: true })); }, FILE);
      await page.until(() => document.querySelectorAll('[role=alert] .message p').length === 2); assert.match(await page.said(), /61/); assert.equal(await inFile(page), before);
      await page.press('Escape'); await closed(page); await quiet(page);
      await page.done();
    }
  });

  await part('menu-names', 'the names in a file are only text, in every list and window', async () => {
    for (const lang of ['en', 'ar']) {
      const t = key => say(lang, key), page = await open('', { lang, calm: true });
      const design = name => ({ name, furniture: [{ item: 'floor-lamp', at: [200, 200], name: EVIL, notes: EVIL }] });
      await page.drop(await paper('evil.home.json', { ...good, name: EVIL, rooms: [{ ...room, name: EVIL }], designs: [design(EVIL), design('=cmd|calc')] }));
      await page.until(name => window.planner.home.getState().plan.name === name, 10000, EVIL); await page.kept();
      await menu(page); await waitFor(page, [EVIL], lang);
      const look = async name => { await page.settled(); assert.deepEqual(await page.run(() => [window.hacked ?? null, document.querySelectorAll('b img, img[src="x"], iframe, object').length, [...document.querySelectorAll('b')].filter(e => e.textContent === 'Room').length]), [null, 0, 0], name); };
      await look('menu');
      await page.clickOn('[role=dialog] .ib', t('menu.remove')); await page.until(() => !!document.querySelector('.message')); await look('message'); await page.clickOn('.message button', t('bar.undo')); await page.until(() => window.planner.page.getState().place === 'furnish');
      for (const name of ['more', 'share', 'save']) { await page.run(n => { window.planner.page.setState({ open: n }); }, name); await look(name); }
      await page.done();
    }
  });

  await part('menu-unread', 'a saved home that can no longer be read stays on this device: its text can be saved, and the home that is open stays as it is', async () => {
    const damaged = '{"format":"home-plan","version":1,"unit":"cm","rooms":[{"id":"a","corners":[[0,0],[500,0]';
    for (const device of ['desktop', 'phone']) for (const lang of ['en', 'ar']) {
      const t = key => say(lang, key), page = await open('&home=studio', { ...DEVICES[device], lang }), saved = await saves(page), old = { en: 'Old flat', ar: 'الشقة القديمة' }[lang];
      const told = () => page.until(words => document.querySelector('[role=alert] .message p')?.textContent === words, 5000, t('error.stored')); await remove(page); await page.kept(); const before = await inFile(page);
      await page.run((name, text) => new Promise((done, fail) => {
        const request = indexedDB.open('home-plan');
        request.onsuccess = () => { const t = request.result.transaction('homes', 'readwrite'); t.objectStore('homes').put({ id: 'h-old', name, updatedAt: Date.now() - 1e6, active: 0, text }); t.onerror = () => fail(t.error); t.oncomplete = () => { request.result.close(); done(); }; };
      }), old, damaged);
      await menu(page); await waitFor(page, [t('home.mine'), old], lang); await press(page, old); await told(); assert.equal(await inFile(page), before); assert.equal(await page.run(() => !!document.querySelector('[role=dialog]')), true, 'the menu stays, to choose another one');
      await sound(page, `${device} ${lang}`); await page.shot(`menu-unread-1-${device}-${lang}`); await page.clickOn('.message button', t('error.stored.save')); const [file] = await saved.files(1); assert.equal(await saved.text(file), damaged);

      // the same when it was the last one that was open: the first page comes, says so, and loses nothing
      await page.press('Escape'); await closed(page); await page.run(key => { localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), lastHome: 'h-old' })); }, KEYS.settings);
      await page.reload(); await told(); assert.equal(await place(page), 'first'); assert.deepEqual((await page.stored('homes')).sort(), ['', old].sort());

      // whoever has saved the text can remove it like every other home
      await page.goto(`${server.url}?lang=${lang}&home=studio`); await page.until(ready); await page.settled(); await menu(page); await waitFor(page, [t('home.mine'), old], lang); await page.clickOn('[role=dialog] .ib', `${t('menu.remove')}: \u2068${old}\u2069`); await page.until(() => !!document.querySelector('.message')); await letGo(page);
      await waitFor(page, [t('home.mine')], lang); await page.until(async () => { const db = await new Promise(done => { const r = indexedDB.open('home-plan'); r.onsuccess = () => done(r.result); }); const all = await new Promise(done => { const r = db.transaction('homes').objectStore('homes').getAll(); r.onsuccess = () => done(r.result); }); db.close(); return all.length === 1; }); await page.done();
    }
  });

  // --- More ---------------------------------------------------------------------------------------------------------------------

  await part('menu-light', 'light: day, evening, night, the sun and every lamp by hand, and back to the usual light', async () => {
    for (const device of ['desktop', 'phone']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=courtyard', { ...DEVICES[device], lang }), light = () => page.state('design.lighting'), where = `${device} ${lang}`;
      await more(page, lang); await head(page, t('menu.more')); assert.equal(await focused(page), t('more.day'), 'the keyboard stands on the first thing');
      for (const time of ['evening', 'night', 'day', 'evening']) {
        await choose(page, t('more.light'), t(`more.${time}`)); assert.deepEqual(await light(), LIGHTING[time]); assert.equal(await chosen(page, t('more.light')), t(`more.${time}`));
        assert.equal(await page.run(() => document.documentElement.dataset.light), time === 'day' ? 'day' : 'evening');
      }
      assert.equal(await page.state('open.sample'), 'courtyard', 'a sample in another light is still the sample');

      await press(page, t('more.byhand')); await head(page, t('more.byhand'));
      // the sliders show the light of the evening, the sun and the sky as a share of what they are at noon
      const sides = t('light.sides').split(/[,،] /), { day, evening } = LIGHTING, share = what => Math.round(100 * evening[what] / day[what]), sun = share('sunIntensity');
      assert.equal(sides.length, 8); assert.deepEqual(await levels(page), {
        [t('light.from')]: sides[Math.round(evening.sunFrom / 45) % 8], [t('light.height')]: `${evening.sunElevation}°`, [t('light.sun')]: percent(sun, lang), [t('light.sky')]: percent(share('skyIntensity'), lang),
        [t('light.exposure')]: percent(Math.round(100 * evening.exposure), lang), [t('light.level')]: percent(100, lang),
      });
      await slide(page, t('light.from'), 'Home'); assert.equal((await levels(page))[t('light.from')], sides[0]); assert.equal((await light()).sunFrom, 0);
      await slide(page, t('light.from'), 'End'); assert.equal((await levels(page))[t('light.from')], sides[0], 'once around is north again');
      const brighter = 5 * Math.floor(sun / 5 + 1); await slide(page, t('light.sun'), onward(lang)); assert.equal((await levels(page))[t('light.sun')], percent(brighter, lang)); assert.ok(Math.abs((await light()).sunIntensity - brighter / 100 * day.sunIntensity) < 0.001);

      // lamps: all, and one by one
      const lamps = await ticks(page); assert.ok(lamps.length > 1 && lamps.every(l => l[1]), `${where}: ${JSON.stringify(lamps)}`); assert.equal(await chosen(page, t('light.lamps')), t('light.lamps.auto'));
      await choose(page, t('light.lamps'), t('light.lamps.off')); assert.equal((await light()).lamps, false); assert.ok((await ticks(page)).every(l => !l[1]));
      await page.clickOn('[role=dialog] .tick', lamps[0][0]); assert.equal((await ticks(page))[0][1], true); assert.equal(await chosen(page, t('light.lamps')), t('light.lamps.auto'));
      await page.clickOn('[role=dialog] .tick', lamps[0][0]); assert.deepEqual((await ticks(page)).map(l => l[1]), lamps.map((_, i) => i > 0), 'only this one is off');
      await sound(page, where); await page.shot(`menu-light-1-${device}-${lang}`);

      // the picture never gets quite black, and the lamps can go down to nothing
      for (const [key, what, least] of [['light.exposure', 'exposure', 20], ['light.level', 'lampLevel', 0]]) for (const [end, share] of [['Home', least], ['End', 200]]) {
        await slide(page, t(key), end); assert.equal((await levels(page))[t(key)], percent(share, lang)); assert.ok(Math.abs((await light())[what] - share / 100) < 0.001, `${where}: ${what} is ${(await light())[what]}`);
      }

      await press(page, t('light.back')); assert.deepEqual(await light(), LIGHTING.evening); assert.ok((await ticks(page)).every(l => l[1]));
      assert.equal(await page.run(words => [...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent === words).getAttribute('aria-disabled'), t('light.back')), 'true');
      await back(page); await head(page, t('menu.more')); assert.equal(await focused(page), t('more.byhand'), 'back at the row that led there');
      await back(page); await head(page, t('bar.menu')); assert.equal(await focused(page), t('menu.more'), 'and once more');
      await page.press('Escape'); await closed(page);

      // in a home of one's own a slider is one step for "Undo", however many keys it took
      await remove(page); const steps = await page.state('past.length'), before = await light();
      await more(page, lang, 'more.byhand'); await slide(page, t('light.sun'), onward(lang), 3); assert.equal(await page.state('past.length'), steps + 1);
      await slide(page, t('light.sky'), 'ArrowLeft', 2); assert.equal(await page.state('past.length'), steps + 2);
      if (device === 'desktop') {
        const [x, y, w] = await page.run(n => { const e = document.querySelector(`[role=dialog] input[type=range][aria-label="${n}"]`); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left, r.top + r.height / 2, r.width]; }, t('light.height'));
        // first beside the knob, where the value jumps before the slider gets the keyboard, then the knob itself
        const at = share => [x + w * (lang === 'ar' ? 1 - share : share), y];
        for (const [i, [from, to]] of [[0.8, 0.3], [0.3, 0.7]].entries()) {
          await slide(page, t('light.sky'), '', 0); await page.drag(at(from), at(to)); assert.equal(await page.state('past.length'), steps + 3 + i, 'a pull with the mouse is one step, too');
        }
        assert.ok((await light()).sunElevation > 50);
      }
      await page.press('Escape'); await closed(page);
      for (let i = await page.state('past.length'); i > steps; i--) await page.press('KeyZ', 'z', 2);
      assert.deepEqual(await light(), before);

      // a home without a lamp says so
      await menu(page); await press(page, t('menu.new')); await closed(page); await more(page, lang, 'more.byhand');
      assert.ok((await page.run(() => document.querySelector('[role=dialog]').textContent)).includes(t('light.none'))); assert.deepEqual(await ticks(page), []);
      await page.done();
    }
  }, 240000);

  await part('menu-designs', 'designs for one home: a copy, empty rooms, other names, back and forth, removing with "Undo", at most twelve', async () => {
    for (const device of ['desktop', 'phone']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=studio', { ...DEVICES[device], lang }), pieces = () => page.state('design.furniture.length'), all = await pieces(), where = `${device} ${lang}`;
      const designs = () => page.run(label => [...document.querySelectorAll(`[role=dialog] ul[aria-label="${label}"] .row-b`)].map(e => [e.querySelector('span:nth-child(2)').textContent, e.getAttribute('aria-current') === 'true']), t('more.designs')), rooms = await page.state('plan.rooms.length');
      const first = t('more.design.a'), second = t('more.design.b'), third = t('more.design.n', { n: 3 });
      await more(page, lang); assert.deepEqual(await designs(), [[first, true]]);

      // a copy: the name is ready to be typed, and the first design stays as it is
      await press(page, t('more.design.add')); await head(page, t('more.design.add')); await sound(page, where); await press(page, t('design.copy')); await head(page, `\u2068${t('more.design.n', { n: 2 })}\u2069`);
      assert.equal(await page.run(() => document.activeElement.matches('input[type=text]')), device === 'desktop', 'on a phone the keyboard would hide half of the page');
      await page.run(() => { document.querySelector('[role=dialog] input[type=text]').focus(); }); await page.type(second); await page.press('Enter'); await head(page, `\u2068${second}\u2069`);
      await sound(page, where); await page.shot(`menu-designs-1-${device}-${lang}`);
      await back(page); await head(page, t('menu.more')); assert.deepEqual(await designs(), [[first, false], [second, true]]); await page.shot(`menu-designs-2-${device}-${lang}`);
      await page.press('Escape'); await closed(page); assert.equal(await pieces(), all); await remove(page); assert.equal(await pieces(), all - 1);
      await more(page, lang); await press(page, first); assert.deepEqual(await designs(), [[first, true], [second, false]]); assert.equal(await pieces(), all, 'the first idea is as it was');
      await press(page, second); assert.equal(await pieces(), all - 1);

      // empty rooms: the plan stays, the furniture does not
      await press(page, t('more.design.add')); await press(page, t('design.empty')); await head(page, `\u2068${third}\u2069`);
      assert.deepEqual([await pieces(), await page.state('plan.rooms.length')], [0, rooms]);

      // removing: the way back is one press
      await press(page, t('design.remove')); await head(page, t('menu.more')); await page.until(() => !!document.querySelector('.message')); assert.ok((await page.said()).includes(t('design.removed', { name: third })));
      assert.deepEqual((await designs()).map(d => d[0]), [first, second]); assert.equal(await focused(page), t('bar.undo'));
      await page.clickOn('.message button', t('bar.undo')); assert.deepEqual(await designs(), [[first, false], [second, false], [third, true]]);
      // it keeps its name when one before it goes
      await press(page, first); await press(page, first); await head(page, `\u2068${first}\u2069`); await press(page, t('design.remove')); await head(page, t('menu.more')); await letGo(page);
      assert.deepEqual((await designs()).map(d => d[0]), [second, third]);
      // the next one is shown in its place, so its row leads to its page at once
      await press(page, second); await head(page, `\u2068${second}\u2069`); await press(page, t('design.remove')); await letGo(page); await press(page, third); await head(page, `\u2068${third}\u2069`);
      assert.equal(await page.run(words => document.querySelector('[role=dialog]').textContent.includes(words), t('design.remove')), false, 'the last one stays');

      // twelve, and then one has to go first
      await page.run(most => { const s = window.planner.home.getState(); for (let i = s.designs.length; i < most; i++) s.addDesign(`${i}`, true); }, DESIGN_LIMITS.designs);
      assert.equal(await page.run(words => document.querySelector('[role=dialog]').textContent.includes(words), t('design.copy')), false); await back(page); await head(page, t('menu.more'));
      await press(page, t('more.design.add')); await head(page, t('more.design.add')); assert.ok((await page.run(() => document.querySelector('[role=dialog]').textContent)).includes(t('design.most', { n: DESIGN_LIMITS.designs })));
      assert.equal((await page.state('designs.length')), DESIGN_LIMITS.designs);
      await page.press('Escape'); await closed(page); await page.kept(); await page.done();
    }
  }, 240000);

  await part('menu-settings', 'units, the step when you drag, names, walls and the quality of the picture: they count at once and stay', async () => {
    for (const device of ['desktop', 'phone']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=courtyard', { ...DEVICES[device], lang }), where = `${device} ${lang}`, usual = await setting(page, 'quality');
      const notes = () => page.run((...rows) => rows.map(r => [...document.querySelectorAll('[role=dialog] .row-b')].find(e => e.querySelector('span:nth-child(2)').textContent === r).querySelector('small').textContent), t('more.units'), t('more.names'), t('more.quality'));
      const names = async () => { await page.settled(); return page.run(() => [...document.querySelectorAll('.room-label')].filter(e => e.checkVisibility()).length); }, picture = async () => { await page.settled(); return page.run(() => window.planner.view.studio.still(240, 150, 'image/png')); };
      assert.ok((await names()) > 2); await more(page, lang); assert.deepEqual(await notes(), [t('unit.m'), t('more.on'), t('more.auto')]);
      await press(page, t('more.names')); await head(page, t('more.set')); assert.equal(await page.run(() => document.activeElement.closest('[role=group]')?.getAttribute('aria-label')), t('more.names'), 'the keyboard stands where the row led');
      await choose(page, t('more.names'), t('more.off')); assert.equal(await setting(page, 'labels'), false); assert.equal(await names(), 0, `${where}: a name is left in the picture`);
      await choose(page, t('more.units'), t('set.cm')); assert.equal(await setting(page, 'units'), 'cm');
      assert.equal(await chosen(page, t('set.step')), `1 ${t('unit.cm')}`); await choose(page, t('set.step'), `10 ${t('unit.cm')}`); assert.equal(await setting(page, 'step'), 10);
      const walls = (await setting(page, 'walls')) === 'low' ? 'full' : 'low', old = await picture(); assert.equal(await picture(), old);
      await choose(page, t('set.walls'), t(`set.walls.${walls}`)); assert.equal(await setting(page, 'walls'), walls); assert.notEqual(await picture(), old, `${where}: the walls in the picture are as high as before`);
      assert.equal(await chosen(page, t('more.quality')), t('more.auto')); await choose(page, t('more.quality'), t('set.fast')); assert.equal(await setting(page, 'quality'), 'low');
      await page.clickOn('[role=dialog] .tick', t('set.rate.show')); await page.until(() => /\d/.test(document.querySelector('[role=dialog] .rate')?.textContent ?? ''), 8000);
      await sound(page, where); await page.shot(`menu-settings-1-${device}-${lang}`);
      await back(page); await head(page, t('menu.more')); assert.equal(await focused(page), `${t('more.names')}${t('more.off')}`); assert.deepEqual(await notes(), [t('unit.cm'), t('more.off'), t('set.fast')]);
      await back(page); await head(page, t('bar.menu')); assert.equal(await page.run(() => document.querySelector('[role=dialog] .val').innerText.trim()), t('unit.cm'), 'the ceiling is in centimetres now'); assert.equal(await page.run(() => document.querySelector('[role=dialog] .val input').value), '300');

      await page.reload(); await page.until(ready); assert.equal(await names(), 0);
      assert.deepEqual([await setting(page, 'labels'), await setting(page, 'units'), await setting(page, 'step'), await setting(page, 'walls'), await setting(page, 'quality'), await setting(page, 'rate')], [false, 'cm', 10, walls, 'low', true]);
      await page.run(() => window.planner.page.setState({ open: 'more' })); await press(page, t('more.quality')); await choose(page, t('more.quality'), t('more.auto')); assert.equal(await setting(page, 'quality'), usual);
      await page.done();
    }
  }, 240000);

  await part('menu-walking', 'how somebody walks: the way, the height of the eyes, the speeds, the width of the body', async () => {
    for (const device of ['desktop', 'phone']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=courtyard', { ...DEVICES[device], lang }), walk = () => setting(page, 'walk'), where = `${device} ${lang}`;
      await more(page, lang, 'more.walk'); await head(page, t('more.walk'));
      const ways = await page.run(g => [...document.querySelectorAll(`[role=dialog] [role=group][aria-label="${g}"] button`)].map(b => b.textContent), t('walkset.way'));
      assert.deepEqual(ways, [t('walkset.click'), t(device === 'phone' ? 'walkset.thumbs' : 'walkset.game')], 'only what this device can do'); assert.equal(await chosen(page, t('walkset.way')), t('walkset.click'));
      await choose(page, t('walkset.way'), ways[1]); assert.equal((await walk()).way, device === 'phone' ? 'thumbs' : 'game');
      await page.typeSize(t('walkset.eye'), '150'); assert.equal((await walk()).eye, 150);
      assert.deepEqual(await levels(page), { [t('walkset.speed')]: percent(100, lang), [t('walkset.look')]: percent(100, lang) });
      await slide(page, t('walkset.speed'), onward(lang), 2); await slide(page, t('walkset.look'), 'Home'); assert.deepEqual(await levels(page), { [t('walkset.speed')]: percent(110, lang), [t('walkset.look')]: percent(25, lang) }); assert.deepEqual([(await walk()).speed, (await walk()).look], [1.1, 0.25]);
      await page.typeSize(t('walkset.body'), '50'); assert.equal((await walk()).body, 25, 'the engine counts half of the width');
      assert.deepEqual(await ticks(page), [[t('walkset.steps'), false], [t('walkset.map'), true]]);
      await page.clickOn('[role=dialog] .tick', t('walkset.steps')); await page.clickOn('[role=dialog] .tick', t('walkset.map')); assert.deepEqual([(await walk()).steps, await setting(page, 'map')], [true, false]);
      await sound(page, where); await page.shot(`menu-walking-1-${device}-${lang}`);
      await page.reload(); await page.until(ready); assert.deepEqual(await walk(), { way: device === 'phone' ? 'thumbs' : 'game', eye: 150, speed: 1.1, look: 0.25, steps: true, body: 25 });
      await page.done();
    }
  });

  await part('menu-rooms', 'rooms and areas: every room, totals, walls, a ceiling of its own, where the walk starts, and the way to its colours', async () => {
    for (const device of ['desktop', 'phone']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=courtyard', { ...DEVICES[device], lang }), where = `${device} ${lang}`, plan = async () => JSON.parse(await page.file()).plan;
      const now = await plan(), built = homeOf(now), list = built.rooms.map(r => [roomName(now, r.id, lang), squareMetres(r.area, lang)]), text = () => page.run(() => document.querySelector('[role=dialog]').innerText);
      await more(page, lang, 'more.rooms'); await head(page, t('more.rooms'));
      assert.deepEqual(await page.run(g => [...document.querySelectorAll(`[role=dialog] ul[aria-label="${g}"] .row-b`)].map(e => [e.querySelector('span:nth-child(2)').textContent, e.querySelector('small').textContent]), t('more.rooms')), list);
      for (const [key, area] of [['rooms.inside', built.area.indoor], ['rooms.outside', built.area.outdoor]]) assert.ok((await text()).replace(/\s+/g, ' ').includes(`${t(key)} ${squareMetres(area, lang)}`), `${where}: ${key}`);
      assert.ok((await text()).includes(t('rooms.count', { doors: built.doors.length, windows: built.windows.length })));
      await sound(page, where); await page.shot(`menu-rooms-1-${device}-${lang}`);
      await page.typeSize(t('rooms.outer'), '25'); await page.typeSize(t('rooms.inner'), '12'); assert.deepEqual((await plan()).walls, { outer: 25, inner: 12 });

      // one room
      const [room] = built.rooms, name = list[0][0], ceiling = async () => (await plan()).rooms.find(r => r.id === room.id).ceiling;
      await press(page, name); await head(page, `\u2068${name}\u2069`); assert.ok((await text()).includes(roomSize(homeOf(await plan()).roomsById.get(room.id), lang)));
      await page.typeSize(t('menu.height'), '2.70'); assert.equal(await ceiling(), 270); await sound(page, where); await page.shot(`menu-rooms-2-${device}-${lang}`);
      await press(page, t('rooms.ceiling.back')); assert.equal(await ceiling(), undefined);

      // the walk starts where somebody says
      const { bounds: [x0, y0, x1, y1] } = room, inside = ([x, y]) => x > x0 * 100 && x < x1 * 100 && y > y0 * 100 && y < y1 * 100;
      await press(page, t('draw.start')); assert.ok(inside((await plan()).start.at), `${where}: ${JSON.stringify((await plan()).start)}`);
      assert.equal(await page.run(words => [...document.querySelectorAll('[role=dialog] .row-b')].find(e => e.textContent === words).getAttribute('aria-current'), t('draw.start')), 'true');

      // floor, walls and ceiling lead to the card with colours and materials
      for (const [key, surface] of [['paint.floor', 'floor'], ['paint.wall', 'wall'], ['paint.ceiling', 'ceiling']]) {
        await page.press('Escape'); await closed(page); await more(page, lang, 'more.rooms'); await press(page, name); await press(page, t(key)); await closed(page);
        const { kind, id } = await page.state('selection'); assert.equal(kind, 'surface'); assert.ok(id.startsWith(`${room.id}.${surface}`), `${where}: ${id}`); assert.equal(await place(page), 'furnish');
      }
      // "Show it in the picture": the room comes closer, and all of it can be seen
      const { bounds: second } = built.rooms[1], corners = async () => { const all = []; for (const [i, j] of [[0, 1], [2, 1], [2, 3], [0, 3]]) all.push(await page.at(second[i] * 100, second[j] * 100)); return all; }, span = ([a, , c]) => Math.hypot(a[0] - c[0], a[1] - c[1]);
      await page.run(() => { window.planner.home.getState().select(null); }); await page.settled(); const far = span(await corners());
      await more(page, lang, 'more.rooms'); await press(page, list[1][0]); await press(page, t('rooms.show')); await closed(page); await page.settled();
      const near = await corners(), [w, h] = await page.run(() => [innerWidth, innerHeight]); assert.ok(span(near) > far * 1.3, `${where}: ${far} and then ${span(near)}`); assert.ok(near.every(([x, y]) => x > 0 && y > 0 && x < w && y < h), `${where}: ${near}`); await page.shot(`menu-rooms-3-${device}-${lang}`);
      await page.done();
    }
  }, 240000);

  await part('menu-keys', 'the list of keys: everything the keyboard can do, with the names that stand on it', async () => {
    for (const device of ['desktop', 'phone']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=courtyard', { ...DEVICES[device], lang });
      await more(page, lang, 'more.keys'); await head(page, t('more.keys'));
      const rows = await page.run(() => [...document.querySelectorAll('[role=dialog] li')].map(e => [e.querySelector('span').textContent, [...e.querySelectorAll('kbd')].map(k => k.textContent)])), find = key => rows.find(r => r[0] === t(key))?.[1].join(' ') ?? '';
      for (const [key, keys] of Object.entries({ 'keys.show': 'F', 'keys.lamps': 'L', 'keys.front': 'R', 'keys.undo': 'Z', 'keys.save': 'S', 'keys.esc': 'Esc', 'keys.side': 'W A S D', 'keys.piece': 'R', 'keys.zoom': '0', 'keys.door': 'Enter', 'keys.tape': 'Page' })) assert.ok(find(key).includes(keys), `${key}: ${find(key)}`);
      for (const key of ['keys.turn', 'keys.move', 'keys.walk', 'keys.film.step']) assert.ok(find(key).includes(t('keys.arrows')), `${key}: ${find(key)}`);
      await sound(page, `${device} ${lang}`); await page.shot(`menu-keys-1-${device}-${lang}`); await page.done();
    }
  });

  // --- pictures and models of one's own -------------------------------------------------------------------------------------------

  /** A photo of 800 by 600 points with a colour of its own in every quarter. */
  const photo = async page => {
    const url = await page.run(() => {
      const paper = Object.assign(document.createElement('canvas'), { width: 800, height: 600 }), pen = paper.getContext('2d');
      ['#e00000', '#00a000', '#0000e0', '#e0d000'].forEach((colour, i) => { pen.fillStyle = colour; pen.fillRect((i % 2) * 400, i < 2 ? 0 : 300, 400, 300); });
      return paper.toDataURL('image/png');
    });
    const file = join(work, 'Holiday.png'); await writeFile(file, Buffer.from(url.split(',')[1], 'base64')); return file;
  };
  /** A 3D model that is only a box, with its sizes in metres. */
  const boxModel = async (name, [w, h, d], more = {}) => {
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].flatMap(i => [i & 1 ? w : 0, i & 2 ? h : 0, i & 4 ? d : 0]), sides = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
    const body = Buffer.concat([Buffer.from(new Float32Array(corners).buffer), Buffer.from(new Uint16Array(sides).buffer)]);
    const text = JSON.stringify({
      asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], buffers: [{ byteLength: body.length }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [0, 0, 0], max: [w, h, d] }, { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR' }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 96 }, { buffer: 0, byteOffset: 96, byteLength: 72 }], ...more,
    });
    const head = Buffer.from(text.padEnd(Math.ceil(text.length / 4) * 4)), numbers = (...all) => Buffer.from(new Uint32Array(all).buffer);
    const file = join(work, name); await writeFile(file, Buffer.concat([numbers(0x46546c67, 2, 28 + head.length + body.length, head.length, 0x4e4f534a), head, numbers(body.length, 0x004e4942), body])); return file;
  };
  /** What the window shows at these points: red, green and blue. */
  const colours = async (page, points) => {
    const file = join(work, 'window.png'); await page.settled(); await page.picture(file);
    return page.run(async (url, all) => {
      const image = new Image(); image.src = url; await image.decode();
      const paper = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }), pen = paper.getContext('2d'); pen.drawImage(image, 0, 0);
      return all.map(at => [...pen.getImageData(...at.map(v => Math.round(v * devicePixelRatio)), 1, 1).data].slice(0, 3));
    }, `data:image/png;base64,${(await readFile(file)).toString('base64')}`, points);
  };
  /** The middle of a place on a wall, as large as this, with nothing in front of it and nothing over it. */
  const freeWall = (page, w, h) => page.run((wide, high) => {
    const { home, view: { studio } } = window.planner;
    for (const { id, a, b, length, inward, spans } of home.getState().home.facesById.values()) for (const [from, to] of spans) for (let s = from + wide / 2 + 0.1; s < to - wide / 2 - 0.1; s += 0.15) {
      const spot = (along, up) => studio.screenOf([0, 1].map(i => (a[i] + ((b[i] - a[i]) / length) * (s + along) + inward[i] * 0.02) * 100), up * 100);
      const free = p => p && document.elementFromPoint(...p)?.closest('.scene') && studio.pick(...p)?.target.id === id;
      if ([-1, -0.5, 0, 0.5, 1].every(i => [-1, -0.5, 0, 0.5, 1].every(j => free(spot((i * wide) / 2, 1.5 + (j * high) / 2))))) return spot(0, 1.5);
    }
    return null;
  }, w, h);
  /** The middle of each quarter of the last piece, for somebody who stands in front of the wall: above left, above right, below left, below right. */
  const quarters = page => page.run(() => {
    const { home, view: { studio } } = window.planner, { position: [x, y, z], rotationY, size: [w, h] } = home.getState().design.furniture.at(-1), turn = (rotationY * Math.PI) / 180;
    return [[-1, 0.75], [1, 0.75], [-1, 0.25], [1, 0.25]].map(([side, up]) => studio.screenOf([(x + (Math.cos(turn) * side * w) / 4) * 100, (z - (Math.sin(turn) * side * w) / 4) * 100], (y + h * up) * 100));
  });

  await part('menu-own', 'a photo hangs on the wall in its real width and the right way round, a 3D model stands in its real size, and other files are refused in words', async () => {
    const PHOTO = '[role=dialog] input[accept*="image"]', MODEL = '[role=dialog] .two2 ~ input:not([accept])';
    for (const device of ['desktop', 'phone']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), where = `${device} ${lang}`, page = await open('', { ...DEVICES[device], lang });
      await page.drop(NEW_HOME); await page.until(() => !window.planner.home.getState().open.sample); await page.settled();
      const count = () => page.run(() => window.planner.home.getState().design.furniture.length), last = () => page.run(() => window.planner.home.getState().design.furniture.at(-1)), steps = () => page.run(() => window.planner.home.getState().past.length);
      const card = there => page.until((name, yes) => !!document.querySelector(`.sheet[aria-label="${name}"]`) === yes, 10000, t('paint.image'), there), before = await count();

      // both buttons ask for a file. A phone would not let anybody choose a model if it does not know this kind of file
      await more(page, lang);
      await page.run(() => { document.addEventListener('click', e => { if (e.target.type === 'file') { e.preventDefault(); window.asked = e.target.accept || 'any file'; } }, true); });
      for (const [key, kinds] of [['more.own.picture', 'image/jpeg,image/png,image/webp'], ['more.own.model', 'any file']]) { await press(page, t(key)); assert.equal(await page.run(() => window.asked), kinds); }

      // a photo waits for its wall
      const file = await photo(page); await page.choose(PHOTO, file); await card(true); await closed(page);
      assert.equal(await place(page), 'furnish'); assert.equal(await count(), before, 'nothing hangs yet'); assert.equal(await focused(page), t('own.hang.auto'), `${where}: the keyboard can go on`);
      const words = await page.run(() => document.querySelector('.hang').innerText); for (const key of [device === 'phone' ? 'own.hang.touch' : 'own.hang', 'own.stay']) assert.ok(words.includes(t(key)), `${where}: ${key}`);
      await page.typeSize(t('paint.image.width'), '90'); await sound(page, where); await page.shot(`menu-own-1-${device}-${lang}`);
      // the home moves aside for the card, and the wall with it
      await page.settled();
      const at = await freeWall(page, 0.9, 0.69); assert.ok(at, `${where}: a wall that can be seen`);
      if (device === 'desktop') {
        const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i]))), [wall] = await colours(page, [at]);
        await page.hover(...at); const [shown] = await colours(page, [at]); assert.ok(far(wall, shown) > 25, `${where}: the picture is shown where it would hang, ${wall} and ${shown}`); await page.shot(`menu-own-2-${device}-${lang}`);
        await page.hover(40, 40); const [again] = await colours(page, [at]); assert.ok(far(wall, again) < 5, `${where}: and goes with the mouse, ${wall} and ${again}`);
      }
      // to look for a wall, the home can still be turned
      const steady = await steps(), turned = () => page.run(() => window.planner.view.studio.camera().azimuth), from = await turned();
      if (device === 'desktop') await page.drag(at, [at[0] + 60, at[1]]); else { await page.touch('touchStart', [at]); for (let i = 1; i <= 6; i++) await page.touch('touchMove', [[at[0] + i * 10, at[1]]]); await page.touch('touchEnd', []); }
      await page.settled(); assert.notEqual(await turned(), from); assert.equal(await count(), before); await page.press('Digit0'); await page.settled();
      const there = await freeWall(page, 0.9, 0.69); await (device === 'desktop' ? page.click(...there) : page.tap(...there)); await card(false);
      const hung = await last(); assert.deepEqual([hung.catalogId, hung.size], ['art-frame', [0.9, 0.69, 0.03]], where); assert.equal(await steps(), steady + 1); assert.equal((await page.state('selection')).id, hung.id, 'and is selected');
      // neither the frame of the chosen piece nor the name of the room lies over it
      const showNames = on => page.run(labels => { const { home, page } = window.planner; home.getState().select(null); page.setState({ settings: { ...page.getState().settings, labels } }); }, on); await showNames(false); await page.settled();
      const [red, green, blue, yellow] = await colours(page, await quarters(page)), over = (a, b) => a > b * 1.4;
      assert.ok(over(red[0], red[1]) && over(red[0], red[2]) && over(green[1], green[0]) && over(green[1], green[2]) && over(blue[2], blue[0]) && over(blue[2], blue[1]) && over(yellow[0], yellow[2]) && over(yellow[1], yellow[2]), `${where}: ${JSON.stringify([red, green, blue, yellow])}`);
      await page.shot(`menu-own-3-${device}-${lang}`); await showNames(true);
      await page.kept(); await page.reload(); await page.until(ready); await page.settled(); assert.equal((await last()).size[0], 0.9, 'the photo is kept with the home');

      // without a mouse: the page finds a wall. And whoever thinks better of it, goes on without a photo
      await more(page, lang); await page.choose(PHOTO, file); await card(true); await page.press('Enter'); await card(false); assert.equal(await count(), before + 2);
      assert.ok(await page.run(() => { const { home, design } = window.planner.home.getState(), [x, , y] = design.furniture.at(-1).position; return [...home.facesById.values()].some(({ a, b }) => Math.abs((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) < 0.02 * Math.hypot(b[0] - a[0], b[1] - a[1])); }), 'at a wall');
      await more(page, lang); await page.choose(PHOTO, file); await card(true); await page.press('Escape'); await card(false); assert.equal(await count(), before + 2);
      await more(page, lang); await head(page, t('menu.more'));

      // a model stands in the home, in the size that the file says
      await page.choose(MODEL, await boxModel('Desk.glb', [1.2, 0.8, 0.5])); await closed(page); assert.equal(await count(), before + 3);
      const desk = await last(); assert.deepEqual([desk.catalogId, desk.name, desk.size], ['own-model', 'Desk', [1.2, 0.8, 0.5]]); assert.equal((await page.state('selection')).id, desk.id); assert.ok(JSON.parse(await page.file()).pictures[desk.modelId].startsWith('data:model/gltf-binary')); await page.shot(`menu-own-4-${device}-${lang}`);

      // files that cannot be used
      await more(page, lang);
      const heavy = join(work, 'Heavy.glb'); await writeFile(heavy, Buffer.alloc(25e6));
      for (const [input, wrong, key, values] of [
        [PHOTO, await paper('Letter.png', 'no picture'), 'own.picture.wrong'], [PHOTO, await paper('Huge.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="90000" height="90000"/>'), 'own.picture.wrong'],
        [MODEL, await paper('Plan.glb', '{}'), 'own.model.wrong'], [MODEL, await boxModel('Packed.glb', [1, 1, 1], { extensionsRequired: ['KHR_draco_mesh_compression'] }), 'own.model.packed'],
        [MODEL, await boxModel('Parts.glb', [1, 1, 1], { images: [{ uri: 'https://example.org/wood.png' }] }), 'own.model.parts'], [MODEL, heavy, 'own.large', { n: 24 }],
      ]) {
        await page.choose(input, wrong); await page.until(w => document.querySelector('[role=alert] .message p')?.textContent === w, 10000, t(key, values)); await quiet(page);
        assert.equal(await page.run(() => document.querySelector('[role=dialog]')?.getAttribute('aria-label')), t('menu.more'), 'the window stays, to choose another file');
      }
      assert.equal(await count(), before + 3); await page.done();
    }
    // without 3D there is the drawing: a press in a room means its nearest wall
    for (const lang of ['en', 'ar']) {
      const t = key => say(lang, key), page = await open('&home=courtyard', { lang, webgl: false }); await quiet(page); await more(page, lang); await page.choose(PHOTO, await photo(page)); await page.until(() => !!document.querySelector('.hang'));
      const [a, b, c] = await page.run(() => window.planner.home.getState().home.rooms.find(r => r.use === 'bedroom').bounds);
      await page.click(...await inDrawing(page, [(a + c) / 2, b + 0.4])); await page.until(() => !document.querySelector('.hang')); const { catalogId, position } = await page.run(() => window.planner.home.getState().design.furniture.at(-1)); assert.equal(catalogId, 'art-frame');
      assert.ok(position[0] > a && position[0] < c && Math.abs(position[2] - b) < 0.02, `${JSON.stringify(position)} ${t('own.hang')}`); await page.shot(`menu-own-5-desktop-${lang}`); await page.done();
    }
  }, 300000);

  // --- saving and sharing ---------------------------------------------------------------------------------------------------------

  await part('menu-save', 'the window for saving: a file that opens again as the same home, another plan file, and the way to a link', async () => {
    for (const device of ['desktop', 'phone']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=courtyard', { ...DEVICES[device], lang }), saved = await saves(page), name = { en: 'Noor', ar: 'بيت نور' }[lang], where = `${device} ${lang}`;
      await remove(page); await page.rename(name); const before = await inFile(page);
      if (device === 'desktop') { await page.press('KeyS', 's', 2); await head(page, t('save.title')); await page.press('Escape'); await closed(page); await page.clickOn('.slip button', t('bar.save')); }
      else { await menu(page); await press(page, t('save.file')); }
      await head(page, t('save.title')); await sound(page, where); assert.equal(await focused(page), t('save.file')); await page.shot(`menu-save-1-${device}-${lang}`);
      await page.press('Enter'); await closed(page); assert.equal(await page.said(), t('save.done'));
      const [file] = await saved.files(1); assert.equal(file, `${name.replace(' ', '-')}.home.json`);
      const { file: read, issues } = readHome(await saved.text(file)); assert.deepEqual(issues, []); assert.equal(writeHome(read), before, `${where}: the file holds the whole home`);

      // another plan file opens beside this home
      await page.run(() => { window.planner.page.setState({ open: 'save' }); }); await head(page, t('save.title')); await page.choose(FILE, await paper('not-a-plan.json', { hello: 1 }));
      await page.until(words => document.querySelector('[role=alert] .message')?.textContent.includes(words), 5000, t('error.file')); await head(page, t('save.title'));
      await page.choose(FILE, NEW_HOME); await closed(page); await page.kept(); const other = await title(page); assert.notEqual(other, name);
      await menu(page); await waitFor(page, [other, name], lang);
      // and a link is one step away
      await press(page, t('save.file')); await head(page, t('save.title')); await press(page, t('save.link.title')); await head(page, t('save.link.title')); await page.done();
    }
  });

  /** Stands in for what the browser does with a copied or sent text. Otherwise a check would write into the clipboard of this computer. */
  const POST = () => {
    Object.assign(window, { copied: [], sent: [], modern: true, old: true, closes: false });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { if (!window.modern) throw new DOMException('Not here', 'NotAllowedError'); window.copied.push(text); } } });
    const command = document.execCommand;
    document.execCommand = (what, ...more) => { if (what !== 'copy') return command.call(document, what, ...more); if (window.old) window.copied.push(String(getSelection())); return window.old; };
    navigator.share = async data => { if (window.closes) throw new DOMException('Closed', 'AbortError'); window.sent.push(data); };
  };
  const share = async (page, lang) => { await page.clickOn('.slip button', say(lang, 'bar.share')); await head(page, say(lang, 'save.link.title')); await page.until(() => !!document.querySelector('[role=dialog] .addr input')?.value); };
  const address = page => page.run(() => document.querySelector('[role=dialog] .addr input')?.value ?? null);
  /** The home on paper, with all sizes and all pieces: what somebody sees of it, without the names that things have inside a file. */
  const onPaper = ({ plan, designs: [design] }, lang) => planDrawing(homeOf(plan), design, { lang, sizes: true });
  /** Names that nobody can write shorter make a link long. */
  const named = async (name, count, lang) => {
    const letters = { en: 'abcdefghijklmnopqrstuvwxyz', ar: 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي' }[lang]; let seed = 7;
    const letter = () => { seed = (seed * 48271) % 2147483647; return letters[seed % letters.length]; }, words = () => Array.from({ length: 40 }, letter).join('');
    const file = openSample('studio'), [design] = file.designs;
    return paper(`${name}.home.json`, writeHome({ ...file, designs: [{ ...design, furniture: Array.from({ length: count }, (_, i) => ({ ...design.furniture[i % design.furniture.length], id: `x${i}`, name: words() })) }] }));
  };
  const has = (page, words) => page.run(w => !!document.querySelector('[role=dialog]')?.innerText.includes(w), words);

  await part('menu-share', 'a link that holds the whole home: copied or sent, also in a browser that copies nothing by itself, and every word about what is not inside is true', async () => {
    for (const device of ['desktop', 'phone', 'phone-sideways']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=courtyard', { ...DEVICES[device], lang, before: POST }), name = { en: 'Noor', ar: 'نور' }[lang], where = `${device} ${lang}`;
      await page.until(ready); await page.settled(); const saved = await saves(page); await remove(page); await page.rename(name); await share(page, lang); await sound(page, where);
      const url = await address(page); assert.ok(url.startsWith(`${server.url}#h1`), url); assert.ok(await has(page, t('share.text'))); assert.equal(await focused(page), t('save.link'));
      await page.shot(`menu-share-1-${device}-${lang}`);
      // whoever opens it sees this home
      const { file, issues } = await openLink(new URL(url).hash); assert.deepEqual(issues, []); assert.equal(onPaper(file, lang), onPaper(JSON.parse(await page.file()), lang), `${where}: the same home`);

      await press(page, t('save.link')); await page.until(words => document.querySelector('[role=status] .message')?.textContent.includes(words), 5000, t('save.link.done'));
      assert.deepEqual(await page.run(() => window.copied), [url]); await head(page, t('save.link.title'));
      // a browser that does not know the new way to copy, and one that knows none
      await page.run(() => { window.modern = false; window.copied = []; }); await press(page, t('save.link')); await page.until(() => window.copied.length === 1); assert.deepEqual(await page.run(() => window.copied), [url]);
      await quiet(page); await page.run(() => { window.old = false; window.copied = []; }); await press(page, t('save.link'));
      await page.until(words => document.querySelector('.message')?.textContent.includes(words), 5000, t('share.byhand')); assert.equal(await page.run(() => String(getSelection())), url, `${where}: the address is ready to be copied by hand`);

      if (device === 'desktop') assert.equal(await has(page, t('share.send')), false, 'a computer has the button for copying');
      else {
        await press(page, t('share.send')); await page.until(() => window.sent.length === 1); assert.deepEqual(await page.run(() => window.sent), [{ title: name, url }]);
        await quiet(page); await page.run(() => { window.closes = true; }); await press(page, t('share.send')); await page.settled(); assert.equal(await page.said(), '', 'whoever changes their mind reads nothing about it');
      }
      await press(page, t('share.file')); const [file1] = await saved.files(1); assert.equal(file1, `${name}.home.json`); assert.equal(writeHome(readHome(await saved.text(file1)).file), await inFile(page)); await page.done();
    }

    // what this home really leaves out. The list grows, and the link follows while the window is open
    for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=studio', { lang, before: POST }); await page.until(ready); await page.settled(); await share(page, lang);
      const left = async (...what) => { const list = new Intl.ListFormat(lang === 'ar' ? 'ar' : 'en-GB').format(what.map(w => t(`share.left.${w}`))), words = what.length ? t('share.left.list', { list }) : t('share.left'); await page.until(w => document.querySelector('[role=dialog]').innerText.includes(w), 5000, words); };
      const change = async code => { const old = await address(page); await page.run(code); return old; };
      await left(); const first = await change(() => { const s = window.planner.home.getState(); s.changeFurniture(s.design.furniture[0].id, { notes: 'From the shop near the mosque' }); }); await left('notes'); assert.equal(await address(page), first, 'a note is not in the link');
      await change(() => { const s = window.planner.home.getState(); s.changeFurniture(s.design.furniture[0].id, { price: 1200 }); }); await left('notes', 'prices');
      await change(() => { window.planner.home.getState().addDesign('Two', true); }); await left('notes', 'prices', 'designs');
      await change(() => { const s = window.planner.home.getState(), id = s.addPicture('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='); s.paintSurfaces([`${s.home.rooms[0].id}.floor`], { materialId: 'wood-oak', textureAssetId: id, textureSize: 1 }); }); await left('pictures', 'notes', 'prices', 'designs');
      await page.shot(`menu-share-2-left-${lang}`);
      const with1 = await change(() => { const s = window.planner.home.getState(); s.removeFurniture([s.design.furniture[1].id]); }); await page.until(old => { const now = document.querySelector('[role=dialog] .addr input').value; return now && now !== old; }, 5000, with1);
      assert.equal((await openLink(new URL(await address(page)).hash)).file.designs[0].furniture.length, await page.state('design.furniture.length')); await page.done();
    }

    // long links get cut in some apps, and at some length a file is the better way
    for (const device of ['desktop', 'phone']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=studio', { ...DEVICES[device], lang, before: POST }), saved = await saves(page), where = `${device} ${lang}`; await page.until(ready); await page.settled();
      await page.drop(await named('long', 45, lang)); await page.until(() => window.planner.home.getState().design.furniture.length === 45); await share(page, lang); const { length } = await address(page); assert.ok(length > 2000 && length <= 4000, `${length} signs`);
      assert.ok(await has(page, t('share.long'))); await sound(page, `${where}, long`); await page.shot(`menu-share-3-long-${device}-${lang}`); await page.press('Escape'); await closed(page);
      await page.drop(await named('too-long', 150, lang)); await page.until(() => window.planner.home.getState().design.furniture.length === 150); await page.clickOn('.slip button', t('bar.share')); await head(page, t('save.link.title'));
      await page.until(w => document.querySelector('[role=dialog]').innerText.includes(w), 5000, t('share.toolong')); assert.equal(await address(page), null, 'no link that would arrive in pieces'); assert.equal(await has(page, t('share.text')), false);
      await sound(page, `${where}, too long`); await page.shot(`menu-share-4-too-long-${device}-${lang}`);
      await press(page, t('save.file')); assert.equal((await saved.files(1)).length, 1); await page.press('Escape'); await closed(page);

      // whatever else goes wrong is not blamed on the size of the home
      await page.run(() => { const { homeFile } = window.planner.home.getState(); window.planner.home.setState({ homeFile: () => ({ ...homeFile(), designs: [] }) }); });
      await page.clickOn('.slip button', t('bar.share')); await page.until(w => document.querySelector('[role=dialog]')?.innerText.includes(w), 5000, t('share.failed')); assert.equal(await has(page, t('share.toolong')), false);
      assert.ok(await page.run(w => [...document.querySelectorAll('[role=dialog] button')].some(b => b.textContent === w), t('save.file'))); await sound(page, `${where}, failed`); await page.shot(`menu-share-5-failed-${device}-${lang}`); await page.done();
    }
  }, 300000);

  /** An invented code: no row and no column is like another one. */
  const dark = (x, y) => (x * x + 3 * y + x * y) % 5 < 2;
  /** What is on the screen in this box, line by line: # is black, . is white, ? is something between. */
  const inked = async (page, box) => {
    const file = join(work, 'window.png'); await page.settled(); await page.picture(file);
    return page.run(async (url, { left, top, side }) => {
      const image = new Image(), long = Math.round(side * devicePixelRatio) + 1; image.src = url; await image.decode();
      const pen = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d'); pen.drawImage(image, 0, 0);
      const { data } = pen.getImageData(Math.floor(left * devicePixelRatio), Math.floor(top * devicePixelRatio), long, long), sign = i => { const sum = data[i] + data[i + 1] + data[i + 2]; return sum === 0 ? '#' : sum === 765 ? '.' : '?'; };
      return Array.from({ length: long }, (_, y) => Array.from({ length: long }, (_, x) => sign((y * long + x) * 4)).join(''));
    }, `data:image/png;base64,${(await readFile(file)).toString('base64')}`, box);
  };
  /** Opens the window for sharing and compares every pixel of the code in it. `about`: how large a square should be, in pixels of the page. */
  const scan = async (page, lang, size, about) => {
    const t = key => say(lang, key), density = await page.run(() => devicePixelRatio), sides = size + 8;
    await page.until(ready); await page.settled(); await page.run(n => { window.squares = n; }, size); await share(page, lang); await page.settled();
    const box = await page.run(() => { const e = document.querySelector('[role=dialog] figure img'), r = e.getBoundingClientRect(), d = e.closest('[role=dialog]'); return { left: r.left, top: r.top, bottom: r.bottom, side: r.width, name: e.alt, words: e.nextSibling.textContent, scrolls: d.scrollHeight > d.clientHeight, end: d.getBoundingClientRect().bottom, low: innerHeight < 560 }; });
    assert.deepEqual([box.name, box.words], [t('share.qr.name'), t('share.qr')]); assert.ok(box.bottom < box.end, 'the whole code is in the window'); assert.ok(!box.scrolls || box.low, 'and there is room for everything beside it');
    const each = Math.round((box.side * density) / sides), lines = await inked(page, box);
    assert.ok(Math.abs(each * sides - box.side * density) < 0.1 && Math.abs(each - about * density) <= 0.5, `${box.side} pixels for ${sides} squares, density ${density}`);
    // all but the outermost white squares, which touch the round frame. When the window begins at half a pixel, the browser decides on which one the code begins
    const wrong = [0, 1].flatMap(right => [0, 1].map(down => {
      let count = 0;
      for (let y = each; y < (sides - 1) * each; y++) for (let x = each; x < (sides - 1) * each; x++) {
        const [i, j] = [x, y].map(v => Math.floor(v / each) - 4), on = i >= 0 && j >= 0 && i < size && j < size && dark(i, j);
        if (lines[y + down][x + right] !== (on ? '#' : '.')) count++;
      }
      return count;
    }));
    assert.equal(Math.min(...wrong), 0, `${lang}, density ${density}: pixels with the wrong colour`);
    await sound(page, `code ${lang}, density ${density}`);
  };

  await part('menu-code', 'a code for another phone beside the link, drawn square by square; without an address of its own the page offers the file', async () => {
    // the page as it is once QR_READY is on, and as long as PAGE is empty. The code itself is invented here: qr.mjs proves that the real ones can be read
    const { build } = await import('vite'), folder = join(work, 'switched');
    const change = (file, ...pairs) => ({ name: file, enforce: 'pre', transform: (code, id) => (id.endsWith(file) ? pairs.reduce((text, [from, to]) => { assert.match(text, from); return text.replace(from, to); }, code) : undefined) });
    const invented = `export const codeOf = (url: string): Code | null => (url.length > 1500 ? null : { size: window.squares, dark: ${dark} });\nfunction realCodeOf(`;
    await build({
      root, mode: 'single', configFile: join(root, 'vite.config.ts'), logLevel: 'error', build: { outDir: folder, emptyOutDir: true },
      plugins: [change('/src/link/qr.ts', [/QR_READY = \w+/, 'QR_READY = true'], [/export function codeOf\(/, invented]), change('/src/name.ts', [/PAGE: string = '[^']*'/, "PAGE: string = ''"])],
    });
    const own = await serve(folder);
    try { for (const lang of ['en', 'ar']) {
      const t = key => say(lang, key), page = await open('&home=studio', { lang, before: POST }, own); await scan(page, lang, 69, 3); await page.shot(`menu-code-1-desktop-${lang}`); await page.press('Escape'); await closed(page);
      // the densest code, also in small windows and on a finer screen
      for (const [i, screen] of [{ width: 1366, height: 650 }, { width: 861, height: 600 }, { scale: 2 }, DEVICES['phone-sideways']].entries()) {
        const other = await open('&home=studio', { ...screen, lang, before: POST }, own); await scan(other, lang, 117, screen.height < 560 ? 2 : 3); await other.shot(`menu-code-3-dense-${i + 1}-${lang}`); await other.done();
      }
      await page.drop(await named('long', 45, lang)); await page.until(() => window.planner.home.getState().design.furniture.length === 45); await share(page, lang);
      assert.equal(await page.run(() => document.querySelector('[role=dialog] figure').textContent), t('share.qr.big')); assert.equal(await page.run(() => !!document.querySelector('[role=dialog] figure img')), false); await sound(page, `no code ${lang}`); await page.shot(`menu-code-2-too-big-${lang}`); await page.done();
      const phone = await open('&home=studio', { ...DEVICES.phone, lang, before: POST }, own); await phone.until(ready); await phone.settled(); await share(phone, lang); assert.equal(await phone.run(() => document.querySelector('[role=dialog] figure').offsetWidth), 0, 'a phone cannot scan itself'); await sound(phone, `code, phone ${lang}`); await phone.done();

      const file = await open('&home=studio', { lang, before: POST }, { url: pathToFileURL(join(folder, 'index.html')).href }), saved = await saves(file); await file.until(ready); await file.settled(); await file.clickOn('.slip button', t('bar.share')); await head(file, t('save.link.title'));
      assert.ok(await has(file, t('share.none'))); assert.equal(await address(file), null); await sound(file, `no address ${lang}`); await press(file, t('save.file')); assert.equal((await saved.files(1)).length, 1); await file.done();
    } } finally { await own.close(); }
  });

  // --- a home from a link ------------------------------------------------------------------------------------------------------------

  /** A link to a sample home under another name, and the home that is in it. */
  const linkTo = async (id, name, change = piece => piece) => {
    const file = openSample(id), [design] = file.designs, sent = { ...file, plan: { ...file.plan, name }, designs: [{ ...design, furniture: design.furniture.map(change) }] };
    return { sent, hash: new URL((await linkOf(sent, design.id, server.url)).url).hash };
  };
  /** Opens a link on a slow line: the page is there, and its 3D part still on the way. arrive() lets it come. */
  const early = async (hash, options) => {
    const page = await open('', { ...options, before: () => undefined });
    await page.tell('Fetch.enable', { patterns: [{ urlPattern: '*studio-*.js' }] });
    await page.goto('about:blank'); await page.goto(`${server.url}?lang=${options.lang}${hash}`);
    return { page, arrive: async () => { await page.tell('Fetch.disable'); await page.until(ready); await page.settled(); } };
  };
  /** What can be pressed on the page now, by name. */
  const pressable = page => page.run(() => [...document.querySelectorAll('.page :is(button, a, input)')].filter(e => e.checkVisibility({ visibilityProperty: true }) && !e.matches('.quiet')).map(e => e.getAttribute('aria-label') ?? e.textContent));
  /** The card for what was tapped: its name, and its sizes with their words. The note lies under it. */
  const card = page => page.run(() => { const e = [...document.querySelectorAll('.note')].find(x => x.querySelector('dl')); return e && [e.querySelector('h2').textContent, ...[...e.querySelectorAll('dl > div')].map(d => [...d.children].map(c => c.textContent).join(' '))]; });
  const noted = page => page.run(() => [...document.querySelectorAll('.note')].filter(e => e.checkVisibility({ visibilityProperty: true })).map(e => e.querySelector('h2').textContent));
  /** A point of the window where this piece is in front. */
  const pointOn = (page, id) => page.run(wanted => {
    const { home, view: { studio } } = window.planner, { position: [x, , y], size: [w, h, d] } = home.getState().design.furniture.find(f => f.id === wanted);
    for (const up of [0.95, 0.5]) for (const i of [0, -0.3, 0.3]) for (const j of [0, -0.3, 0.3]) {
      const p = studio.screenOf([(x + i * Math.min(w, d)) * 100, (y + j * Math.min(w, d)) * 100], h * up * 100);
      if (p && document.elementFromPoint(...p)?.closest('.scene') && studio.pick(...p)?.target.id === wanted) return p;
    }
    return null;
  }, id);
  const pick = async (page, at) => { await (page.run(() => matchMedia('(pointer: coarse)').matches).then(finger => (finger ? page.tap(...at) : page.click(...at)))); await page.settled(); };

  await part('menu-shared', 'a home from a link: first the drawing of exactly this home, then the live picture; a tap tells name and size, nothing can be changed, and the way to a copy of one\'s own is always there', async () => {
    for (const device of ['phone', 'desktop', 'phone-sideways']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), where = `${device} ${lang}`, name = { en: 'Noor\u2019s home', ar: 'بيت نور' }[lang], { sent, hash } = await linkTo('courtyard', name), [design] = sent.designs;
      const { page, arrive } = await early(hash, { ...DEVICES[device], lang }), saved = await saves(page), small = device === 'phone', copy = t('shared.copy');

      // the first second: no 3D part yet, and the home is there on paper, not hidden by the note
      await page.until(() => document.querySelector('.flat img')?.naturalWidth > 0); await page.still(); assert.equal(await page.run(() => window.planner.page.getState().picture), 'loading');
      assert.equal(await page.run(() => decodeURIComponent(document.querySelector('.flat img').src.replace(/^[^,]*,/, ''))), planDrawing(homeOf(sent.plan), design, { lang }), `${where}: the drawing of another home`);
      const [paper, bar, note, places] = await page.run(() => ['.flat img', '.slip', '.note', '.modes'].map(s => { const { left, top, right, bottom } = document.querySelector(s).getBoundingClientRect(); return { left, top, right, bottom }; }));
      assert.ok(paper.top >= bar.bottom && paper.bottom <= (small ? note : places)[device === 'phone-sideways' ? 'bottom' : 'top'], `${where}: ${JSON.stringify({ paper, bar, note })}`);
      assert.equal(await title(page), name); assert.equal(await page.run(() => document.querySelector('.loading').textContent), t('load.home')); assert.deepEqual(await noted(page), [t('shared.title')]); await sound(page, `${where}, at first`); await page.shot(`menu-shared-1-first-${device}-${lang}`);
      await arrive(); assert.equal(await page.run(() => !!document.querySelector('.flat')), false); assert.equal(await page.said(), ''); await sound(page, where);

      // these buttons, and no others
      const always = [t('shared.above'), t('mode.walk')], top = small ? [t('bar.language')] : [t('bar.evening'), t('bar.language'), copy], inside = small ? [copy] : [], close = t('furnish.close');
      assert.deepEqual(await pressable(page), [...top, close, ...inside, ...always]);

      // a tap tells what something is. The home does not move under the finger
      const sofa = design.furniture.find(f => /^(sofa|corner)/.test(f.catalogId)), unit = { en: 'cm', ar: 'سم' }[lang], corners = () => page.run(() => { const { view: { studio }, home } = window.planner, [a, b, c, d] = home.getState().home.bounds; return [[a, b], [c, b], [c, d], [a, d]].map(([x, y]) => studio.screenOf([x * 100, y * 100]).map(Math.round)); });
      const mine = await page.run(at => window.planner.home.getState().design.furniture.find(f => Math.hypot(f.position[0] - at[0], f.position[2] - at[2]) < 0.01).id, sofa.position), before = await corners(), at = await pointOn(page, mine); assert.ok(at, `${where}: no point on the sofa`);
      await pick(page, at); const sizes = [['width', 0], ['depth', 2], ['height', 1]].map(([what, i]) => `${t(`furnish.${what}`)} ${cm(sofa.size[i])} ${unit}`), sofaName = catalogById.get(sofa.catalogId).names[lang];
      assert.deepEqual(await card(page), [sofaName, ...sizes]); assert.deepEqual(await noted(page), [sofaName]); assert.deepEqual(await corners(), before, `${where}: the home stands still`);
      assert.deepEqual(await pressable(page), [...top, close, ...inside, ...always]); await sound(page, `${where}, with a card`); await page.shot(`menu-shared-2-card-${device}-${lang}`);

      // nobody changes anything here: not with the keys for furniture, nor by dragging, nor with "Undo"
      const file = await page.file(); await page.run(() => { document.querySelector('.scene canvas').focus(); });
      for (const [code, key, held] of [['Delete'], ['Backspace'], ['KeyR', 'r'], ['KeyR', 'R', 8], ['KeyD', 'd', 2], ['KeyZ', 'z', 2], ['KeyY', 'y', 2], ['KeyS', 's', 2], ['ArrowLeft'], ['ArrowUp', undefined, 8]]) await page.press(code, key, held);
      assert.equal(await page.file(), file, `${where}: a key has changed the home`); assert.equal(await page.said(), ''); assert.equal(await page.run(() => !!document.querySelector('[role=dialog]')), false);
      await page.run(() => { window.planner.view.studio.frame(); }); await page.settled(); const from = await pointOn(page, mine), to = [from[0] + 60, from[1] + 30];
      if (device === 'desktop') await page.drag(from, to); else { await page.touch('touchStart', [from]); for (let i = 1; i <= 8; i++) await page.touch('touchMove', [[from[0] + (60 * i) / 8, from[1] + (30 * i) / 8]]); await page.touch('touchEnd', []); }
      await page.settled(); assert.equal(await page.file(), file, `${where}: the sofa was dragged`);

      // Esc puts the note back, and so does the button of the card. With the keyboard the list after the picture is the way
      await page.press('Escape'); await page.until(() => !document.querySelector('.note dl')); assert.deepEqual(await noted(page), [t('shared.title')]);
      await page.run(label => { document.querySelector(`section[aria-label="${label}"] button`).focus(); }, t('a11y.list')); await page.press('Enter'); await page.settled();
      const [room] = homeOf(sent.plan).rooms, [x0, y0, x1, y1] = room.bounds, metres = v => `${v.toFixed(2)} ${{ en: 'm', ar: 'م' }[lang]}`;
      assert.deepEqual(await card(page), [room.names[lang], ...(room.polygon.length === 4 ? [`${t('draw.width')} ${metres(x1 - x0)}`, `${t('draw.length')} ${metres(y1 - y0)}`] : []), `${t('shared.area')} ${squareMetres(room.area, lang)}`]);
      await page.run(() => { [...document.querySelectorAll('.note')].find(e => e.querySelector('dl')).querySelector('.ib').focus(); }); await page.press('Enter'); await page.until(() => !document.querySelector('.note dl'));
      assert.equal(await page.run(() => document.activeElement.textContent), await page.run(l => document.querySelector(`section[aria-label="${l}"] button`).textContent, t('a11y.list')), 'the keyboard is back in the list');

      // whoever has read the note closes it. It stays closed after a walk, and the copy is still one press away
      await page.clickOn('.note .ib'); await page.until(() => !document.querySelector('.note')); await page.settled(); assert.deepEqual(await pressable(page), [...top, ...inside, ...always]); await sound(page, `${where}, without the note`); await page.shot(`menu-shared-3-closed-${device}-${lang}`);
      await pick(page, await pointOn(page, mine)); assert.equal((await card(page))[0], sofaName); assert.equal((await pressable(page)).filter(b => b === copy).length, 1); await sound(page, `${where}, a card without the note`);
      await page.clickOn('.modes button', t('mode.walk')); await page.until(() => window.planner.page.getState().place === 'walk'); await page.clickOn('.modes button', t('shared.above')); await page.until(() => window.planner.page.getState().place === 'look'); await page.settled(); assert.deepEqual(await noted(page), []);

      // a copy of one's own: the same home in the normal page, a short address, and the offer to save a file, too
      assert.deepEqual(await page.stored('homes'), [], 'nothing was stored so far'); await page.clickOn('button', copy); await page.until(words => document.querySelector('[role=status] .message')?.textContent.includes(words), 10000, t('save.file'));
      assert.equal(await page.said().then(s => s.replace(/\s*\n\s*/g, ' ')), `${t('bar.saved')} ${t('save.file')}`); assert.equal(await place(page), 'furnish'); assert.equal(await page.run(() => location.href), server.url); assert.deepEqual(await page.stored('homes'), [name]);
      await page.shot(`menu-shared-4-copy-${device}-${lang}`); await page.clickOn('.message button', t('save.file')); const [saving] = await saved.files(1); assert.equal(onPaper(readHome(await saved.text(saving)).file, lang), onPaper(sent, lang), `${where}: the copy is the same home`);
      await menu(page); await waitFor(page, [name], lang); await page.done();
    }
  }, 300000);

  await part('menu-links', 'a link that cannot be opened says why in plain words, one\'s own homes stay as they are, names from strangers are only text, and a second link opens without loading', async () => {
    for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), phone = { ...DEVICES.phone, lang }, first = { en: 'Noor', ar: 'نور' }[lang], second = { en: 'Sami', ar: 'سامي' }[lang], [a, b] = [await linkTo('courtyard', first), await linkTo('family', second)];
      const alerts = (page, words) => page.until(w => document.querySelector('[role=alert] .message')?.textContent === w, 10000, words), shown = (page, words) => page.until(w => document.querySelector('.names bdi')?.textContent === w, 10000, words);

      // somebody has just changed their own home and taps a link in the same moment
      const page = await open('&home=studio', phone), pieces = await page.state('design.furniture.length');
      await page.run(hash => { window.sameLoad = true; const s = window.planner.home.getState(); s.removeFurniture([s.design.furniture[0].id]); location.hash = hash; }, a.hash);
      await shown(page, first); assert.equal(await place(page), 'look'); await page.settled(); assert.deepEqual(await noted(page), [t('shared.title')]); assert.equal(onPaper(JSON.parse(await page.file()), lang), onPaper(a.sent, lang));
      // the next link brings its note again, although the one before was closed
      await page.clickOn('.note .ib'); await page.until(() => !document.querySelector('.note')); await page.run(hash => { location.hash = hash; }, b.hash); await shown(page, second); await page.settled();
      assert.deepEqual(await noted(page), [t('shared.title')]); assert.equal(onPaper(JSON.parse(await page.file()), lang), onPaper(b.sent, lang)); assert.equal(await page.run(() => window.sameLoad), true, 'the page was not loaded again');

      // a link that lost its end, one from a newer page, and signs that mean nothing. The home that is open stays open
      const wrong = [[a.hash.slice(0, -40), 'shared.broken'], [`#h2${a.hash.slice(3)}`, 'shared.newer'], ['#h1', 'shared.broken'], ['#h1%E0%A4%A', 'shared.broken'], [`#h1${'A'.repeat(20000)}`, 'shared.broken']];
      for (const [hash, key] of wrong) { await page.run(h => { location.hash = h; }, hash); await alerts(page, t(key)); assert.equal(await title(page), second); await sound(page, `${key} ${lang}`); await quiet(page); }
      await page.shot(`menu-links-1-second-${lang}`);
      // without the link one's own home is there again, with the last change; with a broken one, too
      await page.goto(server.url); await page.until(ready); assert.equal(await place(page), 'furnish'); assert.equal(await page.state('design.furniture.length'), pieces - 1); assert.equal((await page.stored('homes')).length, 1, 'nothing of the two others was stored');
      await page.goto('about:blank'); await page.goto(`${server.url}${wrong[0][0]}`); await alerts(page, t('shared.broken')); await page.until(ready); assert.equal(await page.state('design.furniture.length'), pieces - 1);
      // a copy of the other home stands beside one's own, and one's own is as it was
      await page.run(hash => { location.hash = hash; }, a.hash); await shown(page, first); await page.clickOn('.note:not(.away) button', t('shared.copy')); await page.until(() => window.planner.page.getState().place === 'furnish'); await page.kept();
      assert.deepEqual((await page.stored('homes')).sort(), ['', first].sort()); await menu(page); await press(page, t('home.mine')); await closed(page); assert.equal(await page.state('design.furniture.length'), pieces - 1); await page.done();

      // the same on a phone that has never seen the page, and in a browser that cannot unpack a link
      for (const [hash, key, before] of [[wrong[0][0], 'shared.broken'], [wrong[1][0], 'shared.newer'], [a.hash, 'shared.old', () => { delete window.DecompressionStream; }], ['#hello', null]]) {
        const other = await open(hash, { ...phone, before, calm: true }); if (key) await alerts(other, t(key)); await other.until(ready); assert.equal(await place(other), 'first');
        if (!key) assert.equal(await other.said(), ''); await other.shot(`menu-links-2-${key ?? 'nothing'}-${lang}`); await other.done();
      }

      // what a stranger wrote is never more than text
      const evil = await linkTo('courtyard', EVIL, piece => ({ ...piece, name: EVIL })), strange = await open(evil.hash, phone), id = await strange.run(() => window.planner.home.getState().design.furniture.find(f => /^(sofa|corner)/.test(f.catalogId)).id);
      const said = evil.sent.plan.name.slice(0, 60); assert.ok(said.startsWith(await title(strange)), await title(strange)); await pick(strange, await pointOn(strange, id)); assert.equal((await card(strange))[0].slice(0, 20), EVIL.slice(0, 20));
      assert.equal(await strange.run(() => window.hacked), undefined); await strange.shot(`menu-links-3-strange-${lang}`); await strange.done();

      // without 3D the drawing stays, and it answers a tap as well
      const flat = await open(a.hash, { ...phone, webgl: false }); assert.equal(await flat.said(), t('error.webgl')); await quiet(flat); const [x0, y0, x1, y1] = await flat.run(() => window.planner.home.getState().home.rooms[0].bounds);
      await flat.tap(...await inDrawing(flat, [(x0 + x1) / 2, (y0 + y1) / 2])); await flat.until(() => !!document.querySelector('.note dl')); await sound(flat, `without 3D ${lang}`); await flat.shot(`menu-links-4-flat-${lang}`); await flat.clickOn('.modes button', t('mode.walk')); await alerts(flat, t('error.webgl')); assert.equal(await place(flat), 'look');
      await flat.clickOn('.note:not(.away) button', t('shared.copy')); await flat.until(() => window.planner.page.getState().place === 'furnish'); await flat.kept(); assert.deepEqual(await flat.stored('homes'), [first]); await flat.done();
    }
  }, 240000);

  // --- about --------------------------------------------------------------------------------------------------------------------------

  await part('menu-about', '"About" says what the page is, everything that it cannot do and who can see a link, and has every licence, line for line', async () => {
    const chapters = (await readFile(join(root, 'THIRD-PARTY.md'), 'utf8')).split(/^### /m).slice(1).map(text => { const [, title, words, licence] = /^(.*)\n([^]*?)```text\n([^]*?)\n```/.exec(text); return [title, words.trim().replace(/\s*\n\s*/g, ' '), licence]; });
    const limits = Object.keys(texts).filter(key => key.startsWith('about.limit.'));
    for (const device of ['desktop', 'phone', 'phone-sideways']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), where = `about ${device} ${lang}`, page = await open('&home=studio', { ...DEVICES[device], lang }), came = () => page.requests.some(url => url.includes('THIRD-PARTY'));
      const words = css => page.run(c => [...document.querySelectorAll(`[role=dialog] ${c}`)].map(e => e.textContent), css), picture = async (n, what) => { await sound(page, `${where}, ${what}`); await page.shot(`menu-about-${n}-${what}-${device}-${lang}`); };
      await menu(page); assert.equal(came(), false, 'the licences are not loaded before'); await press(page, t('menu.about')); await head(page, t('menu.about'));
      assert.deepEqual(await words('p'), [t('about.text'), `${t('about.promise')} ${t('about.offline')}`]); assert.equal(await focused(page), t('about.limits')); await picture(1, 'first');
      assert.deepEqual(await page.run(() => [...document.querySelectorAll('[role=dialog] a')].map(e => [e.textContent, e.href, e.target, e.rel])), [[t('bar.source'), SOURCE, '_blank', 'noreferrer'], [t('about.by', { name: MAKER.name }), MAKER.link, '_blank', 'noreferrer']]);

      // each row leads to a page of its own, and the arrow back to the row
      await page.press('Enter'); await head(page, t('about.limits')); assert.ok(limits.length >= 11); assert.deepEqual(await words('li'), limits.map(key => t(key))); await picture(2, 'limits'); await back(page); await head(page, t('menu.about')); assert.equal(await focused(page), t('about.limits'));
      await press(page, t('about.link')); await head(page, t('about.link')); assert.deepEqual(await words('p'), [t('about.link.text')]); await picture(3, 'link'); await back(page); assert.equal(await focused(page), t('about.link'));
      await press(page, t('about.parts')); await head(page, t('about.parts')); await page.until(() => document.querySelectorAll('[role=dialog] button.row-b').length > 1); assert.ok(came());
      assert.deepEqual(await words('p'), [t('about.own')]); assert.deepEqual(await words('button.row-b'), chapters.map(([title]) => title)); await picture(4, 'parts');
      // "@rollup/…" keeps its first sign in front in an Arabic line, too
      assert.equal(await page.run(() => { const [name] = [...document.querySelectorAll('[role=dialog] button.row-b span')].filter(e => e.textContent.startsWith('@')).map(e => document.createTreeWalker(e, NodeFilter.SHOW_TEXT).nextNode()), x = i => { const r = document.createRange(); r.setStart(name, i); r.setEnd(name, i + 1); return r.getBoundingClientRect().left; }; return x(0) < x(1); }), true, `${where}: the order of the signs`);
      assert.deepEqual(await page.run(() => [...document.querySelectorAll('[role=dialog] a')].map(e => [e.textContent, e.href])), [['THIRD-PARTY.md', `${SOURCE}/blob/main/THIRD-PARTY.md`]]);

      // on the computer all of them, elsewhere the longest one
      for (const [title, about, licence] of device === 'desktop' ? chapters : [chapters.reduce((a, b) => (b[2].length > a[2].length ? b : a))]) {
        await press(page, title); await page.until(() => !!document.querySelector('[role=dialog] pre')); assert.deepEqual([await words('h3'), (await words('p')).join(' '), await words('pre')], [[title], about, [licence]]);
        assert.deepEqual(await page.run(() => { const { lang: spoken } = document.querySelector('[role=dialog] pre').closest('[lang]'); return [spoken, getComputedStyle(document.querySelector('[role=dialog] pre')).direction]; }), ['en', 'ltr']);
        await sound(page, `${where}, ${title}`); await page.shot(`menu-about-5-licence-${device}-${lang}`); await back(page); assert.equal(await focused(page), title);
      }
      await page.press('Escape'); await closed(page); await page.done();
    }

    // if they do not arrive, the way to the same file on GitHub is there all the same
    const page = await open('&home=studio', { ...DEVICES.phone, lang: 'ar' }); await page.tell('Network.setBlockedURLs', { urls: ['*THIRD-PARTY*'] }); await menu(page); await press(page, say('ar', 'menu.about')); await press(page, say('ar', 'about.parts')); await page.still();
    assert.deepEqual(await page.run(() => [...document.querySelectorAll('[role=dialog] .row-b')].map(e => e.textContent)), ['THIRD-PARTY.md']); await sound(page, 'without licences'); page.problems.splice(0); /* the download that failed */ await page.done();
  }, 180000);

  // --- the home for other programs -----------------------------------------------------------------------------------------------

  /** What the inside of a GLB file says, and the size of everything in it, in metres. */
  const modelIn = bytes => {
    assert.deepEqual([bytes.toString('latin1', 0, 4), bytes.readUInt32LE(4), bytes.readUInt32LE(8)], ['glTF', 2, bytes.length]);
    const { scenes, nodes, meshes, accessors } = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))), low = [Infinity, Infinity, Infinity], high = low.map(v => -v), SAME = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const times = (a, b) => b.map((_, i) => [0, 1, 2, 3].reduce((sum, k) => sum + a[(i % 4) + 4 * k] * b[4 * Math.floor(i / 4) + k], 0));
    const visit = (id, above) => {
      const { matrix = SAME, mesh, children = [] } = nodes[id], at = times(above, matrix);
      for (const { attributes } of mesh === undefined ? [] : meshes[mesh].primitives) for (let corner = 0; corner < 8; corner++) {
        const { min, max } = accessors[attributes.POSITION], p = [0, 1, 2].map(k => (corner >> k & 1 ? max : min)[k]);
        for (const k of [0, 1, 2]) { const v = at[k] * p[0] + at[4 + k] * p[1] + at[8 + k] * p[2] + at[12 + k]; low[k] = Math.min(low[k], v); high[k] = Math.max(high[k], v); }
      }
      for (const child of children) visit(child, at);
    };
    for (const id of scenes[0].nodes) visit(id, SAME);
    return { low, high, meshes: meshes.length };
  };
  /** How far two pictures differ, from 0 to 255 for each dot, and the size of the first one. The second is drawn just as large. */
  const differ = (page, one, other) => page.run(async (...files) => {
    const [a, b] = await Promise.all(files.map(async src => { const image = new Image(); image.src = src; await image.decode(); return image; })), size = [a.naturalWidth, a.naturalHeight];
    const [x, y] = [a, b].map(image => { const pen = new OffscreenCanvas(...size).getContext('2d'); pen.drawImage(image, 0, 0, ...size); return pen.getImageData(0, 0, ...size).data; });
    return { size, apart: x.reduce((sum, v, i) => sum + Math.abs(v - y[i]), 0) / x.length };
  }, one, other);
  const png = bytes => `data:image/png;base64,${bytes.toString('base64')}`, svg = text => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;

  await part('menu-exports', 'a picture of what one sees, a drawing with all sizes, a list for a spreadsheet and a 3D model at real size, each with one press', async () => {
    for (const device of ['desktop', 'phone']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=courtyard', { ...DEVICES[device], lang }), saved = await saves(page), name = { en: 'Noor', ar: 'بيت نور' }[lang], base = name.replace(' ', '-');
      const note = { en: 'Beige, "stain-free"', ar: 'بيج، «ضد البقع»' }[lang]; await page.run(words => { const s = window.planner.home.getState(); s.changeFurniture(s.design.furniture.find(f => /^(sofa|corner)/.test(f.catalogId)).id, { price: 3450.5, notes: words }); }, note); await page.rename(name);
      const { plan, designs: [design] } = JSON.parse(await page.file()), built = homeOf(plan), press4 = what => page.clickOn('[role=dialog] .acts button', t(`more.${what}`));
      await more(page, lang); const seen = await page.run(() => window.planner.view.studio.still(2400, 1500, 'image/png'));
      // two files with one name are only one in the folder, so the page is asked what it gave away
      await page.run(() => { const { click } = HTMLAnchorElement.prototype; window.given = []; HTMLAnchorElement.prototype.click = function () { window.given.push(this.download.split('.').slice(1).join('.')); click.call(this); }; });

      // a slow phone: the page answers at once, and whoever presses again gets no second file
      await page.run(() => { const { toBlob } = HTMLCanvasElement.prototype; window.quick = () => { HTMLCanvasElement.prototype.toBlob = toBlob; for (const go of window.waiting) go(); }; window.waiting = []; HTMLCanvasElement.prototype.toBlob = function (...how) { window.waiting.push(() => { toBlob.apply(this, how); }); }; });
      await press4('drawing'); await page.until(() => window.waiting.length > 0); assert.equal(await page.said(), t('save.done')); assert.deepEqual(await saved.files(0), []); await press4('drawing'); await page.still(); await page.run(() => { window.quick(); });
      for (const what of ['picture', 'list', 'model']) await press4(what); await page.until(() => window.given.length >= 4); assert.deepEqual((await page.run(() => window.given)).sort(), ['csv', 'glb', 'plan.png', 'png']);
      assert.deepEqual((await saved.files(4)).sort(), ['csv', 'glb', 'plan.png', 'png'].map(ending => `${base}.${ending}`).sort());

      const picture = await differ(page, png(await saved.bytes(`${base}.png`)), seen); assert.deepEqual(picture.size, [2400, 1500]); assert.ok(picture.apart < 2, `the picture is not what one sees: ${picture.apart}`);
      const drawn = sizes => svg(planDrawing(built, design, { lang, sizes })), drawing = png(await saved.bytes(`${base}.plan.png`)), [withSizes, without] = [await differ(page, drawing, drawn(true)), await differ(page, drawing, drawn(false))];
      assert.equal(Math.max(...withSizes.size), 2400); assert.ok(withSizes.apart < 1 && without.apart > 2, `the drawing: ${withSizes.apart} from the one with sizes, ${without.apart} from the one without`);
      const list = await saved.text(`${base}.csv`); assert.equal(list, furnitureList(built, design, lang)); assert.ok(list.includes('3450.5') && list.includes(note.replaceAll('"', '""')), list.slice(0, 400));
      const { low, high, meshes } = modelIn(await saved.bytes(`${base}.glb`)), [x0, y0, x1, y1] = built.bounds; assert.ok(meshes > 20); for (const [found, wanted] of [[low[0], x0], [low[2], y0], [high[0], x1], [high[2], y1]]) assert.ok(Math.abs(found - wanted) < 2.5, `the model is ${low} to ${high}, the home ${built.bounds}`);

      // the menu has the picture as well, and gets out of the way
      await page.press('Escape'); await closed(page); await menu(page); await press(page, t('menu.picture')); await closed(page); await page.until(() => window.given.length >= 5); assert.equal(await page.run(() => window.given.at(-1)), 'png'); await page.done();
    }

    // without 3D there is no model, and the picture is the drawing
    for (const lang of ['en', 'ar']) {
      const t = key => say(lang, key), page = await open('&home=studio', { ...DEVICES.phone, lang, webgl: false }), saved = await saves(page); await quiet(page); await more(page, lang);
      await page.clickOn('[role=dialog] .acts button', t('more.model')); await page.until(words => document.querySelector('[role=alert] .message')?.textContent === words, 5000, t('error.webgl')); await quiet(page);
      for (const what of ['picture', 'drawing', 'list']) await page.clickOn('[role=dialog] .acts button', t(`more.${what}`)); const all = await saved.files(3), { plan, designs: [design] } = JSON.parse(await page.file()); assert.deepEqual(all.map(f => f.split('.').slice(1).join('.')).sort(), ['csv', 'plan.png', 'png']);
      assert.ok((await differ(page, png(await saved.bytes(all.find(f => !f.includes('plan') && f.endsWith('png')))), svg(planDrawing(homeOf(plan), design, { lang })))).apart < 1); await page.done();
    }

    // what cannot be made is said: nothing drawn yet, and a browser that has no room for the picture
    const page = await open('&home=studio', { lang: 'ar' }), saved = await saves(page); await page.run(() => { HTMLCanvasElement.prototype.toBlob = function (then) { then(null); }; });
    await more(page, 'ar'); await page.clickOn('[role=dialog] .acts button', say('ar', 'more.drawing')); await page.until(words => document.querySelector('[role=alert] .message')?.textContent === words, 5000, say('ar', 'save.failed')); await page.press('Escape'); await page.press('Escape'); await closed(page);
    await menu(page); await press(page, say('ar', 'menu.new')); await closed(page); await more(page, 'ar'); for (const what of ['picture', 'drawing', 'list', 'model']) { await quiet(page); await page.clickOn('[role=dialog] .acts button', say('ar', `more.${what}`)); assert.equal(await page.said(), say('ar', 'mode.first')); }
    assert.deepEqual(await saved.files(0), []); await page.done();
  }, 240000);

  await part('menu-sample', 'a sample in the address counts once: whoever changes it finds their own home again, and that is the only one that can be removed', async () => {
    for (const lang of ['en', 'ar']) {
      const page = await open('&home=studio', { ...DEVICES.phone, lang }), pieces = await page.state('design.furniture.length'), removable = () => page.run(words => [...document.querySelectorAll('[role=dialog] .ib')].filter(e => e.getAttribute('aria-label').startsWith(words)).length, say(lang, 'menu.remove'));
      await menu(page); assert.equal(await removable(), 0, 'a sample cannot be removed'); await page.press('Escape'); await closed(page); await remove(page); await page.kept(); await page.reload(); await page.until(ready);
      assert.equal(await page.state('design.furniture.length'), pieces - 1, 'the change is there after loading again'); assert.equal(await page.state('open.sample'), undefined);
      await page.goto(`${server.url}?lang=${lang}&home=studio`); await page.until(ready); await page.settled(); assert.equal(await page.state('open.sample'), 'studio'); assert.equal(await page.state('design.furniture.length'), pieces, 'the address opens the sample as it was');
      await menu(page); await waitFor(page, [say(lang, 'home.mine')], lang); assert.equal(await removable(), 1); await press(page, say(lang, 'home.mine')); await closed(page); assert.equal(await page.state('design.furniture.length'), pieces - 1); await page.done();
    }
  });

  await part('menu-offline', 'without a network everything is still there: the four files, a link, and the licences', async () => {
    const own = await serve(join(root, 'dist'));
    try {
      const page = await open('&home=house', { keep: true, before: POST }, own), saved = await saves(page); await page.until(ready);
      await page.run(async () => { const { active } = await navigator.serviceWorker.ready; if (active.state !== 'activated') await new Promise(done => { active.addEventListener('statechange', () => active.state === 'activated' && done()); }); });
      await own.close(); await page.goto(`${own.url}?home=house`); await page.until(ready); await page.settled(); assert.ok((await page.state('design.furniture.length')) > 40);
      await more(page, 'en'); for (const what of ['picture', 'drawing', 'list', 'model']) await page.clickOn('[role=dialog] .acts button', say('en', `more.${what}`));
      const all = await saved.files(4), sizes = Object.fromEntries(await Promise.all(all.map(async f => [f.split('.').slice(1).join('.'), (await saved.bytes(f)).length])));
      assert.deepEqual(Object.keys(sizes).sort(), ['csv', 'glb', 'plan.png', 'png']); assert.ok(sizes.png > 50000 && sizes['plan.png'] > 20000 && sizes.glb > 100000 && sizes.csv > 500, JSON.stringify(sizes));
      await page.press('Escape'); await closed(page); await share(page, 'en'); const { file } = await openLink(new URL(await address(page)).hash); assert.equal(onPaper(file, 'en'), onPaper(JSON.parse(await page.file()), 'en')); await page.press('Escape'); await closed(page);
      await menu(page); await press(page, say('en', 'menu.about')); await press(page, say('en', 'about.parts')); await page.until(() => document.querySelectorAll('[role=dialog] button.row-b').length > 5);
      page.problems.splice(0); await page.done(); // the page asks for a newer version of itself, and there is no server
      return Object.entries(sizes).map(([ending, size]) => `${ending} ${Math.round(size / 1000)} kB`).join(', ');
    } finally { await own.close(); }
  });

  await part('menu-single', 'the one-file version from the disk: it keeps and exports a home, and its links lead to the public page', async () => {
    const file = join(root, 'dist-single', 'index.html'); if (!existsSync(file)) return 'left out, it is not built: npm run build:single';
    const disk = { url: pathToFileURL(file).href }, hash = ({ hash: h }) => h;
    for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=house', { lang, before: POST }, disk), saved = await saves(page); await page.until(ready); await page.settled(); const pieces = await page.state('design.furniture.length');
      await remove(page); await page.kept(); await page.reload(); await page.until(ready); await page.settled(); assert.equal(await page.state('design.furniture.length'), pieces - 1, 'the change is there after loading again');
      await more(page, lang); for (const what of ['drawing', 'model']) await page.clickOn('[role=dialog] .acts button', t(`more.${what}`)); await page.press('Escape'); await closed(page); await page.press('KeyS', 's', 2); await head(page, t('save.title')); await press(page, t('save.file'));
      assert.deepEqual((await saved.files(3)).map(f => f.split('.').slice(1).join('.')).sort(), ['glb', 'home.json', 'plan.png']);
      // a file has no address that others could open
      await share(page, lang); const link = await address(page); assert.ok(link.startsWith(`${PAGE}#h1`), link.slice(0, 80)); assert.equal(onPaper((await openLink(hash(new URL(link)))).file, lang), onPaper(JSON.parse(await page.file()), lang)); await page.press('Escape'); await closed(page);
      await menu(page); await press(page, t('menu.about')); await head(page, t('menu.about')); assert.deepEqual(await page.run(() => [...document.querySelectorAll('[role=dialog] p')].map(e => e.textContent)), [t('about.text'), t('about.promise')]);
      await press(page, t('about.parts')); await page.until(() => document.querySelectorAll('[role=dialog] button.row-b').length > 5); await page.shot(`menu-single-${lang}`);
      // and somebody who has this file can open a link with it
      await page.goto('about:blank'); await page.goto(`${disk.url}?lang=${lang}${hash(new URL(link))}`); await page.until(ready); assert.equal(await place(page), 'look'); await page.done();
    }
  }, 180000);

  // --- every page of every window --------------------------------------------------------------------------------------------------

  const LONG = { en: 'The flat of my parents in Riyadh, second floor', ar: 'شقة الوالدين في الرياض، الدور الثاني' };
  /** Goes through all of them, as somebody does who is curious, and stops at each one. Everything that can have a name has a long one. */
  const everywhere = async (page, lang, stop) => {
    const t = key => say(lang, key), on = async words => { await press(page, words); await page.still(); await stop(words); }, room = LONG[lang].slice(0, 30);
    await page.run((name, short) => { const s = window.planner.home.getState(), { plan } = s; s.setPlan({ ...plan, name, rooms: plan.rooms.map((r, i) => (i ? r : { ...r, name: short })) }); s.nameDesign(s.active, name); }, LONG[lang], room);
    await menu(page); await stop('menu'); await on(t('menu.samples.other')); await back(page);
    await on(t('menu.more')); for (const key of ['more.byhand', 'more.units', 'more.walk', 'more.keys', 'more.design.add']) { await on(t(key)); await back(page); }
    await on(LONG[lang]); await back(page); await on(t('more.rooms')); await on(room); await page.press('Escape'); await closed(page);
    for (const name of ['save', 'share', 'about']) { await page.run(n => { window.planner.page.setState({ open: n }); }, name); await page.still(); await stop(name); }
    for (const key of ['about.limits', 'about.link']) { await on(t(key)); await back(page); } await press(page, t('about.parts')); await page.until(() => document.querySelectorAll('[role=dialog] button.row-b').length > 5); await stop(t('about.parts')); await on('Reem Kufi'); await page.press('Escape'); await closed(page);
  };

  await part('menu-looks', 'the menu, "More", saving, sharing and a home from a link look as in the design, by day and in the evening, and nothing in them runs out, is too pale or has no name', async () => {
    let count = 0;
    const prepare = {
      '18-menu': async (page, lang) => { await page.drop(NEW_HOME); await page.until(() => !window.planner.home.getState().open.sample); await quiet(page); await page.clickOn('.modes button', say(lang, 'mode.draw')); await page.kept(); await page.settled(); await menu(page); },
      '19-more': async (page, lang) => { await page.run(words => { const s = window.planner.home.getState(); s.addDesign(words, true); s.switchDesign(s.active); }, say(lang, 'more.design.b')); await page.kept(); await more(page, lang); },
      '20-save-file': async (page, lang) => { await menu(page); await press(page, say(lang, 'save.file')); await head(page, say(lang, 'save.title')); },
      '21-share-link': async (page, lang) => { await share(page, lang); },
      '22-opened-link': async (page, lang) => { const { hash } = await linkTo('courtyard', SAMPLES[0].names[lang]); await page.goto('about:blank'); await page.goto(`${server.url}?lang=${lang}${hash}`); await page.until(ready); },
    };
    for (const dark of [false, true]) for (const [name, make] of Object.entries(prepare)) await screens(name, { address: '&home=courtyard', dark, devices: dark ? ['desktop', 'phone'] : Object.keys(DEVICES) }, async (page, lang, device) => {
      await make(page, lang); if (dark) await page.run(() => { window.planner.home.getState().setLight('evening'); }); await page.settled(); await sound(page, `${name} ${device} ${lang}`); count++;
    });
    // and all the pages behind them, which have no picture in the design
    for (const lang of ['en', 'ar']) for (const [device, dark] of [['desktop', false], ['desktop', true], ['phone', false], ['phone', true], ['phone-sideways', false]]) {
      const page = await open('&home=courtyard', { ...DEVICES[device], lang, dark }), light = dark ? '-evening' : ''; let n = 0;
      await everywhere(page, lang, async name => { await sound(page, `${name} ${device} ${lang}${light}`); await page.shot(`menu-page-${device}-${lang}${light}-${String(++n).padStart(2, '0')}`); }); await page.done(); count += n;
    }
    return `${count} screens`;
  }, 400000);

  await part('menu-narrow', 'small windows, tablets and phones, as with large text: nothing in any window runs out, lies over something else or is too small for a finger', async () => {
    const mouse = [[1280, 720], [860, 700], [720, 450], [640, 360]], finger = [[1180, 820], [1024, 768], [768, 1024], [430, 932], [360, 640], [320, 568]], wrong = [];
    for (const lang of ['en', 'ar']) for (const [width, height] of [...mouse, ...finger]) {
      const page = await open('&home=courtyard', { width, height, lang, phone: finger.some(([w]) => w === width) }); let n = 0;
      await everywhere(page, lang, async name => { wrong.push(...(await page.cramped()).map(what => `${width} × ${height} ${lang} ${name}: ${what}`)); if (width < 700) await page.shot(`menu-narrow-${width}x${height}-${lang}-${String(++n).padStart(2, '0')}`); }); await page.done();
    }
    assert.deepEqual(wrong, []);
  }, 400000);

  await part('menu-tab', 'with Tab alone one reaches everything in every window, sees where one is, and never gets behind it', async () => {
    for (const lang of ['en', 'ar']) for (const [width, height] of [[1440, 900], [720, 450]]) {
      const page = await open('&home=courtyard', { width, height, lang });
      await everywhere(page, lang, async name => {
        const count = await page.run(() => {
          const box = document.querySelector('[role=dialog]'); window.reach = [...box.querySelectorAll('a[href], button, input:not([type=file]), select, textarea, summary')].filter(e => e.checkVisibility() && e.tabIndex >= 0);
          box.tabIndex = -1; box.focus(); box.removeAttribute('tabindex'); return window.reach.length;
        }), seen = [];
        for (let i = 0; i < count; i++) {
          await page.press('Tab');
          seen.push(await page.run(() => {
            const e = document.activeElement, { left, top, right, bottom } = e.getBoundingClientRect(), ringed = [e, e.closest('.val')].some(x => x && getComputedStyle(x).outlineStyle !== 'none');
            return { n: window.reach.indexOf(e), inSight: left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight, ringed };
          }));
        }
        assert.deepEqual(seen, seen.map((_, i) => ({ n: i, inSight: true, ringed: true })), `${name}, ${width} × ${height} ${lang}`); await page.press('Tab'); assert.equal(await page.run(() => !!document.activeElement.closest('.page')), false, `${name}: the keyboard is behind the window`);
      });
      await page.done();
    }
  }, 400000);

  // --- a browser that does not keep anything ---------------------------------------------------------------------------------------

  await part('menu-storage', 'a full storage or a private window: the page says so, and no home is lost by opening another one', async () => {
    const FULL = () => {
      delete Navigator.prototype.serviceWorker;
      const put = IDBObjectStore.prototype.put;
      window.full = false;
      IDBObjectStore.prototype.put = function (...all) { if (window.full) throw new DOMException('No room is left', 'QuotaExceededError'); return put.apply(this, all); };
    };
    const PRIVATE = () => { delete Navigator.prototype.serviceWorker; Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Not here', 'SecurityError'); } }); };
    for (const [kind, before] of [['full', FULL], ['private', PRIVATE]]) for (const device of ['desktop', 'phone']) for (const lang of ['en', 'ar']) {
      const t = (key, values) => say(lang, key, values), page = await open('&home=studio', { ...DEVICES[device], lang, before }); await page.until(ready); await page.settled();
      const unsaved = () => page.until(words => [...document.querySelectorAll('.state')].some(e => e.textContent === words), 10000, t('bar.unsaved')), name = `${kind} ${device} ${lang}`;
      const call = n => page.run(x => { const h = window.planner.home.getState(); h.setPlan({ ...h.plan, name: x }); }, n);
      if (kind === 'full') { await page.rename('Old name'); await page.run(() => { window.full = true; }); }
      await remove(page); await call('One'); await unsaved();
      await page.until(words => document.querySelector('[role=alert] .message p')?.textContent === words, 5000, t('error.storage')); await quiet(page);
      const one = await inFile(page);

      // another home is opened, and the first one is still there
      await page.drop(NEW_HOME); await page.until(() => window.planner.home.getState().plan.name !== 'One'); await call('Two'); await unsaved();
      await menu(page); await waitFor(page, ['Two', 'One'], lang);
      assert.deepEqual((await listed(page, lang)).map(h => h.note), [t('bar.unsaved'), t('bar.unsaved')], `${name}: the list says what is only here`);
      await page.shot(`menu-storage-1-${kind}-${device}-${lang}`);
      await press(page, 'One'); await closed(page); await page.settled(); assert.equal(await inFile(page), one, `${name}: with the last change`); await unsaved();
      await menu(page); await waitFor(page, ['One', 'Two'], lang);

      // removing works there, too, and so does "Undo"
      const strip = () => page.until(() => !!document.querySelector('.message'));
      await page.clickOn('[role=dialog] .ib', 'Two'); await strip(); await waitFor(page, ['One'], lang); await page.clickOn('.message button', t('bar.undo')); await waitFor(page, ['One', 'Two'], lang);
      await page.clickOn('[role=dialog] .ib', 'One'); await closed(page); await strip(); assert.equal(await title(page), 'Two', 'the next home opens');
      await page.clickOn('.message button', t('bar.undo')); await page.until(() => window.planner.home.getState().plan.name === 'One'); await page.settled(); assert.equal(await inFile(page), one);

      // a sample that nobody has changed is not called unsaved
      await menu(page); await press(page, SAMPLES[0].names[lang]); await closed(page); assert.deepEqual(await page.run(() => [...document.querySelectorAll('.state')].map(e => e.textContent)), []);
      await menu(page); await waitFor(page, ['One', 'Two'], lang); await press(page, 'One'); await closed(page); await unsaved();
      if (kind === 'full') {
        // as soon as there is room again, everything is kept
        await page.run(() => { window.full = false; }); await call('One again'); await page.kept();
        await menu(page); await press(page, 'Two'); await closed(page); await page.kept();
        assert.deepEqual(await page.stored('homes'), ['One again', 'Two']);
        await menu(page); await waitFor(page, ['Two', 'One again'], lang); assert.deepEqual((await listed(page, lang)).map(h => h.note), ['', '']);
      }
      await page.done();
    }
  }, 240000);
}
