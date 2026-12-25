// The big test. One path through the whole page, as people take it: they look at the sample, draw their own home from the sizes on a tape
// measure, find out that one size is wrong, ask whether the sofa gets in, and send the home to somebody else. Four times: in both
// languages, at a computer and on a phone. Every step is made with the mouse, a finger or the keys, and looks at what the page shows and
// at the plan behind it.
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeHome } from '../../../src/design/file.ts';
import { gapsOf } from '../../../src/design/gaps.ts';
import { clashes } from '../../../src/design/place.ts';
import { catalogById } from '../../../src/furniture/catalog.ts';
import { say } from '../../../src/page/texts.ts';
import { homeOf, roomAt } from '../../../src/plan/derive.ts';
import { outlineBounds } from '../../../src/plan/outline.ts';
import { roomName, useNames } from '../../../src/plan/words.ts';
import { cm, sizeField, sizeText } from '../../../src/units.ts';
import { pause } from '../driver.mjs';
import { has, leftOut } from '../joined.mjs';
import { drawn, faceDoor, goes, seenFloor, stands, walker } from '../walking.mjs';

/** What somebody reads on the tape measure and on the page of a shop, in centimetres: the living room, and the sofa. */
const ROOM = [520, 390], SOFA = [228, 95, 83];
/** Between the frame and the open leaf of the front door. The opening in the plan is 90 wide, and for this it has to be 103. */
const CLEAR = 91, DRAWN = 90, NEEDED = 103;
/** What the long size says more than the plan. */
const MISSING = 12;
/** The tightest place on the way of the sofa: the front door, 91 wide, and the sofa on its back, 83 deep. */
const FITS = { en: 'It gets in, with 8 cm to spare', ar: 'تدخل، ويبقى 8 سم' };

/** The 3D part, which is loaded late, and the still pictures of the sample. */
const PICTURE = /assets\/studio-[\w-]+\.js$/, STILL = /(tall|wide-en|wide-ar)-(day|evening)-[\w-]+\.webp$/;

/** The keyboard of an Arabic phone writes these digits. */
const inArabic = number => number.replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]).replace('.', '٫');
/** Names stand between marks that keep both directions of writing apart. */
const plain = text => text.replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
const sizeOf = ({ corners }) => { const [x0, y0, x1, y1] = outlineBounds(corners); return [x1 - x0, y1 - y0]; };

/** Somebody with the page in front of him, and everything that he can do with it. */
function visitor(page, lang, small) {
  const t = (key, values) => plain(say(lang, key, values)), menu = '[role=dialog] :is(button, a)';
  return Object.assign(page, {
    lang, small, t,
    /** The home as it is now. */
    see: () => page.run(() => { const { plan, design, past, future } = window.planner.home.getState(); return { plan, design, past: past.length, future: future.length }; }),
    /** All words that stand in these parts of the page. */
    words: async selector => plain(await page.run(s => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length).map(e => e.innerText).join(' '), selector)),
    /** Presses a point of the plan, or pulls from one to another. In centimetres. */
    pressPlan: async (x, y) => { await page.pressAt(...await page.at(x, y)); await page.settled(); },
    pullPlan: async (from, to) => { await page.pull(await page.at(...from), await page.at(...to)); await page.settled(); },
    /** Types a number into the field with this name, with the digits of the own keyboard. */
    measure: async (key, number) => { await page.typeSize(t(key), lang === 'ar' ? inArabic(number) : number); await page.settled(); },
    goTo: async place => { await page.clickOn('.modes button', t(`mode.${place}`)); await page.until(p => window.planner.page.getState().place === p, 5000, place); await page.settled(); },
    /** Takes a tool for drawing. The plan may glide to another place then. */
    take: async kind => { await page.clickOn('.tools button', t(`draw.${kind}`)); await page.settled(); },
    /** One row of the menu under the name of the home. */
    fromMenu: async words => { await page.clickOn('.home'); await page.until(() => !!document.querySelector('[role=dialog]')); await page.clickOn(menu, words); },
    pressIn: words => page.clickOn(menu, words),
    closed: () => page.until(() => !document.querySelector('[role=dialog]')),
  });
}

