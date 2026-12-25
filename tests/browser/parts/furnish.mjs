// Furnishing as people do it: the list, the card of a piece with its yellow signs, paint, and their own pictures and models.
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { gapsOf, shownGaps } from '../../../src/design/gaps.ts';
import { clashes } from '../../../src/design/place.ts';
import { emptyDesign } from '../../../src/design/types.ts';
import { itemName } from '../../../src/export/list.ts';
import { catalogById, partNames } from '../../../src/furniture/catalog.ts';
import { materialsById } from '../../../src/materials/library.ts';
import { along, ARROWS } from '../../../src/page/furnish/moves.ts';
import { piecesFor, thingOf } from '../../../src/page/furnish/pieces.ts';
import { say } from '../../../src/page/texts.ts';
import { homeOf, roomAt } from '../../../src/plan/derive.ts';
import { emptyPlan } from '../../../src/plan/types.ts';
import { roomName, useNames } from '../../../src/plan/words.ts';
import { sizeText } from '../../../src/units.ts';
import { pause } from '../driver.mjs';

const SHIFT = 8, CTRL = 2, LANGS = ['en', 'ar'], cm = metres => Math.round(metres * 100);
/** Without the marks around names that keep both directions of writing apart. */
const plain = text => text.replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();

// --- invented homes ------------------------------------------------------------------------------------------------------

const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const swing = (id, from, to, opens) => ({ id, kind: 'swing', from, to, height: 210, hinge: 'from', opens });
/** A home as a file, with these pieces in it: [kind, x, y, turned by], in centimetres. */
const fileOf = ({ rooms, doors = [], windows = [] }, pieces = []) => {
  const furniture = pieces.map(([catalogId, x, y, rotationY = 0], i) => ({ id: `p${i + 1}`, catalogId, position: [x / 100, catalogById.get(catalogId).mount ?? 0, y / 100], rotationY, size: catalogById.get(catalogId).size }));
  return { plan: { ...emptyPlan(), ceiling: 280, rooms, doors, windows }, designs: [{ ...emptyDesign('d1', ''), furniture }], pictures: {} };
};
/** A living room of 5.60 by 4.30 m, a bedroom, and a bathroom. The door of the bedroom opens into it. */
const FLAT = {
  rooms: [{ id: 'salon', use: 'living', corners: box(0, 0, 560, 430) }, { id: 'sleep', use: 'bedroom', corners: box(575, 0, 915, 430) }, { id: 'wash', use: 'bathroom', corners: box(575, 445, 915, 640) }],
  doors: [swing('front', [60, 430], [160, 430], 'north'), swing('inner', [560, 300], [560, 390], 'east'), swing('wet', [700, 430], [780, 430], 'south')],
  windows: [{ id: 'view', from: [150, 0], to: [400, 0], sill: 90, top: 210 }],
};

// --- invented files --------------------------------------------------------------------------------------------------------

const numbers = (...all) => { const bytes = Buffer.alloc(all.length * 4); all.forEach((n, i) => bytes.writeUInt32LE(n, i * 4)); return bytes; };

/** A picture file. `colour` gives the red, green and blue of a point. A header alone can say that it is much larger than it is. */
function png(width, height, colour, told = [width, height]) {
  const row = width * 3 + 1, points = Buffer.alloc(row * height), head = Buffer.alloc(13);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) points.set(colour(x / width, y / height), y * row + 1 + x * 3);
  told.forEach((n, i) => head.writeUInt32BE(n, i * 4)); head.set([8, 2], 8);
  const chunk = (name, data) => { const body = Buffer.concat([Buffer.from(name), data]); return Buffer.concat([numbers(data.length).swap32(), body, numbers(crc32(body)).swap32()]); };
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(points)), chunk('IEND', Buffer.alloc(0))]);
}
/** Three colours below each other, and beside each of them yellow and violet. So one can see which way round it lies, also when it is repeated. */
const FIELDS = { red: [215, 40, 40], green: [40, 150, 60], blue: [40, 80, 205], yellow: [235, 200, 40], violet: [170, 50, 190] };
const fields = (x, y) => FIELDS[x < 1 / 3 ? ['red', 'green', 'blue'][Math.floor(y * 3)] : x < 2 / 3 ? 'yellow' : 'violet'];
const RIGHT = { red: ['yellow'], green: ['yellow'], blue: ['yellow'], yellow: ['violet'], violet: ['red', 'green', 'blue'] }, BELOW = { red: 'green', green: 'blue', blue: 'red', yellow: 'yellow', violet: 'violet' };
/** What was seen at the points of a grid, from the top: is it this picture, upright and no mirror picture? */
function assertUpright(grid, where) {
  const wrong = grid.flatMap((row, i) => row.flatMap((name, k) => {
    const right = row[k + 1] ?? name, below = grid[i + 1]?.[k] ?? name;
    return (right === name || RIGHT[name].includes(right)) && (below === name || BELOW[name] === below) ? [] : [`${name} at ${k}, ${i}`];
  }));
  assert.deepEqual([wrong, new Set(grid.flat()).size], [[], 5], `${where}\n${grid.map(row => row.join(' ')).join('\n')}`);
}

