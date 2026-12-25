// Opens the built page in a real Chrome and checks what cannot be checked without one.
//   npm run build && npm run test:browser
//   node tests/browser/run.mjs --only walls,tabs     only these parts
//   node tests/browser/run.mjs --share 2/8           every eighth part, from the second on, so that eight computers can do the work
//   node tests/browser/run.mjs --long                the walker makes fifteen times as many tries
//   node tests/browser/run.mjs --speed               also measures loading and pictures per second
//   node tests/browser/run.mjs --pictures folder     keeps pictures to look at
//   node tests/browser/run.mjs --only readme         takes the pictures of the README again
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { say } from '../../src/page/texts.ts';
import { roomName } from '../../src/plan/words.ts';
import { openSample, SAMPLES as HOMES } from '../../src/samples/index.ts';
import { cramped } from './cramped.mjs';
import { launch, PATIENCE, pause, serve } from './driver.mjs';
import { faint } from './faint.mjs';
import { pushWalker, shootAtWalls, useDoors } from './inside.mjs';
import { unspoken } from './unspoken.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..'), args = process.argv.slice(2);
const option = name => { const i = args.indexOf(`--${name}`); return i < 0 ? null : args[i + 1] ?? ''; };
const only = option('only')?.split(','), pictures = option('pictures'), SAMPLES = HOMES.map(h => h.id);
const [share, shares] = (option('share') ?? '1/1').split('/').map(Number);
const work = await mkdtemp(join(process.env.WORK ?? tmpdir(), 'planner-'));
const server = await serve(join(root, 'dist')), chrome = await launch({ folder: work });
const pages = new Set(), servers = new Set([server]);
/** Names behind --only that no check has. */
const unknown = new Set(only);
let failed = 0, count = 0, ran = 0;

async function part(name, title, run, limit = 120000) {
  unknown.delete(name);
  if ((only && !only.includes(name)) || count++ % shares !== share - 1) return;
  ran++;
  const from = Date.now();
  let timer;
  try {
    const more = await Promise.race([run(), new Promise((_, no) => { timer = setTimeout(() => no(new Error(`no answer after ${limit * PATIENCE / 1000} s`)), limit * PATIENCE); })]);
    console.log(`ok      ${title}${more ? `\n        ${more}` : ''}  (${((Date.now() - from) / 1000).toFixed(1)} s)`);
  } catch (e) {
    failed++;
    console.log(`NOT OK  ${title}\n        ${String(e?.stack ?? e).split('\n').slice(0, 14).join('\n        ')}`);
    for (const p of pages) { if (p.problems.length) console.log('        console:', p.problems.slice(0, 5)); if (pictures) await p.picture(join(resolve(pictures), `failed-${name}.png`)).catch(() => undefined); }
  }
  clearTimeout(timer);
  // a page that is left open would go on and take part in the next check
  for (const p of pages) { await p.close().catch(() => undefined); pages.delete(p); }
  server.letAll();
}

const ready = () => window.planner?.view.studio?.drawnFrames > 0;
const DEVICES = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844, scale: 2, phone: true },
  'phone-sideways': { width: 844, height: 390, scale: 2, phone: true },
};

/**
 * Opens the page and waits for the first picture. `address` is added to it: "&home=family", or "#h1…". Besides what page() in
 * driver.mjs knows: `keep` lets the page keep its files for offline, and `webgl: false` is a browser without 3D. With one of these three
 * nobody waits: `before` runs in the page before its own code, `prepare` gets the page before it asks for its address, and `hold` keeps
 * files back until page.release() is called. The pages of tests/pages have what they need from the start.
 */