/** Without what is new every time a home is opened: the names of the pieces inside the page. */
const asFile = async me => writeHome(JSON.parse(await me.file()));
/** In a link rooms, doors and sizes have other, shorter names. So only their order counts. */
const unnamed = text => {
  const file = JSON.parse(text), names = ['rooms', 'doors', 'windows', 'fixtures', 'checks'].flatMap(list => (file[list] ?? []).map(({ id }, i) => [id, `${list} ${i}`]));
  return names.reduce((words, [id, name]) => words.replace(new RegExp(`"${id}(?=["\\.])`, 'g'), `"${name}`), text);
};
const roomOf = (plan, use) => plan.rooms.find(room => room.use === use);
const sofaOf = design => design.furniture.find(({ catalogId }) => catalogId === 'sofa-3');

// --- the steps -----------------------------------------------------------------------------------------------------------------

async function arrive(me) {
  await me.until(() => !!window.planner && !!document.querySelector('.welcome h1')?.getClientRects().length); await me.still();
  const { lang, dir, place, still, isLive } = await me.run(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir, ...window.planner.page.getState(), isLive: !!window.planner.view.studio }));
  assert.deepEqual([lang, dir, place, still, isLive], [me.lang, me.lang === 'ar' ? 'rtl' : 'ltr', 'first', 'stands', false], 'the first page is there before the 3D picture');
  const words = await me.words('.welcome');
  for (const key of [has('film') ? 'first.headline' : 'first.late.headline', 'first.walk', 'first.draw', 'first.trust']) assert.ok(words.includes(me.t(key)), `${key} in "${words}"`);
  if (has('engine')) assert.ok(me.requests.some(address => STILL.test(address)), 'and a still picture of the home');
  me.release();
  await me.until(() => window.planner.page.getState().still === 'gone', 20000);
  assert.equal(await me.run(() => window.planner.page.getState().picture), 'live');
}

/** Walks a little: with a click on the floor, and on a phone as long as the thumb holds the button. */
async function walks(me) {
  const from = await walker(me);
  assert.ok(from.room, 'whoever walks stands in a room');
  if (me.small) {
    const button = await me.find('.step', me.t('walk.hold'));
    await me.touch('touchStart', [button]); await goes(me, from); await me.touch('touchEnd', []);
  } else {
    // whoever stands in front of a sofa turns round first
    let goal = await me.run(seenFloor, 100, 420);
    for (let i = 0; i < 6 && !goal; i++) { await me.drag([900, 400], [600, 360]); await stands(me); goal = await me.run(seenFloor, 100, 420); }
    assert.ok(goal, 'some floor can be seen'); await me.click(...goal.pixel); await goes(me, from);
  }
  await stands(me);
}

async function walkAround(me) {
  await me.clickOn('button', me.t('first.walk')); await me.until(() => window.planner.view.studio.mode === 'walk'); await drawn(me);
  await walks(me);
  if (!has('engine')) return;
  const door = await me.run(faceDoor), isOpen = id => window.planner.home.getState().design.openDoors.includes(id); await drawn(me);
  assert.equal(await me.run(isOpen, door), false);
  const button = me.small && await me.find('.step', me.t('walk.hold'));
  if (button) await me.touch('touchStart', [button]); else await me.key('keyDown', 'ArrowUp');
  await me.until(isOpen, 10000, door);
  if (button) await me.touch('touchEnd', []); else await me.key('keyUp', 'ArrowUp');
  await stands(me);
}

