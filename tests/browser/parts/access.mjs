// For people who use no mouse, who see badly, who have large letters, or who get dizzy when everything moves: what no single part of the
// page can prove, because it goes through all of them. Names and contrast of every place are in frame.mjs ("spoken"), the hidden list is
// there too ("list"), and every part checks its own cards.
import assert from 'node:assert/strict';
import { catalogById } from '../../../src/furniture/catalog.ts';
import { say } from '../../../src/page/texts.ts';
import { outlineBounds } from '../../../src/plan/outline.ts';
import { cm } from '../../../src/units.ts';
import { pause } from '../driver.mjs';
import { has, leftOut } from '../joined.mjs';
import { drawn, faceDoor, goes, stands, walker } from '../walking.mjs';

const SHIFT = 8;
/** Names stand between marks that keep both directions of writing apart. */
const plain = text => text.replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();

/** Runs in the page: what has the keyboard, and whether somebody can see that. null: nothing has it. */
function focused() {
  const e = document.activeElement;
  if (!e || e === document.body) return null;
  // a field is framed together with its unit or its magnifying glass
  const { left, top, right, bottom } = e.getBoundingClientRect(), frame = getComputedStyle(e.closest('.val, .find') ?? e), under = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
  const name = [e.getAttribute('aria-label'), e.labels?.[0]?.innerText, e.innerText, e.tagName].find(words => words?.trim()), wrong = [];
  if (frame.outlineStyle === 'none' || parseFloat(frame.outlineWidth) < 2) wrong.push('has no frame');
  if (left < -1 || top < -1 || right > innerWidth + 1 || bottom > innerHeight + 1) wrong.push('lies outside of the window');
  else if (!under || !(e.contains(under) || under.contains(e) || e.labels?.[0]?.contains(under))) wrong.push(`lies under ${under?.className || under?.tagName}`);
  return { name: name.replace(/\s+/g, ' ').trim(), wrong };
}

/** Runs in the page: whether this is before or after what has the keyboard. */
function wayTo(selector, words) {
  const clean = text => (text ?? '').replace(/[\u2066-\u2069]/g, ''), goal = [...document.querySelectorAll(selector)].find(e => e.checkVisibility() && [e.getAttribute('aria-label'), e.labels?.[0]?.innerText, e.innerText].some(text => clean(text).includes(words)));
  if (!goal) return 'nowhere';
  if (goal === document.activeElement) return 'here';
  return document.activeElement.compareDocumentPosition(goal) & Node.DOCUMENT_POSITION_PRECEDING ? 'back' : 'on';
}

/** Somebody in front of the page who has nothing but a keyboard. */
function keyboard(page, lang) {
  const t = (key, values) => plain(say(lang, key, values));
  /** Goes there with the Tab key. Every stop on the way has to be seen. */
  const reach = async (selector, words = '') => {
    for (let i = 0; i < 200; i++) {
      const way = await page.run(wayTo, selector, words);
      if (way === 'here') return;
      if (way === 'nowhere') throw new Error(`${selector} "${words}" is not there`);
      await page.press('Tab', 'Tab', way === 'back' ? SHIFT : 0);
      const stop = await page.run(focused);
      assert.ok(stop, `on the way to "${words}" nothing has the keyboard`); assert.deepEqual(stop.wrong, [], `"${stop.name}", on the way to "${words}"`);
    }
    throw new Error(`the Tab key does not come to ${selector} "${words}"`);
  };
  /** Something was pressed. Now something else may have the keyboard, but never nothing. */
  const kept = async what => { await page.still(); await drawn(page); const now = await page.run(focused); assert.ok(now, `after ${what} nothing has the keyboard`); return now.name; };
  return Object.assign(page, {
    t, reach, keeps: kept,
    use: async (selector, words, key = 'Enter') => { await reach(selector, words); await page.press(key); return kept(`"${words ?? selector}"`); },
    /** A size: the old number is selected as soon as the field has the keyboard, and the first digit takes its place. */
    write: async (selector, words, text) => {
      await reach(selector, words); await page.until(() => String(getSelection()) === document.activeElement.value);
      for (const sign of text) await page.type(sign);
      await page.press('Enter'); return kept(`the number in "${words}"`);
    },
    see: () => page.run(() => { const { plan, design } = window.planner.home.getState(); return { plan, design }; }),
  });
}

