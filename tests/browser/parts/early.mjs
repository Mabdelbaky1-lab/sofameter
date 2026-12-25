// The page before its program is there: what stands in index.html by itself, and how the program takes over.
import assert from 'node:assert/strict';
import { linkOf } from '../../../src/link/home-link.ts';
import { openSample } from '../../../src/samples/index.ts';
import { say } from '../../../src/page/texts.ts';
import { hasChip } from '../driver.mjs';
import { has, leftOut } from '../joined.mjs';

/** The program, and the 3D part that it loads later. */
const PROGRAM = /assets\/index-[\w-]+\.js$/, STYLE = /assets\/index-[\w-]+\.css$/, PICTURE = /assets\/studio-[\w-]+\.js$/, STILL = /(tall|wide-en|wide-ar)-(day|evening)-[\w-]+\.webp$/;

/** Everything on the first page that can be read or pressed, and where it stands. What belongs to the live picture is not there before it. */
const readable = () => [...document.querySelectorAll('.mark, .bar :is(a, button), .welcome :is(h1, p, a, button), .pin .sign')].filter(e => e.getClientRects().length && !e.closest('.turn')).map(e => {
  const { left, top, right, bottom } = e.getBoundingClientRect();
  return { words: e.innerText.trim() || e.querySelector('[aria-label]')?.getAttribute('aria-label'), at: [left, top, right, bottom] };
});
/** The same words in the same order, and nothing has moved by more than a pixel. */
function samePlaces(now, before, name) {
  assert.deepEqual(now.map(e => e.words), before.map(e => e.words), name);
  now.forEach(({ words, at }, i) => assert.ok(at.every((v, side) => Math.abs(v - before[i].at[side]) <= 1), `${name}: "${words}" went from ${before[i].at.map(Math.round)} to ${at.map(Math.round)}`));
}
const shown = () => { const { lang, dir, dataset: { light } } = document.documentElement; return [lang, dir, light].join(' '); };
const fonts = async page => { await page.run(() => document.fonts.ready.then(() => undefined)); };
const cornersOf = ({ left, top, right, bottom }) => [[left, top], [right, top], [right, bottom], [left, bottom]];
/** Do two shapes, each given by its corners, have nothing in common? Then a straight line fits between them. */
const isApart = (one, other) => Array.from({ length: 180 }, (_, degrees) => (degrees * Math.PI) / 180).some(turn => {
  const [a, b] = [one, other].map(points => points.map(([x, y]) => x * Math.cos(turn) + y * Math.sin(turn)));
  return Math.max(...a) < Math.min(...b) || Math.max(...b) < Math.min(...a);
});
/** The style sheet is there as soon as only one of the two languages is left. */
const isDrawn = () => [...document.querySelectorAll('h1')].filter(h => h.getClientRects().length).length === 1;
const isRunning = () => !!window.planner && !document.documentElement.classList.contains('early');

/** What stands on a button of the first page. */
const wordsOn = (page, what) => page.run(name => [...document.querySelectorAll(`[data-do="${name}"]`)].find(e => e.getClientRects().length)?.innerText.trim(), what);
const isPlace = (page, place) => page.until(name => window.planner.page.getState().place === name, 10000, place);
/** All words that somebody can read now. */
const readAll = page => page.run(() => document.body.innerText);