async function beginPlan(me) {
  await me.goTo('draw');
  // at a computer the name of the page leads back to its first screen. A phone has the same in its menu
  if (me.small) await me.fromMenu(me.t('menu.new')); else { await me.clickOn('.mark'); await me.clickOn('button', me.t('first.draw')); }
  await me.until(() => { const { plan } = window.planner.home.getState(); return !plan.rooms.length && window.planner.page.getState().place === 'draw'; }); await me.settled();
  assert.ok((await me.words('.begin')).includes(me.t('draw.empty.title')));
  await me.clickOn('.begin button', me.t('draw.empty.add')); await me.settled();
  assert.deepEqual((await me.see()).plan.rooms.map(room => [room.use, ...sizeOf(room)]), [['living', 400, 300]]);
}

async function typeSizes(me) {
  await me.measure('draw.width', sizeField(ROOM[0], 'm')); await me.measure('draw.length', sizeField(ROOM[1], 'm'));
  const { plan: { rooms: [room], rooms } } = await me.see();
  assert.deepEqual([rooms.length, ...sizeOf(room), room.typed?.length], [1, ...ROOM, 2]);
  assert.equal((await me.words('.sheet .size')).split(me.t('draw.typed')).length - 1, 2, 'both sizes are marked as typed');
}

async function pullKitchen(me) {
  const [, , right, bottom] = outlineBounds(roomOf((await me.see()).plan, 'living').corners);
  await me.pullPlan([right + 22, 4], [right + 262, bottom - 4]);
  const { plan: { rooms, walls } } = await me.see(), [, kitchen] = rooms;
  assert.equal(rooms.length, 2, await me.said()); assert.deepEqual([walls.inner, outlineBounds(kitchen.corners)[0] - right], [15, 15], 'the wall between them');
  await me.clickOn('.sheet .pick'); await me.clickOn('.uses button', useNames[me.lang].kitchen); await me.settled();
  assert.deepEqual((await me.see()).plan.rooms.map(({ use }) => use), ['living', 'kitchen']);
}

async function putOpenings(me) {
  const { plan } = await me.see(), [x0, , x1, y1] = outlineBounds(roomOf(plan, 'living').corners), { inner, outer } = plan.walls;
  await me.take('opening'); await me.pressPlan(x1 + inner / 2, y1 / 2);
  const joins = homeOf((await me.see()).plan).doors.map(door => [door.kind, ...door.rooms.map(id => plan.rooms.find(r => r.id === id)?.use)]);
  assert.deepEqual(joins.map(([kind, ...rooms]) => [kind, ...rooms.sort()]), [['open', 'kitchen', 'living']], await me.said());

  const front = async () => { const { doors } = (await me.see()).plan, { from, to, clearWidth, kind } = doors.find(door => door.kind !== 'open') ?? { from: [0, 0], to: [0, 0] }; return { kind, wide: Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]), clear: clearWidth }; };
  await me.take('door'); await me.pressPlan(x0 + 200, y1 + outer / 2);
  assert.deepEqual(await front(), { kind: 'swing', wide: DRAWN, clear: undefined }, await me.said());
  const [nobody] = me.t('door.clear.none', { n: '|' }).split('|'); assert.ok((await me.words('.clear')).includes(nobody.trim()), 'it says that nobody has measured it');

  await me.measure('way.clear', String(CLEAR));
  assert.ok((await me.words('.clear [role=alert]')).includes(me.t('door.clear.wide', { n: DRAWN })), await me.words('.clear'));
  assert.equal(await me.run(() => document.querySelector('.clear input').value), String(CLEAR), 'the number that somebody has measured is not thrown away');
  assert.deepEqual(await front(), { kind: 'swing', wide: DRAWN, clear: undefined }, 'and nothing grows by itself');
  await me.clickOn('.clear button', me.t('door.clear.widen', { n: NEEDED })); await me.settled();
  assert.deepEqual(await front(), { kind: 'swing', wide: NEEDED, clear: CLEAR });
  assert.ok(!(await me.words('.clear')).includes(nobody.trim()));
}

