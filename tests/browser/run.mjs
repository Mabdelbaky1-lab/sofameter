// Opens the built app in a real Chrome and checks what cannot be checked without one.
//   npm run build && npm run test:browser
//   node tests/browser/run.mjs --only walls,draw     only these parts
//   node tests/browser/run.mjs --long                the walker makes fifteen times as many tries
//   node tests/browser/run.mjs --speed               also measures loading and pictures per second
//   node tests/browser/run.mjs --pictures folder     keeps pictures to look at
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SAMPLES as HOMES } from '../../src/samples/index.ts';
import { launch, pause, serve } from './driver.mjs';
import { pushWalker, shootAtWalls, useDoors } from './inside.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..'), args = process.argv.slice(2);
const option = name => { const i = args.indexOf(`--${name}`); return i < 0 ? null : args[i + 1] ?? ''; };
const only = option('only')?.split(','), pictures = option('pictures'), SAMPLES = HOMES.map(h => h.id);
const work = await mkdtemp(join(process.env.WORK ?? tmpdir(), 'planner-'));
const server = await serve(join(root, 'dist')), chrome = await launch({ folder: work });
const pages = new Set();
let failed = 0;

async function part(name, title, run, limit = 120000) {
  if (only && !only.includes(name)) return;
  const from = Date.now();
  let timer;
  try {
    const more = await Promise.race([run(), new Promise((_, no) => { timer = setTimeout(() => no(new Error(`no answer after ${limit / 1000} s`)), limit); })]);
    console.log(`ok      ${title}${more ? `\n        ${more}` : ''}  (${((Date.now() - from) / 1000).toFixed(1)} s)`);
  } catch (e) {
    failed++;
    console.log(`NOT OK  ${title}\n        ${String(e?.stack ?? e).split('\n').slice(0, 14).join('\n        ')}`);
    for (const p of pages) { if (p.problems.length) console.log('        console:', p.problems.slice(0, 5)); if (pictures) await p.picture(join(resolve(pictures), `failed-${name}.png`)).catch(() => undefined); }
  }
  clearTimeout(timer);
  // a page that is left open would go on and take part in the next check
  for (const p of pages) { await p.close().catch(() => undefined); pages.delete(p); }
}

const ready = () => window.planner?.view.studio?.drawnFrames > 0;
async function open(address = '', options = {}, { url } = server) {
  const page = await chrome.page(options);
  pages.add(page);
  // `before` runs before the page's own code; then nobody waits for the first picture
  if (options.before) await page.before(options.before);
  await page.goto(`${url}?lang=${options.lang ?? 'en'}${address}`);
  page.settled = async () => { await page.run(() => window.planner.view.studio.settled()); await pause(60); };
  page.shot = async name => { if (pictures) { await page.settled(); await page.picture(join(resolve(pictures), `${name}.png`)); } };
  /** The whole home as the text of a file. */
  page.file = () => page.run(() => JSON.stringify(window.planner.home.getState().homeFile()));
  /** Where a point of the plan, in centimetres, is in the window. */
  page.at = (x, y, height = 0) => page.run((a, b, c) => { const s = window.planner.view.studio, box = s.canvas.getBoundingClientRect(), p = s.toScreen(a / 100, b / 100, c / 100); return [p[0] + box.left, p[1] + box.top]; }, x, y, height);
  page.state = path => page.run(p => p.split('.').reduce((o, k) => o[k], window.planner.home.getState()), path);
  /** No error in the console, and nothing asked from anywhere else. */
  page.done = async () => {
    assert.deepEqual(page.problems, [], 'problems in the console');
    assert.deepEqual(page.requests.filter(r => !r.startsWith(url) && !/^(data|blob):/.test(r)), [], 'requests to other places');
    pages.delete(page);
    await page.close();
  };
  if (!options.before) { await page.until(ready); await page.settled(); }
  return page;
}
const clean = ({ count, wrong }) => { assert.deepEqual(wrong, []); return Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', '); };
/** The usual picture has low walls. The rays want whole ones: every wall is tested up to the ceiling. */
async function wholeWalls(page) {
  await page.run(() => window.planner.app.setState(({ settings }) => ({ settings: { ...settings, walls: 'full' } })));
  await page.settled();
  return clean(await page.run(shootAtWalls));
}

// --- the three sample homes --------------------------------------------------------------------------------------------