async function open(address = '', options = {}, own = server) {
  const { url, base = url } = own;
  const page = await chrome.page(options);
  pages.add(page);
  // otherwise the page says that it is ready for offline, in the middle of the next picture
  if (!options.keep) await page.before(() => { delete Navigator.prototype.serviceWorker; });
  const flat = options.webgl === false;
  if (flat) await page.before(() => {
    const context = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...more) { return /webgl/.test(kind) ? null : context.call(this, kind, ...more); };
  });
  if (options.before) await page.before(options.before);
  await options.prepare?.(page);
  const whole = `${url}?lang=${options.lang ?? 'en'}${address}`;
  if (options.hold) { page.release = own.hold(options.hold); await page.tell('Page.navigate', { url: whole }); } else await page.goto(whole);
  // a room comes near two pictures after a card has opened or a window has closed
  page.settled = async () => { await page.run(async () => { for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); }); await page.still(); await page.run(() => window.planner?.view.studio?.settled()); await pause(60); };
  page.shot = async name => { if (pictures) { await page.settled(); await page.picture(join(resolve(pictures), `${name}${/\.\w+$/.test(name) ? '' : '.png'}`)); } };
  /** The whole home as the text of a file. */
  page.file = () => page.run(() => JSON.stringify(window.planner.home.getState().homeFile()));
  /** Where a point of the plan, in centimetres, is in the window. */
  page.at = (x, y, height = 0) => page.run((a, b, c) => { const s = window.planner.view.studio, box = s.canvas.getBoundingClientRect(), p = s.toScreen(a / 100, b / 100, c / 100); return [p[0] + box.left, p[1] + box.top]; }, x, y, height);
  page.state = path => page.run(p => p.split('.').reduce((o, k) => o[k], window.planner.home.getState()), path);
  /** What runs out of the window, lies over something else, or is too small to be pressed or read. */
  page.cramped = async () => { await page.still(); return page.run(cramped, !!options.phone); };
  /** Words with too little contrast. */
  page.faint = async () => { await page.still(); return page.run(faint); };
  /** What has no name for a screen reader, or a name in the wrong language. */
  page.unspoken = async () => { await page.still(); return unspoken(page); };
  /** Nothing of these three is wrong. */
  page.tidy = async where => { for (const look of ['cramped', 'faint', 'unspoken']) assert.deepEqual(await page[look](), [], `${where}: ${look}`); };
  /** What the page says at this moment. */
  page.said = () => page.run(() => document.querySelector('.message')?.innerText ?? '');
  /** Types a size into the field with this name, as somebody does: a click, the number in place of the old one, Enter. */
  page.typeSize = async (name, text) => {
    await page.clickOn('.size label', name);
    await page.until(() => { const field = document.activeElement; return !!field?.matches('.size input') && String(getSelection()) === field.value; });
    await page.type(text); await page.press('Enter');
  };
  /** The home is changed, and then it is kept in the browser. */
  page.rename = async name => { await page.run(n => { const h = window.planner.home.getState(); h.setPlan({ ...h.plan, name: n }); }, name); await page.kept(); };
  page.kept = () => page.until(words => window.planner.page.getState().saved === 'saved' && document.querySelector('.state')?.textContent === words, 10000, say(options.lang ?? 'en', 'bar.saved'));
  /** The names of what lies in the storage of the browser: 'homes', or 'pictures'. */
  page.stored = kind => page.run(async k => {
    // whoever asks for a database that is not there gets an empty one, and in that the page could keep nothing any more
    if (!(await indexedDB.databases()).some(({ name }) => name === 'home-plan')) return [];
    const db = await new Promise(done => { const r = indexedDB.open('home-plan'); r.onsuccess = () => done(r.result); }), all = await new Promise(done => { const r = db.transaction(k).objectStore(k).getAll(); r.onsuccess = () => done(r.result); });
    db.close();
    return all.map(x => x.name).sort();
  }, kind);
  /** Drops a file in the middle of the page, as somebody does with the mouse. */
  page.drop = async file => {
    const [x, y] = await page.run(() => [innerWidth / 2, innerHeight / 2]), data = { items: [], files: [file], dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver', 'drop']) await page.tell('Input.dispatchDragEvent', { type, x, y, data });
  };
  /** No error in the console, and nothing asked from anywhere else. */
  page.done = async () => {
    assert.deepEqual(flat ? page.problems.filter(words => !/WebGL/.test(words)) : page.problems, [], 'problems in the console'); // without 3D the 3D library complains, too
    assert.deepEqual(page.requests.filter(r => !r.startsWith(base) && !/^(data|blob):/.test(r)), [], 'requests to other places');
    pages.delete(page);
    page.release?.();
    await page.close();
  };
  if (!options.before && !options.hold && !options.prepare) { await page.until(flat ? () => window.planner?.page.getState().picture === 'none' : ready); if (!url.includes('/tests/pages/')) await page.until(() => !!window.planner.page.getState().rest); await page.settled(); }
  return page;
}

/**
 * The same in both languages and on every device: screens('10-furnish', { address: '&home=courtyard' }, async page => { … }).
 * With --pictures it keeps a picture of each, named like the ones of the design: 10-furnish-phone-ar-evening.jpg
 */
async function screens(name, { address = '', devices = ['desktop', 'phone'], dark = false, ...more }, run) {
  for (const device of devices) for (const lang of ['en', 'ar']) {
    const page = await open(address, { ...DEVICES[device], lang, dark, ...more });
    await run(page, lang, device);
    await page.shot(`${name}-${device}-${lang}${dark ? '-evening' : ''}.jpg`);
    await page.done();
  }
}

/** Builds a page of tests/pages and serves it: open('', {}, await trial('place')). It never becomes a part of the published page. */
async function trial(name) {
  const { build } = await import('vite'), folder = join(work, name);
  await build({ root, configFile: join(root, 'vite.config.ts'), logLevel: 'warn', build: { outDir: folder, emptyOutDir: true, rollupOptions: { input: join(root, 'tests/pages', `${name}.html`) } } });
  const own = await serveMore(folder);
  return { url: `${own.url}tests/pages/${name}.html`, base: own.url };
}
const serveMore = async folder => { const own = await serve(folder); servers.add(own); return own; };