async function pullTypedWall(me) {
  const { plan } = await me.see(), [x0, , x1, y1] = outlineBounds(roomOf(plan, 'living').corners);
  await me.take('room'); await me.pressPlan(x0 + 130, y1 - 90);
  await me.pullPlan([x1, y1 / 2], [x1 - 90, y1 / 2]);
  assert.deepEqual((await me.see()).plan, plan, 'the wall has not moved');
  assert.ok(plain(await me.said()).includes(me.t('draw.typed.why', { n: sizeField(ROOM[0], 'm') })), await me.said());
}

async function checkLongSize(me) {
  const before = (await me.see()).plan, [living, kitchen] = before.rooms, [x0, y0] = outlineBounds(living.corners), [, , x1] = outlineBounds(kitchen.corners), [width] = sizeOf(kitchen), tape = x1 - x0 + MISSING;
  await me.take('check'); await me.pullPlan([x0 + 4, y0 + 90], [x1 - 4, y0 + 90]);
  await me.measure('check.tape', sizeField(tape, 'm'));
  const answer = await me.words('.sheet .wrong');
  assert.ok(answer.includes(me.t('check.short', { n: MISSING })), answer);
  assert.ok(answer.toLowerCase().includes(roomName(before, kitchen.id, me.lang).toLowerCase()) && !answer.toLowerCase().includes(roomName(before, living.id, me.lang).toLowerCase()), `the size that nobody has typed comes first: ${answer}`);
  await me.clickOn('.sheet button', me.t('check.add', { n: MISSING, room: '' })); await me.settled();
  const { plan } = await me.see();
  assert.deepEqual([sizeOf(plan.rooms[0]), sizeOf(plan.rooms[1])[0], plan.checks?.map(check => check.cm)], [ROOM, width + MISSING, [tape]]);
  assert.ok((await me.words('.sheet [role=status]')).includes(me.t('check.same')));
}

/** Looks for a sofa in the list, puts it into the living room and types the sizes from the page of the shop. */
async function addSofa(me, sizes = SOFA.map(String)) {
  await me.goTo('furnish');
  const living = roomOf((await me.see()).plan, 'living');
  if (me.small) { await me.clickOn('.add'); await me.settled(); await me.clickOn('.rooms button', useNames[me.lang].living); } else { await me.clickOn('button', me.t('furnish.more')); await me.clickOn('.shelves button', useNames[me.lang].living); }
  await me.clickOn('.find input'); await me.type({ en: 'sofa', ar: 'كنب' }[me.lang]); await me.settled();
  await me.clickOn('.thing', catalogById.get('sofa-3').names[me.lang]); await me.settled();
  for (const [i, key] of ['furnish.width', 'furnish.depth', 'furnish.height'].entries()) await me.measure(key, sizes[i]);
  const { plan, design: { furniture } } = await me.see(), home = homeOf(plan), [sofa] = furniture, [width, height, depth] = sofa.size;
  assert.deepEqual([furniture.length, sofa.catalogId, ...[width, depth, height].map(cm)], [1, 'sofa-3', ...SOFA]);
  assert.equal(roomAt(home, sofa.position[0], sofa.position[2])?.id, living.id, 'it stands in the living room');
  assert.deepEqual(clashes(sofa, furniture, home), []);
  return { home, sofa, furniture };
}

async function placeSofa(me) {
  const { home, sofa, furniture } = await addSofa(me), gaps = gapsOf(sofa, furniture, home).map(gap => plain(sizeText(gap.cm, 'cm', me.lang)));
  const signs = await me.run(() => [...document.querySelectorAll('.pin .sign')].filter(e => e.getClientRects().length).map(e => e.textContent)).then(all => all.map(plain));
  assert.ok(signs.length > 0 && signs.every(sign => gaps.includes(sign)), `the yellow signs say ${signs}, and the plan says ${gaps}`);
}