const tries = args.includes('--long') ? [[1500, 7], [1500, 8], [1500, 9]] : [[300, 7]];
for (const id of SAMPLES) {
  await part('walls', `${id}: walls, windows and doors are where the plan has them`, async () => { const page = await open(`&home=${id}`), result = await wholeWalls(page); await page.done(); return result; });
  for (const [n, seed] of tries) await part('walker', `${id}: the walker never passes a wall, a window or a closed door`, async () => { const page = await open(`&home=${id}`), result = clean(await page.run(pushWalker, n, seed)); await page.done(); return result; });
  await part('doors', `${id}: every open door can be walked through, there and back`, async () => { const page = await open(`&home=${id}`), { count, wrong } = await page.run(useDoors); assert.deepEqual(wrong, []); await page.done(); return `${count} times`; });
}

// --- first visit -------------------------------------------------------------------------------------------------------

await part('visit', 'first visit: a furnished home, one click to walk, keys and mouse work', async () => {
  const page = await open(), walker = () => page.run(() => { const p = window.planner.view.studio.player; return [p.x, p.z, p.yaw, p.pitch]; });
  assert.ok((await page.state('design.furniture.length')) > 40);
  await page.shot('visit-1-first');
  await page.clickOn('button', 'Walk in');
  assert.equal(await page.run(() => window.planner.view.studio.mode), 'walk');
  await page.settled();
  const a = await walker();
  await page.key('keyDown', 'KeyW'); await page.until((x, z) => { const p = window.planner.view.studio.player; return Math.hypot(p.x - x, p.z - z) > 0.6; }, 20000, a[0], a[1]); await page.key('keyUp', 'KeyW'); await pause(80);
  const b = await walker(), way = Math.hypot(b[0] - a[0], b[1] - a[1]), ahead = (b[0] - a[0]) * -Math.sin(a[2]) + (b[1] - a[1]) * -Math.cos(a[2]);
  assert.ok(way > 0.5 && way < 2, `walked ${way} m`); assert.ok(ahead > way * 0.9, 'forward is where the eyes look');
  await page.drag([700, 450], [500, 450]);
  const c = await walker();
  assert.ok(Math.abs(c[2] - b[2]) > 0.3 || (await page.run(() => !!document.pointerLockElement)), 'the mouse turns the head');
  await page.shot('visit-2-walk');
  await page.press('Escape'); if ((await page.run(() => window.planner.view.studio.mode)) === 'walk') await page.press('Escape');
  await page.until(() => window.planner.view.studio.mode === 'orbit');
  await page.done();
  return `${way.toFixed(2)} m`;
});

// --- a home of one's own -----------------------------------------------------------------------------------------------