const clean = ({ count, wrong }) => { assert.deepEqual(wrong, []); return Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', '); };
/** Every wall, window and door is where the plan has it. People see low walls first; the rays want whole ones, up to the ceiling. */
async function wholeWalls(page) {
  await page.run(() => { const { page } = window.planner; page.setState({ settings: { ...page.getState().settings, walls: 'full' } }); });
  await page.settled();
  return clean(await page.run(shootAtWalls));
}

// --- the sample homes --------------------------------------------------------------------------------------------

const tries = args.includes('--long') ? [[1500, 7], [1500, 8], [1500, 9]] : [[300, 7]];
for (const id of SAMPLES) {
  await part('walls', `${id}: walls, windows and doors are where the plan has them`, async () => { const page = await open(`&home=${id}`), result = await wholeWalls(page); await page.done(); return result; });
  for (const [n, seed] of tries) {
    await part('walker', `${id}: the walker never passes a wall, a window or a closed door`, async () => {
      const page = await open(`&home=${id}`), result = clean(await page.run(pushWalker, n, seed));
      await page.done();
      return result;
    });
  }
  await part('doors', `${id}: every open door can be walked through, there and back`, async () => {
    const page = await open(`&home=${id}`), { count, wrong } = await page.run(useDoors);
    assert.deepEqual(wrong, []);
    await page.done();
    return `${count} times`;
  });
}

// --- first visit -------------------------------------------------------------------------------------------------------

await part('visit', 'first visit: a furnished home, one click to walk through it, and the keys go where the eyes look', async () => {
  const page = await open(), walker = () => page.run(() => { const p = window.planner.view.studio.player; return [p.x, p.z, p.yaw]; });
  assert.ok((await page.state('design.furniture.length')) > 20);
  await page.shot('visit-1-first');
  await page.clickOn('button', say('en', 'first.walk'));
  await page.until(() => window.planner.view.studio.mode === 'walk'); await page.settled();
  const a = await walker();
  await page.key('keyDown', 'KeyW'); await page.until((x, z) => { const p = window.planner.view.studio.player; return Math.hypot(p.x - x, p.z - z) > 0.6; }, 20000, a[0], a[1]); await page.key('keyUp', 'KeyW'); await pause(80);
  const b = await walker(), way = Math.hypot(b[0] - a[0], b[1] - a[1]), ahead = (b[0] - a[0]) * -Math.sin(a[2]) + (b[1] - a[1]) * -Math.cos(a[2]);
  assert.ok(way > 0.5 && way < 2, `walked ${way} m`); assert.ok(ahead > way * 0.9, 'forward is where the eyes look');
  await page.shot('visit-2-walk');
  await page.clickOn('.modes button', say('en', 'mode.furnish'));
  await page.until(() => window.planner.view.studio.mode === 'orbit');
  await page.done();
  return `${way.toFixed(2)} m`;
});

// --- homes of one's own -------------------------------------------------------------------------------------------------

await part('tabs', 'the same home in two tabs: nobody writes over the other', async () => {
  const one = await open('&home=studio', { width: 1000, height: 700 }), title = page => page.run(() => document.querySelector('.names bdi').textContent);
  await one.rename('First');
  const two = await open('', { width: 1000, height: 700, beside: one });
  assert.equal(await title(two), 'First', 'the second tab opens the same home');
  // one tab after the other: whoever comes back sees the newest version
  await two.rename('Second');
  assert.equal(await one.run(() => document.visibilityState), 'hidden');
  await one.front();
  await one.until(() => document.querySelector('.names bdi').textContent === 'Second'); assert.equal(await one.said(), say('en', 'tabs.newer'));
  await one.rename('Third');
  assert.deepEqual(await one.stored('homes'), ['Third']);
  // both at the same time: two homes
  await two.rename('Fourth');
  assert.equal(await two.said(), say('en', 'tabs.copy'));
  assert.deepEqual(await two.stored('homes'), ['Fourth', 'Third']);
  await two.rename('Fifth'); await one.rename('Sixth');
  assert.deepEqual(await two.stored('homes'), ['Fifth', 'Sixth']);
  await one.run(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }), h = window.planner.home.getState(); c.getContext('2d').fillRect(0, 0, 8, 8);
    h.paintSurfaces([`${h.plan.rooms[0].id}.floor`], { materialId: 'custom-image', textureAssetId: h.addPicture(c.toDataURL('image/png')), textureSize: 1 });
  });
  await one.kept(); assert.equal((await one.stored('pictures')).length, 1, 'a picture of one\'s own is kept beside the home');
  await two.done(); await one.done();
});