async function askWay(me) {
  const before = await asFile(me);
  await me.clickOn('.piece .ask', me.t('way.ask'));
  await me.until(words => document.querySelector('.way')?.innerText.includes(words), 30000, FITS[me.lang]);

  /** The second of the film, and where the sofa is. */
  const moment = () => me.run(() => { const at = window.planner.view.studio.scene.getObjectByName('carried')?.position; return { second: Number(document.querySelector('.player input').value), at: at && [at.x, at.z] }; });
  await me.clickOn('.way .play'); await me.until(() => Number(document.querySelector('.player input')?.value) > 1.5, 20000);
  await me.clickOn('.player button', me.t('film.pause')); await me.settled(); const paused = await moment();
  await pause(250); assert.deepEqual(await moment(), paused, 'the film stands still');
  await me.press('ArrowLeft'); await me.settled(); const earlier = await moment();
  assert.ok(earlier.second < paused.second && earlier.at.join() !== paused.at.join(), `one step back: ${JSON.stringify([paused, earlier])}`);
  await me.clickOn('.player button', me.t('film.close'));
  await me.until(() => !document.querySelector('.player') && !!document.querySelector('.way')); await me.press('Escape'); await me.until(() => !document.querySelector('.way')); await me.settled();
  assert.equal(await asFile(me), before, 'the home is as it was');
}

async function undoAndTranslate(me) {
  const { past } = await me.see(), before = await asFile(me), steps = { undo: 'bar.undo.step', redo: 'bar.redo.step' };
  for (let i = 0; i < past; i++) await me.clickOn('.top button', me.t(steps.undo, { step: '' }));
  const { plan, design, past: left } = await me.see(); assert.deepEqual([plan.rooms, plan.doors, design.furniture, left], [[], [], [], 0], 'everything is taken back');
  // the bar of a phone has no place for "Redo"
  for (let i = 0; i < past; i++) if (me.small) await me.press('KeyY', 'y', 2); else await me.clickOn('.top button', me.t(steps.redo, { step: '' }));
  assert.equal(await asFile(me), before, 'and everything is done again');

  const other = me.lang === 'ar' ? 'en' : 'ar', shown = () => me.run(() => [document.documentElement.lang, document.documentElement.dir]);
  // the button has the name of the other language, and a phone keeps it in the menu
  for (const [now, next] of [[me.lang, other], [other, me.lang]]) {
    if (me.small) { await me.clickOn('.home'); await me.clickOn(`[role=dialog] button[lang="${next}"]`); await me.press('Escape'); await me.closed(); } else await me.clickOn('.top button', say(now, 'bar.language'));
    await me.settled(); assert.deepEqual(await shown(), [next, next === 'ar' ? 'rtl' : 'ltr']);
  }
  assert.equal(await asFile(me), before, 'another language changes nothing in the home');
}

/** Presses "Save file" and gives back what was written. */
async function saveFile(me, work) {
  const folder = await mkdtemp(join(work, 'path-')); await me.downloads(folder);
  if (me.small) await me.fromMenu(me.t('save.file')); else await me.clickOn('.top button', me.t('bar.save'));
  await me.until(title => document.querySelector('[role=dialog]')?.getAttribute('aria-label') === title, 5000, me.t('save.title')); await me.pressIn(me.t('save.file'));
  for (let i = 0; i < 200; i++) { const [name] = (await readdir(folder)).filter(file => file.endsWith('.home.json')); if (name) return { file: join(folder, name), text: await readFile(join(folder, name), 'utf8') }; await pause(50); }
  throw new Error('no file was written');
}

