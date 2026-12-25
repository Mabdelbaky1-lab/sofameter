// The basic parts of the page on a page of their own, tests/pages/parts.html: their look in every state, and what a size field does.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { say } from '../../../src/page/texts.ts';
import { sizeText } from '../../../src/units.ts';
import { pause } from '../driver.mjs';

const CTRL = 2, SHIFT = 8;

export default async function ({ part, open, trial, root, DEVICES }) {
  let built = null;
  const openParts = async (address, options) => { const page = await open(address, { ...options, before: () => undefined }, await (built ??= trial('parts'))); await page.until(() => !!document.querySelector('[data-part]')); return page; };

  await part('measures', 'what looks for faults on every screen finds them, and nothing else', async () => {
    const page = await openParts('', { ...DEVICES.phone, lang: 'en' });
    /** Puts these things on an empty sheet of paper, one under the other, and says what is wrong with them. */
    const look = async (...things) => {
      await page.run(all => {
        const css = '.sheet-of-paper { position: fixed; inset: 0; background: var(--paper); color: var(--ink); } .sheet-of-paper > * { position: absolute; left: 20px; white-space: nowrap; }'
          + ' .around { min-height: 48px; } .around::before { content: ""; position: absolute; inset: -28px -4px 100%; } .around::after { content: ""; position: absolute; inset: 100% -4px -16px; }'
          + ' .reaches::after { content: ""; position: absolute; inset: -8px; }';
        document.body.innerHTML = `<style>${css}</style><main class="sheet-of-paper">${all.join('')}</main>`;
        [...document.querySelector('main').children].forEach((e, i) => { e.style.top ||= `${20 + i * 70}px`; });
      }, things);
      return [...await page.cramped(), ...await page.faint(), ...await page.unspoken()].map(what => what.replace(/: \d.*/, ''));
    };
    assert.deepEqual(await look(
      '<button class="btn fill around">Show the way</button>', '<button style="display: flex; width: 110px; height: 44px"><span style="overflow: hidden; text-overflow: ellipsis">A home with a very long name</span></button>',
      '<button class="mark" style="height: 44px; font-size: 29px">High letters</button>', '<button class="reaches" style="width: 30px; height: 30px" aria-label="Close">x</button>', '<input aria-label="Width" value="230" style="width: 90px; height: 44px">',
    ), []);
    for (const [what, ...things] of [
      ['"These words" runs out of the window', '<p style="left: 350px">These words</p>'],
      ['"Too many words" is too small for its words', '<button style="display: flex; justify-content: center; width: 70px; height: 44px">Too many words</button>'],
      ['"Two lines" is too small for its words', '<button style="display: flex; width: 60px; height: 44px; line-height: 32px; white-space: normal">Two lines</button>'],
      ['"Tiny" is only 40 × 30', '<button style="width: 40px; height: 30px">Tiny</button>'],
      ['"First" lies over "Second"', '<p>First</p>', '<p style="top: 24px">Second</p>'],
      ['"1234567890" is cut off in its field', '<input aria-label="Width" value="1234567890" style="width: 44px; height: 44px">'],
      ['the panel "Panel" runs out of the window', '<section data-covers="" aria-label="Panel" style="left: 300px; width: 200px; height: 44px"></section>'],
      ['"Pale"', '<p style="color: #9AA">Pale</p>'],
      ['a button without a name', '<button style="width: 44px; height: 44px"></button>'],
      ['"كنبة" is in the wrong language', '<p>كنبة</p>'],
    ]) assert.deepEqual(await look(...things), [what]);
    await page.done();
  });

  await part('parts', 'the basic parts: all of them, in both languages, by day and in the evening, for a mouse and for a finger', async () => {
    const code = await readFile(join(root, 'src/page/ui.tsx'), 'utf8');
    const offered = [...code.matchAll(/^export (?:const|function) (\w+)|^export \{ ([^}]*) \}/gm)]
      .flatMap(([, one, more]) => (one ? [one] : more.split(', ').filter(name => !name.startsWith('type '))))
      .filter(name => !/^(Speak|use)/.test(name));
    const icons = [...[...(await readFile(join(root, 'src/page/icons.tsx'), 'utf8')).matchAll(/^ {2}'?([\w-]+)'?: /gm)].map(m => m[1]), 'app', 'tape'];
    assert.equal(icons.length, 45);
    const small = width => ({ ...DEVICES.phone, width });
    const views = { ...DEVICES, tablet: { width: 1180, height: 820, phone: true }, 'phone of 360': small(360), 'phone of 320': small(320) };
    for (const [device, view] of Object.entries(views)) for (const lang of ['en', 'ar']) for (const light of DEVICES[device] ? ['day', 'evening'] : ['day']) {
      const page = await openParts(`&light=${light}`, { ...view, lang });
      const { names, drawn, height } = await page.run(() => ({
        names: [...document.querySelectorAll('[data-part]')].map(e => e.dataset.part),
        drawn: [...document.querySelectorAll('[data-part=Icon] span')].filter(e => e.querySelector('svg *')).map(e => e.textContent),
        height: document.body.scrollHeight,
      }));
      for (const name of offered) assert.ok(names.some(n => new RegExp(`\\b${name}\\b`).test(n)), `${name} is not shown`);
      assert.deepEqual(drawn.filter(name => name !== 'back').sort(), icons.sort());
      assert.deepEqual([await page.cramped(), await page.faint()], [[], []], `${device} ${lang} ${light}`);
      const zoomed = await page.run(() => [...document.querySelectorAll('input:not([type=checkbox], [type=range]), select, textarea')]
        .filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.id));
      assert.deepEqual(zoomed, [], 'a phone zooms into a field with smaller letters');
      const marked = await page.run(() => [...document.querySelectorAll('button, a, label, summary, [role=slider]')]
        .filter(e => getComputedStyle(e).userSelect !== 'none').map(e => e.outerHTML.slice(0, 80)));
      assert.deepEqual(marked, [], 'a finger that stays down selects no words');
      const row = await page.run(l => {
        const [leg, field, note] = ['', ' .val', ' .tip'].map(s => document.querySelector(`.leg${s}`).getBoundingClientRect());
        return { end: l === 'ar' ? field.left - leg.left : leg.right - field.right, below: note.top - field.bottom };
      }, lang);
      assert.ok(Math.abs(row.end) < 1 && row.below >= 0 && row.below < 8, `the field stands at the end of its row, and the note right below it: ${JSON.stringify(row)}`);
      const look = await page.run(() => {
        const words = [], walk = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) if (/\S\s\S/.test(walk.currentNode.data) && !walk.currentNode.parentElement.matches('.part > h2')) words.push(walk.currentNode);
        const lines = text => { const range = new Range(); range.selectNodeContents(text); return new Set([...range.getClientRects()].map(r => Math.round(r.top))).size; };
        const isWrong = ({ parentElement: e }) => { const { fontFamily, wordSpacing } = getComputedStyle(e); return /^"?Reem Kufi/.test(fontFamily) === (wordSpacing === '0px'); };
        return {
          framed: [...document.querySelectorAll('.find input, .val input')].filter(e => getComputedStyle(e).borderTopWidth !== '0px').map(e => e.getAttribute('aria-label') ?? e.id),
          wide: [...document.querySelectorAll('.val')].filter(e => e.getBoundingClientRect().width > e.parentElement.getBoundingClientRect().width + 1).map(e => e.parentElement.textContent),
          tops: [...document.querySelector('.things').children].slice(0, 2).map(e => Math.round(e.querySelector('.pic').getBoundingClientRect().top)),
          words: words.filter(isWrong).map(t => t.data),
          broken: words.filter(t => (/^[\d.,× ]+ \S+$/.test(t.data) || t.parentElement.matches('.told button')) && lines(t) > 1).map(t => t.data),
          door: ['.size', '.clear', '.pull'].map(css => Math.round(document.querySelector(`.doorcard .pair > ${css}`).getBoundingClientRect().top)),
        };
      });
      assert.deepEqual(look.framed, [], 'the frame stands around the whole field, so its number or its words have none');
      assert.deepEqual(look.wide, [], 'no field sticks out of its place');
      assert.equal(look.tops[0], look.tops[1], 'pictures in one row stand at the same height, however long the names are');
      assert.deepEqual(look.words, [], 'Reem Kufi needs wider spaces, and only Reem Kufi');
      assert.deepEqual(look.broken, [], 'a number and its unit stand in one line, and so do the buttons of the strip that speaks');
      if (view.width < 560) assert.deepEqual(look.door, look.door.toSorted((a, b) => a - b), 'on a phone the tape lies below everything that it can change');
      // one of two or three is bold when it is chosen, and that is wider
      const tight = await page.run(() => {
        const all = [...document.querySelectorAll('.kinds button')], before = all.map(e => e.ariaPressed), words = new Range();
        const isTight = e => { words.selectNodeContents(e); const [text, box] = [words, e].map(x => x.getBoundingClientRect()); return Math.min(text.left - box.left, box.right - text.right) < 5 || text.height > 30; };
        for (const e of all) e.ariaPressed = 'true';
        const found = all.filter(isTight).map(e => e.textContent);
        all.forEach((e, i) => { e.ariaPressed = before[i]; });
        return found;
      });
      assert.deepEqual(tight, [], `a chosen one has room for its words: ${device} ${lang}`);
      // the name of a home is as long as somebody likes, and may be one long word
      const named = await page.run(() => {
        const words = document.querySelector('[data-part=Row] .row-b > span:nth-child(2)'), row = words.parentElement, before = words.textContent, letters = new Range();
        words.textContent = 'Grandmothers_little_summer_house_on_the_shore, upstairs and downstairs'; letters.selectNodeContents(words);
        const [box, text] = [row, letters].map(x => x.getBoundingClientRect());
        const found = { lines: text.height > 40, room: Math.min(text.top - box.top, box.bottom - text.bottom) >= 5, pushed: row.scrollWidth - row.clientWidth };
        words.textContent = before;
        return found;
      });
      assert.deepEqual(named, { lines: true, room: true, pushed: 0 }, `a long name has its lines and some room: ${device} ${lang}`);
      // a list that is longer than its place: the button at its end stays in sight and fills the lower edge from side to side
      const edge = await page.run(() => {
        const list = document.querySelector('.list'); if (!list) return null;
        list.style.maxHeight = '300px';
        const [all, last] = [list, list.querySelector('.more')].map(e => e.getBoundingClientRect());
        return [all.height, last.left - all.left, all.right - last.right, all.bottom - last.bottom].map(Math.round);
      });
      if (edge) assert.deepEqual([edge, await page.cramped()], [[300, 0, 0, 0], []], `${device} ${lang}`);
      // the whole page in one picture. A phone held sideways would no longer be one if it were as high as that
      if (device !== 'phone-sideways') {
        await page.tell('Emulation.setDeviceMetricsOverride', { width: view.width, height, deviceScaleFactor: 1, mobile: !!view.phone });
        await page.shot(`parts-${device}-${lang}-${light}.jpg`);
      }
      await page.done();
    }
    return `${offered.length} parts, ${icons.length} icons`;
  }, 180000);

  await part('units', 'rooms and long sizes are in the unit that was chosen, small things in centimetres or millimetres, and long numbers have room', async () => {
    const phones = Object.fromEntries([389, 360, 320].map(width => [`phone of ${width}`, { ...DEVICES.phone, width }])), views = { ...DEVICES, ...phones };
    for (const [units, room, sofa, name, longest] of [['m', '5.20', '228', 'cm', '48.88'], ['cm', '520', '228', 'cm', '4888'], ['mm', '5200', '2280', 'mm', '48888']]) for (const [device, view] of Object.entries(views)) for (const lang of ['en', 'ar']) {
      const page = await openParts(`&units=${units}`, { ...view, lang });
      const [wall, piece] = await page.run(() => [2, 3].map(n => {
        const e = document.querySelector(`[data-part="Sizes columns={${n}}"] input`);
        return [e.value, e.getAttribute('aria-describedby').split(' ').map(id => document.getElementById(id)?.textContent).join(' ')];
      }));
      assert.deepEqual([wall[0], piece[0]], [room, sofa], `${units}, ${device}, ${lang}`); assert.ok(piece[1].includes(sizeText(0, name, lang).split(' ')[1]), piece[1]);
      assert.deepEqual(await page.cramped(), [], `${units}, ${device}, ${lang}`);
      const uneven = await page.run(() => [...document.querySelectorAll('.pair, .three')].map(e => [...e.querySelectorAll(':scope > .size .val')].map(v => Math.round(v.getBoundingClientRect().width))).filter(widths => new Set(widths).size > 1));
      assert.deepEqual(uneven, [], `sizes that belong together are equally wide: ${units}, ${device}, ${lang}`);
      const cut = await page.run(text => {
        const room = document.querySelector('.drawing .pair input'), before = room.value;
        room.value = text;
        const wide = room.scrollWidth - room.clientWidth;
        room.value = before;
        return wide;
      }, longest);
      assert.equal(cut, 0, `the longest room, ${longest} ${units}: ${device}, ${lang}`);
      await page.run(() => { const e = document.querySelector('[data-part="Sizes columns={3}"] input'); e.scrollIntoView({ block: 'center' }); e.focus(); }); await pause(40);
      await page.press('KeyA', 'a', process.platform === 'darwin' ? 4 : CTRL); await page.type(units === 'mm' ? '1950' : '195'); await page.press('Enter');
      assert.deepEqual(await page.run(() => window.reported.splice(0)), [['w', 195, true, false]]);
      await page.done();
    }
  });

  await part('size', 'a size field: typing, stepping and pulling, and what happens to a number that cannot be', async () => {
    for (const lang of ['en', 'ar']) {
      const page = await openParts('', { lang }), t = (key, values) => say(lang, key, values);
      const at = name => `[data-part="${name}"]`, first = async (part, nth = 0) => page.run((s, n) => { const e = document.querySelectorAll(`${s} input`)[n]; e.scrollIntoView({ block: 'center' }); e.focus(); return e.id; }, at(part), nth);
      const value = id => page.run(i => document.getElementById(i).value, id), reported = () => page.run(() => window.reported.splice(0));
      const about = id => page.run(i => document.getElementById(i).getAttribute('aria-describedby').split(' ').map(x => document.getElementById(x)?.textContent).join('|'), id);
      const type = async text => { await pause(40); await page.press('KeyA', 'a', process.platform === 'darwin' ? 4 : CTRL); await page.type(text); };

      let id = await first('Sizes columns={2}'); await pause(40);
      assert.equal(await value(id), '5.20'); assert.equal(await page.run(() => String(getSelection())), '5.20', 'the old number is selected, so typing replaces it');
      await type('4.85'); assert.deepEqual(await reported(), [], 'nothing happens while somebody types'); await page.press('Enter'); assert.deepEqual(await reported(), [['width', 485, true, false]]); assert.equal(await value(id), '4.85');
      await type('4.8'); await page.press('Escape'); assert.equal(await value(id), '4.85', 'Esc brings the old number back'); assert.deepEqual(await reported(), []);

      // "typed, stays" stands inside the label, but the name that is read out is the name alone
      const { nodes } = await page.tell('Accessibility.getFullAXTree'), read = nodes.filter(n => n.role?.value === 'textbox' && n.name.value === t('draw.width')).map(n => n.description?.value ?? '');
      assert.equal(await page.run(s => document.querySelector(`${s} .size > label > small`)?.textContent, at('Sizes columns={2}')), t('draw.typed'));
      assert.ok(read.some(words => words.includes(t('draw.typed'))), JSON.stringify(read));

      // what cannot be stays in the field, and the plan keeps the old size
      id = await first('Sizes columns={2}'); await type('20'); await page.press('Tab');
      assert.equal(await value(id), '20'); assert.deepEqual(await reported(), []); assert.equal(await page.run(i => document.getElementById(i).getAttribute('aria-invalid'), id), 'true');
      assert.ok((await about(id)).includes(t('error.range', { from: lang === 'ar' ? '0.50 م' : '0.50 m', to: lang === 'ar' ? '15.00 م' : '15.00 m' })), await about(id));
      id = await first('Sizes columns={2}'); await type('wide'); await page.press('Tab'); assert.ok((await about(id)).includes(t('error.number')));
      id = await first('Sizes columns={2}'); await type('4.853'); await page.press('Enter'); assert.deepEqual(await reported(), [], 'the same size after rounding is no change'); assert.equal(await value(id), '4.85');
      await type('5.206'); await page.press('Enter');
      assert.deepEqual(await reported(), [['width', 521, false, false]]);
      const rounded = t('draw.rounded', { n: lang === 'ar' ? '5.21 م' : '5.21 m' });
      assert.ok(await page.run(words => document.querySelector('[data-part="Sizes columns={2}"]').innerText.includes(words), rounded), 'the field says that it has rounded');

      // plus and minus, and a field that is still empty
      await page.clickOn(`${at('Sizes columns={2}')} button`, `${t('draw.width')}: ${t('a11y.more')}`); await page.clickOn(`${at('Sizes columns={2}')} button`, `${t('draw.width')}: ${t('a11y.less')}`);
      assert.equal((await reported()).length, 2);
      id = await first('SizeField: empty, a guess, millimetres, with a note'); assert.equal(await value(id), ''); await type('70'); await page.press('Enter'); assert.deepEqual(await reported(), [['empty', 70, true, false]]);

      // a size that the plan refuses stays, so that it can be corrected. Whoever goes on finds the old one again
      const full = 'SizeField: the plan refuses more than 5.42 m', state = i => page.run(x => { const e = document.getElementById(x); return [e.value, e.getAttribute('aria-invalid'), document.activeElement === e]; }, i);
      id = await first(full); await type('5.60'); await page.press('Enter');
      assert.deepEqual([await reported(), await state(id)], [[['full', 560, true, false]], ['5.60', 'true', true]]); await pause(40); assert.equal(await page.run(() => String(getSelection())), '5.60', 'the next number replaces it');
      await page.press('Tab'); assert.deepEqual([await reported(), await state(id)], [[], ['5.60', 'true', false]], 'plus is still a part of the field');
      await page.press('Tab'); assert.deepEqual([await reported(), await state(id)], [[], ['5.20', 'false', false]]);
      await first(full); await type('5.60'); await page.press('Tab'); await page.press('Tab'); assert.deepEqual([await reported(), await state(id)], [[['full', 560, true, false]], ['5.20', 'false', false]], 'it is tried once');
      // minus and plus belong to the field: they go on from what stands in it
      const step = by => page.clickOn(`${at(full)} button`, `${t('draw.width')}: ${t(by)}`), sizes = async () => [(await reported()).map(r => r[1]), (await state(id)).slice(0, 2)];
      await first(full); await type('5.60'); await step('a11y.less'); assert.deepEqual(await sizes(), [[560, 550], ['5.50', 'true']]);
      await step('a11y.less'); assert.deepEqual(await sizes(), [[540], ['5.40', 'false']]);
      await step('a11y.more'); assert.deepEqual(await sizes(), [[550], ['5.40', 'false']], 'a step that is refused leaves the size as it is');
      await first(full); await type('5.30'); await page.press('Enter'); assert.deepEqual(await sizes(), [[530], ['5.30', 'false']]);

      // the focus goes on within one frame, as with a Tab key that is held down
      const changes = await page.run(async s => {
        const [a, b] = document.querySelectorAll(`${s} input`); let changes = 0;
        a.focus(); b.focus(); document.addEventListener('focusin', () => { changes++; }); await new Promise(done => setTimeout(done, 200));
        return changes;
      }, at('Sizes columns={2}'));
      assert.equal(changes, 0, 'two fields do not fight over the focus');

      // a busy device needs a while for the next frame, and a quick hand types two digits before that
      await page.run(() => { window.frame = window.requestAnimationFrame; window.waiting = []; window.requestAnimationFrame = run => window.waiting.push(run); });
      const frame = () => page.run(() => { window.waiting.splice(0).forEach(run => { run(performance.now()); }); });
      id = await first('SizeField: empty, a guess, millimetres, with a note'); await page.type('9'); await frame(); await page.type('5'); assert.equal(await value(id), '95', 'the second digit does not replace the first one');
      await page.press('Enter'); await page.type('1'); await frame(); await page.type('2'); assert.equal(await value(id), '12', 'nor after Enter');
      await page.run(() => { window.requestAnimationFrame = window.frame; }); await page.press('Escape'); await reported();

      // one tape for sizes that belong together, under the one that was used last. Pulled to the left it comes out
      const label = () => page.run(s => document.querySelector(`${s} [role=slider]`).getAttribute('aria-label'), at('Sizes columns={2}'));
      await first('Sizes columns={2}', 1); await pause(40); assert.equal(await label(), t('draw.length')); await first('Sizes columns={2}', 0); await pause(40); assert.equal(await label(), t('draw.width'));
      const [x, y] = await page.find(`${at('Sizes columns={2}')} [role=slider]`), from = Number(await value(await first('Sizes columns={2}', 0)));
      await page.drag([x, y], [x - 60, y]); const pulled = await reported(), last = pulled.at(-1);
      assert.ok(pulled.length > 3 && pulled.slice(0, -1).every(([what]) => what === 'width pulled') && last[0] === 'width' && last[3] === true, JSON.stringify(pulled.slice(-3)));
      assert.ok(last[1] > from * 100 + 10, `pulled to the left, the tape comes out: ${from} m, then ${last[1]} cm`);
      await page.run(s => document.querySelector(`${s} [role=slider]`).focus(), at('Sizes columns={2}')); await page.press('ArrowRight'); await page.press('PageUp', 'PageUp'); await page.press('ArrowDown');
      assert.deepEqual((await reported()).map(r => r[1] - last[1]), [1, 11, 10]);
      await page.done();
    }

    // on a phone the keyboard goes away, because it hides the sentence and the picture. A refused size still stays, until something else is touched
    const page = await openParts('', { ...DEVICES.phone, lang: 'en' }), box = '[data-part="SizeField: the plan refuses more than 5.42 m"]', less = () => page.clickOn(`${box} button`, `${say('en', 'draw.width')}: ${say('en', 'a11y.less')}`);
    const now = () => page.run(s => { const e = document.querySelector(`${s} input`); return [e.value, e.getAttribute('aria-invalid'), document.activeElement === e]; }, box), sizes = async () => (await page.run(() => window.reported.splice(0))).map(r => r[1]);
    // Android has a key for it, and the bar above the keyboard of an iPhone only takes the focus away
    for (const enter of [() => page.press('Enter'), () => page.run(() => { document.activeElement.blur(); })]) {
      const type = async text => { await page.tap(...await page.find(`${box} input`)); await pause(40); await page.type(text); await enter(); };
      await type('5.56'); assert.deepEqual([await now(), await sizes()], [['5.56', 'true', false], [556]]);
      await less(); assert.deepEqual([(await now()).slice(0, 2), await sizes()], [['5.50', 'true'], [550]]);
      await less(); assert.deepEqual([(await now()).slice(0, 2), await sizes()], [['5.40', 'false'], [540]]);
      await type('5.60'); assert.deepEqual([await now(), await sizes()], [['5.60', 'true', false], [560]]);
      await page.tap(...await page.find('[data-part="SizeField in a row, with a note"] label')); assert.deepEqual([(await now()).slice(0, 2), await sizes()], [['5.40', 'false'], []]);
      await type('5.30'); assert.deepEqual([await now(), await sizes()], [['5.30', 'false', false], [530]], 'and a size that fits is handed over once');
    }
    await page.done();
  });

  await part('layers', 'a card has the keys before its place, also when both appear in the same moment', async () => {
    const page = await openParts('', {});
    await page.press('KeyK', 'k'); assert.deepEqual(await page.run(() => window.reported), [['card']]);
    await page.done();
  });

  await part('example', 'the small place that shows how one is built: sizes, keys, removing and "Undo"', async () => {
    const page = await openParts('', {}), t = (key, values) => say('en', key, values), sheet = '[data-part^="A small place"] .sheet';
    const room = () => page.run(() => {
      const found = window.example.getState().plan.rooms.find(r => r.id === 'bedroom'), across = found?.corners.map(c => c[0]);
      return found ? { from: found.corners[0], width: Math.max(...across) - Math.min(...across) } : null;
    });
    const steps = () => page.run(() => window.example.getState().past.length);
    const start = await room(), focus = () => page.run(s => { document.querySelector(`${s} .head button`).focus(); }, sheet), said = () => page.run(() => document.querySelector('.message')?.innerText.replace(/\s*\n\s*/g, ' ') ?? '');
    assert.equal(await page.run(s => document.querySelector(`${s} h2`).textContent, sheet), 'Bedroom');
    // a size that is typed is one step, and marked as typed
    await page.run(s => { document.querySelector(`${s} input`).focus(); }, sheet); await pause(40); await page.type((start.width / 100 - 0.4).toFixed(2)); await page.press('Enter');
    assert.equal((await room()).width, start.width - 40); assert.equal(await steps(), 1);
    const mark = await page.run(() => (window.example.getState().plan.rooms.find(r => r.id === 'bedroom').typed ? 'draw.typed' : 'draw.drawn')); assert.equal(await page.run(s => document.querySelector(`${s} small`).textContent, sheet), t(mark));
    await page.press('KeyZ', 'z', CTRL); assert.equal((await room()).width, start.width - 40, 'Ctrl+Z belongs to the field as long as somebody types');
    await focus(); await page.press('KeyZ', 'z', CTRL); assert.equal((await room()).width, start.width);
    // a size that the plan refuses: the page says why, and the number stays until somebody corrects it or goes on
    const field = () => page.run(s => { const e = document.querySelector(`${s} input`); return [e.value, e.getAttribute('aria-invalid')]; }, sheet), was = await field(), done = await steps();
    await page.run(s => { document.querySelector(`${s} input`).focus(); }, sheet); await pause(40); await page.type('60.00'); await page.press('Enter');
    assert.deepEqual([await field(), (await room()).width, await steps()], [['60.00', 'true'], start.width, done]); assert.notEqual(await said(), '');
    await page.press('Tab'); await page.press('Tab'); assert.deepEqual([await field(), await steps()], [was, done]);
    // the tape: many sizes, one step
    const [x, y] = await page.find(`${sheet} [role=slider]`), before = await steps();
    await page.drag([x, y], [x + 50, y]);
    assert.ok((await room()).width < start.width); assert.equal(await steps(), before + 1);
    await page.press('KeyZ', 'z', CTRL); assert.equal((await room()).width, start.width);
    // removing: the strip says so, and the keyboard stands on "Undo"
    await focus(); await page.press('Delete'); assert.equal(await room(), null); assert.match(await said(), new RegExp(`Bedroom.*${t('bar.undo')}`)); assert.equal(await page.run(() => document.activeElement.textContent), t('bar.undo'));
    await page.press('Enter'); assert.deepEqual(await room(), start); assert.equal(await said(), '');
    // the arrows: ten centimetres, with Shift one. What does not work is refused in words, and nothing moves
    await page.clickOn('[data-part^="A small place"] button', t('draw.room'));
    await page.run(() => {
      const { plan, editPlan } = window.example.getState();
      editPlan({ plan: { ...plan, rooms: plan.rooms.filter(r => r.id === 'bedroom'), doors: [], windows: [], fixtures: [], checks: [] }, dropped: [] });
    });
    await focus();
    await page.press('ArrowRight'); await page.press('ArrowDown', 'ArrowDown', SHIFT); assert.deepEqual((await room()).from, [start.from[0] + 10, start.from[1] + 1]);
    await page.press('Escape'); assert.equal(await page.run(s => document.querySelector(s), sheet), null, 'Esc lets the room go, and its sheet goes away');
    await page.done();
  });
}