await part('sample', 'a link to a sample counts once: after a change, loading again shows the changed home', async () => {
  const page = await open('&home=studio'), pieces = await page.state('design.furniture.length');
  await page.run(() => { const s = window.planner.home.getState(); s.removeFurniture([s.design.furniture[0].id]); });
  await page.kept();
  await page.reload(); await page.until(ready);
  assert.equal(await page.state('design.furniture.length'), pieces - 1, 'the change is there after loading again'); assert.equal(await page.state('open.sample'), undefined);
  assert.equal(await page.run(() => window.planner.page.getState().place), 'furnish', 'somebody who comes back goes on furnishing');
  await page.goto(`${server.url}?home=studio`); await page.until(ready);
  assert.equal(await page.state('open.sample'), 'studio', 'the link opens the sample'); assert.equal(await page.state('design.furniture.length'), pieces);
  await page.done();
});

// --- phone -------------------------------------------------------------------------------------------------------------

await part('phone', 'phone: a finger turns the home and moves nothing, a tap selects, and held sideways the whole home can still be seen', async () => {
  const page = await open('&home=family', DEVICES.phone);
  const sofa = await page.run(() => { const f = window.planner.home.getState().design.furniture.find(x => x.catalogId.startsWith('sofa') || x.catalogId.startsWith('corner')); return { id: f.id, at: f.position }; });
  const place = () => page.run(id => window.planner.home.getState().design.furniture.find(f => f.id === id).position, sofa.id), azimuth = () => page.run(() => window.planner.view.studio.camera().azimuth);
  const before = await azimuth(), [x, y] = await page.at(sofa.at[0] * 100, sofa.at[2] * 100, 40);
  await page.swipe([x, y], [x + 60, y]); await page.settled();
  assert.deepEqual(await place(), sofa.at, 'a sofa that is not selected stays where it is'); assert.ok(Math.abs((await azimuth()) - before) > 5, 'the finger has turned the home');
  await page.tap(...(await page.at(sofa.at[0] * 100, sofa.at[2] * 100, 40))); await page.settled();
  assert.equal(await page.state('selection.id'), sofa.id, 'a tap selects');
  await page.shot('phone-1-selected');

  await page.tell('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  for (const words of ['mode.furnish', 'mode.draw', 'shared.above']) for (const lang of ['en', 'ar']) {
    // a home that somebody else sent has a note beside it
    if (words === 'shared.above' && lang === 'en') await page.run(file => { const { home, page } = window.planner; home.getState().openHome(file, { link: true }); page.setState({ place: 'look' }); }, openSample('courtyard'));
    await page.run(l => { const { page } = window.planner; page.setState({ settings: { ...page.getState().settings, lang: l } }); }, lang);
    await page.clickOn('.modes button', say(lang, words)); await page.settled();
    // the corners of all rooms, on the floor and at the upper edge of the walls
    const { corners, panels } = await page.run(() => {
      const { home, view: { studio } } = window.planner, { plan, home: { structure } } = home.getState();
      const panels = [...document.querySelectorAll('[data-covers]')].map(e => { const { left, top, right, bottom } = e.getBoundingClientRect(); return { box: [left, top, right, bottom].map(Math.round), seen: e.checkVisibility({ visibilityProperty: true }) }; });
      return { corners: [0, structure.height].flatMap(up => plan.rooms.flatMap(r => r.corners).map(([x, y]) => studio.toScreen(x / 100, y / 100, up))), panels };
    });
    assert.ok(panels.length > 2, `${panels.length} panels instead of the two halves of the bar and the places`);
    for (const [x, y] of corners) {
      assert.ok(x > 0 && x < 844 && y > 0 && y < 390, `${lang} ${words}: a corner of the home is outside, at ${Math.round(x)}, ${Math.round(y)}`);
      // some keep room free for numbers that stand beside the home: nobody sees them, and they cover nothing
      for (const { box: [left, top, right, bottom], seen } of panels) assert.ok(!seen || x < left + 2 || x > right - 2 || y < top + 2 || y > bottom - 2, `${lang} ${words}: a corner at ${Math.round(x)}, ${Math.round(y)} lies under the panel ${[left, top, right, bottom]}`);
    }
    // how much larger the home could be at most, in any free part of the window between the edges of the panels
    const size = [0, 1].map(k => Math.max(...corners.map(c => c[k])) - Math.min(...corners.map(c => c[k]))), boxes = panels.map(({ box }) => box), xs = [0, 844, ...boxes.flatMap(p => [p[0], p[2]])], ys = [0, 390, ...boxes.flatMap(p => [p[1], p[3]])];
    const free = xs.flatMap(l => xs.flatMap(r => ys.flatMap(t => ys.map(b => [l, t, r, b])))).filter(([l, t, r, b]) => r > l && b > t && boxes.every(p => p[0] >= r || p[2] <= l || p[1] >= b || p[3] <= t));
    const larger = Math.max(...free.map(([l, t, r, b]) => Math.min((r - l) / size[0], (b - t) / size[1])));
    assert.ok(larger < 1.3, `${lang} ${words}: the home is ${size.map(Math.round).join(' × ')} pixels large and could be ${larger.toFixed(2)} times as large`);
    await page.shot(`phone-2-sideways-${words.split('.')[1]}-${lang}`);
  }
  await page.clickOn('.modes button', say('ar', 'mode.walk')); await page.settled();
  assert.equal(await page.run(() => document.querySelector('.hint').textContent), say('ar', 'walk.hint.touch'), 'as wide as a small laptop, but it is a finger that walks');
  await page.done();
});