async function saveAndOpen(me, { work, server }) {
  await me.kept();
  const { file, text } = await saveFile(me, work); assert.equal(text, await asFile(me));
  await me.tell('Storage.clearDataForOrigin', { origin: new URL(server.url).origin, storageTypes: 'all' });
  await me.reload(); await me.until(() => window.planner?.page.getState().still === 'gone', 20000);
  assert.deepEqual(await me.run(() => { const { place } = window.planner.page.getState(), { open } = window.planner.home.getState(); return [place, open.sample]; }), ['first', 'courtyard'], 'the browser knows nothing about this home any more');
  await me.clickOn('button', me.t('first.draw')); await me.settled();
  await me.clickOn('.home'); await me.until(() => !!document.querySelector('[role=dialog] input[type=file]')); await me.choose('[role=dialog] input[type=file]', file);
  await me.until(() => window.planner.home.getState().plan.rooms.length > 0); await me.closed(); await me.kept();
  assert.equal(await asFile(me), text); assert.equal((await saveFile(me, work)).text, text, 'word for word the same file');
}

/** Runs in the page: writes down what is copied. Otherwise the check would change the clipboard of this computer. */
const listenToCopies = () => { window.copied = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied.push(text); } } }); };

/** Somebody else opens the link, in the other language and on the same kind of device. */
async function sendLink(me, { open, server, view }) {
  await me.clickOn('.top button', me.t('bar.share')); await me.until(() => document.querySelector('[role=dialog] input')?.value.includes('#')); await me.pressIn(me.t('save.link'));
  await me.until(() => window.copied.length === 1); assert.ok(plain(await me.said()).includes(me.t('save.link.done')));
  const [link] = await me.run(() => window.copied), lang = me.lang === 'ar' ? 'en' : 'ar', { plan } = await me.see(), home = unnamed(await asFile(me));
  assert.ok(link.startsWith(`${server.url}#`), link);

  const you = visitor(await open(link.slice(server.url.length), { ...view, lang, hold: PICTURE }), lang, me.small);
  await you.until(() => !!document.querySelector('.flat img')); await you.still();
  const paper = await you.run(() => decodeURIComponent(document.querySelector('.flat img').src));
  for (const { id } of plan.rooms) assert.ok(paper.includes(roomName(plan, id, lang)), `${roomName(plan, id, lang)} stands on the drawing`);
  assert.deepEqual([you.requests.filter(address => STILL.test(address)), await you.words('.welcome')], [[], ''], 'nothing of the sample');
  you.release(); await you.until(() => window.planner.page.getState().picture === 'live', 20000); await you.settled();

  assert.equal(unnamed(await asFile(you)), home, 'the same rooms and the same pieces');
  assert.deepEqual(await you.run(() => [...document.querySelectorAll('.modes button')].map(e => e.innerText.trim())), [you.t('shared.above'), you.t('mode.walk')]);
  const { position: [x, , z], size: [, height] } = sofaOf((await me.see()).design);
  await you.pressAt(...await you.at(cm(x), cm(z), cm(height))); await you.settled();
  assert.ok((await you.words('.sheet')).includes(catalogById.get('sofa-3').names[lang]), 'a press on the sofa tells what it is');
  assert.equal(await you.run(() => document.querySelectorAll('.tools, .list, .add, .page :is(input, select, textarea)').length), 0, 'nothing on the page changes anything');
  for (const key of ['Delete', 'ArrowRight']) await you.press(key);
  assert.equal(unnamed(await asFile(you)), home, 'and no key does');
  await you.goTo('walk'); await walks(you);
  assert.equal((await you.stored('homes')).length, 0, 'nothing is stored on this device');
  return you;
}

async function keepCopy(you) {
  if (you.small) { await you.clickOn('.modes button', you.t('shared.above')); await you.settled(); }
  await you.clickOn('button', you.t('shared.copy')); await you.until(() => window.planner.page.getState().place === 'furnish'); await you.kept(); await you.settled();
  assert.equal(await you.run(() => location.hash), '', 'the address does not lead to the home of the other one any more');
  const { design: { furniture } } = await you.see(), { position: [x, , z], size: [, height] } = furniture.find(({ catalogId }) => catalogId === 'sofa-3');
  await you.pressAt(...await you.at(cm(x), cm(z), cm(height))); await you.settled(); await you.clickOn('.piece button', you.t('furnish.remove')); await you.settled();
  assert.equal((await you.see()).design.furniture.length, furniture.length - 1, 'a copy can be changed');
  await you.kept(); assert.equal((await you.stored('homes')).length, 1);
}