await part('draw', 'draw a room, add a door and a window, furnish, walk, undo, redo, reload, save and open again', async () => {
  const page = await open('', { width: 1280, height: 800 }), files = await mkdtemp(join(work, 'files-'));
  await page.downloads(files);
  await page.clickOn('button', 'Draw my own home');
  await page.settled();
  assert.equal(await page.run(() => window.planner.view.studio.mode), 'plan');
  const start = await page.file(), rooms = () => page.run(() => window.planner.home.getState().plan.rooms.map(r => ({ use: r.use, corners: r.corners }))), views = [start];
  assert.equal((await rooms()).length, 1);

  // a second room, drawn a little carelessly next to the first one: it snaps to the wall and to the same upper edge
  await page.clickOn('button', 'Draw a room'); await page.settled();
  await page.drag(await page.at(467, 6), await page.at(803, 296));
  let all = await rooms();
  assert.equal(all.length, 2, 'the room was added');
  const xs = all[1].corners.map(c => c[0]), ys = all[1].corners.map(c => c[1]), box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const wall = await page.run(() => window.planner.home.getState().plan.walls.inner);
  assert.deepEqual(box, [450 + wall, 0, box[2], box[3]], 'it sits at the wall of the first room'); assert.ok(Math.abs(box[2] - 803) <= 10 && Math.abs(box[3] - 296) <= 10);
  views.push(await page.file());
  await page.shot('draw-1-room');
  const select = await page.find('select');
  assert.ok(select, 'the new room is selected and can be named');
  await page.run(() => { const s = document.querySelector('select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'bedroom'); s.dispatchEvent(new Event('change', { bubbles: true })); });
  assert.equal((await rooms())[1].use, 'bedroom'); views.push(await page.file());

  await page.clickOn('button', 'Door'); await page.settled();
  await page.click(...(await page.at(450 + wall / 2, 200)));
  assert.equal(await page.state('plan.doors.length'), 2, 'the door was added'); views.push(await page.file());
  await page.clickOn('button', 'Window'); await page.settled();
  await page.click(...(await page.at(630, -8)));
  assert.equal(await page.state('plan.windows.length'), 2, 'the window was added'); views.push(await page.file());
  const joined = await page.run(() => { const h = window.planner.home.getState().home, d = h.doors.at(-1), x = h.windows.at(-1); return { door: d.rooms.map(r => h.roomsById.get(r)?.use).sort(), window: x.rooms.filter(r => r).length }; });
  assert.deepEqual(joined, { door: ['bedroom', 'living'], window: 1 });

  // a bed from the catalogue
  await page.clickOn('nav button', 'Furniture');
  await page.clickOn('.card', 'Double bed');
  await page.settled();
  const middle = await page.at(630, 130);
  await page.hover(...middle); await page.click(...middle);
  assert.equal(await page.state('design.furniture.length'), 1, 'the bed was put down'); views.push(await page.file());
  const bed = await page.run(() => { const s = window.planner.home.getState(), f = s.design.furniture[0]; return { x: f.position[0], z: f.position[2], misfits: s.misfits.length }; });
  assert.ok(bed.x > 4.6 && bed.x < 8.1 && bed.z > 0 && bed.z < 3 && !bed.misfits, JSON.stringify(bed));
  await page.shot('draw-2-plan');

  // moved with the mouse: one step
  await page.press('Escape');
  const from = await page.at(bed.x * 100, bed.z * 100, 40), to = [from[0] + 45, from[1] + 25];
  await page.drag(from, to);
  const moved = await page.run(() => window.planner.home.getState().design.furniture[0].position);
  assert.ok(Math.hypot(moved[0] - bed.x, moved[2] - bed.z) > 0.1, 'the bed was moved'); views.push(await page.file());
  await page.run(() => window.planner.app.setState({ mode: 'orbit', tab: null })); await page.settled();
  const covered = await page.run(() => document.querySelector('.selection').getBoundingClientRect().left);
  assert.ok((await page.at(moved[0] * 100 + 60, moved[2] * 100, 50))[0] < covered, 'the panel does not hide the bed that it is about');
  await page.shot('draw-3-room');

  // the new home: rays again, and into the new room on foot
  await wholeWalls(page);
  clean(await page.run(useDoors));
  await page.run(() => { window.planner.home.getState().setDoors(false); window.planner.view.studio.setMode(window.planner.app.getState().mode); });

  // back to the beginning, and forward again
  for (let i = views.length - 2; i >= 0; i--) { await page.press('KeyZ'); await page.clickOn('button', 'Undo'); assert.equal(plain(await page.file()), plain(views[i]), `undo to ${i}`); }
  assert.equal(await page.state('past.length'), 0);
  for (let i = 1; i < views.length; i++) { await page.clickOn('button', 'Redo'); assert.equal(plain(await page.file()), plain(views[i]), `redo to ${i}`); }

  // kept in the browser
  await page.until(() => document.querySelector('.top small').textContent === 'Saved in this browser');
  await page.reload(); await page.until(ready); await page.settled();
  assert.equal(plain(await page.file()), plain(views.at(-1)), 'the same home after a reload');

  // saved as a file, opened in a browser that has never seen it
  await page.clickOn('nav button', 'Homes');
  await page.clickOn('button', 'Save as a file');
  let name; for (let i = 0; i < 100 && !name; i++) { await pause(50); name = (await readdir(files)).find(f => f.endsWith('.json')); }
  assert.ok(name, 'a file was written');
  const text = await readFile(join(files, name), 'utf8');
  await page.done();
  const other = await open('', { width: 1280, height: 800 });
  await other.clickOn('nav button', 'Homes');
  await other.choose('input[type=file]', join(files, name));
  await other.until(() => window.planner.home.getState().plan.rooms.length === 2);
  assert.equal(plain(await other.file()), plain(views.at(-1)), 'the same home from the file');
  await other.done();
  return `${views.length - 1} steps, file ${name} with ${text.length} characters`;
});
/** Doors that were opened on the way do not count, and new names of things do not either. */
function plain(text) {
  const f = JSON.parse(text);
  return JSON.stringify({ plan: f.plan, designs: f.designs.map(({ id: _, openDoors: __, furniture, ...d }) => ({ ...d, furniture: furniture.map(({ id: ___, ...x }) => x) })) });
}

await part('tabs', 'the same home in two tabs: nobody writes over the other', async () => {
  const one = await open('', { width: 1000, height: 700 }), name = (page, text) => page.run(t => { const h = window.planner.home.getState(); h.setPlan({ ...h.plan, name: t }); }, text);
  const saved = page => page.until(() => document.querySelector('.top small').textContent === 'Saved in this browser'), title = page => page.run(() => document.querySelector('.title strong').textContent);
  const homes = page => page.run(async () => { const db = await new Promise(done => { const r = indexedDB.open('home-plan'); r.onsuccess = () => done(r.result); }); const all = await new Promise(done => { const r = db.transaction('homes').objectStore('homes').getAll(); r.onsuccess = () => done(r.result); }); db.close(); return all.map(h => h.name).sort(); });
  await name(one, 'First'); await saved(one);
  const two = await open('', { width: 1000, height: 700, beside: one });
  assert.equal(await title(two), 'First', 'the second tab opens the same home');
  // one tab after the other: whoever comes back sees the newest version
  await name(two, 'Second'); await saved(two);
  assert.equal(await one.run(() => document.visibilityState), 'hidden');
  await one.front();
  await one.until(() => document.querySelector('.title strong').textContent === 'Second');
  await name(one, 'Third'); await saved(one);
  assert.deepEqual(await homes(one), ['Third']);
  // both at the same time: two homes
  await name(two, 'Fourth');
  await two.until(() => document.querySelector('.message')?.textContent.includes('separate home')); await saved(two);
  assert.deepEqual(await homes(two), ['Fourth', 'Third']);
  await name(two, 'Fifth'); await saved(two); await name(one, 'Sixth'); await saved(one);
  assert.deepEqual(await homes(two), ['Fifth', 'Sixth']);
  // one tab deletes the home that the other one still shows, with the picture in it: the next change brings back both
  const pictures = page => page.run(async () => { const db = await new Promise(done => { const r = indexedDB.open('home-plan'); r.onsuccess = () => done(r.result); }); const all = await new Promise(done => { const r = db.transaction('pictures').objectStore('pictures').getAllKeys(); r.onsuccess = () => done(r.result); }); db.close(); return all.length; });
  await one.run(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }), h = window.planner.home.getState(); c.getContext('2d').fillRect(0, 0, 8, 8);
    h.paintSurfaces([`${h.plan.rooms[0].id}.floor`], { materialId: 'custom-image', textureAssetId: h.addPicture(c.toDataURL('image/png')), textureSize: 1 });
  });
  await saved(one); assert.equal(await pictures(one), 1);
  await two.front(); await two.clickOn('nav button', 'Homes'); await two.until(() => !!document.querySelector('button[aria-label="Delete: Sixth"]')); await two.settled(); await two.shot('tabs-1-homes');
  assert.ok(await two.run(() => { const [m, p] = ['.message', '.panel'].map(q => document.querySelector(q).getBoundingClientRect()); return m.left >= p.right && m.right <= innerWidth; }), 'the message stands beside the panel, not over its buttons');
  await two.run(() => { window.confirm = () => true; document.querySelector('button[aria-label="Delete: Sixth"]').click(); }); await two.until(() => !document.querySelector('button[aria-label="Delete: Sixth"]'));
  assert.deepEqual([await homes(two), await pictures(two)], [['Fifth'], 0]);
  await name(one, 'Seventh'); await saved(one);
  assert.deepEqual([await homes(one), await pictures(one)], [['Fifth', 'Seventh'], 1]);
  await two.done(); await one.done();
});