/** Runs before the page: nobody touches anything here, and what is copied is written down instead of changing the clipboard of this computer. */
const listen = () => {
  window.touched = 0; window.copied = [];
  for (const type of ['pointerdown', 'touchstart']) window.addEventListener(type, () => { window.touched++; }, true);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied.push(text); } } });
};

// --- the path with the keyboard alone ------------------------------------------------------------------------------------------------

async function walks(me) {
  await me.use('button', me.t('first.walk')); await me.until(() => window.planner.view.studio.mode === 'walk'); await drawn(me);
  assert.equal(await me.keeps('starting to walk'), me.t('a11y.walk'), 'the arrow keys belong to the picture at once');
  const from = await walker(me); await me.key('keyDown', 'ArrowUp'); await goes(me, from); await me.key('keyUp', 'ArrowUp'); await stands(me);
  if (!has('engine')) return;
  const door = await me.run(faceDoor), isOpen = id => window.planner.home.getState().design.openDoors.includes(id); await drawn(me);
  assert.equal(await me.run(isOpen, door), false); await me.press('Enter'); await me.until(isOpen, 5000, door);
}

async function begins(me) {
  await me.use('.top .mark'); await me.use('button', me.t('first.draw'));
  assert.deepEqual((await me.see()).plan.rooms, []);
}

async function draws(me) {
  const field = await me.use('.begin button', me.t('draw.empty.add')); assert.ok(field.startsWith(me.t('draw.width')), `the cursor waits in the first size, and not in "${field}"`);
  await me.write('.size input', me.t('draw.width'), '5.20'); await me.write('.size input', me.t('draw.length'), '3.90');
  await me.use('.tools button', me.t('draw.door')); await me.use('.next', me.t('draw.to.door', { room: '' }));
  const { plan } = await me.see(), [x0, y0, x1, y1] = outlineBounds(plan.rooms[0].corners);
  assert.deepEqual([plan.rooms.length, x1 - x0, y1 - y0, plan.doors.length], [1, 520, 390, 1]);
}

async function furnishes(me, lang) {
  const { names } = catalogById.get('sofa-3');
  await me.use('.modes button', me.t('mode.furnish')); await me.reach('.find input'); await me.type(names[lang]); await me.press('Enter'); await me.keeps('looking for a sofa');
  await me.use('.thing', names[lang]);
  for (const [key, size] of [['furnish.width', '228'], ['furnish.depth', '95'], ['furnish.height', '83']]) await me.write('.piece .size input', me.t(key), size);
  const { design: { furniture: [sofa, ...others] } } = await me.see();
  assert.deepEqual([others.length, sofa.catalogId, ...sofa.size.map(cm)], [0, 'sofa-3', 228, 83, 95]);
}

async function asks(me) {
  await me.use('.piece .ask', me.t('way.ask')); await me.until(() => /\d/.test(document.querySelector('.way [role=status]')?.innerText ?? ''), 30000);
  await me.use('.way .play'); await me.until(() => !!document.querySelector('.player')); await me.keeps('starting the film');
  await me.press('Escape'); await me.until(() => !document.querySelector('.player')); await me.keeps('closing the film');
  await me.press('Escape'); await me.until(() => !document.querySelector('.way')); assert.equal(await me.keeps('closing the answer'), me.t('way.ask'), 'back at the button that opened it');
}

async function removes(me) {
  await me.press('Delete'); assert.equal(await me.keeps('removing the sofa'), me.t('bar.undo')); assert.equal((await me.see()).design.furniture.length, 0);
  await me.press('Enter'); await me.keeps('bringing it back'); assert.equal((await me.see()).design.furniture.length, 1);
}

