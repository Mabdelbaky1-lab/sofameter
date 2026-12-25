// The seats along the walls on a page of their own (tests/pages/getin.html?majlis=living). Every number that the page shows is compared with
// seatsAlong(), and the seats in the picture and in the home stand where it puts them.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readHome } from '../../../src/design/file.ts';
import { clashes } from '../../../src/design/place.ts';
import { tidyItem } from '../../../src/design/types.ts';
import { itemName } from '../../../src/export/list.ts';
import { seatsAlong, usualWalls } from '../../../src/majlis/seats.ts';
import { say } from '../../../src/page/texts.ts';
import { homeOf } from '../../../src/plan/derive.ts';
import { footprint } from '../../../src/plan/settle.ts';
import { box, door, plan, room } from '../../../src/plan/testing.ts';
import { metres } from '../../../src/units.ts';
import { plain, trialPage } from '../../pages/trial.mjs';

const PHONE = { phone: true, width: 390, height: 844 };
/** In English on a computer, in Arabic on a phone. */
const BOTH = [{ lang: 'en' }, { lang: 'ar', ...PHONE }];
/** The walls as they are numbered, beginning at the top. */
const WALLS = ['north', 'east', 'south', 'west'];
const USUAL = { depth: 70, seat: 18, person: 60 };

