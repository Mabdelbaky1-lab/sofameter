// Drawing: whole homes with the mouse, with one finger and with the keyboard, and everything that can go wrong on the way.
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { say } from '../../../src/page/texts.ts';
import { useNames } from '../../../src/plan/words.ts';
import { openSample } from '../../../src/samples/index.ts';
import { sizeText } from '../../../src/units.ts';
import { pause } from '../driver.mjs';
import { useDoors } from '../inside.mjs';

/** The home of the pictures 03 to 09. */
const PICTURED = fileURLToPath(new URL('../../homes/my-new-home.home.json', import.meta.url));
const HANDS = [['desktop', 'en'], ['phone', 'ar'], ['desktop', 'ar', true], ['phone', 'en', true]];
const SHIFT = 8, CTRL = 2;

const boxOf = corners => { const [xs, ys] = [0, 1].map(axis => corners.map(c => c[axis])); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
/** Waits until the browser has shown so many pictures more. */
const pictures = (page, count) => page.run(n => new Promise(done => { const next = () => { if (n--) requestAnimationFrame(next); else done(); }; next(); }), count);
/** A door, a window or an opening in words, from left to right. A gap in the wall has no leaf that could open. */
const inWords = ({ kind = 'window', from, to, hinge, opens, height, sill, top, clearWidth = '' }) => {
  const [start, end] = from[0] + from[1] < to[0] + to[1] ? [from, to] : [to, from];
  return [kind, start, end, ...(kind === 'swing' ? ['hinge', hinge === 'from' ? from : to, opens] : []), kind === 'window' ? [sill, top] : height, clearWidth].join(' ').trim();
};

export default async function ({ part, open, screens, wholeWalls, ready, work, DEVICES }) {
  /**
   * Somebody who draws. Every point is in centimetres of the plan, and on a phone a finger does what the mouse does at a computer. Without
   * 3D the plan is found from the drawing, or from the dashed place on the empty mat.
   */
  const draws = (page, lang, device) => {
    const touch = !!DEVICES[device].phone, t = (key, values) => say(lang, key, values);
    const at = (x, y) => page.run((a, b) => {
      const { studio } = window.planner.view, paper = document.querySelector('.flat img') ?? document.querySelector('.first-place');
      if (studio) return studio.screenOf([a, b]);
      if (paper) {
        const [x0, y0, wide] = paper.src ? /viewBox="([^"]*)"/.exec(decodeURIComponent(paper.src))[1].split(' ').map(Number) : [0, 0, 400], { left, top, width } = paper.getBoundingClientRect(), scale = width / wide;
        window.paper = [left - x0 * scale, top - y0 * scale, scale];
      }
      // the dashed place goes as soon as something is drawn, but the paper stays where it is
      const [left, top, scale] = window.paper;
      return [left + a * scale, top + b * scale];
    }, x, y);
    const TYPES = touch ? { down: 'touchStart', move: 'touchMove', up: 'touchEnd' } : { down: 'mousePressed', move: 'mouseMoved', up: 'mouseReleased' };
    const send = (type, x, y) => (touch ? page.touch(TYPES[type], type === 'up' ? [] : [[x, y]]) : page.mouse(TYPES[type], x, y));
    /** The part of the window between the panels. Without 3D the plan stands still, so there every point can be reached at once. */
    const between = () => page.run(() => {
      if (!window.planner.view.studio) return [-9999, -9999, 9999, 9999];
      const [bar, sheet, places] = ['.bar', '.sheet', '.modes'].map(name => document.querySelector(name).getBoundingClientRect()), below = sheet.width === innerWidth, atLeft = sheet.left < innerWidth / 2;
      return [!below && atLeft ? sheet.right : 0, bar.bottom, below || atLeft ? innerWidth : sheet.left, below ? sheet.top : places.top];
    });
    const me = {
      t, at, touch,
      plan: () => page.state('plan'),
      rooms: async () => (await me.plan()).rooms.map(r => ({ ...r, box: boxOf(r.corners) })),
      said: async () => (await page.said()).split('\n')[0],
      begin: async () => { await page.clickOn('button', t('first.draw')); await page.until(() => !!document.querySelector('.begin')); await page.settled(); },
      press: async (x, y) => { const p = await at(x, y); await (touch ? page.tap(...p) : page.click(...p)); await page.settled(); },
      /** From one point to another, and then still in the hand. Near the edge the plan slides on below it. So it waits there, until the point is well inside of the window, and then goes back to it. */
      hold: async (from, to) => {
        let [x, y] = await at(...from), isThere = false;
        if (!touch) await page.hover(x, y);
        await send('down', x, y);
        for (let i = 0; i < 400 && !isThere; i++) {
          const goal = await at(...to), [left, top, right, bottom] = await between();
          const aim = [[left, right], [top, bottom]].map(([low, high], axis) => (goal[axis] < low + 24 ? low + 4 : goal[axis] > high - 24 ? high - 4 : goal[axis])), far = Math.hypot(aim[0] - x, aim[1] - y);
          isThere = far < 1 && Math.hypot(goal[0] - aim[0], goal[1] - aim[1]) < 1;
          if (far > 0) { const share = Math.min(1, 26 / far); x += (aim[0] - x) * share; y += (aim[1] - y) * share; }
          await send('move', x, y); await pause(16);
        }
        assert.ok(isThere, `the hand comes from ${from} to ${to}`);
        return async () => { await send('up', x, y); await page.settled(); };
      },
      pull: async (from, to, look) => { const letGo = await me.hold(from, to); await look?.(); await letGo(); },
      tool: async kind => { await page.clickOn('.tools button', t(`draw.${kind}`)); await page.settled(); },
      /** A click on the name, the digits one after the other in the place of the old ones, Enter. */
      size: async (name, text) => {
        await page.clickOn('.size label', name);
        // a field selects its text one frame after it got the focus
        await pictures(page, 2);
        await page.until(() => { const field = document.activeElement; return !!field?.matches('.size input') && String(getSelection()) === field.value; });
        for (const sign of text) await page.type(sign);
        await page.press('Enter'); await page.settled();
      },
      /** What stands in the field with this name. */
      field: name => page.run(n => { const label = [...document.querySelectorAll('.size label')].find(l => l.textContent.startsWith(n)); return document.getElementById(label.htmlFor).value; }, name),
      call: async use => { await page.clickOn('.sheet .pick'); await page.clickOn('.uses button', useNames[lang][use]); await page.settled(); },
      /** Everything about a door: on a phone it stands behind the arrow beside the name. */
      all: async () => { if (await page.run(() => window.planner.page.getState().small)) { await page.clickOn('.sheet .pick'); await page.settled(); } },
      undo: async () => { await page.clickOn('.top button', t('bar.undo.step', { step: '' }).split('\u2068')[0]); await page.settled(); },
      steps: () => page.state('past.length'),
      words: () => page.run(() => document.querySelector('.sheet').innerText.replace(/\s*\n\s*/g, ' | ')),
    };
    return me;
  };
  /** The same with the mouse and with a finger, in Arabic and in English. */
  const withBoth = async (address, run, options) => {
    for (const [device, lang, calm = false] of HANDS) {
      const page = await open(address, { ...DEVICES[device], lang, calm, ...options });
      try { await run(page, draws(page, lang, device), lang); } catch (e) { e.message = `${device}, ${lang}: ${e.message}`; throw e; }
      await page.done();
    }
  };

  /** The home of the pictures in the place Draw, with one thing selected. */
  const openPictured = async (page, lang, id = null, file = PICTURED) => {
    await page.drop(file); await page.until(() => !window.planner.home.getState().open.sample);
    await page.clickOn('.modes button', say(lang, 'mode.draw')); await page.run(i => { window.planner.home.getState().select(i && { kind: 'surface', id: i }); }, id); await page.settled();
  };

  /** Words that run over the dashed line of the empty mat, sizes that a panel cuts off, a small window on the home, and a message on a panel. */
  const covered = page => page.run(() => {
    const seen = css => [...document.querySelectorAll(css)].filter(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible').map(el => ({ words: el.parentNode.textContent, name: el.className, box: el.getBoundingClientRect() }));
    /** Where the letters are, and not the block that holds them. */
    const lettersOf = el => { const letters = document.createRange(); letters.selectNodeContents(el); return letters; };
    const words = [...document.querySelectorAll('.begin > *')].map(el => ({ words: el.textContent, box: (el.matches('.btn') ? el : lettersOf(el)).getBoundingClientRect() }));
    const [place] = seen('.first-place'), [message] = seen('.told'), [small] = seen('.live'), isOver = (a, b, by = 0) => a.left < b.right - by && a.right > b.left + by && a.top < b.bottom - by && a.bottom > b.top + by;
    const corners = ({ left, top, right, bottom }) => [[left, top], [right, top], [left, bottom], [right, bottom]];
    const { view, home } = window.planner, [x0, y0, x1, y1] = home.getState().home.bounds.map(m => m * 100), [left, top] = view.studio.screenOf([x0, y0]), [right, bottom] = view.studio.screenOf([x1, y1]);
    return [
      ...(place ? words.filter(({ box }) => box.left < place.box.left || box.right > place.box.right || box.top < place.box.top || box.bottom > place.box.bottom).map(({ words: text }) => `"${text}" runs out of the dashed place`) : []),
      ...(small && isOver(small.box, { left, top, right, bottom }, 10) ? ['the small window covers the home'] : []),
      ...(message ? seen('.sheet, .live').filter(({ box }) => isOver(message.box, box)).map(({ name }) => `the message lies on ${name}`) : seen('.over .tag rect').filter(({ box }) => corners(box).some(([x, y]) => !document.elementFromPoint(x, y)?.closest('.scene, .flat'))).map(({ words }) => `"${words}" is cut off`)),
    ];
  });
  /** Arabic words that grow into the next ones, because there is no space between two pieces of a line: then the last letter has the shape that belongs inside of a word. */
  const grown = page => page.run(() => {
    const texts = document.createTreeWalker(document.querySelector('.sheet'), NodeFilter.SHOW_TEXT), letters = document.createRange(), wrong = [];
    for (let text = texts.nextNode(); text; text = texts.nextNode()) {
      const { data } = text, width = () => { letters.selectNodeContents(text); return letters.getBoundingClientRect().width; };
      if (!/\p{Script=Arabic}$/u.test(data)) continue;
      // the same word once more, with a sign after it that nothing is joined to
      const here = width(); text.data = `${data}\u200c`; const alone = width(); text.data = data;
      if (Math.abs(here - alone) > 0.1) wrong.push(`"${data}" grows into the next word`);
    }
    return wrong;
  });

  // --- whole homes ----------------------------------------------------------------------------------------------------------

  await part('draw-home', 'a whole home is drawn with the mouse or with one finger, and in the end it is the home of the pictures', async () => {
    const pictured = JSON.parse(await readFile(PICTURED, 'utf8'));
    await withBoth('', async (page, me) => {
      const { t } = me, width = t('draw.width'), length = t('draw.length'), corner = t('draw.corner'), height = t('furnish.height'), sill = t('draw.sill');
      await me.begin();
      for (const [from, to, use, wide, long] of [
        [[2, 3], [430, 300], null, '5.20', '3,90'],
        [[540, 5], [760, 380], 'kitchen', '270', '3.90 m'],
        [[10, 412], [390, 760], 'bedroom', '٣٫٨٠', '340'],
        [[405, 414], [620, 660], 'entrance', '2.15', '2.4'],
        [[635, 412], [815, 655], 'bathroom', '1.8m', '240 cm'],
      ]) { await me.pull(from, to); if (use) await me.call(use); await me.size(width, wide); await me.size(length, long); }
      const places = all => all.map(r => `${r.use} ${boxOf(r.corners)}`).sort();
      assert.deepEqual(places(await me.rooms()), places(pictured.rooms));
      assert.ok((await me.rooms()).every(r => String(r.typed) === '0,1'), 'both sizes of every room are typed, so they stay');

      const put = async (kind, at, sizes) => { await me.tool(kind); await me.press(...at); await me.all(); for (const [name, text] of sizes) await me.size(name, text); };
      await put('opening', [527, 180], [[width, '180'], [corner, '113'], [height, '230']]);
      await put('opening', [440, 397], [[width, '100'], [corner, '7'], [height, '230']]);
      await put('door', [387, 500], [[width, '87'], [corner, '43']]);
      await put('door', [617, 470], [[width, '81'], [corner, '22']]);
      await put('door', [500, 652], [[width, '95'], [corner, '53'], [height, '215'], [t('way.clear'), '91']]);
      await put('window', [250, 3], [[width, '200'], [corner, '153'], [sill, '85'], [height, '145']]);
      await put('window', [655, 3], [[width, '130'], [corner, '58'], [height, '115'], [sill, '105']]);
      await put('window', [5, 570], [[width, '160'], [corner, '88'], [height, '140']]);
      await put('window', [800, 510], [[width, '70'], [corner, '88'], [height, '60'], [sill, '150']]);
      const plan = await me.plan();
      for (const kind of ['doors', 'windows']) assert.deepEqual(plan[kind].map(inWords).sort(), pictured[kind].map(inWords).sort());
    });
  }, 400000);

  await part('draw-corner', 'a hall with a corner: a second rectangle becomes part of it with one click, which is one step for "Undo"', () => withBoth('', async (page, me, lang) => {
    const { t } = me, hall = useNames[lang].entrance, corners = async () => (await me.plan()).rooms.map(r => r.corners.map(String).sort());
    await me.begin(); await me.pull([2, 3], [150, 300]); await me.call('entrance'); await me.size(t('draw.width'), '1.50'); await me.size(t('draw.length'), '5.20');
    // it ends one wall away from the hall, near its lower end
    await me.pull([164, 392], [343, 517]);
    assert.deepEqual((await me.rooms()).map(r => r.box), [[0, 0, 150, 520], [165, 390, 345, 520]]);
    assert.ok(!(await page.run(() => document.activeElement.matches('.tools button'))), 'no tool has a frame that nobody asked for');
    const before = await page.file(), steps = await me.steps(), corner = [[0, 0], [150, 0], [150, 390], [345, 390], [345, 520], [0, 520]].map(String).sort();
    await page.clickOn('.offers button', t('draw.join', { room: hall })); await page.settled();
    assert.deepEqual(await corners(), [corner]); assert.equal(await me.steps(), steps + 1);
    await me.undo(); assert.equal(await page.file(), before, 'one step back, and there are two rooms again');
    await page.press('KeyY', 'y', 2); assert.deepEqual(await corners(), [corner]);

    // all six sizes can be read, and the arrow of the card does not move them
    await me.press(75, 450); assert.deepEqual(await covered(page), []);
    if (me.touch) for (const name of ['open', 'closed']) { const [x, y] = await me.at(0, 0); await me.all(); const now = await me.at(0, 0); assert.ok(Math.hypot(now[0] - x, now[1] - y) < 1, `the arrow is ${name}: ${[x, y]} and ${now}`); }

    // every side has its tape, and a click on one of them brings the cursor into its field
    await me.press(75, 200); const sides = () => page.run(() => [...document.querySelectorAll('.sides button')].map(b => b.textContent));
    assert.equal((await sides()).length, 6);
    await page.clickOn('.over .tag', sizeText(130, 'm', lang)); await page.until(() => document.activeElement.value === '1.30' && String(getSelection()) === '1.30');
    for (const sign of '1.4') await page.type(sign); await page.press('Enter'); await page.settled();
    assert.ok((await sides()).includes(sizeText(140, 'm', lang)) && !(await sides()).includes(sizeText(130, 'm', lang)), 'the side that was clicked is the one that changes');

    // a rectangle on a room waits until somebody says what it is
    await me.press(300, 200); await me.pull([92, 6], [160, 88]); const words = await me.words();
    assert.equal((await me.rooms()).length, 1); assert.ok(words.includes(t('draw.overlap')) && words.includes(t('draw.cut', { room: hall })), words);
    const whole = await page.file();
    await page.clickOn('.offers button', t('draw.cut', { room: hall })); await page.settled();
    const [cut] = await corners(); assert.equal(cut.length, 8); assert.ok(cut.includes('90,0') && cut.includes('90,90') && cut.includes('150,90'), cut.join(' '));
    await me.undo(); assert.equal(await page.file(), whole);
  }), 300000);

  await part('draw-yard', 'a flat with a yard: a sliding door that leads there, and a gate with two leaves', () => withBoth('', async (page, me) => {
    const { t } = me, width = t('draw.width'), length = t('draw.length'), last = async () => (await me.plan()).doors.at(-1), at = async x => (await me.at(x, 407))[0];
    await me.begin(); await me.pull([2, 3], [380, 300]); await me.size(width, '4.60'); await me.size(length, '4.00');
    await me.pull([6, 412], [450, 640]); await me.call('courtyard'); await me.size(width, '4.60'); await me.size(length, '3.00');
    assert.deepEqual((await me.rooms()).map(r => [r.use, ...r.box]), [['living', 0, 0, 460, 400], ['courtyard', 0, 415, 460, 715]]);
    await me.tool('door'); await me.press(230, 407); await me.all(); await page.clickOn('.kinds button', t('draw.door.sliding')); await page.settled(); await me.size(width, '180');
    const { kind, from, to } = await last(); assert.deepEqual([kind, Math.abs(to[0] - from[0])], ['slide', 180]);
    assert.ok((await me.words()).includes(t('door.clear.none', { n: 70 })), 'one half of a wide sliding door stays shut');
    /** To which end of the door its arrow points, in centimetres. */
    const goesTo = async () => { const [left, right] = await Promise.all([at(from[0]), at(to[0])]), tip = await page.run(() => { const [, x] = document.querySelector('.over .door-way.full').getAttribute('d').match(/[\d.]+(?= )/g); return Number(x); }); return Math.abs(tip - left) < 2 ? from[0] : Math.abs(tip - right) < 2 ? to[0] : tip; };
    const first = await goesTo(); await page.clickOn('.sheet button', t('draw.flip')); await page.settled();
    assert.deepEqual([first, await goesTo()].sort((p, q) => p - q), [from[0], to[0]], 'the other way is to the other side');

    await me.tool('door'); await me.press(200, 722); await me.size(width, '160'); const gate = await last();
    assert.equal(await page.run(() => window.planner.home.getState().home.doors.at(-1).leaves), 2); assert.ok((await me.words()).includes(t('draw.flip')));
    const ways = [gate.opens]; for (let i = 0; i < 2; i++) { await page.clickOn('.sheet button', t('draw.flip')); await page.settled(); ways.push((await last()).opens); }
    assert.deepEqual([...ways].sort(), [ways[0], ways[1], ways[0]].sort()); assert.notEqual(ways[1], ways[0], 'every click changes something that can be seen');
  }), 200000);

  await part('draw-long', 'a tape across two rooms: 12 cm are missing, what to measure first, and one button that gives them to the kitchen', () => withBoth('&home=courtyard', async (page, me, lang) => {
    const { t } = me, tape = t('check.tape'), kitchen = async () => (await me.rooms()).find(r => r.id === 'kitchen').box, wall = t('paint.wall'), long = cm => sizeText(cm, 'm', lang), checks = async () => (await me.plan()).checks?.length ?? 0;
    await openPictured(page, lang); await me.tool('check');
    let held = ''; await me.pull([3, 200], [800, 204], async () => { held = await page.run(() => document.querySelector('.over .tag').textContent); });
    assert.equal(held, long(805), 'the tape says how long it is while it is pulled'); assert.equal(await checks(), 0, 'without a number it is not in the plan');
    await me.size(tape, '8.17');
    const words = await me.words(), first = t('check.first', { what: t('check.width', { room: lang === 'ar' ? useNames.ar.kitchen : 'the kitchen' }), why: t('check.why.drawn') });
    for (const said of [long(805), t('check.short', { n: 12 }), first]) assert.ok(words.includes(said), `"${said}" in "${words}"`);
    await me.all();
    assert.deepEqual(await page.run(() => [...document.querySelectorAll('.parts li')].map(li => [li.querySelector('label, span').firstChild.data, li.querySelector('small').textContent, li.querySelector('input')?.value ?? li.querySelector('.num').textContent])),
      [[useNames[lang].living, t('draw.typed'), long(520)], [wall, t('check.guess'), '15'], [useNames[lang].kitchen, t('draw.drawn'), long(270)]]);

    const before = await page.file(), steps = await me.steps(), give = t('check.add', { n: 12, room: lang === 'ar' ? useNames.ar.kitchen : 'the kitchen' });
    await page.clickOn('.sheet .btn', give); await page.settled();
    assert.deepEqual(await kitchen(), [535, 0, 817, 390]); assert.ok((await me.words()).includes(t('check.same'))); assert.equal(await me.steps(), steps + 1);
    await me.undo(); assert.equal(await page.file(), before);

    // the wall was only a guess. When it is measured, too, the rooms behind it move along
    await me.size(wall, '27'); assert.deepEqual(await kitchen(), [547, 0, 817, 390]); assert.equal(await me.field(wall), '27'); assert.ok((await me.words()).includes(t('check.same')));
    assert.equal(await me.said(), t('draw.along', { room: useNames[lang].kitchen, n: 12 }), 'it says what has moved'); await me.undo();

    // the list of long sizes, and two of them for whoever does not pull a tape
    await me.tool('check'); const row = await page.run(() => document.querySelector('.sheet .row-b').innerText.split('\n').filter(Boolean));
    assert.deepEqual(row, [t('draw.between', { a: useNames[lang].living, b: useNames[lang].kitchen }), t('check.short', { n: 12 }), long(817)]);
    await page.clickOn('.next', t('draw.check.length')); await page.settled(); assert.ok((await me.words()).includes(long(745)), 'from the living room down to the end of the bedroom');
    await page.press('Escape'); await page.press('Escape'); await page.clickOn('.sheet .row-b'); await page.settled(); await me.all();
    await page.clickOn('.sheet .remove'); assert.equal(await checks(), 0); await page.clickOn('.message button', t('bar.undo')); assert.equal(await checks(), 1);

    // open air between two walls has a name of its own, and nobody can type how thick it is
    const file = join(work, 'shaft.home.json'), rooms = [['living', 0, 520], ['kitchen', 640, 910]].map(([id, x0, x1]) => ({ id, use: id, corners: [[x0, 0], [x1, 0], [x1, 390], [x0, 390]], typed: [0] }));
    await writeFile(file, JSON.stringify({ ...JSON.parse(await readFile(PICTURED, 'utf8')), rooms, doors: [], windows: [], fixtures: [], designs: [] }));
    await page.drop(file); await page.until(() => window.planner.home.getState().plan.rooms.length === 2);
    await page.clickOn('.modes button', t('mode.draw')); await page.settled(); await me.tool('check'); await me.pull([3, 200], [905, 204]); await me.size(tape, '9.15'); await me.all();
    assert.deepEqual(await page.run(() => [...document.querySelectorAll('.parts li')].map(li => [li.querySelector('label, span').firstChild.data, li.querySelectorAll('input').length, li.querySelector('.num').textContent])), [[useNames[lang].living, 0, long(520)], [t('draw.space'), 0, long(120)], [useNames[lang].kitchen, 0, long(270)]]);
    const space = t('draw.space.n', lang === 'ar' ? { a: useNames.ar.living, b: useNames.ar.kitchen } : { a: 'the living room', b: 'the kitchen' });
    assert.ok((await me.words()).includes(t('check.first', { what: space, why: t('check.why.drawn') })), await me.words());
  }), 300000);

  await part('draw-slips', 'somebody who is clumsy: wrong sizes, the wrong wall, a phone that is turned, and every sentence says what to do next', () => withBoth('', async (page, me, lang) => {
    const { t } = me, width = t('draw.width'), scale = () => page.run(() => window.planner.view.studio.planScale), wide = async i => { const { box } = (await me.rooms())[i]; return box[2] - box[0]; };
    await me.begin(); const start = await page.file();
    await me.pull([100, 100], [130, 120]); assert.equal(await me.said(), t('draw.further')); assert.equal((await me.rooms()).length, 0);
    await me.pull([2, 3], [430, 300]); assert.equal(await me.said(), '', 'and it is forgotten with the next try');
    const seen = await scale(), drawn = await wide(0);
    for (const [text, words] of [['52', t('error.range', { from: sizeText(60, 'm', lang), to: sizeText(6000, 'm', lang) })], ['abc', t('error.number')]]) {
      await me.size(width, text); assert.equal(await me.field(width), text, 'the number stays to be corrected'); assert.ok((await me.words()).includes(words)); assert.equal(await wide(0), drawn);
    }
    await me.size(width, '52.0'); assert.equal(await wide(0), 5200); assert.ok(await scale() < seen / 3);
    await me.undo(); assert.equal(await wide(0), drawn); assert.ok(Math.abs(await scale() - seen) < seen * 0.05, 'the room is as large in the window as before');
    await me.size(width, '5.20'); await me.size(t('draw.length'), '3.90');

    // the wall with the typed size, and then one that nobody has typed
    await me.pull([0, 195], [-60, 200]); assert.deepEqual((await me.rooms())[0].box, [0, 0, 520, 390]); assert.equal(await me.said(), t('draw.typed.why', { n: '5.20' }));
    await me.pull([544, 12], [762, 310]); assert.equal(await me.said(), ''); const second = (await me.rooms())[1].box, two = await page.file(), steps = await me.steps();
    await me.pull([second[2], 155], [second[2] - 100, 162]); assert.equal(await wide(1), second[2] - second[0] - 100); assert.equal(await me.steps(), steps + 1); await me.undo(); assert.equal(await page.file(), two);

    if (me.touch) for (const [w, h] of [[844, 390], [390, 844]]) {
      await page.tell('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }); await page.until(n => window.innerWidth === n, 5000, w); await page.settled();
      assert.deepEqual(await page.cramped(), []); assert.equal(await page.file(), two);
      const [low, high] = [await me.at(0, 0), await me.at(second[2], 390)]; assert.ok(low[0] > 0 && low[1] > 48 && high[0] < w && high[1] < h, `${w} x ${h}: the whole home can be seen, ${[...low, ...high].map(Math.round)}`);
    }

    // on top of two rooms, and the wrong room removed
    await me.press(400, 520); await me.pull([420, 300], [610, 510]); assert.ok((await me.words()).includes(t('draw.overlap')));
    await page.clickOn('.sheet button', t('draw.removeit')); assert.equal(await page.file(), two);
    await me.press(200, 260); await me.all(); await page.clickOn('.sheet .remove', t('draw.remove')); await page.settled();
    assert.equal(await me.said(), t('draw.removed', { name: useNames[lang].living })); await page.clickOn('.message button', t('bar.undo')); await page.settled(); assert.equal(await page.file(), two);

    for (const [kind, at, words] of [['door', [260, 195], 'draw.nowall'], ['window', [527, 155], 'draw.inner']]) { await me.tool(kind); await me.press(...at); assert.equal(await me.said(), t(words)); assert.equal(await page.file(), two); }

    // in the other view everything is thrown away, and still the next room can be drawn
    await page.clickOn('.live', t('draw.live')); await page.settled(); assert.equal(await page.run(() => [window.planner.view.studio.mode, !!document.querySelector('.sheet .tip:not(.wide-only)')].join()), 'orbit,false', 'nobody is told to draw there');
    for (let i = 0; i < 2; i++) { await page.run(() => { const { plan, select } = window.planner.home.getState(); select({ kind: 'surface', id: `${plan.rooms[0].id}.floor` }); }); await page.press('Delete'); await page.settled(); }
    assert.equal(await page.run(() => [window.planner.view.studio.mode, !!document.querySelector('.begin')].join()), 'plan,true');
    while (await me.steps()) await me.undo(); assert.equal(await page.file(), start, 'all the way back to the empty mat');
  }), 300000);

  // --- one thing at a time ----------------------------------------------------------------------------------------------------

  await part('draw-signs', 'the signs lie on the walls, within one pixel: from far away, from close by, with the mouse wheel and with two fingers', async () => {
    for (const device of ['desktop', 'phone']) {
      const page = await open('&home=courtyard', DEVICES[device]), me = draws(page, 'en', device), scales = [], middle = await page.run(() => [innerWidth / 2, innerHeight / 2]);
      await openPictured(page, 'en', 'living.floor');
      const near = async when => {
        const { line, around, handles } = await page.run(() => {
          const points = document.querySelector('.over .around'), number = (e, name) => Number(e.getAttribute(name));
          return { line: number(points, 'stroke-width') / 2, around: [...points.points].map(p => [p.x, p.y]), handles: [...document.querySelectorAll('.over rect.handle')].map(e => [number(e, 'x') + number(e, 'width') / 2, number(e, 'y') + number(e, 'height') / 2]) };
        });
        // the line around the room lies inside of it, by half of its own width
        const corners = await Promise.all([[0, 0, 1, 1], [520, 0, -1, 1], [520, 390, -1, -1], [0, 390, 1, -1]].map(async ([x, y, right, down]) => { const at = await page.at(x, y); return [at[0] + right * line, at[1] + down * line]; }));
        const walls = await Promise.all([[260, 0], [520, 195], [260, 390], [0, 195]].map(at => page.at(...at)));
        for (const [drawn, real] of [[around, corners], [handles, walls]]) {
          assert.equal(drawn.length, 4);
          for (const [i, at] of real.entries()) assert.ok(Math.hypot(drawn[i][0] - at[0], drawn[i][1] - at[1]) < 1, `${device}, ${when}: ${drawn[i]} and ${at}`);
        }
        scales.push(await page.run(() => window.planner.view.studio.planScale));
      };
      const zoom = async closer => {
        const [x, y] = [middle[0], middle[1] - 150], from = closer ? 30 : 110, to = closer ? 110 : 30, fingers = far => [[x - far, y, 1], [x + far, y, 2]];
        if (!me.touch) await page.tell('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: closer ? -400 : 400 });
        else { await page.touch('touchStart', fingers(from)); for (let i = 1; i <= 10; i++) { await page.touch('touchMove', fingers(from + ((to - from) * i) / 10)); await pause(20); } await page.touch('touchEnd', []); }
        await page.settled();
      };
      await near('the whole home'); await zoom(true); await near('close by'); await zoom(false); await zoom(false); await near('far away');
      assert.ok(scales[1] > scales[0] * 1.2 && scales[2] < scales[1] / 1.2, `three distances: ${scales.map(Math.round)} pixels per metre`);
      await page.done();
    }
  });

  await part('draw-walls', 'a pulled wall changes both rooms and shows both sizes, is one step, and furniture stays inside', async () => {
    for (const [device, lang] of [['desktop', 'en'], ['phone', 'ar']]) {
      const page = await open('&home=family', { lang, ...DEVICES[device] }), me = draws(page, lang, device), child = async id => (await me.rooms()).find(r => r.id === id).box;
      await page.clickOn('.modes button', me.t('mode.draw')); await page.settled();
      const widths = async () => (await Promise.all(['child-1', 'child-2'].map(child))).map(b => b[2] - b[0]), before = await widths(), [x0, y0, x1, y1] = await child('child-1'), steps = await me.steps();
      await me.press((x0 + x1) / 2, (y0 + y1) / 2 + 70); assert.equal(await page.run(() => window.planner.home.getState().selection.id), 'child-1.floor');
      let shown = []; await me.pull([x1, (y0 + y1) / 2], [x1 + 40, (y0 + y1) / 2 + 12], async () => { shown = await page.run(() => [...document.querySelectorAll('.over .tag')].map(e => e.textContent)); });
      const after = await widths();
      assert.ok(after[0] > before[0] + 30 && after[1] < before[1] - 30 && after[0] + after[1] === before[0] + before[1], `${before} became ${after}`);
      for (const cm of after) assert.ok(shown.includes(sizeText(cm, 'm', lang)), `${cm} in ${shown}`);
      assert.equal(await me.steps(), steps + 1); assert.equal(await page.state('misfits.length'), 0, 'no piece is left behind'); assert.equal(await page.state('open.sample'), undefined, 'the sample has become a home of one\'s own');
      await me.undo(); assert.deepEqual(await widths(), before);

      // Esc in the middle of it, and nothing has happened
      if (!me.touch) {
        const file = await page.file(), from = await me.at(x1, (y0 + y1) / 2);
        await page.hover(...from); await page.mouse('mousePressed', ...from); for (let i = 1; i <= 8; i++) await page.mouse('mouseMoved', from[0] + 8 * i, from[1]);
        assert.notEqual(await page.file(), file); await page.press('Escape'); assert.equal(await page.file(), file); await page.mouse('mouseReleased', from[0] + 64, from[1]); assert.equal(await page.file(), file);
      }
      await page.done();
    }
  });

  await part('draw-still', 'with one finger only the selected room moves, and two fingers move the plan', async () => {
    const page = await open('&home=courtyard', DEVICES.phone), me = draws(page, 'en', 'phone'), box = async id => (await me.rooms()).find(r => r.id === id).box;
    await openPictured(page, 'en', 'living.floor'); const file = await page.file();
    await me.pull([600, 300], [760, 120]); assert.equal(await page.file(), file, 'the kitchen was not selected'); assert.ok((await me.words()).includes(me.t('draw.overlap')), 'so this was a new rectangle, and it waits for an answer');
    await page.press('Escape'); await page.settled(); await me.pull([150, 100], [330, 320]); assert.equal(await page.file(), file, 'nothing was selected');
    await page.press('Escape'); await page.settled();

    const [x, y] = await me.at(200, 200), before = await me.at(0, 0), fingers = down => [[x - 40, y + down, 1], [x + 40, y + down, 2]];
    const slide = async (from, to) => { await page.touch('touchStart', fingers(from)); for (let i = 1; i <= 8; i++) { await page.touch('touchMove', fingers(from + ((to - from) * i) / 8)); await pause(20); } await page.touch('touchEnd', []); await page.settled(); };
    await slide(0, 48); assert.ok((await me.at(0, 0))[1] > before[1] + 25, 'two fingers move the plan'); assert.equal(await page.file(), file); await slide(48, 0);

    await me.press(190, 660); await me.pull([120, 560], [120, 655]);
    assert.deepEqual([await box('bed'), await box('living')], [[0, 500, 380, 840], [0, 0, 520, 390]]); assert.equal(await me.steps(), 1); await me.undo(); assert.equal(await page.file(), file);
    await page.done();
  });

  await part('draw-door', 'a door: every way it can open, how far from the corner, and a clear width that is wider than its opening', () => withBoth('&home=courtyard', async (page, me, lang) => {
    const { t } = me, clear = t('way.clear'), door = async () => (await me.plan()).doors.at(-1), span = async () => { const { from, to } = await door(); return [Math.min(from[0], to[0]), Math.max(from[0], to[0])]; };
    await openPictured(page, lang); const without = await page.file();
    await me.tool('door'); await me.press(200, 397); assert.deepEqual(await span(), [155, 245]); const before = await page.file(), steps = await me.steps();
    assert.ok((await me.words()).includes(t('door.clear.none', { n: 78 })), 'nobody has measured it');
    await me.size(clear, '97'); assert.equal(await me.field(clear), '97', 'the number stays'); assert.equal(await page.file(), before, 'and the plan does not follow it by itself');
    assert.ok((await me.words()).includes(t('door.clear.wide', { n: 90 })));
    await page.clickOn('.sheet button', t('door.clear.widen', { n: 109 })); await page.settled();
    let [from, to] = await span(); assert.deepEqual([to - from, (await door()).clearWidth, await me.steps()], [109, 97, steps + 1]); assert.ok(!(await me.words()).includes(t('door.clear.wide', { n: 90 })));
    await me.undo(); assert.equal(await page.file(), before);
    await me.size(clear, '97'); await me.size(t('draw.width'), '112'); [from, to] = await span(); assert.deepEqual([to - from, (await door()).clearWidth, await me.steps()], [112, 97, steps + 1], 'made wider by hand, it is taken in the same step');
    await me.undo();

    const way = async () => { const { hinge, opens } = await door(); return `${hinge} ${opens}`; }, ways = [await way()];
    for (let i = 0; i < 4; i++) { await page.clickOn('.sheet button', t('draw.flip')); await page.settled(); ways.push(await way()); }
    assert.equal(new Set(ways).size, 4); assert.equal(ways[4], ways[0]); for (let i = 0; i < 4; i++) await me.undo();

    // along its wall, in steps of 5 cm from the corner, and off to another wall
    await me.pull([200, 397], [97, 390]); [from, to] = await span(); assert.ok(from % 5 === 0 && Math.abs(from - 52) <= 5 && to === from + 90, `${from} to ${to}`); assert.equal(Number(await me.field(t('draw.corner'))), from); assert.equal(await me.steps(), steps + 1);
    await me.pull([from + 45, 397], [-7, 200]); const { from: a, to: b } = await door(); assert.ok(a[0] === 0 && b[0] === 0 && Math.abs((a[1] + b[1]) / 2 - 200) <= 6, `${a} to ${b}`);
    await page.press('ArrowDown'); assert.equal((await door()).from[1] - a[1], 10); await page.press('ArrowUp', 'ArrowUp', SHIFT); assert.equal((await door()).from[1] - a[1], 9);
    await page.press('Delete'); assert.equal(await page.file(), without); await page.clickOn('.message button', t('bar.undo')); assert.equal((await door()).from[1] - a[1], 9);
  }), 300000);

  await part('draw-typed', 'a typed size moves the rooms behind it and says so, and one that does not fit changes nothing', () => withBoth('&home=courtyard', async (page, me, lang) => {
    const { t } = me, width = t('draw.width'), boxes = async () => Object.fromEntries((await me.rooms()).map(r => [r.id, r.box]));
    await openPictured(page, lang, 'living.floor'); const file = await page.file(), before = await boxes(), steps = await me.steps();
    await me.size(width, '5.40'); const after = await boxes();
    assert.deepEqual([after.living, after.kitchen], [[0, 0, 540, 390], [555, 0, 825, 390]]);
    for (const [id, [x0, y0, x1, y1]] of Object.entries(after)) if (id !== 'living') assert.deepEqual([x1 - x0, y1 - y0], [before[id][2] - before[id][0], before[id][3] - before[id][1]], `${id} keeps its sizes`);
    assert.equal(await me.said(), t('draw.along', { room: useNames[lang].kitchen, n: 20 })); assert.equal(await me.steps(), steps + 1); assert.deepEqual((await me.rooms())[0].typed, [0]);
    await page.clickOn('.message button', t('bar.undo')); assert.equal(await page.file(), file);
    // at a computer nobody has to look for the field: the digits go into the width of the room that was just drawn or clicked
    if (!me.touch) {
      await me.press(260, 330);
      for (const digit of '610') { const key = { key: digit, code: `Digit${digit}` }; await page.tell('Input.dispatchKeyEvent', { type: 'keyDown', ...key, text: digit }); await page.tell('Input.dispatchKeyEvent', { type: 'keyUp', ...key }); await pictures(page, 2); }
      await page.press('Enter'); await page.settled(); assert.deepEqual([await me.field(width), (await boxes()).living], ['6.10', [0, 0, 610, 390]]); await me.undo(); assert.equal(await page.file(), file);
    }

    // a wall that a typed size holds, and the button that frees it
    await me.press(260, 330); await me.pull([520, 195], [560, 195]); assert.equal(await page.file(), file); assert.equal(await me.said(), t('draw.typed.why', { n: '5.20' })); assert.ok(await page.run(() => !!document.querySelector('.over .held-wall')), 'the wall that stays is shown');
    await page.clickOn('.message button', t('draw.typed.free')); await page.settled(); await me.pull([520, 195], [560, 195]); assert.deepEqual((await boxes()).living, [0, 0, 560, 390]);

    // a corridor that goes around the bathroom on three sides cannot move along
    await page.run(() => { const h = window.planner.home.getState(); h.setPlan({ ...h.plan, doors: [], windows: [], rooms: [{ id: 'corridor', use: 'hall', corners: [[0, 0], [150, 0], [150, 300], [400, 300], [400, 0], [550, 0], [550, 450], [0, 450]] }, { id: 'bath', use: 'bathroom', corners: [[165, 0], [385, 0], [385, 285], [165, 285]] }] }); h.select({ kind: 'surface', id: 'bath.floor' }); });
    await page.settled(); const tight = await page.file(); await me.size(width, '2.40');
    const words = await me.words(), hall = useNames[lang].hall; assert.equal(await me.field(width), '2.40'); assert.equal(await page.file(), tight);
    assert.ok(words.includes(t('draw.nofit', { n: 20, room: hall })) && words.includes(t('draw.nofit.help', { n: sizeText(220, 'm', lang), room: hall })), words);
    assert.ok(await page.run(() => !!document.querySelector('.over .too-much')), 'what is too much is red'); assert.deepEqual(await page.cramped(), []);
    await me.size(width, '2.20'); assert.deepEqual((await boxes()).bath, [165, 0, 385, 285]); assert.ok(!(await me.words()).includes(t('draw.nofit', { n: 20, room: hall })));
  }), 300000);

  await part('draw-flat', 'a browser without 3D: the same home can be drawn, typed and changed, and the signs lie on the drawing', () => withBoth('', async (page, me, lang) => {
    const { t } = me, width = t('draw.width');
    await me.begin(); await me.pull([2, 3], [430, 300]); await me.size(width, '5.20'); await me.size(t('draw.length'), '3.90');
    // the drawing stands still, so a room that is longer than the free place is drawn shorter, and typed
    await me.pull([544, 12], [640, 310]); await me.size(width, '2.30'); await me.call('kitchen'); assert.deepEqual((await me.rooms()).map(r => [r.use, ...r.box]), [['living', 0, 0, 520, 390], ['kitchen', 535, 0, 765, 310]]);
    /** The handles stand in the middle of the walls, as the drawing below them has these. */
    const near = async () => {
      const [x0, y0, x1, y1] = (await me.rooms())[1].box, middles = [[(x0 + x1) / 2, y0], [x1, (y0 + y1) / 2], [(x0 + x1) / 2, y1], [x0, (y0 + y1) / 2]];
      const handles = await page.run(() => [...document.querySelectorAll('.over rect.handle')].map(e => { const { left, top, width, height } = e.getBoundingClientRect(); return [left + width / 2, top + height / 2]; }));
      assert.equal(handles.length, 4);
      for (const [i, middle] of middles.entries()) { const [x, y] = await me.at(...middle); assert.ok(Math.hypot(x - handles[i][0], y - handles[i][1]) < 1, `${handles[i]} and ${[x, y]}`); }
    };
    await near(); const steps = await me.steps(); await me.pull([650, 310], [650, 262]); assert.deepEqual((await me.rooms())[1].box, [535, 0, 765, 260]); assert.equal(await me.steps(), steps + 1); await me.undo(); await near();
    await me.tool('door'); await me.press(527, 200); await me.size(width, '87'); assert.deepEqual((await me.plan()).doors.map(d => [d.kind, d.from[0], Math.abs(d.to[1] - d.from[1])]), [['swing', 520, 87]]);
    await me.tool('check'); await me.pull([3, 200], [760, 204]); await me.size(t('check.tape'), '7.77'); assert.ok((await me.words()).includes(t('check.short', { n: 12 }))); assert.deepEqual(await page.cramped(), []);
    assert.equal(await page.run(() => document.querySelector('.live')), null, 'there is no second view of a home that cannot be shown in 3D');
  }, { webgl: false }), 300000);

  await part('draw-keys', 'with the keyboard alone: two rooms, a door, a window and a long size, and the focus is never lost', async () => {
    for (const [lang, webgl] of [['en', true], ['ar', true], ['en', false]]) {
      const page = await open('', { ...DEVICES.desktop, lang, webgl }), me = draws(page, lang, 'desktop'), { t } = me;
      /** The names of what has the focus: for a field also the words before it. Nothing has none. */
      const names = () => page.run(() => { const e = document.activeElement; return e === document.body ? [] : [e.getAttribute('aria-label'), e.labels?.[0]?.firstChild.data, e.innerText].filter(Boolean).map(name => name.trim()); });
      const tabTo = async words => {
        for (let i = 0; i < 60; i++) {
          // a field selects its text one frame after it got the focus, and nobody types that fast
          if ((await names()).includes(words)) { await pictures(page, 2); return; }
          await page.press('Tab');
        }
        throw new Error(`Tab does not come to "${words}"`);
      };
      const press = async (words, key = 'Enter') => { await tabTo(words); await page.press(key); await page.settled(); assert.notDeepEqual(await names(), [], `after "${words}" something has the focus`); };
      const type = async text => { for (const sign of text) await page.type(sign); await page.press('Enter'); await page.settled(); };
      await press(t('first.draw')); await page.until(() => !!document.activeElement.closest('.begin')); await press(t('draw.empty.add')); assert.ok((await names()).includes(t('draw.width')), 'the cursor stands in the width');
      await type('5.20'); await tabTo(t('draw.length')); await type('3.90');
      // Esc leaves the field, and once more the room
      await page.press('Escape'); await page.press('Escape'); await press(t('draw.empty.add')); await page.press('Escape');
      assert.deepEqual((await me.rooms()).map(r => r.box), [[0, 0, 520, 390], [535, 0, 935, 300]]);
      await press(t('draw.door')); const room = lang === 'ar' ? useNames.ar.other : 'Room'; await press(t('draw.to.door', { room })); const [door] = (await me.plan()).doors, steps = await me.steps();
      await page.press('Escape'); await page.press('ArrowDown'); await page.press('ArrowDown', 'ArrowDown', SHIFT); assert.equal((await me.plan()).doors[0].from[1], door.from[1] + 11, 'arrows move it along its wall'); assert.equal(await me.steps(), steps + 1, 'both arrows are one step');
      await press(t('draw.window')); await press(t('draw.to.window', { room })); await page.press('Escape'); await page.press('Delete'); await page.settled(); assert.deepEqual([(await me.plan()).windows.length, await names()], [0, [t('bar.undo')]]); await page.press('Enter'); await page.settled(); assert.equal((await me.plan()).windows.length, 1); assert.notDeepEqual(await names(), []);
      await press(t('draw.check')); await press(t('draw.check.width')); await type('9.47'); assert.ok((await me.words()).includes(t('check.short', { n: 12 })));
      await press(t('check.add', { n: 12, room: lang === 'ar' ? useNames.ar.other : 'the room' })); assert.ok((await me.words()).includes(t('check.same')));
      await page.done();
    }
  }, 240000);

  await part('draw-edge', 'at the edge of the window the plan slides on under the hand, and afterwards the whole home is seen again', () => withBoth('', async (page, me) => {
    const { t } = me;
    /** The part of the window that is free for the home, and how far its outer walls are beyond it. */
    const beyond = async () => {
      const [free, [x0, y0, x1, y1]] = await page.run(() => { const [top, right, bottom, left] = getComputedStyle(document.documentElement).getPropertyValue('--free').split(' ').map(parseFloat); return [[left, top, innerWidth - right, innerHeight - bottom], window.planner.home.getState().home.bounds.map(v => v * 100)]; });
      const [low, high] = [await me.at(x0, y0), await me.at(x1, y1)];
      return Math.round(Math.max(free[0] - low[0], free[1] - low[1], high[0] - free[2], high[1] - free[3]));
    };
    await me.begin(); await me.pull([2, 3], [300, 250]); assert.ok(await beyond() <= 0);
    const [before] = await me.at(0, 0); let during = 0; await me.pull([322, 6], [1100, 250], async () => { [during] = await me.at(0, 0); });
    assert.ok(during < before - 40, 'the plan has slid on'); await page.until(() => !document.documentElement.classList.contains('pulling')); await page.settled();
    assert.deepEqual((await me.rooms()).map(r => r.box), [[0, 0, 300, 250], [315, 0, 1105, 250]]); assert.ok(await beyond() <= 0, `${await beyond()} pixels are missing`);
    await me.size(t('draw.width'), '9.50'); assert.ok(await beyond() <= 0, 'also after a size was typed');
    // the last wall of a home is not at the edge yet: whoever draws along it can keep the finger still
    const letGo = await me.hold([320, 265], [1265, 415]), rests = await me.at(0, 0); await pictures(page, 20);
    assert.deepEqual(await me.at(0, 0), rests); await letGo(); assert.deepEqual((await me.rooms())[2].box, [315, 265, 1265, 415]);

    // with everything open on a phone the home stays where it is
    if (me.touch) for (const name of ['open', 'closed']) { const was = await me.at(0, 0); await me.all(); assert.deepEqual((await me.at(0, 0)).map(Math.round), was.map(Math.round), name); }
    // somebody who has come closer stays there
    if (!me.touch) {
      const [x, y] = await me.at(400, 120); await page.tell('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: -500 }); await page.settled(); const close = await me.at(0, 0);
      await me.size(t('draw.length'), '2.60'); assert.deepEqual((await me.at(0, 0)).map(Math.round), close.map(Math.round));
    }
  }), 240000);

  await part('draw-small', 'the small window steps aside for what is pulled under it and comes back once, and a tap makes it the large one', () => withBoth('', async (page, me) => {
    const { t } = me, mode = () => page.run(() => window.planner.view.studio.mode), title = () => page.run(() => document.querySelector('.live').getAttribute('aria-label'));
    await me.begin(); await me.pull([2, 3], [300, 250]); assert.equal(await title(), t('draw.live'));
    await page.run(() => { window.seen = []; const look = () => { const { visibility } = getComputedStyle(document.querySelector('.live')); if (window.seen.at(-1) !== visibility) window.seen.push(visibility); requestAnimationFrame(look); }; look(); });
    // on a computer it stands in the lower corner, on a phone in the upper one
    if (me.touch) await me.pull([10, -12], [290, -420]); else await me.pull([10, 262], [900, 700]);
    await page.until(() => !document.documentElement.classList.contains('pulling')); await page.settled();
    assert.deepEqual(await page.run(() => window.seen), ['visible', 'hidden', 'visible']); assert.equal((await me.rooms()).length, 2);

    await page.clickOn('.live', undefined); await page.settled(); assert.deepEqual([await mode(), await title()], ['orbit', t('draw.plan')]);
    const wide = (await me.rooms())[1].box; await me.size(t('draw.width'), '4.10'); const [x0, , x1] = (await me.rooms())[1].box; assert.equal(x1 - x0, 410); assert.notDeepEqual((await me.rooms())[1].box, wide);
    const out = await page.run(() => {
      const { view, home } = window.planner, [top, right, bottom, left] = getComputedStyle(document.documentElement).getPropertyValue('--free').split(' ').map(parseFloat), { rooms, structure } = home.getState().home;
      return rooms.flatMap(r => r.polygon.flatMap(([x, y]) => [0, structure.height].map(up => view.studio.toScreen(x, y, up)))).filter(([x, y]) => x < left - 1 || y < top - 1 || x > innerWidth - right + 1 || y > innerHeight - bottom + 1).length;
    });
    assert.equal(out, 0, 'the whole home is seen from the side, too');
    await page.clickOn('.live', undefined); await page.settled(); assert.deepEqual([await mode(), await title()], ['plan', t('draw.live')]);
  }), 240000);

  await part('draw-again', 'a home that was drawn: its walls and doors are right, every step goes back and forward, and it is there after a reload and in another browser', async () => {
    const page = await open('', DEVICES.desktop), me = draws(page, 'en', 'desktop'), { t } = me, width = t('draw.width'), views = [];
    const seen = async () => { views.push(await page.file()); };
    /** Furniture and designs get new numbers whenever a home is opened. */
    const content = file => JSON.parse(file, (key, value) => (key === 'id' && /^[df]\d+$/.test(value) ? undefined : value));
    await me.begin(); await seen(); await me.pull([2, 3], [447, 300]); await seen();
    // drawn a little carelessly next to the first one: it goes to the wall, and to the same upper edge
    await me.pull([467, 6], [803, 296]); assert.deepEqual((await me.rooms())[1].box, [465, 0, 805, 300]); await seen();
    await me.call('bedroom'); await seen(); await me.size(width, '3.60'); await seen();
    await me.tool('door'); await me.press(457, 200); await seen(); await me.tool('window'); await me.press(640, -8); await seen();
    assert.deepEqual(await page.run(() => { const h = window.planner.home.getState().home, d = h.doors.at(-1), w = h.windows.at(-1); return [d.rooms.map(id => h.roomsById.get(id).use).sort(), w.rooms.filter(Boolean).length]; }), [['bedroom', 'living'], 1]);
    // the list of furniture belongs to another place. A bed makes sure that a drawn home can be furnished
    const bed = openSample('courtyard').designs[0].furniture.find(f => f.catalogId.startsWith('bed'));
    await page.run(({ id, ...piece }) => { window.planner.home.getState().addFurniture({ ...piece, position: [6.4, 0, 1.4] }); }, bed); await seen();
    await me.tool('room'); await me.press(200, 150); await me.pull([225, 300], [225, 340]); assert.equal(await page.state('misfits.length'), 0); await seen();

    const { count, wrong } = await page.run(useDoors); assert.deepEqual(wrong, []); const walls = await wholeWalls(page);
    await page.run(() => { window.planner.home.getState().setDoors(false); window.planner.view.studio.setMode('plan'); });
    assert.equal(await me.steps(), views.length - 1);
    for (let i = views.length - 2; i >= 0; i--) { await page.press('KeyZ', 'z', CTRL); assert.equal(await page.file(), views[i], `back to ${i}`); }
    for (let i = 1; i < views.length; i++) { await page.press('KeyY', 'y', CTRL); assert.equal(await page.file(), views[i], `forward to ${i}`); }

    await page.kept(); await page.reload(); await page.until(ready); await page.settled(); const last = await page.file(); assert.deepEqual(content(last), content(views.at(-1)), 'it is there after a reload');
    const folder = await mkdtemp(join(work, 'drawn-')), other = await open('&home=courtyard', DEVICES.phone);
    await page.downloads(folder); await page.press('KeyS', 's', CTRL); await page.clickOn('[role=dialog] button', t('save.file'));
    let file; for (let i = 0; i < 100 && !file; i++) { await pause(50); file = (await readdir(folder)).find(name => name.endsWith('.home.json')); }
    await other.drop(join(folder, file)); await other.until(() => !window.planner.home.getState().open.sample); assert.deepEqual(content(await other.file()), content(last), 'and it opens in another browser');
    await other.done(); await page.done();
    return `${count} ways through doors, ${walls}`;
  }, 240000);

  // --- the pictures 03 to 09 ---------------------------------------------------------------------------------------------------

  /** The same home as somebody sees it who is drawing it: nothing stands in it yet, and there are tiles where it gets wet. */
  const openDrawn = async (page, lang, id, { typed = [0, 1], without = [] } = {}) => {
    // the light belongs to a home, so this one gets the light that the page has just now
    const light = await page.run(() => document.documentElement.dataset.light), home = JSON.parse(await readFile(PICTURED, 'utf8')), file = join(work, 'drawn.home.json'), rest = all => all.filter(({ id: one }) => !without.includes(one));
    const rooms = rest(home.rooms).map(r => (r.id === 'living' ? { ...r, typed } : r)), paint = Object.fromEntries(rest([{ id: 'kitchen' }, { id: 'bath' }]).map(({ id: room }) => [`${room}.floor`, 'ceramic-white'])), designs = home.designs.map(d => ({ ...d, light, furniture: [], paint }));
    await writeFile(file, JSON.stringify({ ...home, rooms, doors: rest(home.doors), windows: rest(home.windows), fixtures: [], designs }));
    await openPictured(page, lang, id, file);
  };
  /**
   * Words on the plan that are hard to read. They lie on floors, tapes and labels whose colours only the picture knows, so it is taken once
   * with the words and once without them. A word has to stand out from nine tenths of what is behind its letters and right beside them.
   */
  const pale = async page => {
    const sources = [];
    for (const [file, fill] of [['words.png', ''], ['behind-the-words.png', 'transparent']]) {
      await page.run(fill => { for (const word of document.querySelectorAll('.over text')) word.style.fill = fill; }, fill);
      await page.picture(join(work, file)); sources.push((await readFile(join(work, file))).toString('base64'));
    }
    return page.run(async sources => {
      const [words, behind] = await Promise.all(sources.map(async source => {
        const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode();
        const pen = new OffscreenCanvas(image.width, image.height).getContext('2d'); pen.drawImage(image, 0, 0); return pen;
      })), scale = words.canvas.width / innerWidth;
      const brightness = colour => colour.slice(0, 3).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
      return [...document.querySelectorAll('.over text')].flatMap(word => {
        word.style.fill = '';
        const box = word.getBoundingClientRect(), { fill, fontSize, fontWeight } = getComputedStyle(word), size = parseFloat(fontSize), least = size >= 24 || (size >= 18.66 && fontWeight >= 600) ? 3 : 4.5;
        if (!document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2)?.closest('.scene, .flat')) return [];
        const [{ data: here, width: w }, { data: there }] = [words, behind].map(pen => pen.getImageData(box.left * scale, box.top * scale, Math.max(1, box.width * scale), Math.max(1, box.height * scale))), own = brightness(fill.match(/[\d.]+/g).map(Number));
        // the letters are where the two pictures differ
        const pixels = Array.from({ length: here.length / 4 }, (_, i) => i), isLetter = i => [0, 1, 2].reduce((sum, k) => sum + Math.abs(here[4 * i + k] - there[4 * i + k]), 0) > 60;
        const contrasts = pixels.filter(i => [i, i - 1, i + 1, i - w, i + w].some(k => pixels[k] === k && isLetter(k))).map(i => brightness([...there.slice(4 * i, 4 * i + 3)])).map(b => (Math.max(b, own) + 0.05) / (Math.min(b, own) + 0.05)).sort((a, b) => a - b), contrast = contrasts[Math.floor(contrasts.length / 10)] ?? 1;
        return contrast < least ? [`"${word.textContent}" on the plan: ${contrast.toFixed(2)} instead of ${least}`] : [];
      });
    }, sources);
  };
  /** Words that are hard to read: on the plan, and everywhere else. */
  const faint = async page => {
    await page.run(() => { document.querySelector('.over')?.setAttribute('inert', ''); });
    const elsewhere = await page.faint();
    await page.run(() => { document.querySelector('.over')?.removeAttribute('inert'); });
    return [...elsewhere, ...(await pale(page))];
  };
  /** What is done for each picture. An answer lets go of what is still in the hand. */
  const SCREENS = [
    ['03-draw-empty', (page, me) => me.begin()],
    ['04-draw-pull-room', async (page, me, lang) => { await openDrawn(page, lang, null, { without: ['bath', 'd4', 'w4'] }); return me.hold([625, 405], [805, 645]); }],
    ['05-draw-room-selected', (page, me, lang) => openDrawn(page, lang, 'living.floor')],
    ['06-draw-typed-size-stays', async (page, me, lang) => { await openDrawn(page, lang, 'living.floor'); await me.pull([520, 195], [560, 200]); assert.equal(await me.said(), me.t('draw.typed.why', { n: '5.20' })); }],
    ['07-draw-long-size', async (page, me, lang) => { await openDrawn(page, lang, null, { typed: [0] }); await me.tool('check'); await me.pull([3, 264], [800, 264]); await me.size(me.t('check.tape'), '8.17'); }],
    ['08-draw-door', async (page, me, lang) => { await openDrawn(page, lang); await me.press(387, 490); await me.all(); assert.deepEqual([await me.field(me.t('draw.width')), await me.field(me.t('draw.corner'))], ['87', '43']); await me.all(); }],
    ['09-draw-removed-undo', async (page, me, lang) => { await openDrawn(page, lang); await me.press(715, 560); await me.all(); await page.clickOn('.sheet button', me.t('draw.remove')); await page.settled(); assert.equal(await me.said(), me.t('draw.removed', { name: useNames[lang].bathroom })); }],
  ];

  await part('draw-looks', 'the screens of the pictures 03 to 09, in both languages, on a computer and on a phone', async () => {
    const wrong = [];
    for (const [name, prepare] of SCREENS) await screens(name, {}, async (page, lang, device) => {
      await prepare(page, draws(page, lang, device), lang); await page.settled();
      // a wall that is pulled in the middle of the window does not drive the small window away
      if (await page.run(() => !document.querySelector('.live:not(.aside)')) !== (name === '03-draw-empty')) wrong.push(`${name} ${device} ${lang}: the small window`);
      wrong.push(...[...(await page.cramped()), ...(await faint(page)), ...(await page.unspoken()), ...(await grown(page))].map(what => `${name} ${device} ${lang}: ${what}`));
    });
    assert.deepEqual(wrong, []);
    return `${SCREENS.length * 4} screens`;
  }, 400000);

  await part('draw-low', 'a low phone, as the bars of its browser leave it: every tap on the sheet counts the first time, and the tape under a field comes and goes', async () => {
    for (const lang of ['en', 'ar']) {
      const page = await open('', { width: 390, height: 664, phone: true, lang }), me = draws(page, lang, 'phone'), { t } = me;
      const tap = async (css, words) => { await page.clickOn(css, words); await page.settled(); }, hasTape = () => page.run(() => !!document.querySelector('.sheet .pull')?.getClientRects().length), isOpen = () => page.run(() => document.querySelector('.sheet .pick').ariaExpanded);
      await openDrawn(page, lang, 'living.floor'); assert.equal(await hasTape(), false, 'the plan has the place for itself');
      await tap('.size .val button:last-of-type'); assert.deepEqual([await me.field(t('draw.width')), await hasTape()], ['5.30', true], 'plus');
      await tap('.sheet .pick'); assert.equal(await isOpen(), 'true');
      await tap('.sheet .pick'); assert.deepEqual([await isOpen(), await hasTape()], ['false', false]);
      assert.equal(await page.run(() => getComputedStyle(document.querySelector('.sheet .pick')).backgroundColor), 'rgba(0, 0, 0, 0)', 'a finger leaves no colour behind');
      await tap('.size .val button:last-of-type'); assert.deepEqual([await me.field(t('draw.width')), await hasTape()], ['5.40', true]);
      await tap('.tools button', t('draw.window')); assert.deepEqual([await page.run(() => document.querySelector('.tools [aria-pressed="true"]').textContent), await page.state('selection')], [t('draw.window'), null]);
      // the keyboard of the phone goes with "Done", and the tape stays, because now it can be pulled
      await page.run(() => { window.planner.home.getState().select({ kind: 'surface', id: 'living.floor' }); }); await page.settled(); assert.equal(await hasTape(), false);
      await me.size(t('draw.width'), '5.10'); assert.deepEqual([await me.field(t('draw.width')), await hasTape()], ['5.10', true]);
      // the home has outgrown the little room between the small window and the sheet, and is shown whole again
      await me.size(t('draw.width'), '8.20'); await page.until(() => !document.documentElement.classList.contains('pulling')); await page.settled();
      const [left, right] = await page.run(() => { const [x0, , x1] = window.planner.home.getState().home.bounds; return [x0, x1].map(x => window.planner.view.studio.screenOf([x * 100, 0])[0]); });
      assert.ok(left > 0 && right < 390, `the home stands from ${left} to ${right} in a window of 390`);
      await me.press(200, 440); assert.deepEqual([(await page.state('selection')).id, await hasTape()], ['bed.floor', false]);
      await page.done();
    }
  }, 200000);

  await part('draw-place', 'a low phone: the home stands above the sheet as far as it fits, and where the small window has no room beside it, a button shows the home in 3D', async () => {
    for (const lang of ['en', 'ar']) for (const [width, height] of [[390, 664], [375, 553]]) {
      const page = await open('', { width, height, phone: true, lang }), me = draws(page, lang, 'phone'), { t } = me, seen = [], wrong = [];
      const plus = async () => { await page.clickOn('.size .val button:last-of-type'); await page.settled(); };
      /** The bar, the sheet and the ends of the window hide no more of the home than they have to. Above it there may be room for its tapes. */
      const look = async name => {
        const [hidden, lacks, canShowAll, hasSmall, hasButton] = await page.run(() => {
          const { view, home } = window.planner, [x0, y0, x1, y1] = home.getState().home.bounds.map(m => m * 100), [left, top] = view.studio.screenOf([x0, y0]), [right, bottom] = view.studio.screenOf([x1, y1]);
          const [bar, sheet] = ['.bar', '.sheet'].map(css => document.querySelector(css).getBoundingClientRect()), small = document.querySelector('.live');
          return [Math.max(0, bar.bottom - top, bottom - sheet.top, -left, right - innerWidth), Math.max(0, bottom - top - (sheet.top - bar.bottom)), !!document.querySelector('.all'), getComputedStyle(small).visibility === 'visible', !!small.querySelector('.cube')];
        });
        if (hidden > lacks + 23 || canShowAll || hasSmall === hasButton) wrong.push(`${name}: ${Math.round(hidden)} px are hidden, and only ${Math.round(lacks)} have to be; ${hasSmall}, ${hasButton}`);
        if (hasButton) seen.push(name);
      };
      await openDrawn(page, lang); await look('nothing');
      await openDrawn(page, lang, 'bed.floor'); await look('room'); await plus(); await look('room and tape');
      await openDrawn(page, lang, 'd5.leaf'); await look('door'); await plus(); await look('door and tape');
      await openDrawn(page, lang, null, { typed: [0] }); await me.tool('check');
      await me.pull([3, 60], [800, 60]); await look('long size'); await me.size(t('check.tape'), '8.17'); await look('wrong long size');
      assert.deepEqual([seen.join(', '), wrong], [`${height > 600 ? '' : 'nothing, room, '}room and tape, door, door and tape, long size, wrong long size`, []], `${lang}, ${width} x ${height}`);
      // the button makes the home in 3D big, and the plan stands in the small window until somebody wants it back
      await page.clickOn('.live .cube'); await page.settled(); assert.deepEqual(await page.run(() => [window.planner.view.studio.mode, getComputedStyle(document.querySelector('.live')).visibility]), ['orbit', 'visible']);
      await page.clickOn('.live .grow'); await page.settled(); assert.deepEqual(await page.run(() => [window.planner.view.studio.mode, !!document.querySelector('.live .cube')]), ['plan', true]);
      await page.done();
    }
  }, 200000);

  for (const lang of ['en', 'ar']) await part('draw-narrow', `${lang}: the same screens on tablets, small phones and a phone held sideways, in small windows, and in the evening`, async () => {
    const wrong = [], mouse = [[1280, 720], [860, 700], [823, 514], [720, 450]], finger = [[1180, 820], [1024, 768], [768, 1024], [375, 667], [360, 640], [844, 390]], evening = [[1440, 900], [390, 844]];
    for (const [width, height] of [...mouse, ...finger, ...evening]) {
      const phone = finger.some(([w]) => w === width) || width === 390, dark = evening.some(([w]) => w === width), page = await open('', { width, height, lang, phone, dark }), me = draws(page, lang, phone ? 'phone' : 'desktop');
      for (const [name, prepare] of SCREENS) {
        const letGo = await prepare(page, me, lang); await page.settled();
        wrong.push(...[...(await page.cramped()), ...(await covered(page)), ...(await grown(page)), ...(dark ? await faint(page) : [])].map(what => `${width} x ${height} ${lang} ${name}: ${what}`));
        await page.shot(`draw-narrow-${width}x${height}-${lang}-${name.slice(0, 2)}`);
        await letGo?.();
      }
      await page.done();
    }
    assert.deepEqual(wrong, []);
  }, 480000);
}