async function sends(me) {
  await me.use('.top button', me.t('bar.share')); await me.until(() => document.querySelector('[role=dialog] input')?.value.includes('#'));
  await me.use('[role=dialog] button', me.t('save.link')); await me.until(() => window.copied.length === 1);
  await me.press('Escape'); await me.until(() => !document.querySelector('[role=dialog]')); assert.equal(await me.keeps('closing the window'), me.t('bar.share'), 'back at the button that opened it');
}

const STEPS = [
  ['walks and opens a door', [], walks], ['begins a home of their own', [], begins], ['draws a room with a door', ['drawing'], draws], ['finds a sofa and types its sizes', ['drawing', 'furnishing'], furnishes],
  ['asks whether it gets in', ['drawing', 'furnishing', 'film'], asks], ['removes the sofa and takes that back', ['drawing', 'furnishing'], removes], ['copies the link', ['drawing', 'furnishing', 'menus'], sends],
];

// --- less movement -------------------------------------------------------------------------------------------------------------------

/** Runs in the page: from now on it writes down where everything is in each new picture, and what slides in the style sheet. */
function watch() {
  const { studio } = window.planner.view;
  window.places = []; window.slid = [];
  studio.onDrawn(() => {
    const sofa = studio.scene.getObjectByName('carried')?.position, now = JSON.stringify([studio.screenOf([0, 0]), studio.screenOf([300, 100]), studio.walker()?.at ?? null, sofa ? [sofa.x, sofa.z] : null]);
    if (now !== window.places.at(-1)) window.places.push(now);
  });
  document.addEventListener('animationstart', ({ animationName }) => { window.slid.push(animationName); }, true);
  document.addEventListener('transitionrun', ({ propertyName }) => { window.slid.push(propertyName); }, true);
}
/** These only become visible, or change their colour. */
const STANDS = ['appear', 'opacity', 'background-color'];

const selectSofa = () => { const { design, select } = window.planner.home.getState(); select({ kind: 'furniture', id: design.furniture.find(({ catalogId }) => catalogId === 'sofa-3').id }); };
/** What the page does by itself after somebody has pressed something. */
const FLIGHTS = [
  ['something chosen comes near', async page => { await page.run(selectSofa); await page.settled(); await page.run(() => { window.places = []; }); await page.press('KeyF', 'f'); }],
  ['the home is seen from above', page => page.clickOn('.modes button', say('en', 'mode.draw'))],
  ['the home is seen from the side', page => page.clickOn('.modes button', say('en', 'mode.furnish'))],
  ['somebody goes to another room', async page => {
    await page.clickOn('.modes button', say('en', 'mode.walk')); await drawn(page); await page.run(() => { window.places = []; });
    await page.run(list => { const { home, view } = window.planner, i = home.getState().home.rooms.findIndex(({ id }) => id !== view.studio.walker().room); document.querySelectorAll(`section[aria-label="${list}"] button`)[i].focus(); }, say('en', 'a11y.list')); await page.press('Enter');
  }],
];

// --- low windows ---------------------------------------------------------------------------------------------------------------------

/** Runs in the page: scrolls everything that can be scrolled to its end, and says what lies there and still cannot be seen. */
function atTheEnd() {
  const wrong = [], nameOf = e => (e.getAttribute('aria-label') || e.innerText || e.className).replace(/\s+/g, ' ').slice(0, 50);
  for (const box of document.querySelectorAll('.sheet, [role=dialog]')) {
    // a window lies over it, and nobody wants to reach it now
    if (box.closest('[inert]')) continue;
    for (const part of [box, ...box.querySelectorAll('*')]) if (part.scrollHeight > part.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(part).overflowY)) part.scrollTop = part.scrollHeight;
    const last = [...box.querySelectorAll('button, a, input, select, summary, p, li')].filter(e => e.checkVisibility() && !e.closest('.quiet')).at(-1);
    if (!last) continue;
    const { left, right, bottom } = last.getBoundingClientRect(), under = document.elementFromPoint(Math.min(Math.max((left + right) / 2, 1), innerWidth - 2), Math.min(bottom - 3, innerHeight - 1));
    if (bottom > Math.min(innerHeight, box.getBoundingClientRect().bottom) + 1 || !under || !(last.contains(under) || under.contains(last) || last.closest('label')?.contains(under))) wrong.push(`"${nameOf(last)}" in "${nameOf(box)}" cannot be reached: ${Math.round(bottom)} of ${innerHeight}`);
  }
  return wrong;
}