export default async function (kit) {
  const { part, root } = kit, trial = trialPage(kit);
  const { plan: visitor, designs: [{ furniture }] } = readHome(await readFile(join(root, 'tests/homes/my-new-home.home.json'), 'utf8')).file, home = homeOf(visitor);
  const open = (options, query = '&home=visitor&majlis=living') => trial.open(query, options);
  /** What really counts of a piece: where it stands, how it is turned and how large it is. */
  const places = (items, floor = 0) => items.map(item => { const { position, rotationY, size } = tidyItem(item, floor); return [...position, rotationY, ...size]; });
  /** What stands where the seats of these walls come, and the sentence about it. */
  const inTheWay = (walls, size, furniture, lang) => {
    const seats = seatsAlong(home, 'living', walls, size).items, there = furniture.filter(thing => seats.some(seat => clashes(seat, [thing], home).some(({ kind }) => kind === 'furniture')));
    const names = [...new Set(there.map(thing => itemName(thing, lang)))].join(lang === 'ar' ? '، ' : ', ');
    return { ids: there.map(({ id }) => id), tips: names ? [plain(say(lang, 'furnish.clash.with', { what: names }))] : [] };
  };
  const tips = async (page, lang) => (await page.texts('.seat .tip')).filter(text => text !== say(lang, 'majlis.note'));
  const design = page => page.run(() => { const { design, past } = window.planner.home.getState(); return { furniture: design.furniture, steps: past.length }; });
  /** The card is there, and the camera is on its way to the room: it sets out one picture later. */
  const ready = async page => {
    await page.until(() => !!document.querySelector('.seat .walls button'));
    await page.run(() => new Promise(done => { requestAnimationFrame(() => requestAnimationFrame(done)); }));
  };

  /** The card, the signs, the seats in the picture and what the page is told, all against the calculation. */
  async function compare(page, lang, walls, size = USUAL, { of = home, room: id = 'living', flat = false } = {}) {
    const right = seatsAlong(of, id, walls, size), floor = of.roomsById.get(id).floorLevel, now = await page.seats(), about = `${walls} ${JSON.stringify(size)}`;
    const length = say(lang, 'majlis.length', { n: metres(right.metres, lang).split(' ')[0] }), people = say(lang, 'majlis.people', { n: right.people });
    assert.deepEqual([now.metres, now.people], right.metres ? [length, people].map(plain) : [undefined, undefined], about);
    assert.deepEqual(now.walls.map(({ pressed }) => pressed), WALLS.map(side => walls.includes(side)), about);
    assert.deepEqual(places(await page.run(() => window.planner.page.getState().tried), floor), places(right.items, floor), `the page is told something else: ${about}`);
    // the small plan: the seats that are chosen, and in dashes those that would stand at the other walls
    const drawn = await page.run(() => ['.taken', '.free'].map(part => {
      const shapes = document.querySelector(`.walls ${part}`).getAttribute('d').matchAll(/M(\S+) (\S+?)H(\S+?)V(\S+?)H/g);
      return [...shapes].map(([, ...sides]) => sides.map(Number));
    }));
    const others = seatsAlong(of, id, WALLS.filter(side => !walls.includes(side)), size);
    assert.deepEqual(drawn, [right, others].map(({ items }) => items.map(item => footprint(item, 'floor'))), `the small plan: ${about}`);
    if (flat) return right;
    await page.scene();
    assert.deepEqual(now.signs, right.stretches.map(({ length }) => metres(length, lang)), about);
    const { places: signs } = await page.seats(), { backs, seats } = await page.run(points => {
      const { studio } = window.planner.view, { left, top } = studio.canvas.getBoundingClientRect(), seats = [], degrees = turn => Math.round((turn * 180) / Math.PI + 360) % 360;
      studio.scene.traverse(({ name, position: { x, y, z }, rotation }) => { if (/^majlis-\d+$/.test(name)) seats.push([name, ...[x, y, z].map(v => Math.round(v * 1000)), degrees(rotation.y)]); });
      return { backs: points.map(point => studio.screenOf(point, 50)).map(([x, y]) => [x + left, y + top]), seats };
    }, right.stretches.map(({ at }) => at.map(v => v * 100)));
    signs.forEach(([x, y], i) => assert.ok(Math.hypot(x - backs[i][0], y - backs[i][1]) < 2, `sign ${i} stands at ${[x, y]} and not at ${backs[i]}`));
    assert.deepEqual(seats, right.items.map(({ id, position, rotationY }) => [id, ...position.map(v => Math.round(v * 1000)), rotationY]), `the seats in the picture: ${about}`);
    return right;
  }

  for (const { lang, ...device } of BOTH) await part('majlis', `${lang}: three walls of a living room: 13.10 metres, about 16 people, and one step in undo`, async () => {
    const page = await open({ lang, ...device }), old = await design(page); await ready(page);
    const right = await compare(page, lang, ['north', 'south', 'west']), { walls, metres: told, people } = await page.seats();
    assert.deepEqual([right.metres, right.people, right.stretches.map(({ length, people }) => [length, people])], [13.1, 16, [[5.2, 7], [4, 5], [3.9, 4]]]);
    // the length of each wall by itself, for somebody who cannot see the plan
    const alone = WALLS.map(side => metres(seatsAlong(home, 'living', [side], USUAL).metres, lang)), comma = lang === 'ar' ? '، ' : ', ';
    assert.deepEqual(walls.map(({ name }) => name), alone.map((length, i) => say(lang, 'majlis.wall', { n: i + 1 }) + comma + length));
    assert.ok((await page.texts('.seat .tip')).includes(say(lang, 'majlis.note')));
    // the whole room can be seen, and no sheet lies over it
    const hidden = await page.run(corners => {
      const sheets = [...document.querySelectorAll('.bar, .modes, .sheet')].map(el => el.getBoundingClientRect()), { studio } = window.planner.view;
      const covered = ([x, y]) => sheets.some(({ left, top, right, bottom }) => x > left && x < right && y > top && y < bottom);
      return corners.map(corner => studio.screenOf(corner)).filter(([x, y]) => x < 0 || y < 0 || x > innerWidth || y > innerHeight || covered([x, y]));
    }, [[0, 0], [520, 0], [520, 390], [0, 390]]);
    assert.deepEqual(hidden, []);

    await page.leave();
    const now = await design(page), { majlisRoom, tried } = await page.run(() => window.planner.page.getState());
    assert.deepEqual([majlisRoom, tried, now.steps], [null, [], old.steps + 1]);
    assert.deepEqual(places(now.furniture.slice(furniture.length)), places(right.items));
    assert.equal((await page.texts('.post')).length, 0);
    await page.run(() => window.planner.home.getState().undo());
    assert.deepEqual(await design(page), old);
    page.done();
    return `${told}. ${people}`;
  });

  for (const { lang, ...device } of BOTH) await part('majlis', `${lang}: every click on a wall and every size changes the numbers, the signs and the seats at once`, async () => {
    const page = await open({ lang, ...device }), old = await design(page); await ready(page);
    let walls = usualWalls(home, 'living', USUAL);
    for (const n of [1, 3, 2, 4, 2, 4, 1, 3, 2]) {
      const side = WALLS[n - 1]; walls = walls.includes(side) ? walls.filter(one => one !== side) : [...walls, side];
      await page.clickOn(`.walls button:nth-of-type(${n})`);
      await compare(page, lang, walls);
    }
    const size = { ...USUAL };
    for (const [i, key, cm] of [[0, 'depth', 95], [1, 'seat', 40], [2, 'person', 75], [2, 'person', 40], [0, 'depth', 55]]) {
      size[key] = cm; await page.fill('.three input', cm, i);
      await compare(page, lang, walls, size);
    }
    // a size that cannot be stays in its field and says why, and nothing else changes
    await page.fill('.three input', 500);
    assert.equal(await page.run(() => document.querySelectorAll('.three [role="alert"]').length), 1);
    await compare(page, lang, walls, size);
    // without a wall there is no number at all, and nothing is put into the home
    for (const side of walls) await page.clickOn(`.walls button:nth-of-type(${WALLS.indexOf(side) + 1})`);
    await compare(page, lang, [], size);
    await page.press('Escape');
    assert.deepEqual([await page.run(() => window.planner.page.getState().majlisRoom), await design(page)], [null, old]);
    page.done();
  });

  for (const { lang, ...device } of BOTH) await part('majlis', `${lang}: seats from an earlier time are known again: they stay, change or go, and are never there twice`, async () => {
    const page = await open({ lang, ...device }), old = await design(page), added = async () => (await design(page)).furniture.slice(furniture.length); await ready(page);
    await page.clickOn('.walls button:nth-of-type(3)'); await page.fill('.three input', 80); await page.fill('.three input', 25, 1);
    await page.press('Escape');
    const first = await added(), size = { depth: 80, seat: 25, person: 60 };
    assert.deepEqual(places(first), places(seatsAlong(home, 'living', ['north', 'west'], size).items));

    // only looked at: nothing changes, not even the steps for undo. Meanwhile the earlier seats are taken out of the picture, and they are not in their own way
    await page.run(() => {
      const { studio } = window.planner.view, { hide } = studio;
      window.hidden = [];
      studio.hide = ids => { const show = hide.call(studio, ids); window.hidden = [...window.hidden, ...ids]; return () => { window.hidden = window.hidden.filter(id => !ids.includes(id)); show(); }; };
      studio.pale = ids => hide.call(studio, ids);   // what is only in the way is no matter of this list
    });
    const before = await design(page), hidden = () => page.run(() => window.hidden);
    await page.sit('living'); await ready(page); await compare(page, lang, ['north', 'west'], size);
    assert.deepEqual([await hidden(), await tips(page, lang)], [first.map(({ id }) => id), inTheWay(['north', 'west'], size, old.furniture, lang).tips]);
    await page.press('Escape');
    assert.deepEqual([await hidden(), await design(page)], [[], before]);

    await page.sit('living'); await ready(page); await page.clickOn('.walls button:nth-of-type(4)'); await compare(page, lang, ['north'], size); await page.press('Escape');
    assert.deepEqual(places(await added()), places(seatsAlong(home, 'living', ['north'], size).items));
    while ((await design(page)).steps > before.steps) await page.run(() => window.planner.home.getState().undo());
    assert.deepEqual(await design(page), before, 'undo brings the earlier seats back');

    await page.sit('living'); await ready(page); await page.clickOn('.seat button', say(lang, 'furnish.remove'));
    assert.deepEqual([await page.run(() => window.planner.page.getState().majlisRoom), (await design(page)).furniture], [null, old.furniture]);
    page.done();
  });

  for (const { lang, ...device } of BOTH) await part('majlis', `${lang}: what stands in the way is named and pale, and "Remove" leaves the home as it was`, async () => {
    const page = await open({ lang, ...device }, '&home=visitor'); await page.run(() => window.planner.page.setState({ question: null }));
    const old = await design(page), { seen } = await page.scene();
    await page.run(() => {
      const { studio } = window.planner.view, { pale, setOutlines } = studio;
      studio.pale = ids => { window.paled = [...ids]; return pale.call(studio, ids); };
      studio.setOutlines = lines => { window.lines = lines; setOutlines.call(studio, lines); };
    });
    await page.sit('living'); await ready(page);
    for (const walls of [['north', 'south', 'west'], ['south', 'west'], ['west'], []]) {
      const { ids, tips: wanted } = inTheWay(walls, USUAL, old.furniture, lang);
      assert.deepEqual([await page.run(() => window.paled), await tips(page, lang)], [ids, wanted]);
      if (walls.length === 3) assert.ok(ids.length > 1);
      // a yellow line runs around each seat, on the floor in front of it
      const around = await page.run(() => window.lines.map(({ at, size, angle, tone }) => [...at, ...size, angle, tone]));
      const { items } = seatsAlong(home, 'living', walls, USUAL);
      assert.deepEqual(around, items.map(({ position: [x, , y], size: [length, , depth], rotationY }) => [x * 100, y * 100, length * 100 + 12, depth * 100 + 12, rotationY, 'measure']));
      const next = { north: 1, south: 3, west: 4 }[walls[0]];
      if (next) await page.clickOn(`.walls button:nth-of-type(${next})`);
    }
    await page.clickOn('.walls button:nth-of-type(1)'); await page.clickOn('.seat button', say(lang, 'furnish.remove'));
    assert.deepEqual([await page.run(() => window.planner.page.getState().majlisRoom), await design(page), (await page.scene()).seen], [null, old, seen]);
    page.done(); await page.close();
    // where the kitchen stands, the card does not begin with seats
    const kitchen = await open({ lang, ...device }, '&home=courtyard&majlis=living'); await ready(kitchen);
    assert.deepEqual((await kitchen.seats()).walls.map(({ pressed }) => pressed), [false, true, true, false]);
    kitchen.done();
  });

  for (const { lang, ...device } of [...BOTH, { lang: 'ar' }]) await part('majlis', `${lang}, ${device.width ?? 1440} wide: with the keyboard alone`, async () => {
    const page = await open({ lang, ...device }), at = async () => {
      const name = await page.run(() => { const el = document.activeElement; return el.getAttribute('aria-label') ?? el.labels?.[0]?.textContent ?? el.textContent; });
      return plain(name).trim();
    };
    await ready(page);
    const { walls } = await page.seats(), way = [await at()];
    while (way.length < 8) { await page.press('Tab'); way.push(await at()); }
    assert.deepEqual(way, [...walls.map(({ name }) => name), ...['furnish.depth', 'majlis.seat', 'majlis.person', 'furnish.remove'].map(key => say(lang, key))]);
    for (let i = 0; i < 7; i++) await page.press('Tab', undefined, 8);
    assert.equal(await at(), walls[0].name);
    await page.press('Space'); await compare(page, lang, ['south', 'west']);
    await page.press('Space'); await compare(page, lang, ['south', 'west', 'north']);
    for (let i = 0; i < 6; i++) await page.press('Tab');
    await page.type('90'); await page.press('Enter'); await compare(page, lang, ['south', 'west', 'north'], { ...USUAL, person: 90 });
    await page.press('Escape');
    assert.deepEqual(places((await design(page)).furniture.slice(furniture.length)), places(seatsAlong(home, 'living', ['south', 'west', 'north'], USUAL).items));
    page.done();
  });

  await part('majlis', 'rooms of every shape: each wall has a button of its own that is large enough, and a wall without a place has none', async () => {
    const of = plan({
      rooms: [
        room('corridor', box(0, 0, 160, 700)), room('long', box(200, 0, 1100, 210)), room('bend', [[200, 300], [800, 300], [800, 700], [500, 700], [500, 500], [200, 500]]),
        room('small', box(900, 300, 1070, 470)), room('balcony', box(900, 520, 1100, 700), { use: 'balcony' }),
      ],
      doors: [door('d1', [30, 700], [120, 700]), door('d2', [900, 330], [900, 420])],
    });
    for (const { lang, ...device } of [{ lang: 'en' }, { lang: 'en', ...PHONE }]) {
      const page = await open({ lang, ...device }), derived = homeOf(of);
      await page.sit(null); await page.run(next => { const { planner } = window; planner.home.getState().openHome({ plan: next, designs: [], pictures: {} }); }, of);
      for (const { id } of derived.rooms.filter(({ use }) => use !== 'balcony')) {
        await page.sit(id); await ready(page);
        const { walls } = await page.seats(), possible = WALLS.map(side => seatsAlong(derived, id, [side], USUAL).metres > 0);
        assert.deepEqual(walls.map(({ disabled }) => !disabled), possible, id);
        await compare(page, lang, usualWalls(derived, id, USUAL), USUAL, { of: derived, room: id });
        const wrong = await page.run(() => {
          const out = [], boxOf = where => document.querySelector(where).getBoundingClientRect(), sheet = boxOf('.sheet'), plan = boxOf('.walls svg');
          const buttons = [...document.querySelectorAll('.walls button')].map(el => el.getBoundingClientRect()), [x, y] = [(plan.left + plan.right) / 2, (plan.top + plan.bottom) / 2];
          const middles = [[x, plan.top], [plan.right, y], [x, plan.bottom], [plan.left, y]];
          for (const [i, { left, top, right, bottom, width, height }] of buttons.entries()) {
            const wall = `wall ${i + 1}`, [px, py] = middles[i];
            if (width < 43.5 || height < 43.5) out.push(`${wall} is ${width} x ${height}`);
            if (left < sheet.left || right > sheet.right || top < sheet.top || bottom > sheet.bottom) out.push(`${wall} sticks out of the sheet`);
            // the middle of each side of the room is under its button
            if (px < left - 1 || px > right + 1 || py < top - 1 || py > bottom + 1) out.push(`${wall} is not under its button`);
            const over = buttons.slice(i + 1).filter(other => Math.min(right, other.right) - Math.max(left, other.left) > 12 && Math.min(bottom, other.bottom) - Math.max(top, other.top) > 12);
            if (over.length) out.push(`${wall} lies over another one`);
          }
          return out;
        });
        assert.deepEqual(wrong, [], `${id}, ${device.width ?? 1440}`);
      }
      await page.sit('balcony');
      assert.deepEqual([await page.texts('.seat [role="status"]'), await page.run(() => document.querySelectorAll('.seat button, .seat input').length)], [[say(lang, 'majlis.none')], 0]);
      await page.press('Escape'); await page.sit('small'); await ready(page);
      // too deep for this room: the page says so, and the field to change it is still there
      await page.fill('.three input', 150); await page.fill('.three input', 120, 2);
      const { metres: none, signs } = await page.seats(), left = WALLS.some(side => seatsAlong(derived, 'small', [side], { depth: 150, seat: 18, person: 120 }).metres);
      assert.deepEqual([none, signs, left, await page.texts('.seat [role="status"]')], [undefined, [], false, [say(lang, 'majlis.none')]]);
      // the room goes away while the card is open
      await page.fill('.three input', 70); const steps = (await design(page)).steps;
      await page.run(next => window.planner.home.getState().setPlan(next), { ...of, rooms: of.rooms.filter(({ id }) => id !== 'small'), doors: of.doors.filter(({ id }) => id !== 'd2') });
      await page.until(() => !document.querySelector('.seat'));
      const { majlisRoom, tried } = await page.run(() => window.planner.page.getState());
      assert.deepEqual([majlisRoom, tried, (await design(page)).furniture, (await design(page)).steps], [null, [], [], steps + 1]);
      page.done(); await page.close();
    }
  });

  for (const { lang, windows, larger } of [
    { lang: 'en', windows: ['1920x1080', '1024x768', '860x700', '768x1024', '844x390', '430x932', '390x664', '360x640'] },
    { lang: 'ar', windows: ['1280x720', '1024x768', '768x1024', '844x390', '390x844', '360x640'] },
    { lang: 'en', windows: ['1440x900', '390x844', '360x640'], larger: 2 }, { lang: 'ar', windows: ['1280x720', '844x390', '390x844'], larger: 2 },
  ]) await part('majlis', `${lang}${larger ? ', letters twice as large' : ''}: in ${windows.join(', ')} nothing runs out of the card, and everything is large enough for a finger`, async () => {
    for (const size of windows) {
      const [width, height] = size.split('x').map(Number), phone = Math.min(width, height) < 500, page = await open({ lang, width, height, phone }); await ready(page);
      if (larger) await page.enlarge(larger);
      assert.deepEqual(await page.faults(), [], size);
      page.done(); await page.close();
    }
  });

  for (const lang of ['en', 'ar']) await part('majlis', `${lang}: up to eight seats in one room: every sign can be read, in every window and from every side`, async () => {
    for (const size of ['1440x900', '1024x768', '844x390', '390x844', '390x664', '360x640']) {
      const [width, height] = size.split('x').map(Number), page = await open({ lang, width, height, phone: Math.min(width, height) < 500, calm: true }, '&home=family&majlis=living'); await ready(page);
      // the bars at the top and the bottom, as in the whole page: they take their part of the picture before the card opens
      await page.sit(null);
      await page.run(() => {
        document.body.insertAdjacentHTML('beforeend', '<div class="bar" data-covers style="position: fixed; inset: 10px 10px auto; height: 48px"></div><div class="modes" data-covers><a style="height: 50px"></a></div>');
      });
      await page.sit('living'); await ready(page);
      await page.run(() => { for (const button of document.querySelectorAll('.walls button:enabled[aria-pressed="false"]')) button.click(); });
      await page.until(() => document.querySelectorAll('.post').length === 8);
      for (const azimuth of [30, 120, 210, 300]) {
        await page.run(to => window.planner.view.studio.moveCamera({ azimuth: to }, 0), azimuth);
        assert.deepEqual(await page.faults(), [], `${size}, from ${azimuth}`);
        // each line begins at its place and ends at its sign, and lies under all signs: so no line goes through a number
        const { lines, order } = await page.run(() => {
          const poles = [...document.querySelectorAll('.pole')], signs = [...document.querySelectorAll('.post')];
          return {
            order: [...document.querySelectorAll('.pole, .post')].map(el => el.className),
            lines: signs.map((sign, i) => {
              const { left, right, top, bottom } = sign.getBoundingClientRect(), { x, y } = poles[i].getBoundingClientRect(), line = getComputedStyle(poles[i], '::before');
              const from = y + parseFloat(line.top), to = from + parseFloat(line.height);
              return left < x && x < right && Math.min(Math.abs(from - y), Math.abs(to - y)) < 1 && from < bottom + 1 && to > top - 1;
            }),
          };
        });
        assert.deepEqual([lines, order], [Array(8).fill(true), [...Array(8).fill('pole'), ...Array(8).fill('post')]], `${size}, from ${azimuth}`);
      }
      page.done(); await page.close();
    }
  });

  for (const { lang, ...device } of BOTH) await part('majlis', `${lang}: a browser without 3D: the small plan, the numbers and the seats are the same`, async () => {
    const page = await open({ lang, ...device, before: () => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...more) { return /webgl/.test(kind) ? null : get.call(this, kind, ...more); };
    } }); await ready(page);
    await compare(page, lang, ['north', 'south', 'west'], USUAL, { flat: true });
    await page.clickOn('.walls button:nth-of-type(1)');
    const { items } = await compare(page, lang, ['south', 'west'], USUAL, { flat: true });
    await page.press('Escape');
    assert.deepEqual(places((await design(page)).furniture.slice(furniture.length)), places(items));
    page.done(/WebGL/);
  });

  await part('majlis', 'the camera glides to the room, with less movement it is there at once, and it stays when somebody chooses walls', async () => {
    const told = [];
    for (const calm of [false, true]) {
      const page = await open({ calm }, '&home=visitor');
      await page.run(() => {
        const { page, view: { studio } } = window.planner, move = studio.moveCamera;
        page.setState({ question: null });
        window.glides = [];
        studio.moveCamera = (to, seconds) => { window.glides.push(seconds); return move.call(studio, to, seconds); };
      });
      await page.sit('living'); await ready(page); await page.scene();
      await page.clickOn('.walls button:nth-of-type(1)'); await page.scene();
      told.push(await page.run(() => window.glides));
      page.done();
    }
    assert.deepEqual(told.map(glides => glides.map(seconds => seconds > 0)), [[true], [false]]);
  });

  await part('majlis', 'the card is loaded when somebody needs it, and without a network it says so', async () => {
    const page = await open({ lang: 'ar' }, '&home=visitor&first=hold'), files = () => page.requests.filter(asked => asked.endsWith('.js')).length;
    await page.until(() => window.planner.page.getState().first.shown); await page.run(() => window.planner.page.setState({ first: null }));
    const before = files();
    await page.slow({ offline: true }); await page.run(() => window.planner.sit('living'));
    await page.until(() => !!document.querySelector('.sheet [role="alert"]'));
    assert.deepEqual([await page.texts('.sheet h2'), await page.texts('.sheet [role="alert"]')], [[say('ar', 'item.majlis')], [say('ar', 'way.failed')]]);
    await page.clickOn('.sheet button'); await page.slow({ offline: false });
    await page.sit('living'); await ready(page); await compare(page, 'ar', ['north', 'south', 'west']);
    assert.ok(files() > before);
    page.done(/Failed to load resource/);
  });

  await trial.close();
}