await part('drag', 'dragging a wall changes both rooms, is one step, and furniture stays inside', async () => {
  const page = await open('&home=family', { width: 1440, height: 900 });
  await page.clickOn('nav button', 'Rooms'); await page.clickOn('button', 'From above'); await page.settled();
  const width = () => page.run(() => ['child-1', 'child-2'].map(id => { const b = window.planner.home.getState().home.roomsById.get(id).bounds; return Math.round((b[2] - b[0]) * 100); }));
  const before = await width(), wall = await page.run(() => { const h = window.planner.home.getState().home, a = h.roomsById.get('child-1').bounds, b = h.roomsById.get('child-2').bounds; return [(a[2] + b[0]) * 50, (Math.max(a[1], b[1]) + Math.min(a[3], b[3])) * 50 + 60]; });
  const from = await page.at(...wall), scale = await page.run(() => window.planner.view.studio.planScale);
  await page.drag(from, [from[0] + scale * 0.4, from[1]]);
  const after = await width();
  assert.ok(after[0] > before[0] + 30 && after[1] < before[1] - 30 && after[0] + after[1] === before[0] + before[1], `${before} became ${after}`);
  assert.equal(await page.state('past.length'), 1);
  assert.equal(await page.state('misfits.length'), 0, 'no piece is left behind');
  assert.equal(await page.state('open.sample'), undefined, 'the sample has become a home of one\'s own');
  await page.shot('drag-1-wall');
  await page.run(() => window.planner.home.getState().undo());
  assert.deepEqual(await width(), before);
  await page.done();
  return `${before.join(' and ')} cm became ${after.join(' and ')} cm`;
});