// --- files from other people --------------------------------------------------------------------------------------------

const EVIL = '<img src=x onerror="window.hacked=1"><b>Room</b>';
await part('files', 'a file is dropped on the page: names are only text; broken, newer and dangerous files are refused in plain words', async () => {
  const page = await open(), drop = async (name, value) => { const file = join(work, name); await writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); await page.drop(file); };
  const room = { id: 'a', name: EVIL, use: 'living', corners: [[0, 0], [500, 0], [500, 400], [0, 400]] };
  const good = {
    format: 'home-plan', version: 1, unit: 'cm', name: EVIL, ceiling: 270, walls: { outer: 20, inner: 10 }, rooms: [room],
    doors: [{ id: 'd', kind: 'swing', from: [100, 400], to: [190, 400], height: 210, hinge: 'from', opens: 'north' }], windows: [], fixtures: [],
  };
  const design = {
    name: EVIL, furniture: [{ item: 'armchair', at: [200, 200], name: EVIL, notes: EVIL }],
    paint: { 'a.floor': { material: 'wood-oak', color: 'red;background-image:url(https://example.com/x)' }, 'a.wall.north': { material: 'moon-dust' } },
  };
  await drop('names.json', { ...good, designs: [design] });
  await page.until(name => window.planner.home.getState().plan.name === name, 10000, EVIL);
  assert.equal(await page.run(() => window.planner.page.getState().place), 'furnish', 'the file was opened to go on with it');
  // the words for that are loaded late
  await page.until(name => document.querySelector('.message')?.textContent.includes(name), 10000, 'moon-dust');
  await page.run(() => { const s = window.planner.home.getState(); s.select({ kind: 'furniture', id: s.design.furniture[0].id }); }); await page.settled(); await page.shot('files-1-names');
  const seen = await page.run(() => ({
    hacked: window.hacked,
    bold: [...document.querySelectorAll('#root b')].filter(e => e.textContent === 'Room').length + document.querySelectorAll('#root img[src=x]').length,
    label: document.querySelector('.room-labels')?.textContent ?? '', name: document.querySelector('.names bdi').textContent,
    frames: document.querySelectorAll('iframe, object, embed').length,
  }));
  assert.equal(seen.hacked, undefined); assert.equal(seen.bold, 0); assert.equal(seen.frames, 0); assert.ok(seen.label.includes('<b>Room</b>'), `the label shows the characters: ${seen.label}`); assert.equal(seen.name, EVIL);
  await page.kept();

  const said = [];
  for (const [name, value, about] of [
    ['broken.json', '{ "format": "home-plan", ', /not a home plan/i], ['other.json', { hello: 1 }, /not a home plan/i],
    ['newer.json', { ...good, version: 9 }, /newer/i],
    ['numbers.json', { ...good, rooms: [{ ...room, corners: [[0, 0], [1e300, 0], [1e300, 4], [0, 4]] }] }, /./],
    ['overlap.json', { ...good, rooms: [room, { ...room, id: 'b', name: 'Two', corners: [[300, 0], [800, 0], [800, 400], [300, 400]] }] }, /overlap/i],
  ]) {
    await page.run(() => { window.planner.page.setState({ message: null }); }); await page.until(() => !document.querySelector('.message'));
    const before = await page.file();
    await drop(name, value);
    await page.until(() => !!document.querySelector('[role=alert] .message'));
    const now = await page.said();
    assert.match(now, about, name); assert.ok(now.length > 20, `${name}: ${now}`); assert.equal(await page.file(), before, `${name} changed the open home`);
    said.push(now.replaceAll('\n', ' '));
  }
  await page.done();
  return said.join('\n        ');
});

// --- languages, offline, one file ---------------------------------------------------------------------------------------