export default async function ({ part, open, ready, server, chrome, DEVICES }) {
  await part('start', 'before the program is there: words, buttons and home, in the right language and light, and nothing moves when it comes', async () => {
    for (const [device, view] of Object.entries(DEVICES)) for (const lang of ['en', 'ar']) for (const dark of [false, true]) {
      const page = await open('', { ...view, lang, dark, calm: true, hold: PROGRAM }), name = `${device} ${lang} ${dark ? 'evening' : 'day'}`;
      await page.until(isDrawn); await fonts(page);
      assert.equal(await page.run(isRunning), false);
      assert.equal(await page.run(shown), `${lang} ${lang === 'ar' ? 'rtl' : 'ltr'} ${dark ? 'evening' : 'day'}`, name);
      const early = await page.run(readable), words = early.map(e => e.words).join('\n');
      for (const key of ['first.walk', 'first.draw', 'first.trust']) assert.ok(words.includes(say(lang, key)), `${name}: ${key} in ${words}`);
      await page.tidy(name);
      if (has('engine')) {
        const loaded = page.requests.filter(address => STILL.test(address)).map(address => address.match(STILL).slice(1, 3).join('-'));
        assert.deepEqual([...new Set(loaded)], [`${device === 'phone' ? 'tall' : `wide-${lang}`}-${dark ? 'evening' : 'day'}`], `${name}: one still picture and no other`);
      }
      await page.shot(`early-${device}-${lang}${dark ? '-evening' : ''}.jpg`);
      page.release(); await page.until(isRunning); await page.until(() => window.planner.view.studio?.drawnFrames > 0); await page.settled(); await fonts(page);
      samePlaces(await page.run(readable), early, name);
      await page.done();
    }
    return leftOut('engine');
  }, 240000);

  await part('wishes', 'what somebody presses before the program is there is done as soon as it comes, and the keyboard stays where it was', async () => {
    const early = async options => { const page = await open('', { ...options, hold: PROGRAM }); await page.until(isDrawn); await fonts(page); return page; };
    const arrives = async page => { assert.equal(await page.run(isRunning), false); page.release(); await page.until(isRunning); };

    let page = await early({});
    await page.clickOn('button', say('en', 'first.walk'));
    assert.equal(await wordsOn(page, 'walk'), say('en', 'load.home'), 'the button says what it waits for'); await page.tidy('a wish');
    await arrives(page); await page.until(() => window.planner.view.studio?.mode === 'walk', 20000); await isPlace(page, 'walk'); await page.done();

    // the last wish counts, and a finger is as good as a mouse
    page = await early({ ...DEVICES.phone, lang: 'ar' });
    for (const key of ['first.walk', 'first.draw']) await page.clickOn('button', say('ar', key));
    assert.deepEqual([await wordsOn(page, 'walk'), await wordsOn(page, 'draw')], [say('ar', 'first.walk'), say('ar', 'load.home')]);
    await arrives(page); await isPlace(page, 'draw'); assert.equal(await page.state('plan.rooms.length'), 0, 'a home of one\'s own begins empty'); await page.done();

    // light and language change at once, and the program keeps them
    page = await early({});
    for (const what of ['light', 'language']) await page.clickOn(`[data-do=${what}]`);
    assert.equal(await page.run(shown), 'ar rtl evening'); await page.tidy('changed before the program');
    assert.equal(await wordsOn(page, 'walk'), say('ar', 'first.walk'));
    await arrives(page); await page.until(ready); assert.equal(await page.run(shown), 'ar rtl evening');
    assert.deepEqual([await page.state('design.lighting.time'), await page.run(() => window.planner.page.getState().settings.lang)], ['evening', 'ar']); await page.done();

    // somebody who came to a button with the Tab key is still there
    page = await early({ lang: 'ar' });
    for (let i = 0; i < 9 && await page.run(() => document.activeElement.dataset.do) !== 'draw'; i++) await page.press('Tab');
    await arrives(page);
    assert.deepEqual(await page.run(() => { const e = document.activeElement; return [e.dataset.do, e.matches(':focus-visible')]; }), ['draw', true]);
    await page.press('Enter'); await isPlace(page, 'draw'); await page.done();

    // the program is there, and only the 3D picture is late
    page = await open('', { hold: PICTURE }); await page.until(isRunning);
    await page.clickOn('button', say('en', 'first.walk'));
    assert.deepEqual([await wordsOn(page, 'walk'), await page.run(() => window.planner.page.getState().place)], [say('en', 'load.home'), 'first']);
    page.release(); await page.until(() => window.planner.view.studio?.mode === 'walk', 20000); await page.done();
  });

  await part('own', 'whoever has a home of their own, or a link to one, never sees the home of the sample', async () => {
    const file = openSample('house'), { url } = await linkOf({ ...file, plan: { ...file.plan, name: 'Noor' } }, file.designs[0].id, server.url);
    const isOther = page => page.run(() => [...document.querySelectorAll('.welcome, .still, .pin')].some(e => e.getClientRects().length));
    const isSetUp = (page, lang) => page.until(words => [...document.querySelectorAll('.loading')].some(e => e.innerText === words && e.getClientRects().length && getComputedStyle(e).opacity === '1'), 10000, say(lang, 'load.home'));
    const own = await open('&home=studio'); await own.rename('Noor');
    for (const [address, options, place, rooms] of [
      [new URL(url).hash, { lang: 'ar' }, 'look', file.plan.rooms.length], [new URL(url).hash, DEVICES.phone, 'look', file.plan.rooms.length],
      ['&home=house', DEVICES.phone, 'furnish', file.plan.rooms.length], ['', { beside: own }, 'furnish', openSample('studio').plan.rooms.length],
    ]) {
      const bring = server.hold(PICTURE), page = await open(address, { ...options, hold: PROGRAM }), { lang = 'en' } = options, name = `${place} ${lang} ${address.slice(0, 11)}`;
      await isSetUp(page, lang); assert.equal(await isOther(page), false, `${name}: nothing of the first page`); await page.tidy(name);
      // then the drawing of exactly this home, and then the live picture
      page.release(); await page.until(() => document.querySelector('.flat img')?.naturalWidth > 0);
      const drawing = await page.run(() => decodeURIComponent(document.querySelector('.flat img').src)), names = await page.run(l => window.planner.home.getState().home.rooms.map(r => r.names[l]), lang);
      assert.deepEqual([await page.run(() => window.planner.page.getState().place), names.length], [place, rooms], name);
      assert.ok(names.filter(n => drawing.includes(n)).length > rooms / 2, `${name}: the drawing names its rooms`); assert.equal(await isOther(page), false, name);
      bring(); await page.until(ready); await page.settled(); assert.equal(await isOther(page), false, name);
      assert.deepEqual(page.requests.filter(a => STILL.test(a)), [], `${name}: the picture of the sample was never loaded`);
      await page.done();
    }
    await own.done();
    // everything that openLink() takes for a link: square codes come in capitals, and a messenger may cut off all but the first letter
    for (const address of ['#H1A', '#Q12', '#h', '#q']) {
      const page = await open(address, { hold: PROGRAM });
      await isSetUp(page, 'en'); assert.equal(await isOther(page), false, `${address}: nothing of the first page`);
      await page.done();
    }
  });

  await part('one-home', 'from the still picture to the live one there is a home to see in every moment, and never two different ones', async () => {
    if (!has('engine')) return leftOut('engine');
    for (const options of [{}, { ...DEVICES.phone, lang: 'ar', dark: true, calm: true }, { ...DEVICES['phone-sideways'], width: 667, height: 330 }]) {
      /** In every picture of the screen: how much of the still picture is there, whether the live one has been drawn, and where the sign is. */
      const dress = server.hold(STYLE), page = await open('', { ...options, hold: PROGRAM, before: () => {
        const list = window.moments = [], shows = e => (e && e.getClientRects().length && getComputedStyle(e).backgroundImage !== 'none' ? +getComputedStyle(e).opacity : 0);
        // a message arrives after the picture was painted. In requestAnimationFrame the page may still put something in its place.
        const painted = new MessageChannel();
        painted.port1.onmessage = () => {
          const sign = [...document.querySelectorAll('.pin .sign')].map(e => e.getBoundingClientRect()).find(box => box.width);
          list.push([Math.max(0, ...[...document.querySelectorAll('.still')].map(shows)), window.planner?.view.studio?.drawnFrames ?? 0, sign && [(sign.left + sign.right) / 2, (sign.top + sign.bottom) / 2]]);
        };
        requestAnimationFrame(function next() { painted.port2.postMessage(null); requestAnimationFrame(next); });
      } });
      // as on a slow connection: the words are there before their style sheet, and only the sheet says where they stand
      await page.until(() => document.readyState === 'interactive'); dress(); await page.until(() => window.moments.at(-1)?.[0] === 1);
      page.release(); await page.until(() => window.planner?.page.getState().still === 'gone', 20000);
      const moments = await page.run(() => window.moments), first = moments.findIndex(([still]) => still === 1);
      assert.deepEqual(moments.slice(first).filter(([still, live]) => still < 1 && !live), [], 'a moment without a home');
      // it takes 0.2 seconds, and without a graphics chip there may be no picture in that time
      if (hasChip || options.calm) assert.equal(moments.some(([still, live]) => still > 0 && still < 1 && live), !options.calm, 'the still picture fades away over the live one, but not for somebody who wants less movement');
      const signs = moments.slice(first).map(([, , sign]) => sign), [at] = signs;
      if (has('film')) assert.deepEqual(signs.filter(sign => !sign || Math.hypot(sign[0] - at[0], sign[1] - at[1]) > 2), [], `the sign stays in the gate, at ${at}`);
      await page.done();
    }
  });

  await part('real-windows', 'with the bars of a browser around the page, too, the whole home can be seen beside the words, before and after the program is there', async () => {
    const WINDOWS = {
      desktop: [[1440, 900], [1920, 950], [1536, 730], [1366, 650], [1366, 600], [1280, 540], [1093, 490], [844, 390], [1024, 768], [2560, 1300]],
      phone: [[390, 844], [390, 664], [375, 553], [360, 640], [360, 560], [320, 568], [430, 740], [768, 1024]],
      'phone-sideways': [[844, 390], [844, 330], [667, 330], [800, 280]],
    };
    const signAt = () => document.querySelector(`.pin .sign:lang(${document.documentElement.lang})`)?.getBoundingClientRect().toJSON();
    for (const [device, windows] of Object.entries(WINDOWS)) for (const [width, height] of windows) for (const lang of ['en', 'ar']) {
      const page = await open('', { ...DEVICES[device], width, height, lang, calm: true, hold: PROGRAM }), name = `${width} x ${height} ${lang}`;
      await page.until(isDrawn); await fonts(page); const before = await page.run(signAt);
      // the words come after a second, but their place is known from the start. Without a still picture there is nothing that they could hide.
      const loading = await page.run(() => { const e = document.querySelector(`.loading:lang(${document.documentElement.lang})`); return e.getClientRects().length && document.querySelector('.still') ? e.getBoundingClientRect().toJSON() : null; });
      page.release(); await page.until(isRunning); await page.until(() => window.planner.view.studio?.drawnFrames > 0); await page.settled(); await fonts(page);
      const { home, corners, tape, words, bar } = await page.run(() => {
        const { view: { studio }, home } = window.planner, { bounds: [x0, y0, x1, y1], structure } = home.getState().home;
        const corners = [0, structure.height].flatMap(up => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => studio.toScreen(x, y, up)));
        const box = selector => { const { left, top, right, bottom } = document.querySelector(selector).getBoundingClientRect(); return [left, top, right, bottom]; };
        const [xs, ys] = [0, 1].map(i => corners.map(c => c[i])), tape = (studio.tapes?.corners ?? []).map(({ x, y, z }) => studio.toScreen(x, z, y));
        return { corners, tape, home: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], words: box('.welcome'), bar: box('.mark')[3] };
      });
      const say = [home, words].map(box => box.map(Math.round)).join(' and '), onPhone = device === 'phone';
      assert.ok(words[0] >= 0 && words[1] > bar - 8 && words[2] <= width && words[3] <= height + 10, `${name}: the words stand under the bar, which ends at ${Math.round(bar)}, and in the window: ${say}`);
      const [left, top, right, bottom] = onPhone ? [0, bar, width, words[1]] : lang === 'ar' ? [0, 0, words[0], height] : [words[2], 0, width, height];
      assert.ok(home[0] > left - 1 && home[1] > top - 1 && home[2] < right + 1 && home[3] < bottom + 1, `${name}: the home and the words lie at ${say}`);
      assert.ok(home[2] - home[0] > 0.8 * (right - left) || home[3] - home[1] > 0.6 * (bottom - top), `${name}: the home is as large as it can be, ${say}`);
      for (const [what, points] of Object.entries({ home: corners, tape, sign: before ? cornersOf(before) : [] })) assert.ok(!loading || !points.length || isApart(cornersOf(loading), points), `${name}: "Setting up the home" lies on the ${what}`);
      const sign = await page.run(signAt);
      assert.equal(!!sign, has('film')); if (!sign) { await page.done(); continue; }
      assert.ok(sign.left > 0 && sign.right < width && sign.top > 0 && sign.bottom < bottom, `${name}: the sign in the gate can be read at ${JSON.stringify(sign)}, words at ${words.map(Math.round)}`);
      assert.deepEqual(await page.run(() => {
        const boxes = ['.pin .sign', '.again', '.drag', '.welcome h1', '.mark', '.slip-free'].map(s => [s, document.querySelector(s)]).filter(([, e]) => e?.getClientRects().length).map(([s, e]) => {
          const words = document.createRange(); words.selectNodeContents(e);
          // letters are not as high as their line
          const { left, right, top, bottom, height } = words.getBoundingClientRect(); return [s, { left, right, top: top + height / 5, bottom: bottom - height / 5 }];
        });
        return boxes.flatMap(([one, a], i) => boxes.slice(i + 1).filter(([, b]) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom).map(([other]) => `${one} and ${other}`));
      }), [], `${name}: nothing lies on something else`);
      for (const side of ['left', 'top']) assert.ok(Math.abs(before[side] - sign[side]) < 2, `${name}: the sign stood at ${before[side]} on the still picture and stands at ${sign[side]} on the live one`);
      await page.done();
    }
  }, 300000);

  /** The brightest point of something that can be read, from 0 to 255, as it really is on the screen. */
  const brightest = async (page, selector) => {
    const [x, y, width, height] = await page.run(s => { const box = document.querySelector(s).getBoundingClientRect(); return [box.left, box.top, box.width, box.height].map(Math.round); }, selector);
    const { data } = await page.tell('Page.captureScreenshot', { format: 'png', clip: { x, y, width, height, scale: 1 } }), eye = await chrome.page();
    const most = await eye.run(async picture => {
      const image = new Image(); image.src = `data:image/png;base64,${picture}`; await image.decode();
      const paper = new OffscreenCanvas(image.width, image.height).getContext('2d'); paper.drawImage(image, 0, 0);
      return Math.max(...Array.from({ length: image.height }, (_, line) => Math.max(...paper.getImageData(0, line, image.width, 1).data.filter((_, i) => i % 4 === 0))));
    }, data);
    await eye.close();
    return most;
  };

  await part('without', 'without JavaScript, without a storage, without the program: something sensible to see and to read, and what can be done', async () => {
    for (const device of ['desktop', 'phone']) for (const lang of ['en', 'ar']) {
      const t = key => say(lang, key), view = { ...DEVICES[device], lang }, name = `${device} ${lang}`;
      // JavaScript is switched off: nobody knows the language, so both are there
      let page = await open('', { ...view, prepare: p => p.tell('Emulation.setScriptExecutionDisabled', { value: true }) });
      const words = await readAll(page);
      for (const l of ['en', 'ar']) for (const key of ['first.trust', 'error.script']) assert.ok(words.includes(say(l, key)), `${name}: ${say(l, key)}`);
      assert.deepEqual(await page.run(() => [...document.querySelectorAll('button')].filter(b => b.getClientRects().length).length), 0, 'no button that does nothing');
      const wide = await page.run(() => document.documentElement.scrollWidth - innerWidth); assert.ok(wide <= 0, `${name}: ${wide} pixels wider than the window`);
      if (has('engine')) assert.ok(await page.run(() => [...document.images].some(i => i.naturalWidth > 300)), `${name}: a picture of the home`);
      for (const what of ['h1', '.tip']) assert.ok(await brightest(page, what) > 245, `${name}: nothing lies over the words of ${what}`);
      await page.shot(`without-script-${device}-${lang}.jpg`); await page.done();

      // the program does not arrive
      page = await open('', { ...view, prepare: p => p.tell('Network.setBlockedURLs', { urls: ['*assets/index-*.js'] }) });
      await page.until(w => [...document.querySelectorAll('[role=alert]')].some(e => e.getClientRects().length && e.innerText === w), 10000, t('error.page'));
      assert.ok((await readAll(page)).includes(t('first.trust')), 'the words of the first page stay'); await page.tidy(name); await page.shot(`without-program-${device}-${lang}.jpg`);
      await page.tell('Network.setBlockedURLs', { urls: [] }); page.problems.splice(0);
      await page.clickOn('button', t('error.again')); await page.until(ready, 20000); await page.done();
    }

    // a browser that is older than the program: it stops at something that it does not know
    let page = await open('', { before: () => { delete Object.fromEntries; } });
    await page.until(w => [...document.querySelectorAll('[role=alert]')].some(e => e.getClientRects().length && e.innerText === w), 10000, say('en', 'error.page'));
    assert.ok(page.problems.length); page.problems.splice(0); await page.done();

    // the browser keeps nothing: everything works, and the page says that it cannot save
    page = await open('', { before: () => { for (const name of ['localStorage', 'indexedDB', 'caches']) Object.defineProperty(window, name, { get() { throw new DOMException('denied', 'SecurityError'); } }); } });
    await page.until(ready, 20000); await page.clickOn('[data-do=language]'); assert.equal(await page.run(shown), 'ar rtl day');
    await page.clickOn('button', say('ar', 'first.walk')); await page.until(() => window.planner.view.studio.mode === 'walk');
    await page.clickOn('.modes button', say('ar', 'mode.furnish')); await page.run(() => { const s = window.planner.home.getState(); s.removeFurniture([s.design.furniture[0].id]); });
    await page.until(w => document.querySelector('.state')?.textContent === w, 10000, say('ar', 'bar.unsaved'));
    await page.until(w => document.querySelector('[role=alert]').innerText.includes(w), 10000, say('ar', 'error.storage')); await page.tidy('no storage');
    await page.done();
  });

  await part('slow-phone', 'a slow phone with a slow connection: first words and home, then the buttons, then the live picture', async () => {
    /** The limits for such a phone, in milliseconds. */
    const LIMITS = { words: 1000, still: 1000, live: 2500 };
    const visit = async () => {
      const page = await open('', { ...DEVICES.phone, lang: 'ar', prepare: p => p.slow({ cpu: 4, mbit: 9, latency: 170 }), before: () => {
        window.when = {};
        requestAnimationFrame(function look() {
          const now = Math.round(performance.now()), { when } = window;
          if ([...document.querySelectorAll('h1')].some(h => h.getClientRects().length)) when.words ??= now;
          if (window.planner && !document.documentElement.classList.contains('early')) when.program ??= now;
          if (window.planner?.view.studio?.drawnFrames) when.live ??= now; else requestAnimationFrame(look);
        });
      } });
      await page.until(() => !!window.when.live, 60000);
      const { still, ...when } = await page.run(() => ({ ...window.when, still: Math.round(performance.getEntriesByType('resource').find(r => /tall-day-[\w-]+\.webp$/.test(r.name))?.responseEnd ?? 0) }));
      // Without a graphics chip, as at GitHub, this computer is slow by itself: only the order counts, and its first picture may come with the program.
      assert.ok((hasChip ? when.words < when.program : when.words <= when.program) && when.program < when.live, JSON.stringify(when)); if (has('engine')) assert.ok(still && still < when.live, JSON.stringify({ ...when, still }));
      await page.slow(); await page.done();
      const times = { ...when, ...(has('engine') ? { still } : {}) };
      return { times, late: hasChip ? Object.keys(LIMITS).filter(what => times[what] > LIMITS[what]) : [] };
    };
    // other programs on this computer can only make it slower, so one visit in time is enough
    let { times: when, late } = await visit();
    for (let i = 0; i < 2 && late.length; i++) ({ times: when, late } = await visit());
    assert.deepEqual(late, [], JSON.stringify(when));
    return `words after ${when.words} ms, ${has('engine') ? `still picture after ${when.still} ms, ` : ''}program after ${when.program} ms, live picture after ${when.live} ms`;
  });
}