// --- phone -------------------------------------------------------------------------------------------------------------

await part('phone', 'phone: walk with the left thumb, look with the right one, tap a door, move a sofa, turn it sideways', async () => {
  const page = await open('&home=family', { width: 390, height: 844, scale: 2, phone: true });
  const walker = () => page.run(() => { const p = window.planner.view.studio.player; return [p.x, p.z, p.yaw]; });
  await page.shot('phone-1-first');

  // a finger only moves what was selected before: the first drag turns the camera
  const sofa = await page.run(() => { const f = window.planner.home.getState().design.furniture.find(x => x.catalogId.startsWith('sofa') || x.catalogId.startsWith('corner')); return { id: f.id, at: f.position }; });
  await page.run(() => window.planner.app.setState({ mode: 'plan', welcome: false })); await page.settled();
  const place = () => page.run(id => window.planner.home.getState().design.furniture.find(f => f.id === id).position, sofa.id);
  const swipe = async (from, by) => { await page.touch('touchStart', [from]); for (let i = 1; i <= 8; i++) { await page.touch('touchMove', [[from[0] + (by[0] * i) / 8, from[1] + (by[1] * i) / 8]]); await pause(16); } await page.touch('touchEnd', []); await page.settled(); };
  await swipe(await page.at(sofa.at[0] * 100, sofa.at[2] * 100), [30, 20]);
  assert.deepEqual(await place(), sofa.at, 'an unselected sofa stays where it is');
  await page.tap(...(await page.at(sofa.at[0] * 100, sofa.at[2] * 100))); await page.settled();
  assert.equal(await page.state('selection.id'), sofa.id, 'a tap selects');
  await page.shot('phone-2-selected');
  await swipe(await page.at(sofa.at[0] * 100, sofa.at[2] * 100), [14, 10]);
  const now = await place();
  assert.ok(Math.hypot(now[0] - sofa.at[0], now[2] - sofa.at[2]) > 0.1, 'the selected sofa follows the finger');

  await page.clickOn('button', 'Walk'); await page.settled();
  const a = await walker();
  await page.touch('touchStart', [[90, 600, 1]]);
  for (let i = 1; i <= 6; i++) { await page.touch('touchMove', [[90, 600 - i * 10, 1]]); await pause(16); }
  await pause(700);
  const stick = await page.run(() => !!document.querySelector('.stick'));
  // the second finger looks around while the first one walks on
  await page.touch('touchStart', [[90, 540, 1], [300, 500, 2]]);
  for (let i = 1; i <= 8; i++) { await page.touch('touchMove', [[90, 540, 1], [300 - i * 10, 500, 2]]); await pause(16); }
  await page.touch('touchEnd', []); await pause(100);
  const b = await walker(); await pause(200); const c = await walker();
  assert.ok(Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.5, 'the left thumb walks'); assert.ok(stick, 'the stick is shown'); assert.ok(Math.abs(b[2] - a[2]) > 0.2, 'the right thumb looks'); assert.deepEqual(c, b, 'nothing moves after the fingers are gone');

  // stands in front of a closed door and taps it
  const door = await page.run(() => { const { home, view } = window.planner, s = home.getState(), d = s.home.doors.find(x => x.id === 'family-door'); s.setDoors(false); view.studio.walkTo([(d.faceA + d.faceB) / 2 - 1.3, (d.s0 + d.s1) / 2]); view.studio.player.yaw = -Math.PI / 2; view.studio.player.pitch = 0; view.studio.wake(); return d.id; });
  await page.settled(); await page.shot('phone-3-door');
  await page.tap(195, 430); await page.settled();
  assert.deepEqual(await page.state('design.openDoors'), [door], 'the tap opened the door');

  // held sideways, a panel stands beside the picture, and the whole home can still be seen
  await page.tell('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  for (const lang of ['en', 'ar']) for (const [mode, tab] of [['plan', 'rooms'], ['orbit', 'furniture'], ['plan', null]]) {
    await page.run((m, t, l) => { const { app } = window.planner; app.setState({ mode: m, tab: t, settings: { ...app.getState().settings, lang: l } }); }, mode, tab, lang); await page.settled();
    const { corners, free } = await page.run(() => {
      const { home, view } = window.planner, [x0, z0, x1, z1] = home.getState().home.bounds, r = (document.querySelector('.panel') ?? document.querySelector('.tabs')).getBoundingClientRect();
      const rtl = document.documentElement.dir === 'rtl';
      return { corners: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => view.studio.toScreen(x, z)), free: [rtl ? 0 : r.right, document.querySelector('.top').getBoundingClientRect().bottom, rtl ? r.left : innerWidth, innerHeight] };
    });
    assert.ok(free[2] - free[0] > 400, `${lang} ${tab}: only ${free[2] - free[0]} pixels are left beside the panel`);
    for (const [x, y] of corners) assert.ok(x > free[0] - 2 && x < free[2] + 2 && y > free[1] - 2 && y < free[3] + 2, `${lang} ${mode} ${tab}: a corner of the home is at ${x}, ${y}, outside ${free}`);
    if (tab === 'rooms') await page.shot(`phone-4-sideways-${lang}`);
  }
  await page.done();
});