/** A 3D model file with this inside. */
function glb(inside, bytes = Buffer.alloc(0)) {
  const filled = (data, by) => Buffer.concat([data, Buffer.alloc(-data.length & 3, by)]), words = filled(Buffer.from(JSON.stringify({ asset: { version: '2.0' }, ...inside })), 32), body = filled(bytes, 0);
  return Buffer.concat([numbers(0x46546c67, 2, 28 + words.length + body.length, words.length, 0x4e4f534a), words, numbers(body.length, 0x004e4942), body]);
}
/** A box as a 3D program writes it. Its lower edge is not on the ground, because many files are like that. */
function boxModel([w, h, d]) {
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(i => [i & 1 ? w : 0, (i & 2 ? h : 0) + 1, i & 4 ? d : 0]), sides = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
  const bytes = Buffer.concat([Buffer.from(new Float32Array(corners.flat()).buffer), Buffer.from(new Uint16Array(sides).buffer)]);
  return glb({
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], buffers: [{ byteLength: bytes.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 96 }, { buffer: 0, byteOffset: 96, byteLength: 72 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [0, 1, 0], max: [w, h + 1, d] }, { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR' }],
  }, bytes);
}

export default async function ({ part, open, screens, DEVICES }) {
  /** The page in Furnish, with an invented home in it. */
  const furnish = async (file, lang, device, more = {}) => {
    const page = await open('&home=studio', { ...DEVICES[device], lang, ...more });
    await page.run(f => { window.planner.home.getState().openHome(f); }, file); await page.settled();
    return equip(page, lang, device);
  };
  /** What somebody does with the page who furnishes, and what a check wants to know then. */
  const equip = (page, lang, device) => {
    const small = device !== 'desktop', t = (key, values) => say(lang, key, values);
    /** Everything that a check asks about the home, with its rooms worked out here and not in the page. */
    const see = async () => {
      const { plan, design, selection, past } = await page.run(() => { const { plan, design, selection, past } = window.planner.home.getState(); return { plan, design, selection, past: past.length }; });
      const home = homeOf(plan), pieces = design.furniture, chosen = pieces.find(f => f.id === selection?.id);
      return { plan, design, home, pieces, selection, past, chosen, room: item => roomAt(home, item.position[0], item.position[2])?.id, clashes: item => clashes(item, pieces, home) };
    };
    /** Presses what has exactly this name, with the mouse or with a finger. */
    const tapOn = async (selector, name) => {
      const at = await page.run((s, n) => {
        const nameOf = e => (e.getAttribute('aria-label') ?? e.querySelector('b')?.textContent ?? e.textContent).replace(/[\u2066-\u2069]/g, '').trim();
        const e = [...document.querySelectorAll(s)].find(x => x.getClientRects().length && nameOf(x) === n);
        e?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const r = e?.getBoundingClientRect();
        return r ? [r.left + r.width / 2, r.top + r.height / 2] : null;
      }, selector, plain(name));
      assert.ok(at, `"${name}" is there, as ${selector}`);
      await (small ? page.tap(...at) : page.click(...at)); await page.settled();
    };
    const texts = selector => page.run(s => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length && getComputedStyle(e).visibility === 'visible').map(e => e.textContent), selector).then(all => all.map(plain));
    const nameOf = id => thingOf(id, lang).name;
    /** Opens the list where it has no room of its own, and taps a picture in it. */
    const add = async id => { if (small) { await page.clickOn('.add'); await page.settled(); } await tapOn('.thing', nameOf(id)); };
    /** Types into the search field of the list. */
    const look = async words => { await page.clickOn('.find input'); await page.run(() => { document.activeElement.select(); }); await page.type(words); await page.settled(); };
    /** Shows the furniture of another room: a swiped row on a phone, and a list behind "Other rooms" everywhere else. */
    const otherRoom = async name => {
      if (small) { await page.clickOn('.add'); await page.settled(); }
      if (device !== 'phone') await tapOn('.more', t('furnish.more'));
      await tapOn(':is(.rooms button, .shelves button)', name);
    };
    /** From where people take a piece to where the pointer has to be so that it moves by so many centimetres. */
    const way = async (item, [dx, dy]) => {
      const line = await page.run(({ id, position: [x, foot, y], size: [w, h, d], rotationY }, a, b) => {
        const { studio } = window.planner.view, { left, top } = studio.canvas.getBoundingClientRect(), angle = (rotationY * Math.PI) / 180, [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        const at = (across, up, along) => { const [px, py] = studio.toScreen(x + (across * w * cos + along * d * sin) / 2, y + (along * d * cos - across * w * sin) / 2, foot + up * h); return [px + left, py + top]; };
        const isFree = point => document.elementFromPoint(...point) === studio.canvas, middle = at(0, 0.5, 0), steps = [0, 0.4, -0.4, 0.8, -0.8];
        // a message or a button may lie over the middle of it, and then people take it where it is seen
        const from = isFree(middle) ? middle : steps.flatMap(across => steps.flatMap(along => [0.5, 0.8, 0.2].map(up => at(across, up, along)))).find(point => isFree(point) && studio.pick(...point)?.target.id === id);
        if (!from) return null;
        const floor = studio.floorPoint(...from), to = studio.toScreen(floor[0] + a / 100, floor[1] + b / 100, 0);
        return [from, [to[0] + left, to[1] + top]];
      }, item, dx, dy);
      assert.ok(line, `${item.catalogId} is seen somewhere, so that it can be taken`);
      return line;
    };
    /** Where somebody can press this thing: at one of these points of it. If all of them are hidden, the home is turned a little. */
    const aim = async (id, points) => {
      const at = await page.run(async (wanted, all) => {
        const { studio } = window.planner.view, { left, top } = studio.canvas.getBoundingClientRect(), from = studio.camera();
        for (let turn = 0; turn < 360; turn += 30) {
          if (turn) { await studio.moveCamera({ ...from, azimuth: from.azimuth + turn }, 0); await studio.settled(); }
          for (const [x, y, height] of all) {
            const [px, py] = studio.toScreen(x / 100, y / 100, height / 100), point = [px + left, py + top];
            if (document.elementFromPoint(...point) === studio.canvas && `${studio.pick(...point)?.target.id}.`.startsWith(`${wanted}.`)) return point;
          }
        }
        return null;
      }, id, points);
      assert.ok(at, `${id} can be seen`);
      return at;
    };
    /** One finger that holds something, or tries to. */
    const slide = async ([x0, y0], [x1, y1]) => {
      await page.touch('touchStart', [[x0, y0]]);
      for (let i = 1; i <= 10; i++) { await page.touch('touchMove', [[x0 + ((x1 - x0) * i) / 10, y0 + ((y1 - y0) * i) / 10]]); await pause(16); }
      await page.touch('touchEnd', []); await page.settled();
    };
    const pull = async (item, by) => { const [from, to] = await way(item, by); if (small) await slide(from, to); else { await page.drag(from, to); await page.settled(); } };
    /** Remembers what the page asks the 3D picture to draw, the last of each kind. */
    const watch = () => page.run(() => {
      const { studio } = window.planner.view;
      window.drawn = {};
      for (const name of ['setOutlines', 'setTapes', 'setGhost']) { const real = studio[name].bind(studio); studio[name] = (...all) => { window.drawn[name] = all; return real(...all); }; }
    });
    const drawn = name => page.run(n => window.drawn[n], name);
    /** Goes on with the Tab key until the thing with this name has the focus, as somebody does who has no mouse. */
    const tabTo = async (selector, name, back = false) => {
      for (let i = 0; i < 250; i++) {
        await page.press('Tab', 'Tab', back ? SHIFT : 0);
        if (await page.run((s, n) => {
          const e = document.activeElement, words = e.getAttribute('aria-label') ?? e.labels?.[0]?.textContent ?? e.querySelector('b')?.textContent ?? e.textContent;
          return e.matches(s) && words.replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().startsWith(n);
        }, selector, plain(name))) return;
      }
      assert.fail(`the Tab key does not lead to "${name}"`);
    };
    /** Presses a row that asks for a file, and chooses this one. */
    const give = async (words, file) => {
      if (small && !(await texts('.list, .picker')).length && !(await texts('.materials')).length) { await page.clickOn('.add'); await page.settled(); }
      await page.run(() => { HTMLInputElement.prototype.click = function () { this.dataset.asks = ''; }; });
      await tapOn('.row-b', words); await page.choose('[data-asks]', file);
      await page.run(() => { delete document.querySelector('[data-asks]')?.dataset.asks; });
    };
    /** Looks from the south at a part of the home, and says which colour is seen at each of these points: [x, y, height] in centimetres. */
    const seen = async (points, [x0, y0, x1, y1], elevation) => {
      // the signs with the names of the rooms may lie over what is looked at
      await page.run(() => { document.querySelector('.room-labels').style.visibility = 'hidden'; });
      await page.run((around, up) => { const { studio } = window.planner.view; window.planner.home.getState().select(null); return studio.moveCamera(studio.cameraFor(around, { azimuth: 0, elevation: up }), 0); }, box(x0, y0, x1, y1), elevation); await page.settled();
      const { data } = await page.tell('Page.captureScreenshot', { format: 'png' });
      return page.run(async (shot, all, colours) => {
        const { studio } = window.planner.view, { left, top } = studio.canvas.getBoundingClientRect(), image = new Image(); image.src = `data:image/png;base64,${shot}`; await image.decode();
        const canvas = document.createElement('canvas'), pen = canvas.getContext('2d', { willReadFrequently: true }), by = image.width / innerWidth; canvas.width = image.width; canvas.height = image.height; pen.drawImage(image, 0, 0);
        // light and shadow change how bright a colour is, and less what kind of colour it is
        const kind = ([r, g, b]) => { const least = Math.min(r, g, b), sum = r + g + b - 3 * least || 1; return [r - least, g - least, b - least].map(v => v / sum); }, off = (a, b) => Math.hypot(...kind(a).map((v, i) => v - kind(b)[i]));
        return all.map(([x, y, height]) => {
          const [px, py] = studio.toScreen(x / 100, y / 100, (height ?? 0) / 100), point = pen.getImageData((px + left) * by, (py + top) * by, 1, 1).data;
          if (document.elementFromPoint(px + left, py + top) !== studio.canvas) return 'hidden';
          return Object.keys(colours).reduce((best, name) => (off(colours[name], point) < off(colours[best], point) ? name : best));
        });
      }, data, points, FIELDS);
    };
    /** The same for a grid, row by row from the top. `at` gives the point for two shares from 0 to 1. */
    const seenGrid = async (at, around, elevation, [columns, rows] = [12, 12]) => {
      const names = await seen(Array.from({ length: rows * columns }, (_, i) => at(((i % columns) + 0.5) / columns, (Math.floor(i / columns) + 0.5) / rows)), around, elevation);
      return Array.from({ length: rows }, (_, i) => names.slice(i * columns, (i + 1) * columns));
    };
    /** Where the focus is: the words of the thing, and whether one can see that it is there. */
    const focus = () => page.run(() => { const e = document.activeElement; return { words: e.textContent.replace(/[\u2066-\u2069]/g, ''), seen: e.matches(':focus-visible'), card: !!e.closest('.piece, .paint') }; });
    /** The part of the window that no card and no list covers: left, top, right, bottom. */
    const free = () => page.run(() => { const [top, right, bottom, left] = getComputedStyle(document.documentElement).getPropertyValue('--free').split(' ').map(parseFloat); return [left, top, innerWidth - right, innerHeight - bottom]; });
    // with the button: while somebody writes in a field, the keys belong to the field
    const undoAll = async times => { for (let i = 0; i < times; i++) await page.clickOn('.bar button', plain(t('bar.undo.step', { step: '' })).trim()); await page.settled(); };
    return Object.assign(page, { lang, small, t, see, tapOn, look, otherRoom, texts, nameOf, add, way, aim, slide, pull, watch, drawn, give, seen, seenGrid, tabTo, focus, free, undoAll, words: async () => plain(await page.said()) });
  };
  const moved = (a, b) => [cm(b.position[0] - a.position[0]), cm(b.position[2] - a.position[2])];
  const close = ([x, y], [a, b], most, why) => assert.ok(Math.abs(x - a) <= most && Math.abs(y - b) <= most, `${why}: ${x}, ${y} instead of ${a}, ${b}`);

  // --- the list ------------------------------------------------------------------------------------------------------------

  await part('furnish-add', 'a tap on a picture puts the piece into the room that is in use, free and chosen, and it is one step', async () => {
    for (const lang of LANGS) for (const device of Object.keys(DEVICES)) {
      const page = await furnish(fileOf(FLAT), lang, device), { small } = page, where = `${lang}, ${device}`;
      if (small) { await page.clickOn('.add'); await page.settled(); }
      assert.deepEqual((await page.texts('.thing b')).slice(0, 8), piecesFor('living').slice(0, 8).map(page.nameOf), `${where}: the list begins with the living room`);
      const [w, d] = thingOf('sofa-3', lang).size;
      assert.ok((await page.texts('.tile small')).includes(`${w} × ${sizeText(d, 'cm', lang)}`), `${where}: the picture has the usual size`);
      await page.tapOn('.thing', page.nameOf('sofa-3'));
      const { pieces: [sofa], chosen, past, room, clashes: wrong } = await page.see();
      assert.equal(chosen?.id, sofa.id); assert.equal(sofa.catalogId, 'sofa-3'); assert.equal(room(sofa), 'salon'); assert.deepEqual(wrong(sofa), []); assert.equal(past, 1, 'one step');
      assert.deepEqual(await page.texts('.piece h2'), [page.nameOf('sofa-3')], `${where}: its card is open`);
      assert.equal((await page.texts('.thing')).length > 0, !small, `${where}: the list closes where it has no room of its own`);

      // a room that nobody has touched yet is chosen in the list
      const bedroom = roomName(FLAT, 'sleep', lang);
      await page.otherRoom(bedroom);
      if (device !== 'phone') assert.deepEqual(await page.texts('.list h2:not(.head h2)'), [bedroom]);
      assert.ok(await page.run(() => { const field = document.querySelector('.find'); return field.getBoundingClientRect().top >= field.closest('.sheet').getBoundingClientRect().top; }), `${where}: another room begins at its top, with the search`);
      assert.equal((await page.texts('.thing b'))[0], page.nameOf(piecesFor('bedroom')[0]));
      await page.tapOn('.thing', page.nameOf('bed-single'));
      const later = await page.see();
      assert.equal(later.chosen.catalogId, 'bed-single'); assert.equal(later.room(later.chosen), 'sleep'); assert.deepEqual(later.clashes(later.chosen), []);

      // what is built in stands in the same list, but belongs to the plan
      await page.otherRoom(roomName(FLAT, 'wash', lang));
      await page.tapOn('.thing', page.nameOf('toilet'));
      const { plan, home, selection, past: steps } = await page.see();
      assert.equal(plan.fixtures.length, 1); assert.equal(home.fixtures[0].room, 'wash'); assert.equal(selection.id.split('.')[0], plan.fixtures[0].id); assert.equal(steps, 3);
      await page.undoAll(3);
      const { pieces, plan: { fixtures } } = await page.see(); assert.deepEqual([...pieces, ...fixtures], [], 'and everything can be undone');

      if (device !== 'phone') {
        // also for somebody who has gone very near to something in it
        await page.run((x, y) => { const { studio } = window.planner.view, now = studio.camera(); return studio.moveCamera({ ...now, at: [x, y], distance: now.distance / 2 }, 0); }, 280, 215);
        await page.otherRoom(roomName(FLAT, 'salon', lang));
        const [left, top, right, bottom] = await page.free();
        for (const corner of FLAT.rooms[0].corners) { const [x, y] = await page.at(...corner, 0); assert.ok(x >= left && x <= right && y >= top && y <= bottom, `${where}: the whole room is seen, also its corner at ${corner}`); }
      }
      await page.done();
    }
  });

  await part('furnish-seats', 'seats along the walls go to the room that was chosen in the list, also when nobody has touched that room', async () => {
    const two = { rooms: [{ id: 'salon', use: 'living', corners: box(0, 0, 500, 400) }, { id: 'guests', use: 'guest', corners: box(0, 415, 500, 815) }], doors: [swing('front', [360, 815], [450, 815], 'north')] };
    for (const [lang, device] of [['en', 'desktop'], ['ar', 'phone']]) {
      const page = await furnish(fileOf(two), lang, device), { t } = page;
      await page.otherRoom(roomName(two, 'guests', lang)); await page.tapOn('.thing', t('item.majlis'));
      assert.equal(await page.run(() => window.planner.page.getState().majlisRoom), 'guests', `${lang}, ${device}`);
      await page.done();
    }
  });

  // --- moving --------------------------------------------------------------------------------------------------------------

  await part('furnish-search', 'people find a piece with the word that they use for it, also when it is misspelled, and in either language', async () => {
    const WORDS = {
      en: { sofa: 'sofa-3', soffa: 'sofa-3', couch: 'sofa-3', 'washing mashine': 'washing-machine', كنب: 'sofa-3', toilet: 'toilet' },
      ar: { كنب: 'sofa-3', كنبه: 'sofa-3', صوفا: 'sofa-3', ثلاجه: 'fridge', sofa: 'sofa-3', مرحاض: 'toilet' },
    };
    for (const lang of LANGS) {
      const page = await furnish(fileOf(FLAT), lang, lang === 'en' ? 'desktop' : 'phone');
      if (page.small) { await page.clickOn('.add'); await page.settled(); }
      for (const [word, id] of Object.entries(WORDS[lang])) { await page.look(word); assert.equal((await page.texts('.thing b'))[0], page.nameOf(id), `${lang}: "${word}"`); }
      await page.look('xqzxqz'); assert.deepEqual(await page.texts('.thing'), []); assert.ok((await page.texts('.list, .picker'))[0].includes(page.t('furnish.none')), `${lang}: it says that nothing was found`);
      await page.done();
    }
  });

  await part('furnish-move', 'what is chosen follows the finger, everything else stays where it is, and every pull is one step', async () => {
    for (const device of ['phone', 'phone-sideways']) {
      const page = await furnish(fileOf(FLAT, [['armchair', 200, 220], ['side-table', 420, 300]]), 'en', device), before = await page.see(), [chair, table] = before.pieces;
      await page.pull(chair, [80, 0]);
      assert.deepEqual((await page.see()).pieces, before.pieces, 'a finger that turns the home moves nothing');
      await page.run(() => { window.planner.view.studio.frame(); }); await page.settled();
      const at = await page.at(200, 220, 40);
      await page.tap(...at); await page.settled();
      assert.equal((await page.see()).selection?.id, chair.id, 'a tap chooses');
      await page.pull(chair, [90, 40]);
      const after = await page.see(), next = after.pieces.find(f => f.id === chair.id);
      close(moved(chair, next), [90, 40], 8, 'it follows the finger'); assert.equal(after.past, 1);
      // the table is not chosen: the same finger only turns the home
      await page.pull(table, [-60, 0]);
      const last = await page.see();
      assert.deepEqual(last.pieces, after.pieces, 'and the other piece stays'); assert.equal(last.past, 1);
      await page.done();
    }
    // a mouse may take anything at once
    const page = await furnish(fileOf(FLAT, [['armchair', 200, 220], ['side-table', 420, 300]]), 'en', 'desktop'), [chair] = (await page.see()).pieces;
    await page.pull(chair, [100, -50]);
    const { pieces: [next], chosen, past } = await page.see();
    close(moved(chair, next), [100, -50], 8, 'it follows the mouse'); assert.equal(chosen?.id, chair.id); assert.equal(past, 1);
    const [from, to] = await page.way(next, [0, 60]);
    await page.mouse('mouseMoved', ...from, { button: 'none', buttons: 0 }); await page.mouse('mousePressed', ...from); await page.mouse('mouseMoved', ...to); await pause(60);
    assert.notDeepEqual((await page.see()).pieces[0].position, next.position, 'on its way');
    await page.press('Escape'); await page.mouse('mouseReleased', ...to); await page.settled();
    assert.deepEqual((await page.see()).pieces[0], next, 'Esc puts it back'); assert.equal((await page.see()).past, 1);
    await page.done();
  });

  await part('furnish-keys', 'the keys of the chosen piece: move, turn, copy, remove, and "Undo" has the focus afterwards', async () => {
    const page = await furnish(fileOf(FLAT, [['armchair', 200, 220]]), 'en', 'desktop'), [chair] = (await page.see()).pieces, last = async () => (await page.see()).chosen;
    await page.click(...(await page.at(200, 220, 40))); await page.settled();
    // the picture is seen from the south-east or so: "right" is the direction of the plan that points to the right on the screen
    const right = await page.run(() => { const { azimuth } = window.planner.view.studio.camera(), turn = (Math.round(azimuth / 90) * Math.PI) / 2; return [Math.round(Math.cos(turn)), -Math.round(Math.sin(turn))]; });
    await page.press('ArrowRight'); close(moved(chair, await last()), right.map(v => v * 10), 0, 'an arrow is ten centimetres');
    await page.press('ArrowRight', 'ArrowRight', SHIFT); close(moved(chair, await last()), right.map(v => v * 11), 0, 'with Shift it is one');
    await page.press('KeyR'); assert.equal((await last()).rotationY, 90); await page.press('KeyR', 'R', SHIFT); assert.equal((await last()).rotationY, 105);
    await page.press('KeyD', 'd', CTRL); await page.settled();
    const both = await page.see(); assert.equal(both.pieces.length, 2); assert.notEqual(both.chosen.id, chair.id, 'the copy is chosen'); assert.deepEqual(both.clashes(both.chosen), [], 'and stands beside it');
    await page.press('Delete'); await page.settled();
    assert.deepEqual((await page.see()).pieces.map(f => f.id), [chair.id]); assert.match(await page.words(), new RegExp(`^${plain(page.t('furnish.removed', { name: page.nameOf('armchair') }))}`));
    assert.equal(await page.run(() => document.activeElement.textContent), page.t('bar.undo'), 'the focus is not lost');
    await page.press('Enter'); await page.settled(); assert.equal((await page.see()).pieces.length, 2);
    await page.done();
  });

  await part('furnish-twice', 'two quick clicks bring near what the first one met, and open a door, although the home moves aside for a card in between', async () => {
    for (const device of ['desktop', 'phone']) {
      const page = await furnish(fileOf(FLAT, [['armchair', 200, 220]]), 'en', device), twice = async (id, points) => {
        const at = await page.aim(id, points);
        // a person is quicker than a computer that draws two pictures between the clicks, so its clock stands still for them
        await page.run(() => { const time = performance.now(); performance.now = () => time; });
        for (let i = 0; i < 2; i++) await (page.small ? page.tap : page.click)(...at);
        await page.run(() => { delete performance.now; }); await page.settled();
      };
      const camera = () => page.run(() => window.planner.view.studio.camera()), { distance } = await camera(), leaf = [[110, 430, 100], [80, 430, 150], [140, 430, 150]];
      await twice('front', leaf); assert.deepEqual((await page.see()).design.openDoors, ['front'], `${device}: the door is open`);
      await page.run(() => { window.planner.home.getState().select(null); return window.planner.view.studio.frame(); }); await page.settled();
      await twice('p1', [[200, 220, 40]]); assert.ok((await camera()).distance < distance, `${device}: it is nearer`);
      const [left, top, right, bottom] = await page.free(); close(await page.at(200, 220, 40), [(left + right) / 2, (top + bottom) / 2], 100, `${device}: it stands in the middle of what is free`);
      await page.done();
    }
  });

  await part('furnish-again', 'with Shift a new piece stays on the mouse: three clicks are three pieces and three steps, and Esc ends it', async () => {
    for (const lang of LANGS) {
      const page = await furnish(fileOf(FLAT), lang, 'desktop'), { t } = page, name = page.nameOf('dining-chair'), all = async () => (await page.see()).pieces;
      const shiftClick = async (x, y) => { await page.hover(x, y); for (const type of ['mousePressed', 'mouseReleased']) await page.mouse(type, x, y, { modifiers: SHIFT }); await page.settled(); };
      await page.watch();
      await page.tapOn('.more', t('furnish.more')); await page.tapOn('.shelves button', useNames[lang].dining);
      await shiftClick(...(await page.find('.thing', name)));
      assert.deepEqual(await all(), [], 'it hangs on the mouse and stands nowhere yet'); assert.ok((await page.texts('.list .tip')).includes(plain(t('furnish.again'))), 'the list says how to go on');
      const spots = [[150, 200], [260, 230], [380, 180]];
      for (const [i, [x, y]] of spots.entries()) {
        const at = await page.at(x, y);
        await page.hover(...at); assert.equal((await page.drawn('setGhost'))[0].catalogId, 'dining-chair', 'a pale chair shows where it would stand');
        await shiftClick(...at);
        const pieces = await all(), { past } = await page.see(); assert.equal(pieces.length, i + 1); assert.equal(past, i + 1, 'each is one step');
        close([cm(pieces[i].position[0]), cm(pieces[i].position[2])], [x, y], 8, 'it stands where the mouse was');
      }
      await page.press('Escape'); await page.settled(); assert.deepEqual((await page.drawn('setGhost')).slice(0, 1), [null]);
      await page.click(...(await page.at(300, 330))); await page.settled(); assert.equal((await all()).length, 3, 'nothing hangs on the mouse any more');
      await page.undoAll(1); assert.equal((await all()).length, 2);
      await page.done();
    }
  });

  await part('furnish-drag', 'a picture can be pulled out of the list into the home, and back into the list if it was a mistake', async () => {
    for (const lang of LANGS) {
      const page = await furnish(fileOf(FLAT), lang, 'desktop'), from = await page.find('.thing', page.nameOf('armchair'));
      await page.watch();
      await page.drag(from, await page.at(300, 210)); await page.settled();
      const { pieces: [chair], pieces, chosen, past } = await page.see();
      assert.equal(pieces.length, 1, 'the click at the end of it adds no second one'); assert.equal(chair.catalogId, 'armchair'); assert.equal(chosen?.id, chair.id); assert.equal(past, 1);
      close([cm(chair.position[0]), cm(chair.position[2])], [300, 210], 8, 'it stands where the mouse let it go'); assert.equal((await page.drawn('setGhost'))[0], null);
      // half way there and back again
      const [x, y] = await page.at(420, 210);
      await page.mouse('mouseMoved', ...from, { button: 'none', buttons: 0 }); await page.mouse('mousePressed', ...from); await page.mouse('mouseMoved', x, y); await page.mouse('mouseMoved', x + 4, y);
      assert.equal((await page.drawn('setGhost'))[0]?.catalogId, 'armchair', 'it follows the mouse');
      await page.mouse('mouseMoved', ...from); await page.mouse('mouseReleased', ...from); await page.settled();
      assert.equal((await page.see()).pieces.length, 1); assert.equal((await page.drawn('setGhost'))[0], null, 'nothing is left of it');
      await page.done();
    }
  });

  // --- sizes ---------------------------------------------------------------------------------------------------------------

  await part('furnish-sizes', 'sizes from the page of a shop are typed or pulled on the tape, each is one step, and a wrong number changes nothing', async () => {
    for (const lang of LANGS) for (const device of ['desktop', 'phone']) {
      const page = await furnish(fileOf(FLAT, [['sofa-3', 280, 47.5]]), lang, device), { t, small } = page, size = async () => (await page.see()).pieces[0].size.map(cm);
      await (small ? page.tap : page.click)(...(await page.at(280, 47, 40))); await page.settled();
      const [, height] = await size();
      await page.typeSize(t('furnish.width'), '212'); await page.typeSize(t('furnish.depth'), '88');
      assert.deepEqual(await size(), [212, height, 88]); assert.equal((await page.see()).past, 2);
      // its back stays at the wall: a deeper sofa grows into the room
      const { chosen, clashes: wrong } = await page.see(); assert.equal(cm(chosen.position[2]), 44); assert.deepEqual(wrong(chosen), []);
      await page.typeSize(t('furnish.width'), '0'); assert.deepEqual(await size(), [212, height, 88]);
      assert.deepEqual(await page.texts('.piece .bad'), [plain(t('error.range', { from: sizeText(1, 'cm', lang), to: sizeText(999, 'cm', lang) }))], 'the field says what goes');
      await page.typeSize(t('furnish.width'), '212'); assert.deepEqual(await page.texts('.piece .bad'), []); assert.equal((await page.see()).past, 2, 'the same number again is no step');
      // ten centimetres of the tape are fifty pixels
      const [x, y] = await page.find('.piece .pull'), before = (await page.see()).past;
      if (small) await page.slide([x, y], [x - 100, y]); else await page.drag([x, y], [x - 100, y]);
      await page.settled();
      close([(await size())[0], (await page.see()).past], [232, before + 1], 1, 'pulled to a larger number');
      await page.undoAll(before + 1); assert.deepEqual(await size(), thingOf('sofa-3', lang).size.toSpliced(1, 0, height));
      await page.done();
    }
  });

  await part('furnish-lamp', 'a lamp is lit, dimmed and made warmer: each pull is one step, and a slider begins where its words begin', async () => {
    for (const lang of LANGS) for (const device of ['desktop', 'phone']) {
      const page = await furnish(fileOf(FLAT, [['floor-lamp', 280, 200]]), lang, device), { t, small } = page, where = `${lang}, ${device}`, usual = catalogById.get('floor-lamp').light;
      const { id } = (await page.see()).pieces[0], light = async () => (await page.see()).pieces[0].light, shines = async () => { const { design } = await page.see(); return design.lighting.lamps && (design.furniture[0].light?.on ?? true); };
      await page.run(lamp => { window.planner.home.getState().select({ kind: 'furniture', id: lamp }); }, id); await page.settled();
      await page.tapOn(small ? '.piece .pick' : '.piece summary', small ? page.nameOf('floor-lamp') : t('item.details'));
      assert.equal(await shines(), false, 'by day the lamps are off'); await page.tapOn('.piece .tick', t('lamp.on')); assert.equal(await shines(), true, `${where}: this one is lit`);

      /** Pulls the round handle from where it is to the first or to the last end. In Arabic the first one is on the right. */
      const pullTo = async (name, end) => {
        const { ends: [first, last], share } = await page.run((n, mirrored) => {
          const e = [...document.querySelectorAll('.level input')].find(x => x.getAttribute('aria-label') === n); e.scrollIntoView({ block: 'center' });
          const { left, right, top, height } = e.getBoundingClientRect(), ends = [left + 13, right - 13].map(x => [x, top + height / 2]);
          return { ends: mirrored ? ends.reverse() : ends, share: e.value / e.max };
        }, name, lang === 'ar'), { past } = await page.see();
        await (small ? page.slide : page.drag)([first[0] + (last[0] - first[0]) * share, first[1]], end === 'first' ? first : last); await page.settled();
        assert.equal((await page.see()).past, past + 1, `${where}: one pull is one step`);
      };
      await pullTo(t('lamp.strength'), 'last'); assert.equal((await light()).intensity, usual.intensity * 2, `${where}: twice as bright`);
      await pullTo(t('lamp.strength'), 'first'); assert.equal((await light()).intensity, 0, `${where}: dark`);
      await pullTo(t('lamp.warm'), 'last'); assert.equal((await light()).kelvin, 6500, `${where}: cool`);
      await pullTo(t('lamp.warm'), 'first'); assert.equal((await light()).kelvin, 2200, `${where}: warm`);
      await page.undoAll((await page.see()).past); assert.equal(await light(), undefined);
      await page.done();
    }
  });

  await part('furnish-more', 'more about a piece: its name, angle, price, note, usual size and height above the floor are steps, and what is kept in its place stays there', async () => {
    const written = { en: ['Reading sofa', 'Ask for the grey one', '45', '2450', '135'], ar: ['كنبة القراءة', 'اسأل عن اللون الرمادي', '٤٥', '٢٤٥٠', '135'] };
    for (const lang of LANGS) for (const device of ['desktop', 'phone']) {
      const page = await furnish(fileOf(FLAT, [['sofa-3', 280, 200], ['art-frame', 480, 1.5]]), lang, device), { t, small } = page, where = `${lang}, ${device}`, [name, note, angle, price, up] = written[lang];
      const { design, pieces: [sofa, frame] } = await page.see(), now = async id => (await page.see()).pieces.find(f => f.id === id);
      const step = async act => { const { past } = await page.see(); await act(); await page.settled(); assert.equal((await page.see()).past, past + 1, `${where}: one step`); };
      const write = async (field, text) => { await page.clickOn('.details .lab', t(field)); await page.type(text); };
      const unfold = words => page.tapOn(small ? '.piece .pick' : '.piece summary', small ? words : t('item.details'));
      const choose = async ({ id, catalogId }) => { await page.run(piece => { window.planner.home.getState().select({ kind: 'furniture', id: piece }); }, id); await page.settled(); await unfold(page.nameOf(catalogId)); };

      await choose(sofa);
      await step(() => write('item.name', name)); assert.equal((await now(sofa.id)).name, name); assert.deepEqual(await page.texts('.piece h2'), [name], `${where}: the card has its name`);
      await step(() => page.typeSize(t('item.angle'), angle)); assert.equal((await now(sofa.id)).rotationY, 45);
      const { past } = await page.see(); await page.typeSize(t('item.price'), 'abc'); assert.deepEqual([await page.texts('.piece .bad'), (await page.see()).past], [[plain(t('error.number'))], past], `${where}: that is no price`);
      await step(() => page.typeSize(t('item.price'), price)); assert.equal((await now(sofa.id)).price, 2450); assert.deepEqual(await page.texts('.piece .bad'), []);
      await step(() => page.run(() => { const e = document.querySelector('.details select'); e.value = 'KWD'; e.dispatchEvent(new Event('change', { bubbles: true })); })); assert.equal((await page.see()).design.currency, 'KWD');
      await step(() => write('item.note', note)); assert.equal((await now(sofa.id)).notes, note);
      await step(() => page.typeSize(t('furnish.width'), '240')); await step(() => page.clickOn('.details .btn', t('item.usual'))); assert.deepEqual((await now(sofa.id)).size, sofa.size); assert.deepEqual(await page.texts('.details .btn'), []);

      await step(() => page.tapOn('.details .tick', t('item.lock'))); await unfold(name);
      const { position } = await now(sofa.id); await page.pull(await now(sofa.id), [60, 0]);
      assert.deepEqual([(await now(sofa.id)).position, await page.words()], [position, plain(`${t('item.locked')} ${t('item.unlock')}`)], `${where}: it stays, and the page says why`);
      await step(() => page.tapOn('.told button', t('item.unlock'))); await step(async () => { await page.pull(await now(sofa.id), [60, 0]); }); assert.ok((await now(sofa.id)).position[0] > position[0] + 0.3, `${where}: now it can be moved`);

      await choose(frame); const { past: steps } = await page.see(); await page.typeSize(t('item.up'), '191');
      assert.deepEqual([await page.texts('.piece .bad'), (await page.see()).past], [[plain(t('error.range', { from: sizeText(0, 'cm', lang), to: sizeText(190, 'cm', lang) }))], steps], `${where}: a picture of 90 cm in a room of 280 cm`);
      await step(() => page.typeSize(t('item.up'), up)); assert.equal((await now(frame.id)).position[1], 1.35);
      await page.undoAll((await page.see()).past); const after = await page.see(); assert.deepEqual([after.pieces, after.design.currency], [[sofa, frame], design.currency], `${where}: and all of it is taken back`);
      await page.done();
    }
  });

  await part('furnish-tune', 'all materials: one is found by its name, kept as a favourite, laid as somebody wants it, and taken away again', async () => {
    for (const lang of LANGS) for (const device of ['desktop', 'phone']) {
      const page = await furnish(fileOf(FLAT), lang, device), { t, small } = page, where = `${lang}, ${device}`, tiles = materialsById.get('ceramic-grey').names[lang];
      const paint = async () => (await page.see()).design.surfaces['wash.floor'], { surfaces } = (await page.see()).design, kept = () => page.run(() => window.planner.page.getState().settings.favourites);
      const step = async act => { const { past } = await page.see(); await act(); await page.settled(); assert.equal((await page.see()).past, past + 1, `${where}: one step`); };
      await page.run(() => { window.planner.home.getState().select({ kind: 'surface', id: 'wash.floor' }); }); await page.settled();
      if (small) await page.tapOn('.paint .pick', t('paint.floor'));
      await page.tapOn('.paint .row-b', t('paint.more'));
      await page.clickOn('.materials .find input'); await page.type(tiles); await page.settled();
      await step(() => page.tapOn('.materials .floors button', tiles)); assert.equal((await paint()).materialId, 'ceramic-grey', `${where}: found by its name`);
      await page.clickOn('.materials .find input'); await page.run(() => { document.activeElement.select(); }); await page.press('Backspace'); await page.settled();

      await page.tapOn('.materials .star', `${tiles}: ${t('fav.add')}`); assert.deepEqual((await kept()).materials, ['ceramic-grey']); assert.ok((await page.texts('.materials h3')).includes(plain(t('fav.only'))));
      await page.tapOn('.materials .star', `${tiles}: ${t('fav.drop')}`); assert.deepEqual((await kept()).materials, []);

      await page.tapOn('.materials summary', t('paint.tune'));
      for (const [field, text, key, value] of [['paint.size', '45', 'scale', 0.45], ['paint.turn', '30', 'rotation', 30], ['paint.joint', '5', 'groutWidth', 0.005]]) { await step(() => page.typeSize(t(field), text)); assert.equal((await paint())[key], value, `${where}: ${field}`); }
      await step(() => page.tapOn('.materials .kinds button', t('paint.brick'))); assert.equal((await paint()).pattern, 'brick');
      await step(async () => { await page.clickOn('.materials .code'); await page.run(() => { document.activeElement.select(); }); await page.type('#803020'); await page.press('Enter'); }); assert.equal((await paint()).groutColor, '#803020');
      await step(() => page.tapOn('.materials .row-b', t('paint.back'))); assert.deepEqual((await page.see()).design.surfaces, surfaces, `${where}: as it was at first`);

      // a piece is kept in the same way, and has a place of its own in the list
      await page.press('Escape'); await page.press('Escape'); await page.settled(); if (small) { await page.clickOn('.add'); await page.settled(); }
      const [id] = piecesFor('bathroom'), piece = page.nameOf(id); await page.tapOn('.star', `${piece}: ${t('fav.add')}`); assert.deepEqual((await kept()).items, [id]);
      if (!small) await page.tapOn('.more', t('furnish.more'));
      await page.tapOn(small ? '.rooms button' : '.shelves button', t('fav.only')); assert.deepEqual(await page.texts('.thing b'), [piece], `${where}: the favourites`);
      await page.tapOn('.star', `${piece}: ${t('fav.drop')}`); assert.deepEqual([await page.texts('.thing b'), (await page.texts(':is(.list, .picker) .tip')).includes(plain(t('fav.none')))], [[], true], `${where}: and none`);
      await page.done();
    }
  });

  await part('furnish-steady', 'on a low phone the tape comes with a field and goes with it, and no button slips away from under the finger', async () => {
    for (const lang of LANGS) {
      // an iPhone, with the bars of its browser
      const page = await furnish(fileOf(FLAT, [['sofa-3', 280, 47.5]]), lang, 'phone', { height: 664 }), { t } = page, name = page.nameOf('sofa-3');
      const tapes = async () => (await page.run(() => [...document.querySelectorAll('.pull')].filter(e => e.getClientRects().length).length)), field = t('furnish.width');
      await page.tap(...(await page.at(280, 47, 40))); await page.settled(); assert.equal(await tapes(), 0, 'the home needs the room');
      await page.tapOn('.piece .pick', name); assert.equal((await page.texts('.details')).length, 1, `${lang}: one tap opens the rest`);
      await page.tapOn('.piece .pick', name); assert.equal((await page.texts('.details')).length, 0); assert.equal(await tapes(), 0);
      await page.clickOn('.piece .val'); await page.settled(); assert.equal(await tapes(), 1, `${lang}: the tape comes with ${field}`);
      await page.run(() => { document.activeElement.select(); }); await page.type('212');
      await page.tapOn('.piece .act', t('furnish.turn'));
      const { chosen, past } = await page.see(); assert.deepEqual([cm(chosen.size[0]), chosen.rotationY, past], [212, 90, 2], `${lang}: what was typed counts, and the button as well`); assert.equal(await tapes(), 0);
      // "Done" on the keyboard: the size counts, the tape stays to be pulled, and the next press of a key cannot take anything back
      await page.clickOn('.piece .val'); await page.settled(); await page.run(() => { document.activeElement.select(); }); await page.type('220'); await page.press('Enter'); await page.settled();
      const done = await page.see(); assert.deepEqual([cm(done.chosen.size[0]), done.past, await page.run(() => document.activeElement.tagName), await tapes()], [220, 3, 'H2', 1], `${lang}: "Done"`);
      await page.clickOn('.piece .val'); await page.settled(); await page.tapOn('.piece .ib', t('furnish.close')); assert.deepEqual(await page.texts('.piece'), [], `${lang}: one tap closes it`);
      await page.done();
    }
  });

  await part('furnish-sized', 'after "Place it in …" the next piece gets the sizes that were checked, in that room, and the one after it is an ordinary one', async () => {
    for (const lang of LANGS) for (const device of Object.keys(DEVICES)) {
      const page = await furnish(fileOf(FLAT), lang, device), { t } = page, where = `${lang}, ${device}`, size = { width: 212, depth: 98, height: 81 };
      await page.run(s => { window.planner.page.setState({ sized: { size: s, room: 'sleep' } }); }, size); await page.settled();
      const line = plain(t('furnish.sized', { w: sizeText(212, 'cm', lang), d: sizeText(98, 'cm', lang), h: sizeText(81, 'cm', lang) }));
      assert.ok((await page.texts(':is(.list, .picker) .tip')).includes(line), `${where}: the list is open and says what the size is for`);
      await page.look(page.nameOf('sofa-3')); await page.tapOn('.thing', page.nameOf('sofa-3'));
      const { chosen, room } = await page.see(); assert.deepEqual(chosen.size.map(cm), [212, 81, 98]); assert.equal(room(chosen), 'sleep', where);
      assert.equal(await page.run(() => window.planner.page.getState().sized), null);
      if (page.small) await page.clickOn('.add');
      await page.look(page.nameOf('armchair')); await page.tapOn('.thing', page.nameOf('armchair')); const next = (await page.see()).chosen, [w, d] = thingOf('armchair', lang).size; assert.deepEqual([cm(next.size[0]), cm(next.size[2])], [w, d]);
      await page.done();
    }
  });

  // --- paint ---------------------------------------------------------------------------------------------------------------

  /** What is on a surface, and how often something was changed. */
  const paintOn = (page, ...ids) => page.run(all => { const { design, past } = window.planner.home.getState(); return [...all.map(id => design.surfaces[id] ?? null), past.length]; }, ids);
  const WALLS = ['north', 'east', 'south', 'west'].map(side => `salon.wall.${side}`);
  /** The colour of a dot on the card. */
  const colourOf = (page, name) => page.run(n => document.querySelector(`.paint .colours button[aria-label="${n}"]`).style.getPropertyValue('--c'), say(page.lang, name));

  await part('furnish-paint', 'a wall, a room, the whole home and a ceiling get their colour with the mouse and with a finger, and each is one step', async () => {
    for (const lang of LANGS) for (const device of ['desktop', 'phone']) {
      const page = await furnish(fileOf(FLAT), lang, device), { t, small } = page, where = `${lang}, ${device}`;
      await (small ? page.tap : page.click)(...(await page.at(80, 0, 150))); await page.settled();
      assert.equal((await page.see()).selection?.id, WALLS[0], where); assert.deepEqual(await page.texts('.paint h2'), [t('paint.wall')]);
      const [sage, clay] = [await colourOf(page, 'tone.sage'), await colourOf(page, 'tone.clay')];
      await page.tapOn('.paint .colours button', t('tone.sage'));
      let [north, east, south, west, sleep, past] = await paintOn(page, ...WALLS, 'sleep.wall.north');
      assert.deepEqual([north, east, south, west].map(p => p?.color), Array(4).fill(sage), `${where}: the whole room`); assert.equal(sleep, null); assert.equal(past, 1);
      assert.equal(await page.run(() => { const { backgroundColor } = getComputedStyle(document.querySelector('.mats [aria-pressed="true"] .tone')); return `#${backgroundColor.match(/\d+/g).map(v => Number(v).toString(16).padStart(2, '0')).join('')}`; }), sage.toLowerCase(), `${where}: its tile has the colour too`);
      // only this wall, and a real material on it
      await page.tapOn('.paint .kinds button', t('paint.one')); await page.tapOn('.paint .mats button', t('paint.wood'));
      [north, east, past] = await paintOn(page, ...WALLS.slice(0, 2)); assert.equal(north.materialId, 'wood-oak'); assert.equal(east.materialId, 'paint-white'); assert.equal(past, 2);
      await page.tapOn('.paint .kinds button', t('paint.home')); await page.tapOn('.paint .colours button', t('tone.clay'));
      [east, sleep, past] = await paintOn(page, WALLS[1], 'sleep.wall.north'); assert.deepEqual([east.color, sleep.color], [clay, clay], `${where}: the whole home`); assert.equal(past, 3);

      // a ceiling cannot be clicked from outside
      await page.tapOn('.paint .pick', t('paint.wall')); await page.tapOn('.paint .kinds button', t('paint.ceiling'));
      assert.deepEqual(await page.texts('.paint h2'), [t('paint.ceiling')]);
      await page.tapOn('.paint .kinds button', t('paint.room')); await page.tapOn('.paint .colours button', t('tone.sage'));
      let ceiling; [ceiling, sleep, past] = await paintOn(page, 'salon.ceiling', 'sleep.ceiling'); assert.equal(ceiling.color, sage); assert.equal(sleep, null); assert.equal(past, 4);
      await page.undoAll(4); assert.deepEqual(await paintOn(page, ...WALLS, 'salon.ceiling'), [null, null, null, null, null, 0]);
      await page.done();
    }
  });

  await part('furnish-tab', 'without a mouse: what is chosen in the hidden list opens its card, the card has the focus, a ceiling gets its colour, and Esc leads back', async () => {
    for (const lang of LANGS) {
      const page = await furnish(fileOf(FLAT, [['armchair', 200, 220]]), lang, 'desktop'), { t } = page, room = roomName(FLAT, 'salon', lang);
      await page.tabTo('.quiet', room); await page.press('Enter'); await page.settled();
      assert.deepEqual(await page.focus(), { words: t('paint.floor'), seen: true, card: true }, 'the card of the floor');
      await page.tabTo('.pick', t('paint.floor')); await page.press('Enter'); await page.settled();
      await page.tabTo('.kinds button', t('paint.ceiling')); await page.press('Enter'); await page.settled();
      assert.equal((await page.see()).selection.id, 'salon.ceiling'); assert.equal((await page.focus()).words, t('paint.ceiling'), 'the focus stays in the choice');
      await page.tabTo('.paint .colours button', t('tone.sage')); await page.press('Enter');
      assert.deepEqual((await paintOn(page, 'salon.ceiling')).map(p => p.color ?? p), [await colourOf(page, 'tone.sage'), 1]);
      // the list of all materials lies over the card, and Esc takes away one after the other
      await page.tabTo('.paint .row-b', t('paint.more')); await page.press('Enter'); await page.until(() => !!document.activeElement.closest('.materials'));
      await page.press('Escape'); await page.settled(); assert.deepEqual([await page.texts('.materials'), await page.focus()], [[], { words: t('paint.more'), seen: true, card: true }], 'back on the card, where the list was opened');
      await page.press('Escape'); await page.settled();
      assert.deepEqual(await page.texts('.paint'), []); assert.ok((await page.focus()).words.startsWith(room), 'back in the hidden list'); assert.ok((await page.focus()).seen);

      // a piece is chosen the same way, and now its arrows move it
      await page.tabTo('.quiet', page.nameOf('armchair')); await page.press('Enter'); await page.settled();
      assert.deepEqual(await page.focus(), { words: page.nameOf('armchair'), seen: true, card: true });
      await page.press('ArrowUp'); assert.equal((await page.see()).past, 2);
      // a field inside a frame shows the focus with this frame, and not with a second one in it
      const frames = async () => assert.deepEqual(await page.run(() => { const field = document.activeElement, { outlineWidth, boxShadow } = getComputedStyle(field); return [getComputedStyle(field.closest('.val, .find')).outlineWidth, outlineWidth, boxShadow]; }), ['2px', '0px', 'none']);
      await page.tabTo('.piece input', t('furnish.width')); await frames(); await page.type('77'); await page.press('Enter'); assert.equal(cm((await page.see()).chosen.size[0]), 77);
      await page.tabTo('.find input', t('furnish.find'), true); await frames();
      await page.done();
    }
  });

  // --- own things ------------------------------------------------------------------------------------------------------------

  let folder;
  const file = async (name, bytes) => { folder ??= await mkdtemp(join(process.env.WORK ?? tmpdir(), 'furnish-')); const path = join(folder, name); await writeFile(path, bytes); return path; };

  await part('furnish-picture', 'an own picture hangs on the wall that was clicked: upright, with its proportions, and as wide as somebody says', async () => {
    const photo = await file('photo.png', png(1200, 900, fields));
    for (const lang of LANGS) for (const device of ['desktop', 'phone']) {
      const page = await furnish(fileOf(FLAT), lang, device), { t, small } = page, where = `${lang}, ${device}`;
      await page.give(t('more.own.picture'), photo);
      await page.until(words => document.querySelector('.message')?.innerText.includes(words), 8000, t(small ? 'own.hang.touch' : 'own.hang'));
      assert.equal((await page.see()).pieces.length, 0); assert.deepEqual(await page.texts('.picker'), [], `${where}: the home can be seen`);
      await (small ? page.tap : page.click)(...(await page.at(90, 0, 150))); await page.settled();
      const { pieces: [picture], chosen, past, clashes: wrong } = await page.see(), [w, h] = picture.size.map(cm);
      assert.equal(picture.catalogId, 'art-frame'); assert.equal(chosen?.id, picture.id); assert.equal(past, 1, 'one step'); assert.deepEqual(wrong(picture), []);
      close([cm(picture.position[0]), cm(picture.position[2])], [90, 0], 4, `${where}: on the wall that was clicked`); assert.equal(await page.words(), '', 'the page asks no longer');
      assert.ok(Math.abs((w - 4) / (h - 4) - 4 / 3) < 0.02, `${where}: ${w} by ${h} is as wide as the photo`);
      await page.typeSize(t('furnish.width'), '120'); const [wide, high] = (await page.see()).pieces[0].size.map(cm); assert.equal(wide, 120); assert.equal(high, 91, 'and higher with it');
      const [x, bottom] = (await page.see()).pieces[0].position.map(cm), whole = await page.seenGrid((a, b) => [x + (a - 0.5) * 116, 3, bottom + 2 + (1 - b) * 87], [-100, -200, 300, 200], 45);
      assertUpright(whole, where); assert.deepEqual([whole[0][0], whole[0].at(-1), whole.at(-1)[0]], ['red', 'violet', 'blue'], `${where}: all of it, once`);
      await page.done();
    }
  });

  await part('furnish-image', 'an own picture as a material: on a wall, on the floor and on a piece it lies the right way round and in its real width', async () => {
    const photo = await file('tile.png', png(900, 600, fields));
    for (const lang of LANGS) for (const device of ['desktop', 'phone']) {
      const flat = fileOf(FLAT, [['coffee-table', 300, 200], ['tall-cabinet', 440, 120]]); flat.designs[0].furniture[0].size = [0.6, 0.38, 1.1];
      const page = await furnish(flat, lang, device), { t, small } = page, where = `${lang}, ${device}`;
      const choose = async (target, words) => {
        await page.run(s => { window.planner.home.getState().select(s); }, target); await page.settled();
        if (small) await page.tapOn('.sheet .pick', words);
        const { past } = await page.see();
        if (target.kind === 'surface') await page.tapOn('.paint .row-b', t('paint.more')); else { if (!small) await page.tapOn('.piece summary', t('item.details')); await page.clickOn('.details .row-b', partNames[target.part][lang]); await page.settled(); }
        await page.give(t('paint.image'), photo);
        await page.until(n => window.planner.home.getState().past.length > n, 8000, past); await page.settled();
      };
      /** Three points in each colour, and a third of the next picture: it has to be the same again after so many centimetres. */
      const assertWide = async (wide, high, at, around, elevation) => {
        const grid = await page.seenGrid((a, b) => at((a * wide * 4) / 3, (b * high * 4) / 3), around, elevation);
        assertUpright(grid, where); assert.deepEqual(grid.map(row => row.slice(9)), grid.map(row => row.slice(0, 3)), `${where}: it is ${wide} cm wide`); assert.deepEqual(grid.slice(9), grid.slice(0, 3), `${where}: and ${high} high`);
      };
      await choose({ kind: 'surface', id: 'salon.wall.north' }, t('paint.wall')); await page.typeSize(t('paint.image.width'), '60');
      assert.equal((await paintOn(page, 'salon.wall.north'))[0].textureSize, 0.6); await assertWide(60, 40, (x, y) => [x, 0, 120 - y], [-100, -150, 200, 150], 45);
      await choose({ kind: 'surface', id: 'salon.floor' }, t('paint.floor')); await page.typeSize(t('paint.image.width'), '80');
      await assertWide(80, 160 / 3, (x, y) => [80 + x, 160 + y], [0, 100, 250, 350], 70);

      // on a piece it is as wide as the piece, and in the middle
      const [table, cabinet] = (await page.see()).pieces, top = table.position[1] + table.size[1], { y: middle } = catalogById.get('tall-cabinet').build(cabinet.size, 0).find(body => body.part === 'doors');
      await choose({ kind: 'furniture', id: table.id, part: 'top' }, page.nameOf('coffee-table'));
      assertUpright(await page.seenGrid((a, b) => [300 + (a - 0.5) * 56, 200 + (b - 0.5) * 37, cm(top)], [220, 120, 380, 270], 70), `${where}: on a table`);
      await choose({ kind: 'furniture', id: cabinet.id, part: 'doors' }, page.nameOf('tall-cabinet'));
      assertUpright(await page.seenGrid((a, b) => [440 + (a - 0.5) * 42, 120 + cm(cabinet.size[2]) / 2, cm(middle) - (b - 0.5) * 38], [240, -100, 640, 300], 45), `${where}: on a door`);
      await page.done();
    }
  });

  await part('furnish-model', 'an own 3D model stands in the room in the size of its file, with the name of the file, and can be made smaller', async () => {
    const model = await file('Reading chair.glb', boxModel([0.72, 0.94, 0.81]));
    for (const lang of LANGS) for (const device of ['desktop', 'phone']) {
      const page = await furnish(fileOf(FLAT), lang, device), { t } = page, where = `${lang}, ${device}`;
      await page.give(t('more.own.model'), model); await page.until(() => window.planner.home.getState().design.furniture.length, 15000); await page.settled();
      const { pieces: [chair], chosen, past, room, clashes: wrong } = await page.see();
      assert.equal(chair.catalogId, 'own-model'); assert.equal(chosen?.id, chair.id); assert.deepEqual(chair.size.map(cm), [72, 94, 81], where); assert.equal(chair.name, 'Reading chair');
      assert.equal(room(chair), 'salon'); assert.deepEqual(wrong(chair), []); assert.equal(chair.position[1], 0, 'it stands on the floor'); assert.equal(past, 1);
      assert.deepEqual(await page.texts('.piece h2'), ['Reading chair']); assert.deepEqual(await page.texts('.picker'), [], `${where}: the home can be seen`);
      await page.typeSize(t('furnish.width'), '60'); assert.deepEqual((await page.see()).pieces[0].size.map(cm), [60, 94, 81]);
      await page.undoAll(2); assert.deepEqual((await page.see()).pieces, []);
      await page.done();
    }
  });

  await part('furnish-refused', 'a file that is too large, broken or something else than its name says is refused in words, quickly, and nothing in the home changes', async () => {
    const photo = png(400, 300, fields), model = boxModel([1, 1, 1]), needs = more => glb({ meshes: [{}], ...more });
    const files = [
      ['more.own.picture', 'own.large', await file('photo-of-25-mb.png', Buffer.concat([photo, Buffer.alloc(24_000_001)]))],
      ['more.own.picture', 'own.picture.wrong', await file('half.png', photo.subarray(0, 40))],
      ['more.own.picture', 'own.picture.wrong', await file('page.png', Buffer.from('<!doctype html><title>no picture</title><script>window.hacked = 1</script>'))],
      ['more.own.picture', 'own.picture.wrong', await file('billion-points.png', png(10, 10, fields, [40000, 40000]))],
      ['more.own.picture', 'own.picture.wrong', await file('empty.jpg', Buffer.alloc(0))],
      ['more.own.model', 'own.large', await file('scan-of-25-mb.glb', Buffer.concat([model, Buffer.alloc(24_000_001)]))],
      ['more.own.model', 'own.model.wrong', await file('photo.glb', photo)],
      ['more.own.model', 'own.model.wrong', await file('half.glb', model.subarray(0, model.length - 40))],
      ['more.own.model', 'own.model.packed', await file('packed.glb', needs({ extensionsRequired: ['KHR_draco_mesh_compression'] }))],
      ['more.own.model', 'own.model.parts', await file('parts.glb', needs({ images: [{ uri: 'https://example.org/wood.png' }] }))],
      ['more.own.model', 'own.model.heavy', await file('heavy.glb', needs({ accessors: [{ count: 9_000_000 }] }))],
    ];
    for (const lang of LANGS) for (const device of ['desktop', 'phone']) {
      const page = await furnish(fileOf(FLAT, [['armchair', 200, 220]]), lang, device), { t } = page, before = await page.file();
      for (const [row, key, path] of files) {
        const from = Date.now();
        await page.run(() => { window.planner.page.setState({ message: null }); }); await page.give(t(row), path);
        await page.until(words => document.querySelector('.message')?.innerText.includes(words), 5000, t(key, { n: 24 }));
        assert.ok(Date.now() - from < 3000, `${path} is refused quickly`); assert.ok(await page.run(() => !!document.querySelector('[role="alert"] .message')), 'it is said at once');
      }
      assert.equal(await page.file(), before); assert.equal((await page.see()).past, 0); assert.equal(await page.run(() => window.hacked), undefined);
      // the next file works again
      await page.give(t('more.own.model'), await file('good.glb', model)); await page.until(() => window.planner.home.getState().design.furniture.length === 2, 15000);
      page.problems.splice(0); // the browser itself writes down which picture it could not read
      await page.done();
    }
  });

  await part('furnish-colour', 'a colour of one\'s own: typed as a code, kept for the next wall, and a code that is none is said and changes nothing', async () => {
    for (const lang of LANGS) for (const device of ['desktop', 'phone']) {
      const page = await furnish(fileOf(FLAT, [['sofa-3', 280, 47.5]]), lang, device), { t, small } = page, where = `${lang}, ${device}`;
      const typeCode = async code => { await page.clickOn('.colour-field .code'); await page.run(() => { document.activeElement.select(); }); await page.type(code); await page.press('Enter'); await page.settled(); };
      await (small ? page.tap : page.click)(...(await page.at(80, 0, 150))); await page.settled();
      await page.tapOn('.paint .colours button', t('paint.own'));
      await typeCode('green'); assert.deepEqual(await page.texts('.paint .bad'), [plain(t('paint.code.wrong'))], where); assert.deepEqual(await paintOn(page, WALLS[0]), [null, 0]);
      await typeCode('#7A8F69'); assert.deepEqual(await page.texts('.paint .bad'), []);
      const [north, past] = await paintOn(page, WALLS[0]); assert.equal(north.color, '#7a8f69'); assert.equal(past, 1);
      // the sofa gets the same colour, and nobody has to remember the code
      await (small ? page.tap : page.click)(...(await page.at(280, 47, 40))); await page.settled();
      if (small) await page.tapOn('.piece .pick', page.nameOf('sofa-3'));
      await page.tapOn('.piece .colours button', '#7A8F69');
      const { chosen, past: steps } = await page.see(); assert.ok(Object.values(chosen.materials).some(m => m.color === '#7a8f69'), where); assert.equal(steps, 2);
      await page.undoAll(2); assert.deepEqual((await page.see()).pieces[0].materials, undefined); assert.deepEqual(await paintOn(page, WALLS[0]), [null, 0]);
      await page.done();
    }
  });

  // --- the red line ----------------------------------------------------------------------------------------------------------

  await part('furnish-clash', 'what does not fit gets a red line and words that name what is in the way, and both go with the trouble', async () => {
    for (const lang of LANGS) for (const device of ['desktop', 'phone']) {
      const page = await furnish(fileOf(FLAT, [['armchair', 200, 220], ['bookshelf', 420, 120]]), lang, device), { small, t } = page, [chair, shelf] = (await page.see()).pieces;
      const red = async () => ((await page.drawn('setOutlines'))?.[0] ?? []).filter(o => o.tone === 'wrong').length, sign = () => page.texts('.pin .sign.no'), where = `${lang}, ${device}`;
      await page.watch();
      await (small ? page.tap : page.click)(...(await page.at(200, 220, 40))); await page.settled();
      assert.deepEqual([await page.texts('.piece .wrong'), await sign(), await red()], [[], [], 0], `${where}: nothing is wrong yet`);
      const bringTo = async (x, y) => { const item = (await page.see()).pieces.find(f => f.id === chair.id); await page.pull(item, [x - cm(item.position[0]), y - cm(item.position[2])]); };
      await bringTo(420, 125);
      assert.deepEqual(await page.texts('.piece .wrong b'), [t('furnish.nofit')], where); assert.deepEqual(await page.texts('.piece .wrong span'), [t('furnish.clash.help'), plain(t('furnish.clash.with', { what: itemName(shelf, lang) }))]);
      assert.deepEqual([await sign(), await red()], [[t('furnish.nofit')], 1]);
      assert.deepEqual(await page.texts('.add'), [], `${where}: first this has to be solved`);
      assert.equal((await page.texts('.piece .three .size')).length, small ? 0 : 3); assert.equal((await page.texts('.piece .act')).length, 3);
      await bringTo(200, 220);
      assert.deepEqual([await page.texts('.piece .wrong'), await sign(), await red()], [[], [], 0], `${where}: the words go with the trouble`);
      // before the front door, inside the quarter circle that its leaf needs
      await bringTo(115, 372);
      assert.deepEqual(await page.texts('.piece .wrong b'), [t('furnish.door')], where); assert.equal((await page.texts('.piece .wrong span'))[1], plain(t('furnish.clash.with', { what: homeOf((await page.see()).plan).doorsById.get('front').names[lang] })));
      assert.deepEqual([await sign(), await red()], [[t('furnish.door')], 1]);
      assert.deepEqual((await page.see()).pieces.find(f => f.id === shelf.id), shelf, 'nothing else has moved');
      // no place in this room helps a piece that is taller than the room. Only another size does, so the fields stay
      await bringTo(200, 220); await page.typeSize(t('furnish.height'), '281'); await page.settled();
      assert.deepEqual([await page.texts('.piece .wrong b'), await page.texts('.piece .wrong span')], [[t('furnish.nofit')], [plain(t('furnish.clash.with', { what: t('paint.ceiling') }))]], where);
      assert.deepEqual([await sign(), await red()], [[t('furnish.nofit')], 1]);
      await page.typeSize(t('furnish.height'), '280'); await page.settled(); assert.deepEqual([await page.texts('.piece .wrong'), await sign(), await red()], [[], [], 0], `${where}: it may touch the ceiling`);
      await page.done();
    }
  });

  await part('furnish-signs', 'two yellow tapes: each sign has the number of the engine, and they lie along the last movement', async () => {
    for (const lang of LANGS) for (const device of ['desktop', 'phone']) {
      const page = await furnish(fileOf(FLAT, [['sofa-2', 280, 200], ['side-table', 480, 200]]), lang, device), [sofa] = (await page.see()).pieces;
      const signs = async () => (await page.texts('.pin .sign.measure')).sort(), numbers = async (item, along) => { const { pieces, home } = await page.see(); return shownGaps(gapsOf(item, pieces, home), along).map(g => sizeText(g.cm, 'cm', lang)).sort(); };
      await page.watch();
      await (page.small ? page.tap : page.click)(...(await page.at(280, 200, 40))); await page.settled();
      const first = await signs();
      assert.equal(first.length, 2, 'two signs'); assert.deepEqual(first, await numbers(sofa, null));
      assert.equal((await page.drawn('setTapes'))[0].length, 2);
      await page.pull(sofa, [0, 40]);
      const next = (await page.see()).pieces[0], second = await signs();
      assert.equal(second.length, 2); assert.deepEqual(second, await numbers(next, 'y'), 'now they lie from north to south'); assert.notDeepEqual(second, first);
      await page.press('Escape'); await page.settled(); assert.deepEqual([await signs(), await page.drawn('setTapes')], [[], [[]]], 'they belong to the chosen piece');
      await page.done();
    }
  });

  await part('furnish-flat', 'without 3D everything goes on the drawing: a piece is added, pulled, turned red before a door, and the floor gets its colour', async () => {
    for (const lang of LANGS) for (const device of ['desktop', 'phone']) {
      const page = await furnish(fileOf(FLAT), lang, device, { webgl: false }), { t, small } = page, where = `${lang}, ${device}`;
      await page.add('armchair');
      const { chosen: chair, clashes: wrong, room } = await page.see(); assert.equal(room(chair), 'salon'); assert.deepEqual(wrong(chair), []);
      /** Where a point of the plan is on the drawing now. It moves aside when a card opens or closes. */
      const at = (x, y) => page.run((a, b) => {
        const image = document.querySelector('.flat img'), box = image.getBoundingClientRect(), [left, top, width] = /viewBox="([^"]*)"/.exec(decodeURIComponent(image.src))[1].split(' ').map(Number);
        return [box.left + ((a - left) * box.width) / width, box.top + ((b - top) * box.width) / width];
      }, x, y);
      const now = async () => (await page.see()).chosen, pullTo = async (x, y) => { const { position } = await now(), way = [await at(cm(position[0]), cm(position[2])), await at(x, y)]; if (small) await page.slide(...way); else await page.drag(...way); await page.settled(); };
      await pullTo(200, 200); close([cm((await now()).position[0]), cm((await now()).position[2])], [200, 200], 8, `${where}: it follows on the drawing`); assert.equal((await page.see()).past, 2);
      assert.deepEqual([await page.texts('.piece .wrong'), await page.run(() => document.querySelectorAll('.over .blocked').length)], [[], 0]);
      await pullTo(115, 372);
      assert.deepEqual(await page.texts('.piece .wrong b'), [t('furnish.door')], where); assert.deepEqual(await page.texts('.on-drawing .sign.no'), [t('furnish.door')]);
      assert.equal(await page.run(() => document.querySelectorAll('.over .blocked').length), 2, 'a red line around it, and the floor that the door needs');
      await page.undoAll(1); assert.deepEqual(await page.texts('.piece .wrong'), []);
      // the first press beside a piece only says that it is done, the second one is for the floor
      for (const [x, y] of [[460, 90], [400, 330]]) { await (small ? page.tap : page.click)(...(await at(x, y))); await page.settled(); }
      assert.deepEqual(await page.texts('.paint h2'), [t('paint.floor')], where); await page.tapOn('.paint .mats button', t('paint.stone')); assert.ok((await paintOn(page, 'salon.floor'))[0]);
      await page.done();
    }
  });

  await part('furnish-fast', 'the list opens, and finds what somebody types, in two tenths of a second', async () => {
    for (const device of ['desktop', 'phone']) {
      const page = await furnish(fileOf(FLAT), 'en', device), times = await page.run(async small => {
        const { page: state } = window.planner, frame = () => new Promise(requestAnimationFrame), things = () => document.querySelectorAll('.thing').length, press = selector => { document.querySelector(selector).click(); };
        const search = text => { const field = document.querySelector('.find input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, text); field.dispatchEvent(new Event('input', { bubbles: true })); };
        /** Milliseconds from the press until the pictures are on the screen. The best of three, because this computer has other work to do as well. */
        const time = async (act, isThere, back) => {
          let best = Infinity;
          for (let i = 0; i < 3; i++) {
            const from = performance.now(); act();
            while (!isThere()) await frame();
            await frame(); await frame(); best = Math.min(best, performance.now() - from);
            back(); await frame(); await frame();
          }
          return best;
        };
        const open = () => { if (small) press('.add'); else state.setState({ place: 'furnish' }); }, close = () => { if (small) press('.picker .ib'); else state.setState({ place: 'walk' }); };
        if (!small) { close(); await frame(); await frame(); }
        const opens = await time(open, things, close); open(); await frame(); await frame();
        const usual = things(); return { opens, finds: await time(() => { search('a'); }, () => things() && things() !== usual, () => { search(''); }) };
      }, page.small);
      for (const [name, time] of Object.entries(times)) assert.ok(time < 200, `${device}, ${name}: ${Math.round(time)} ms`);
      await page.done();
    }
  });

  // --- three homes ---------------------------------------------------------------------------------------------------------------

  /** What somebody does with a piece, with a mouse or with one finger. Nothing else in the home may move, and nothing is counted twice. */
  const stepByStep = page => {
    const { t, small } = page, others = async () => { const { pieces, chosen } = await page.see(); return pieces.filter(f => f.id !== chosen?.id); };
    const hands = {
      steps: 0, one: async act => { const before = await others(), { past } = await page.see(); await act(); assert.deepEqual(await others(), before, 'nothing else has moved'); assert.equal((await page.see()).past, past + 1, 'one step'); hands.steps += 1; },
      add: async kind => { await page.add(kind); hands.steps += 1; const { chosen, past } = await page.see(); assert.equal(chosen.catalogId, kind); assert.equal(past, hands.steps); },
      turn: async degrees => { while (((await page.see()).chosen.rotationY - degrees) % 360) await hands.one(() => page.tapOn('.piece .act', t('furnish.turn'))); },
      bring: async (x, y) => {
        const away = async () => { const { position } = (await page.see()).chosen; return [x - cm(position[0]), y - cm(position[2])]; };
        // nobody is right to the centimetre at once
        for (let i = 0; i < 4 && Math.hypot(...(await away())) > 6; i++) { const by = await away(), { chosen } = await page.see(); await hands.one(() => page.pull(chosen, by)); }
        close(await away(), [0, 0], 8, 'it came to its place');
      },
      size: (name, size) => hands.one(() => page.typeSize(t(`furnish.${name}`), String(size))),
      colour: name => hands.one(() => page.tapOn('.piece .colours button', t(name))),
      choose: async ({ position: [x, h, y], size, id }) => { await (small ? page.tap : page.click)(...(await page.at(cm(x), cm(y), cm(h + size[1] * 0.7)))); await page.settled(); assert.equal((await page.see()).chosen?.id, id); },
    };
    return hands;
  };
  /** Everything stands in its room, nothing in the way of anything, and all of it can be taken back. */
  const assertFurnished = async (page, id, kinds, steps) => {
    const { pieces, room, clashes: wrong, past } = await page.see();
    assert.deepEqual(pieces.map(f => f.catalogId), kinds); assert.deepEqual(pieces.map(room), kinds.map(() => id)); assert.deepEqual(pieces.flatMap(f => wrong(f).map(c => `${f.catalogId}: ${c.kind} ${c.id}`)), []);
    if (steps !== undefined) assert.equal(past, steps);
    await page.undoAll(past); assert.deepEqual((await page.see()).pieces, []);
  };

  await part('furnish-mouse', 'a living room with a big sofa is furnished with the mouse', async () => {
    for (const lang of LANGS) {
      const page = await furnish(fileOf(FLAT), lang, 'desktop'), hands = stepByStep(page);
      for (const [kind, x, y, turned] of [['rug', 330, 200, 0], ['sofa-l', 88, 135, 90], ['coffee-table-round', 300, 200, 0], ['tv-unit', 540, 150, 270], ['armchair', 330, 340, 180], ['floor-lamp', 25, 305, 0], ['plant', 440, 395, 0]]) {
        await hands.add(kind); await hands.turn(turned); await hands.bring(x, y);
        if (kind === 'sofa-l') { await hands.size('width', 285); await hands.size('depth', 180); await hands.colour('tone.slate'); }
        await page.press('Escape');
      }
      await page.shot(`home-mouse-${lang}`);
      await assertFurnished(page, 'salon', ['rug', 'sofa-l', 'coffee-table-round', 'tv-unit', 'armchair', 'floor-lamp', 'plant'], hands.steps);
      await page.done();
    }
  }, 180000);

  await part('furnish-finger', 'a small bedroom where nothing fits at first is furnished with one finger', async () => {
    const nook = { rooms: [{ id: 'nook', use: 'bedroom', corners: box(0, 0, 270, 300) }, { id: 'way', use: 'hall', corners: box(0, 310, 270, 430) }], doors: [swing('door', [170, 300], [250, 300], 'north'), swing('front', [0, 330], [0, 420], 'east')], windows: [{ id: 'light', from: [40, 0], to: [160, 0], sill: 90, top: 210 }] };
    for (const lang of LANGS) {
      // an iPhone, with the bars of its browser
      const page = await furnish(fileOf(nook), lang, 'phone', { height: 664 }), { t } = page, hands = stepByStep(page), red = () => page.texts('.piece .wrong b'), inTheWay = async () => (await page.texts('.piece .wrong span'))[1];
      await page.run(() => { window.planner.home.getState().select({ kind: 'surface', id: 'nook.floor' }); }); await page.settled(); await page.tapOn('.paint .ib', t('furnish.close'));
      await hands.add('bed-king'); await hands.turn(0); await hands.bring(93, 108); assert.deepEqual(await red(), [], `${lang}: the largest bed just fits`);
      const bed = (await page.see()).chosen;
      await hands.add('wardrobe-3'); await hands.turn(270); await hands.bring(240, 160);
      assert.deepEqual(await red(), [t('furnish.door')], `${lang}: beside it the wardrobe stops the door`);
      await hands.one(() => page.tapOn('.piece .act', t('furnish.remove')));
      await hands.add('wardrobe-2'); await hands.turn(270); await hands.bring(240, 60); assert.deepEqual(await red(), [], 'a smaller one does not');
      await hands.add('nightstand'); await hands.turn(0); await hands.bring(185, 25);
      assert.deepEqual(await red(), [t('furnish.nofit')]); assert.equal(await inTheWay(), plain(t('furnish.clash.with', { what: page.nameOf('bed-king') })), `${lang}: it says what is in the way`);
      // the arrow beside the name opens the sizes, also while something is wrong
      await hands.choose(bed); await page.tapOn('.piece .pick', page.nameOf('bed-king')); await hands.size('width', 160); assert.deepEqual(await red(), [], `${lang}: a narrower bed leaves room for it`);
      await page.tapOn('.piece .head .ib', t('furnish.close')); await page.settled(); await page.shot(`home-finger-${lang}`);
      await assertFurnished(page, 'nook', ['bed-king', 'wardrobe-2', 'nightstand'], hands.steps);
      await page.done();
    }
  }, 180000);

  await part('furnish-keyboard', 'a majlis is furnished without a mouse: found by its name, brought to its wall, turned, and coloured', async () => {
    const majlis = { rooms: [{ id: 'majlis', use: 'guest', corners: box(0, 0, 480, 420) }], doors: [swing('front', [360, 420], [450, 420], 'south')] };
    for (const lang of LANGS) {
      const page = await furnish(fileOf(majlis), lang, 'desktop'), { t } = page, now = async () => (await page.see()).chosen;
      await page.run(() => { window.touched = 0; for (const type of ['pointerdown', 'touchstart']) window.addEventListener(type, () => { window.touched += 1; }, true); });
      for (const [kind, x, y, turned] of [['majlis', 240, 43, 0], ['majlis', 43, 210, 90], ['majlis', 437, 210, 270], ['rug', 240, 240, 0], ['coffee-table', 240, 240, 0]]) {
        const name = page.nameOf(kind);
        await page.tabTo('.find input', t('furnish.find'), true); await page.type(name); await page.press('Enter'); await page.settled();
        if ((await page.focus()).words !== name) await page.tabTo('.thing', name);
        const { past } = await page.see(); await page.press('Enter'); await page.settled();
        assert.deepEqual([await page.focus(), (await page.see()).past], [{ words: name, seen: true, card: true }, past + 1], `${lang}: ${kind} is there, and its card has the focus`);
        while (((await now()).rotationY - turned) % 360) await page.press('KeyR');
        // ten centimetres with an arrow, one with Shift
        const { azimuth } = await page.run(() => window.planner.view.studio.camera());
        for (const [by, held] of [[10, 0], [1, SHIFT]]) for (const axis of [0, 1]) {
          const far = () => now().then(({ position }) => [x, y][axis] - cm(position[axis * 2])), presses = Math.trunc((await far()) / by), way = [0, 0]; way[axis] = Math.sign(presses);
          const arrow = ARROWS.find(a => along(a, azimuth).every((v, i) => v === way[i]));
          for (let i = 0; i < Math.abs(presses); i++) await page.press(arrow, arrow, held);
        }
        close([cm((await now()).position[0]), cm((await now()).position[2])], [x, y], 1, `${lang}: ${kind} came to its place`);
        if (kind === 'majlis') { await page.tabTo('.piece .colours button', t('tone.brick')); await page.press('Enter'); }
        await page.press('Escape'); await page.settled(); assert.equal((await page.focus()).words, name, 'the focus is back in the list');
        await page.tabTo('.find input', t('furnish.find'), true); await page.press('Escape'); await page.settled();
      }
      await page.shot(`home-keyboard-${lang}`); assert.equal(await page.run(() => window.touched), 0, 'nothing was done with a mouse');
      await assertFurnished(page, 'majlis', ['majlis', 'majlis', 'majlis', 'rug', 'coffee-table']);
      await page.done();
    }
  }, 180000);

  // --- how it looks ------------------------------------------------------------------------------------------------------------

  await part('furnish-tidy', 'large, small and flat windows, by day and in the evening: nothing is cut off or lies over something else, a finger finds room, everything has a name, can be read, and can be reached', async () => {
    const mouse = [[1440, 900], [860, 560], [720, 450]], finger = [[1024, 768], [390, 844], [390, 664], [844, 390], [320, 568]], wrong = [];
    const views = [...LANGS.flatMap(lang => [...mouse, ...finger].map(size => ({ lang, size, dark: false }))), { lang: 'en', size: mouse[0], dark: true }, { lang: 'ar', size: finger[1], dark: true }];
    // names as long as people write them
    const names = { en: ['The living room of my parents, second floor', 'Reading chair of my grandmother, with the green cushion and the new legs'], ar: ['غرفة جلوس الوالدين في الدور الثاني من بيت العائلة', 'كرسي القراءة الخاص بجدتي مع المخدة الخضراء والأرجل الجديدة التي ركّبناها'] };
    const flatOf = ([room, chair]) => {
      const flat = fileOf({ ...FLAT, rooms: FLAT.rooms.map(r => (r.id === 'salon' ? { ...r, name: room } : r)) }, [['sofa-3', 280, 47.5], ['floor-lamp', 60, 300], ['armchair', 115, 372], ['own-model', 420, 330]]);
      flat.designs[0].furniture[3].name = chair;
      return flat;
    };
    for (const { lang, size, dark } of views) {
      const [width, height] = size, page = await furnish(flatOf(names[lang]), lang, finger.includes(size) ? 'phone' : 'desktop', { width, height }), { t } = page, isPhone = await page.run(() => window.planner.page.getState().small);
      if (dark) { await page.run(() => { window.planner.home.getState().setLight('evening'); }); await page.settled(); assert.equal(await page.run(() => document.documentElement.dataset.light), 'evening'); }
      // what a closed fold holds still has boxes in this browser, and cramped() would find them on top of what follows
      await page.run(() => { document.head.append(Object.assign(document.createElement('style'), { textContent: 'details:not([open]) > :not(summary) { display: none }' })); });
      const select = async (kind, id) => { await page.run(target => { window.planner.home.getState().select(target); }, { kind, id }); await page.settled(); }, press = async (selector, words, next) => { await page.clickOn(selector, words); if (next) await page.until(what => !!document.querySelector(what), 5000, next); await page.settled(); };
      const look = async name => {
        // the last thing in the list or the card is not covered when somebody scrolls to it
        const hidden = await page.run(() => [...document.querySelectorAll('.sheet')].filter(e => e.getClientRects().length && getComputedStyle(e).visibility === 'visible').flatMap(sheet => {
          const last = [...sheet.querySelectorAll('button, input, select, textarea, summary')].filter(e => e.checkVisibility()).at(-1), from = sheet.scrollTop;
          last.scrollIntoView({ block: 'nearest' });
          const { left, top, right, bottom } = last.getBoundingClientRect(), there = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
          sheet.scrollTop = from;
          return last.contains(there) || last.closest('label, .val')?.contains(there) ? [] : [`the end of the card is covered: ${last.getAttribute('aria-label') ?? last.textContent}`];
        }));
        // fields that nearly touch look like one, and a name belongs to the field below it
        const crowded = await page.run(() => [...document.querySelectorAll('.details, .materials')].flatMap(card => {
          const seen = what => [...card.querySelectorAll(what)].filter(e => e.checkVisibility({ visibilityProperty: true })), nameOf = e => (e.querySelector('input') ?? e).labels?.[0]?.textContent ?? e.textContent;
          const fields = seen('.val, .words, .code, select, textarea');
          return [...fields, ...seen('.lab')].flatMap(below => fields.flatMap(above => {
            const a = above.getBoundingClientRect(), b = below.getBoundingClientRect(), gap = b.top - a.bottom;
            return above !== below && a.left < b.right && b.left < a.right && gap > -2 && gap < 7.5 ? [`only ${gap.toFixed(1)} pixels between "${nameOf(above)}" and "${nameOf(below)}"`] : [];
          }));
        }));
        wrong.push(...[...hidden, ...crowded, ...(await page.cramped()), ...(await page.unspoken()), ...(await page.faint())].map(what => `${width} × ${height} ${lang}${dark ? ', evening' : ''}, ${name}: ${what}`));
      };

      if (await page.run(() => !document.querySelector('.list')?.getClientRects().length)) await press('.add', '', '.thing');
      await look('list'); await page.look(page.nameOf('fridge')); await look('found'); await page.look('xyzxyz'); await look('nothing found'); await page.look('');
      if (!isPhone) { await press('.more', '', '.shelves'); await look('rooms'); await press('.shelves button', t('fav.only')); } else await press('.rooms button', t('fav.only'));
      await look('favourites');
      await page.press('Escape'); await page.press('Escape');
      const { pieces } = await page.see(), more = isPhone ? '.piece .pick' : '.piece .fold summary';
      for (const { id, catalogId } of pieces) { await select('furniture', id); await look(catalogId); if (catalogId !== 'armchair') { await press(more, '', '.details'); await look(`more about ${catalogId}`); } }
      await select('furniture', pieces[1].id); await press(more, '', '.details'); await press('.details .row-b', '', '.materials'); await look('materials of a piece'); await press('.materials summary', '', '.fold[open]'); await look('its numbers'); await page.press('Escape');
      await select('surface', WALLS[0]); await look('wall'); await press('.paint .pick', '', '.pick[aria-expanded="true"]'); await press('.paint .colours button', t('paint.own'), '.colour-field'); await look('wall, opened');
      await press('.paint .kinds button', t('paint.ceiling')); await look('ceiling');
      await press('.paint .row-b', '', '.materials'); await look('all materials'); await page.press('Escape');
      for (const id of ['front.leaf', 'view.frame', 'building.outside']) { await select('surface', id); await look(id); }
      await page.done();
    }
    assert.deepEqual(wrong, []);
  }, 300000);

  await part('furnish-looks', 'the pictures of furnishing: a sofa with its card, a door that cannot open, the list, and a wall', async () => {
    const address = '&home=courtyard';
    /** The sofa is chosen, and the camera is near: one tap does both, and with a mouse the room is chosen in the list first. */
    const takeSofa = async (page, lang, device) => {
      const { plan, pieces, room } = await equip(page, lang, device).see(), sofa = pieces.find(f => f.catalogId === 'sofa-3'), { id, position: [x, , y] } = sofa;
      if (!page.small) { await page.otherRoom(roomName(plan, room(sofa), lang)); await page.settled(); }
      await (page.small ? page.tap : page.click)(...(await page.aim(id, [[cm(x), cm(y), 45]]))); await page.settled(); assert.equal((await page.see()).chosen?.id, id);
    };
    /** Nothing lies under the pointer, and the home is saved. */
    const quiet = async page => { if (!page.small) await page.hover(2, 2); await page.until(() => window.planner.page.getState().saved === 'saved', 10000); await page.settled(); };
    const leave = page => page.tapOn('.piece .head .ib', page.t('furnish.close'));

    for (const dark of [false, true]) await screens('10-furnish', { address, dark }, async (page, ...how) => { await takeSofa(page, ...how); await quiet(page); });
    await screens('11-furnish-blocked-door', { address }, async (page, ...how) => {
      const { home, pieces } = await equip(page, ...how).see(), door = home.doorsById.get('d-front'), { size: [w, , d] } = pieces.find(f => f.catalogId === 'sofa-3'), left = cm(door.s1) - 12;
      // its arm stands before the door, and the lamp and the armchair have made room for it
      await page.run(places => {
        const { design, changeFurniture } = window.planner.home.getState();
        for (const [kind, x, y, rotationY] of places) { const { id, position } = design.furniture.find(f => f.catalogId === kind); changeFurniture(id, { position: [x / 100, position[1], y / 100], rotationY }); }
      }, [['sofa-3', left + cm(w) / 2, cm(d) / 2 + 2, 0], ['floor-lamp', left + cm(w) + 30, 40, 0], ['armchair', left + 60, 235, 60]]);
      await page.settled(); await takeSofa(page, ...how); await quiet(page);
      assert.deepEqual(await page.texts('.piece .wrong b'), [page.t('furnish.door')]);
    });
    await screens('12-furnish-list', { address }, async (page, ...how) => { await takeSofa(page, ...how); await leave(page); if (page.small) await page.clickOn('.add'); await quiet(page); });
    await screens('13-furnish-wall-paint', { address }, async (page, ...how) => {
      await takeSofa(page, ...how); await leave(page);
      await (page.small ? page.tap : page.click)(...(await page.aim('living.wall.north', [[480, 1, 190], [480, 1, 230], [760, 1, 200]]))); await page.settled(); await page.tapOn('.paint .colours button', page.t('tone.sage')); await quiet(page);
      assert.deepEqual(await page.texts('.paint h2'), [page.t('paint.wall')]);
    });
  }, 300000);

  if (folder) await rm(folder, { recursive: true, force: true });
}