/** Runs in the page: fields with smaller letters than an iPhone wants. It enlarges the whole page when somebody taps one. */
const smallFields = () => [...document.querySelectorAll('input:not([type=checkbox], [type=range], [type=file]), select, textarea')].filter(e => e.checkVisibility() && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => `the letters in "${e.labels?.[0]?.innerText ?? e.className}" are smaller than 16`);

/** Everything that can lie over the picture, and how it is opened: the place, the parts that it needs, and what is set in the page. */
const SHEETS = [
  ['first', 'first', []], ['draw', 'draw', []], ['furnish', 'furnish', []], ['walk', 'walk', []],
  ['a room', 'draw', ['drawing'], () => { const { plan, select } = window.planner.home.getState(); select({ kind: 'surface', id: `${plan.rooms[0].id}.floor` }); }],
  ['a door', 'draw', ['drawing'], () => { const { plan, select } = window.planner.home.getState(); select({ kind: 'surface', id: plan.doors[0].id }); }],
  ['a sofa', 'furnish', ['furnishing'], () => { const { design, select } = window.planner.home.getState(); select({ kind: 'furniture', id: design.furniture.find(f => f.catalogId === 'sofa-3').id }); }],
  ['a floor', 'furnish', ['furnishing'], () => { const { plan, select } = window.planner.home.getState(); select({ kind: 'surface', id: `${plan.rooms[0].id}.floor` }); }],
  ['a piece from a shop', 'furnish', ['film'], () => { const { plan } = window.planner.home.getState(); window.planner.page.setState({ question: { item: null, name: null, size: { width: 228, depth: 95, height: 83 }, room: plan.rooms[0].id } }); }],
  ['a majlis', 'furnish', ['seats'], () => { const { plan } = window.planner.home.getState(); window.planner.page.setState({ majlisRoom: plan.rooms[0].id }); }],
  ...['menu', 'more', 'save', 'share', 'about'].map(name => [name, 'furnish', [], open => { window.planner.page.setState({ open }); }]),
];