await part('arabic', 'Arabic: right to left, Arabic names, and back', async () => {
  const page = await open('&home=family', { lang: 'ar' }), { plan } = openSample('family');
  const seen = () => page.run(() => {
    const isRight = css => document.querySelector(css).getBoundingClientRect().left > innerWidth / 2, { dir, lang } = document.documentElement;
    return { dir, lang, title: document.title, mark: isRight('.mark'), sheet: isRight('.sheet'), label: document.querySelector('.room-labels').textContent };
  });
  let s = await seen();
  assert.deepEqual([s.dir, s.lang, s.title], ['rtl', 'ar', say('ar', 'app.title')]); assert.ok(s.mark && s.sheet, 'the name and the sheet are on the right'); assert.ok(!/[a-z]{3}/i.test(s.label), s.label);
  for (const { id } of plan.rooms) assert.ok(s.label.includes(roomName(plan, id, 'ar')), `${roomName(plan, id, 'ar')} is missing in ${s.label}`);
  await page.clickOn('button', say('ar', 'bar.language')); await page.settled(); s = await seen();
  assert.deepEqual([s.dir, s.lang, s.title], ['ltr', 'en', say('en', 'app.title')]); assert.ok(!s.mark && !s.sheet);
  for (const { id } of plan.rooms) assert.ok(s.label.includes(roomName(plan, id, 'en')), `${roomName(plan, id, 'en')} is missing in ${s.label}`);
  await page.reload(); await page.until(ready);
  assert.equal(await page.run(() => document.documentElement.lang), 'en', 'the chosen language stays');
  await page.done();

  for (const lang of ['ar', 'en']) {
    const visitor = await chrome.page({ lang });
    pages.add(visitor);
    await visitor.goto(server.url); await visitor.until(ready);
    assert.equal(await visitor.run(() => document.documentElement.lang), lang, 'the first language is the one of the browser');
    pages.delete(visitor);
    await visitor.close();
  }
});

/** Waits until all files of the page are kept on the device. */
const keptOffline = page => page.run(async () => {
  const { active } = await navigator.serviceWorker.ready;
  if (active.state !== 'activated') await new Promise(done => active.addEventListener('statechange', () => active.state === 'activated' && done()));
});

await part('offline', 'opens again without a network, and says so once, when somebody works on a home', async () => {
  const own = await serveMore(join(root, 'dist')), page = await open('', { keep: true }, own);
  await keptOffline(page); await pause(200);
  assert.equal(await page.said(), '', 'nothing lies over the first page');
  await page.clickOn('button', say('en', 'first.draw'));
  await page.until(words => document.querySelector('.message')?.textContent === words, 10000, say('en', 'offline.ready'));
  await own.close();
  await page.goto(`${own.url}?home=house`); await page.until(ready); await page.settled();
  assert.ok((await page.state('design.furniture.length')) > 40, 'the sample is there');
  // nobody has seen the list yet, so none of its small pictures was kept: every piece shows its drawing instead
  await page.until(() => {
    const seen = [...document.querySelectorAll('.thing img')].filter(image => image.getBoundingClientRect().top < innerHeight);
    return seen.length > 2 && seen.every(image => image.classList.contains('drawn') && image.naturalWidth > 0);
  });
  page.problems.splice(0); // the page asks for a newer version of itself, and there is no server
  await page.done();
});