// --- files from other people --------------------------------------------------------------------------------------------

const EVIL = '<img src=x onerror="window.hacked=1"><b>Room</b>';
await part('files', 'names are only text; broken, newer and dangerous files are refused in plain words', async () => {
  const page = await open(), put = async (name, value) => { const file = join(work, name); await writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); await page.choose('input[type=file]', file); await pause(400); };
  await page.clickOn('nav button', 'Homes');
  const room = { id: 'a', name: EVIL, use: 'living', corners: [[0, 0], [500, 0], [500, 400], [0, 400]] };
  const good = { format: 'home-plan', version: 1, unit: 'cm', name: EVIL, ceiling: 270, walls: { outer: 20, inner: 10 }, rooms: [room], doors: [{ id: 'd', kind: 'swing', from: [100, 400], to: [190, 400], height: 210, hinge: 'from', opens: 'north' }], windows: [], fixtures: [] };
  const design = { name: EVIL, furniture: [{ item: 'armchair', at: [200, 200], name: EVIL, notes: EVIL }], paint: { 'a.floor': { material: 'wood-oak', color: 'red;background-image:url(https://example.com/x)' }, 'a.wall.north': { material: 'moon-dust' } } };
  await put('names.json', { ...good, designs: [design] });
  assert.equal(await page.state('plan.name'), EVIL, 'the file was opened');
  await page.run(() => { const s = window.planner.home.getState(); s.select({ kind: 'furniture', id: s.design.furniture[0].id }); }); await page.settled(); await page.shot('files-1-names');
  await page.run(() => window.planner.app.setState({ tab: 'rooms' })); await page.settled();
  const seen = await page.run(() => ({ hacked: window.hacked, bold: document.querySelectorAll('#root b, #root img[src=x]').length, label: document.querySelector('.room-labels')?.textContent ?? '', title: document.title, frames: document.querySelectorAll('iframe, object, embed').length }));
  assert.equal(seen.hacked, undefined); assert.equal(seen.bold, 0); assert.equal(seen.frames, 0); assert.ok(seen.label.includes('<b>Room</b>'), `the label shows the characters: ${seen.label}`); assert.ok(seen.title.includes('<b>'));

  const text = () => page.run(() => document.querySelector('.message')?.textContent ?? '');
  const said = [];
  for (const [name, value, about] of [
    ['broken.json', '{ "format": "home-plan", ', /./], ['other.json', { hello: 1 }, /./], ['newer.json', { ...good, version: 9 }, /newer/i], ['numbers.json', { ...good, rooms: [{ ...room, corners: [[0, 0], [1e300, 0], [1e300, 4], [0, 4]] }] }, /./],
    ['overlap.json', { ...good, rooms: [room, { ...room, id: 'b', name: 'Two', corners: [[300, 0], [800, 0], [800, 400], [300, 400]] }] }, /overlap/i],
  ]) {
    await page.run(() => window.planner.app.setState({ message: null, tab: 'homes' })); await pause(60);
    const before = await page.file();
    await put(name, value);
    const now = await text();
    assert.match(now, about, name); assert.ok(now.length > 20, `${name}: ${now}`); assert.equal(await page.file(), before, `${name} changed the open home`);
    said.push(now.replace(/OK$/, ''));
  }
  await page.done();
  return said.join('\n        ');
});