export default async function ({ part, open, DEVICES }) {
  await part('keys', 'the whole path with the keyboard alone: whatever has the keyboard is framed and in sight, and after no key it is lost', async () => {
    let count = 0;
    for (const lang of ['en', 'ar']) {
      const me = keyboard(await open('', { lang, before: listen }), lang); count = 0;
      await me.until(() => window.planner?.page.getState().still === 'gone' && !!window.planner.page.getState().rest, 20000);
      for (const [what, needs, step] of STEPS) {
        if (!needs.every(has)) continue;
        try { await step(me, lang); } catch (error) { throw new Error(`${lang}: somebody ${what}: ${error.stack}`); }
        count++; await me.shot(`keys-${count}-${lang}`);
      }
      assert.equal(await me.run(() => window.touched), 0, 'nothing was touched');
      await me.done();
    }
    return [`${count} of ${STEPS.length} steps`, leftOut('engine', 'drawing', 'furnishing', 'film', 'menus')].filter(Boolean).join('; ');
  }, 240000);

  await part('calm', 'with less movement nothing flies, turns or slides: whatever moves is at its place in the next picture', async () => {
    const most = {};
    for (const calm of [true, false]) {
      // on the first page nothing begins by itself, neither the film nor the small turn of the home
      const first = await open('', { calm, before: () => undefined }); await first.until(() => window.planner?.page.getState().still === 'gone', 20000);
      await first.run(watch); await pause(3500); const alone = await first.run(() => window.places.length);
      assert.ok(calm ? alone <= 1 : alone > 8 || !has('engine'), `${alone} pictures of the first page, ${calm ? 'with less movement' : 'as usual'}`); await first.done();

      const phone = await open('&home=courtyard', { ...DEVICES.phone, calm }); await phone.run(watch);
      await phone.clickOn('.home'); await phone.until(() => !!document.querySelector('[role=dialog]')); await phone.settled(); const slid = (await phone.run(() => window.slid)).filter(name => !STANDS.includes(name));
      assert.deepEqual(slid, calm ? [] : ['rise'], 'a window slides up on a phone'); await phone.done();

      if (!has('engine')) continue;
      const page = await open('&home=courtyard', { calm }); await page.run(watch);
      for (const [what, act] of FLIGHTS) {
        await page.run(() => { window.places = []; }); await act(page); await page.settled(); const { length } = await page.run(() => window.places);
        // the home makes room for a card that comes along, and that is measured one picture later
        assert.ok(calm ? length > 0 && length <= 3 : length > 5, `${what}: ${length} places, ${calm ? 'with less movement' : 'as usual'}`); (most[what] ??= []).push(length);
      }
      // walking itself is no motion that the page adds. The nodding of the head is
      await page.run(() => { const { page: state, view } = window.planner, { settings } = state.getState(); state.setState({ settings: { ...settings, walk: { ...settings.walk, steps: true } } }); window.heights = new Set(); view.studio.onDrawn(() => { window.heights.add(view.studio.eyes.position.y.toFixed(4)); }); });
      const from = await walker(page); await page.key('keyDown', 'ArrowDown'); await goes(page, from); await page.key('keyUp', 'ArrowDown'); await stands(page);
      const heights = await page.run(() => window.heights.size); assert.ok(calm ? heights === 1 : heights > 5, `${heights} heights of the eyes, ${calm ? 'with less movement' : 'as usual'}`);
      await page.done();
    }
    return [...Object.entries(most).map(([what, counts]) => `${what}: ${counts.join(' and ')} places`), leftOut('engine')].filter(Boolean).join('; ');
  });

  await part('sheets', 'in low windows, on small phones and with letters twice as large everything in a sheet or a window can be reached, and a finger finds room', async () => {
    const wrong = []; let count = 0;
    for (const lang of ['en', 'ar']) for (const [width, height, phone] of [[1280, 560, false], [720, 450, false], [390, 560, true], [844, 390, true]]) {
      const page = await open('&home=courtyard', { width, height, phone, lang, calm: true });
      for (const [name, place, needs, set] of SHEETS) {
        if (!needs.every(has)) continue;
        await page.run(p => { const { home, page: state } = window.planner; state.setState({ open: null, question: null, majlisRoom: null, message: null, place: p }); home.getState().select(null); }, place);
        if (set) await page.run(set, name);
        await page.still(); await drawn(page); count++;
        const found = [...(await page.cramped()), ...(await page.run(atTheEnd)), ...(phone ? await page.run(smallFields) : [])];
        if (found.length) await page.shot(`sheets-${width}x${height}-${lang}-${name.replaceAll(' ', '-')}`);
        wrong.push(...found.map(what => `${width} × ${height} ${lang}, ${name}: ${what}`));
      }
      await page.done();
    }
    assert.deepEqual(wrong, []);
    return [`${count} sheets and windows`, leftOut('drawing', 'furnishing', 'film', 'seats', 'menus')].filter(Boolean).join('; ');
  }, 240000);

  await part('held-still', 'a finger that stays down turns the home or walks, and selects no words', async () => {
    const page = await open('&home=courtyard', { ...DEVICES.phone }), chosen = () => page.run(() => String(getSelection()));
    const hold = async at => { await page.touch('touchStart', [at]); await pause(900); await page.touch('touchEnd', []); };
    const fixed = selector => page.run(s => { const { userSelect, touchAction } = getComputedStyle(document.querySelector(s)); return [userSelect, touchAction]; }, selector);
    assert.deepEqual(await fixed('.scene canvas'), ['none', 'none'], 'and the page does not scroll or zoom under it');
    await hold([195, 300]); assert.equal(await chosen(), '');
    await page.clickOn('.modes button', say('en', 'mode.walk')); await drawn(page);
    assert.equal((await fixed('.step'))[0], 'none'); await hold(await page.find('.step', say('en', 'walk.hold'))); assert.equal(await chosen(), '');
    await page.done();
  });
}