await part('update', 'a new version is fetched while the page is open, and it is there the next time', async () => {
  const folder = join(work, 'version');
  await cp(join(root, 'dist'), folder, { recursive: true });
  const own = await serveMore(folder), page = await open('&home=studio', { keep: true }, own), program = () => page.run(() => document.querySelector('script[src]').src.split('/').at(-1));
  await keptOffline(page); await page.goto(`${own.url}?home=studio`); await page.until(ready); await page.settled();
  // somebody publishes another program under another name
  const old = await program(), files = (await readdir(join(folder, 'assets'))).map(name => join('assets', name));
  for (const file of ['index.html', 'sw.js', ...files.filter(name => name.endsWith('.js'))]) {
    const text = await readFile(join(folder, file), 'utf8');
    await writeFile(join(folder, file), text.replaceAll(old, 'index-next.js').replace(/home-plan-files-\w{10}/, 'home-plan-files-next'));
  }
  await rename(join(folder, 'assets', old), join(folder, 'assets/index-next.js'));
  await page.run(() => { window.planner.page.setState({ message: null }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.until(words => document.querySelector('.message')?.textContent === words, 10000, say('en', 'update.ready'));
  assert.equal(await program(), old, 'nobody is interrupted');
  await page.reload(); await page.until(ready);
  assert.equal(await program(), 'index-next.js');
  await page.done();
});

await part('single', 'the one-file version opens from the disk, keeps the home and saves it as a file', async () => {
  const file = join(root, 'dist-single', 'index.html');
  if (!existsSync(file)) return 'left out, it is not built: npm run build:single';
  const page = await open('&home=house', {}, { url: pathToFileURL(file).href }), files = await mkdtemp(join(work, 'single-'));
  const pieces = await page.state('design.furniture.length');
  await page.run(() => { const s = window.planner.home.getState(); s.removeFurniture([s.design.furniture[0].id]); });
  await page.kept();
  await page.reload(); await page.until(ready); await page.settled();
  assert.equal(await page.state('design.furniture.length'), pieces - 1, 'the change is there after loading again');
  await page.downloads(files);
  await page.press('KeyS', 's', 2); await page.clickOn('[role=dialog] button', say('en', 'save.file'));
  let name; for (let i = 0; i < 100 && !name; i++) { await pause(50); name = (await readdir(files)).find(f => f.endsWith('.home.json')); }
  assert.ok(name, 'a file was written');
  const kept = JSON.parse(await readFile(join(files, name), 'utf8'));
  assert.deepEqual([kept.rooms.length, kept.designs[0].furniture.length], [await page.state('plan.rooms.length'), pieces - 1]);
  await page.shot('single-1-saved');
  await page.done();
  return name;
});

await part('start', 'a new device: the page is there before the picture and stays awake while the graphics card prepares', async () => {
  // a graphics card that needs more than a second for every program
  const page = await open('&home=studio', { width: 1000, height: 700, before: () => {
    delete Navigator.prototype.serviceWorker;
    const g = WebGL2RenderingContext.prototype, link = g.linkProgram, ask = g.getProgramParameter, since = new WeakMap(), COMPLETION = 0x91B1;
    g.linkProgram = function (p) { since.set(p, performance.now()); return link.call(this, p); };
    g.getProgramParameter = function (p, what) { return what === COMPLETION ? performance.now() - since.get(p) > 1300 : ask.call(this, p, what); };
  } });
  if (!await page.run(() => !!document.createElement('canvas').getContext('webgl2').getExtension('KHR_parallel_shader_compile'))) return 'left out: this browser cannot say when a program is ready';
  const frames = () => page.run(() => window.planner.view.studio?.drawnFrames ?? 0);
  await page.until(words => document.querySelector('.loading')?.textContent === words, 10000, say('en', 'load.home'));
  assert.ok(await page.run(() => document.querySelector('.flat img')?.naturalWidth > 0), 'a drawing of the home is there');
  await page.clickOn('.modes button', say('en', 'mode.draw')); await page.until(() => document.documentElement.classList.contains('drawing'));
  await page.clickOn('.home'); await page.until(() => !!document.querySelector('[role=dialog]')); await page.press('Escape'); await page.until(() => !document.querySelector('[role=dialog]'));
  assert.equal(await frames(), 0, 'the page can be used before the first picture');
  await page.clickOn('.modes button', say('en', 'mode.furnish'));
  assert.equal(await page.run(() => [...document.querySelectorAll('.room-label')].filter(e => e.offsetWidth).length), 0, 'no room names without a picture');
  await page.until(() => window.planner.view.studio?.drawnFrames > 0 && !document.querySelector('.loading'), 30000); await page.settled();
  // the first night needs new programs: the last picture stays until they are ready, and the page does not stand still
  const [during, after, still] = await page.run(async () => {
    const { home, view: { studio } } = window.planner, from = studio.drawnFrames;
    let last = performance.now(), still = 0;
    const clock = setInterval(() => { const t = performance.now(); still = Math.max(still, t - last); last = t; }, 5);
    home.getState().setLight('night');
    await new Promise(done => setTimeout(done, 700));
    const during = studio.drawnFrames - from;
    await studio.settled(); clearInterval(clock);
    return [during, studio.drawnFrames - from, Math.round(still)];
  });
  assert.equal(during, 0, 'the picture waits for the programs'); assert.ok(after > 0, 'then the night is drawn');
  await page.done();
  return `longest standstill while the night is prepared: ${still} ms`;
});

await part('lost', 'the picture comes back when the graphics card was taken away for a moment, as phones do it', async () => {
  const page = await open('&home=studio');
  // Where the soft light takes too long, snapshot() still has the light that its last step left behind. The next picture is right.
  const look = () => page.run(() => { const { studio } = window.planner.view; studio.snapshot(300, 200); return studio.snapshot(300, 200); });
  /** The mean difference of two pictures, 0 to 255. */
  const differ = (a, b) => page.run(async (...urls) => {
    const [p, q] = await Promise.all(urls.map(async url => {
      const image = new Image(); image.src = url; await image.decode();
      const canvas = document.createElement('canvas'), x = canvas.getContext('2d');
      canvas.width = 300; canvas.height = 200; x.drawImage(image, 0, 0);
      return x.getImageData(0, 0, 300, 200).data;
    }));
    return p.reduce((sum, v, i) => sum + Math.abs(v - q[i]), 0) / p.length;
  }, a, b);
  const before = await look(), light = await page.state('design.lighting');
  await page.run(() => window.planner.view.studio.renderer.forceContextLoss());
  await page.until(() => !!document.querySelector('.message'));
  // a change in the meantime is not lost
  await page.run(() => window.planner.home.getState().setLight('night'));
  await page.run(() => window.planner.view.studio.renderer.forceContextRestore());
  await page.until(() => !document.querySelector('.message')); await page.settled();
  const night = await differ(before, await look());
  assert.ok(night > 20, `the light has changed in the meantime: ${night}`);
  // the light of an untouched sample is no step, so there is nothing to undo
  await page.run(l => window.planner.home.getState().setLight(l), light); await page.settled();
  const same = await differ(before, await look());
  assert.ok(same < 0.5, `the picture is not the same as before: ${same}`);
  page.problems.splice(0, page.problems.length, ...page.problems.filter(x => !/Context Lost|CONTEXT_LOST/i.test(x)));
  await page.done();
  return `difference to the picture before: ${same.toFixed(2)} of 255`;
});

await part('rest', 'nothing is drawn while nothing happens, and many changes leave no memory behind', async () => {
  const page = await open('&home=family');
  const frames = () => page.run(() => window.planner.view.studio.drawnFrames), a = await frames();
  await pause(1500);
  assert.equal(await frames(), a, 'pictures were drawn although nothing happened');
  const memory = () => page.run(() => { const m = window.planner.view.studio.renderer.info; return { geometries: m.memory.geometries, textures: m.memory.textures, programs: m.programs.length }; });
  const cycle = () => page.run(async () => {
    const { home, view } = window.planner, s = home.getState;
    for (let i = 0; i < 6; i++) {
      const plan = s().plan, corners = plan.rooms.find(r => r.id === 'balcony').corners;
      s().setPlan({ ...plan, rooms: plan.rooms.map(r => (r.id === 'balcony' ? { ...r, corners: corners.map(([x, y]) => [x, y < -100 ? y - 10 : y]) } : r)) });
      const id = s().addFurniture({ catalogId: 'armchair', position: [6, 0, 3], rotationY: 0, size: [0.8, 0.8, 0.8] });
      s().paintPart(id, 'frame', { materialId: 'fabric-linen', color: `#${(0x203040 + i * 4099).toString(16)}` });
      s().setLight(i % 2 ? 'day' : 'night'); view.studio.setMode(i % 2 ? 'walk' : 'plan'); await view.studio.settled();
      while (s().undo()); view.studio.setMode('orbit'); await view.studio.settled();
    }
  });
  await cycle(); const first = await memory(); await cycle(); await cycle(); const last = await memory();
  assert.deepEqual(last, first, 'something is left behind');
  await page.done();
  return JSON.stringify(last);
});

await part('slow', 'a slow device gets a coarser picture while something moves, and a sharp one at rest', async () => {
  const page = await open('&home=house', { width: 1280, height: 800 });
  /** Draws for a while. Every picture takes at least `burden` milliseconds longer than it has to. */
  const turn = burden => page.run(async more => {
    const s = window.planner.view.studio, ratio = () => s.canvas.width / s.canvas.clientWidth;
    let moving = 0;
    s.events.drawn = () => { moving = Math.min(moving || 9, ratio()); const from = performance.now(); while (performance.now() - from < more); };
    await s.measure(1200); moving = 0; await s.measure(1200); const least = moving; await s.settled();
    return { least, rest: ratio() };
  }, burden);
  const fast = await turn(0), slow = await turn(60); await turn(0); const again = await turn(0);
  // without a graphics chip, as at GitHub, this computer is a slow device by itself
  const chip = (await page.run(() => window.planner.view.studio.measure(800))).fps > 45;
  if (chip) assert.deepEqual({ fast, again }, { fast: { least: 1, rest: 1 }, again: { least: 1, rest: 1 } }); else assert.deepEqual([fast.rest, again.rest], [1, 1]);
  assert.ok(slow.least < 0.8 && slow.rest === 1, JSON.stringify(slow));
  await page.done();
  return `${slow.least.toFixed(2)} of the pixels per side while moving`;
});

// --- parts in files of their own, so that several people can write some at the same time ---------------------------------

const kit = { part, open, screens, trial, wholeWalls, clean, ready, work, root, pictures, args, server, chrome, SAMPLES, DEVICES };
for (const file of (await readdir(join(root, 'tests/browser/parts'))).filter(f => f.endsWith('.mjs')).sort()) await (await import(`./parts/${file}`)).default(kit);

if (args.includes('--speed') || only?.includes('speed')) await part('speed', 'loading and pictures per second', async () => {
  const { speed } = await import('./speed.mjs');
  return speed(work, join(root, 'dist'), SAMPLES);
}, 900000);
if (only?.includes('readme')) await part('readme', 'the pictures of the README', async () => (await import('./readme.mjs')).readme(kit), 600000);

// a mistyped name must not look like a green check
const wrong = [failed && `${failed} not ok`, unknown.size && `there is no check called ${[...unknown].join(', ')}`, !ran && 'nothing was checked'].filter(Boolean);
console.log(`${chrome.version}, ${wrong.join(', ') || 'all ok'}`);
await chrome.close(); for (const s of servers) await s.close().catch(() => undefined); await rm(work, { recursive: true, force: true });
process.exitCode = wrong.length ? 1 : 0;