/** What somebody does, one step after the other, and the parts of the page that a step needs. This is the one list of what waits for them. */
const STEPS = [
  ['arrives and sees a home before the 3D is there', [], arrive],
  ['walks through the sample', [], walkAround],
  ['begins an empty plan with one room', ['drawing'], beginPlan],
  ['types the sizes of the room', ['drawing'], typeSizes],
  ['pulls a kitchen beside it', ['drawing'], pullKitchen],
  ['puts in an opening and a front door that is too narrow', ['drawing'], putOpenings],
  ['pulls at a wall that a typed size holds', ['drawing'], pullTypedWall],
  ['finds the missing centimetres with one long size', ['drawing'], checkLongSize],
  ['finds a sofa and types its sizes', ['drawing', 'furnishing'], placeSofa],
  ['asks whether it gets in, and sees the way', ['drawing', 'furnishing', 'film'], askWay],
  ['takes everything back, does it again and reads it in the other language', ['drawing', 'furnishing'], undoAndTranslate],
  ['saves a file and opens it in an empty browser', ['drawing', 'furnishing', 'menus'], saveAndOpen],
  ['sends a link to somebody else', ['drawing', 'furnishing', 'menus'], sendLink],
];

export default async function (kit) {
  const { part, open, DEVICES } = kit;

  for (const lang of ['en', 'ar']) for (const device of ['desktop', 'phone']) await part('path', `the whole path, ${lang}, ${device}: draw, check, furnish, ask, save, send`, async () => {
    const view = DEVICES[device], small = device === 'phone', me = visitor(await open('', { ...view, lang, hold: PICTURE, before: listenToCopies }), lang, small);
    let count = 0, you = null;
    for (const [what, needs, step] of STEPS) {
      if (!needs.every(has)) continue;
      try { you = await step(me, { ...kit, view }) ?? null; } catch (error) { throw new Error(`somebody ${what}: ${error.stack}`); }
      count++; await me.shot(`path-${count}-${device}-${lang}.jpg`);
    }
    if (you) { await keepCopy(you); await you.done(); }
    await me.done();
    return [`${count} of ${STEPS.length} steps`, leftOut('engine', 'drawing', 'furnishing', 'film', 'menus')].filter(Boolean).join('; ');
  }, 300000);

  await part('path-units', 'the same sizes in metres, centimetres and millimetres give the same plan', async () => {
    if (!has('drawing') || !has('furnishing')) return leftOut('drawing', 'furnishing');
    const TYPED = { m: [['5.20', '3.90'], ['228', '95', '83']], cm: [['520', '390'], ['228', '95', '83']], mm: [['5200', '3900'], ['2280', '950', '830']] }, plans = [];
    for (const [unit, [room, sofa]] of Object.entries(TYPED)) for (const lang of ['en', 'ar']) {
      const me = visitor(await open('&home=studio', { ...DEVICES.desktop, lang }), lang, false);
      await me.run(units => { const { page } = window.planner; page.setState({ settings: { ...page.getState().settings, units } }); }, unit);
      await beginPlan(me);
      await me.measure('draw.width', room[0]); await me.measure('draw.length', room[1]); await addSofa(me, sofa);
      const { plan, design } = JSON.parse(await me.file().then(text => { const { plan: p, designs: [d] } = JSON.parse(text); return JSON.stringify({ plan: p, design: d }); }));
      plans.push(JSON.stringify([plan.rooms.map(({ corners, typed }) => [corners, typed]), design.furniture.map(({ position, size, rotationY }) => [position, size, rotationY])]));
      await me.done();
    }
    assert.deepEqual([...new Set(plans)], [plans[0]]);
  });
}