// --- languages, offline, exports ---------------------------------------------------------------------------------------

await part('arabic', 'Arabic: right to left, Arabic names, and back', async () => {
  const page = await open('&home=family', { lang: 'ar' });
  const seen = () => page.run(() => ({ dir: document.documentElement.dir, lang: document.documentElement.lang, nav: document.querySelector('nav').getBoundingClientRect().left > innerWidth / 2, label: document.querySelector('.room-labels').textContent }));
  let s = await seen();
  assert.equal(s.dir, 'rtl'); assert.equal(s.lang, 'ar'); assert.ok(s.nav, 'the tabs are on the right'); assert.match(s.label, /الصالة/); assert.ok(!/[a-z]{3}/i.test(s.label), s.label);
  await page.clickOn('button', 'English'); await page.settled(); s = await seen();
  assert.equal(s.dir, 'ltr'); assert.ok(!s.nav); assert.match(s.label, /Living room/);
  await page.reload(); await page.until(ready);
  assert.equal((await seen()).lang, 'en', 'the chosen language stays');
  await page.done();
});

await part('link', 'a link to a sample counts once: after a change, loading again shows the changed home', async () => {
  const page = await open('&home=studio'), pieces = await page.state('design.furniture.length');
  await page.run(() => { const s = window.planner.home.getState(); s.removeFurniture([s.design.furniture[0].id]); });
  await page.until(() => document.querySelector('.top small').textContent === 'Saved in this browser');
  await page.reload(); await page.until(ready);
  assert.equal(await page.state('design.furniture.length'), pieces - 1, 'the change is there after loading again'); assert.equal(await page.state('open.sample'), undefined);
  await page.goto(`${server.url}?home=studio`); await page.until(ready);
  assert.equal(await page.state('open.sample'), 'studio', 'the link opens the sample');
  await page.clickOn('nav button', 'Homes');
  await page.until(() => document.querySelectorAll('button[aria-label^="Delete: "]').length === 1);
  await page.done();
});

await part('offline', 'opens again without a network, and the exports work there too', async () => {
  const own = await serve(join(root, 'dist')), page = await open('', {}, own), files = await mkdtemp(join(work, 'exports-'));
  await page.downloads(files);
  await page.run(async () => { const r = await navigator.serviceWorker.ready; if (r.active.state !== 'activated') await new Promise(done => r.active.addEventListener('statechange', () => r.active.state === 'activated' && done())); });
  await own.close();
  await page.reload(); await page.until(ready); await page.settled();
  assert.ok((await page.state('design.furniture.length')) > 40, 'the sample is there again');
  await page.clickOn('nav button', 'Homes');
  for (const label of ['Picture of this view', 'Plan with sizes', 'Furniture list', '3D model']) { await page.clickOn('.panel button', label); await pause(300); }
  let names = []; for (let i = 0; i < 200 && names.length < 4; i++) { await pause(50); names = (await readdir(files)).filter(f => !f.endsWith('.crdownload')); }
  const sizes = Object.fromEntries(await Promise.all(names.map(async n => [n.split('.').slice(1).join('.'), (await readFile(join(files, n))).length])));
  if (pictures) for (const n of names.filter(x => x.endsWith('.png'))) await writeFile(join(resolve(pictures), `export-${n}`), await readFile(join(files, n)));
  assert.deepEqual(Object.keys(sizes).sort(), ['csv', 'glb', 'plan.png', 'png']); assert.ok(sizes.png > 50000 && sizes['plan.png'] > 20000 && sizes.glb > 100000 && sizes.csv > 500, JSON.stringify(sizes));
  page.problems.splice(0); // the page asks for a newer version of itself, and there is no server
  await page.done();
  return Object.entries(sizes).map(([k, v]) => `${k} ${Math.round(v / 1000)} kB`).join(', ');
});

await part('single', 'the one-file version opens from the disk, keeps the home and exports', async () => {
  const file = join(root, 'dist-single', 'index.html');
  if (!existsSync(file)) return 'left out, it is not built: npm run build:single';
  const page = await open('&home=house', {}, { url: pathToFileURL(file).href }), files = await mkdtemp(join(work, 'single-'));
  const pieces = await page.state('design.furniture.length');
  await page.run(() => { const s = window.planner.home.getState(); s.removeFurniture([s.design.furniture[0].id]); });
  await page.until(() => document.querySelector('.top small').textContent === 'Saved in this browser');
  await page.reload(); await page.until(ready); await page.settled();
  assert.equal(await page.state('design.furniture.length'), pieces - 1, 'the change is there after loading again');
  await page.downloads(files);
  await page.clickOn('nav button', 'Homes');
  await page.until(() => !!document.querySelector('button[aria-label^="Delete: "]')); // the list of saved homes comes a moment later and moves what is below it
  for (const label of ['Plan with sizes', '3D model', 'Save as a file']) { await page.clickOn('.panel button', label); await pause(300); }
  let names = []; for (let i = 0; i < 200 && names.length < 3; i++) { await pause(50); names = (await readdir(files)).filter(f => !f.endsWith('.crdownload')); }
  assert.deepEqual(names.map(n => n.split('.').slice(1).join('.')).sort(), ['glb', 'home.json', 'plan.png']);
  await page.shot('single-1-homes');
  await page.done();
  return names.sort().join(', ');
});

await part('start', 'a new device: the page is there before the picture and stays awake while the graphics card prepares', async () => {
  // a graphics card that needs more than a second for every program
  const page = await open('', { width: 1000, height: 700, before: () => {
    const g = WebGL2RenderingContext.prototype, link = g.linkProgram, ask = g.getProgramParameter, since = new WeakMap(), COMPLETION = 0x91B1;
    g.linkProgram = function (p) { since.set(p, performance.now()); return link.call(this, p); };
    g.getProgramParameter = function (p, what) { return what === COMPLETION ? performance.now() - since.get(p) > 1300 : ask.call(this, p, what); };
  } });
  if (!await page.run(() => !!document.createElement('canvas').getContext('webgl2').getExtension('KHR_parallel_shader_compile'))) return 'left out: this browser cannot say when a program is ready';
  const frames = () => page.run(() => window.planner.view.studio?.drawnFrames ?? 0);
  await page.until(() => document.querySelector('.preparing')?.textContent === 'Preparing the home…');
  await page.clickOn('nav button', 'Rooms'); await page.until(() => !!document.querySelector('.panel'));
  assert.equal(await frames(), 0, 'the page can be used before the first picture');
  assert.equal(await page.run(() => [...document.querySelectorAll('.room-label')].filter(e => e.offsetWidth).length), 0, 'no room names without a picture');
  await page.until(() => window.planner.view.studio.drawnFrames > 0 && !document.querySelector('.preparing')); await page.settled();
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
  // the mean difference of two pictures, 0 to 255
  const look = () => page.run(() => window.planner.view.studio.snapshot(300, 200)), differ = (a, b) => page.run(async (...urls) => {
    const [p, q] = await Promise.all(urls.map(async url => { const image = new Image(); image.src = url; await image.decode(); const c = document.createElement('canvas'); c.width = 300; c.height = 200; const x = c.getContext('2d'); x.drawImage(image, 0, 0); return x.getImageData(0, 0, 300, 200).data; }));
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

const kit = { part, open, clean, ready, work, root, pictures, args, server, chrome, SAMPLES };
for (const file of (await readdir(join(root, 'tests/browser/parts'))).filter(f => f.endsWith('.mjs')).sort()) await (await import(`./parts/${file}`)).default(kit);

if (args.includes('--speed') || only?.includes('speed')) await part('speed', 'loading and pictures per second', async () => {
  const { speed } = await import('./speed.mjs');
  return speed(work, join(root, 'dist'), SAMPLES);
}, 900000);

console.log(`${chrome.version}, ${failed ? `${failed} not ok` : 'all ok'}`);
await chrome.close(); await server.close().catch(() => undefined); await rm(work, { recursive: true, force: true });
process.exitCode = failed ? 1 : 0;
