// The still pictures of the first visit lie exactly on the live one, so nobody sees the moment when the program is ready. With
// --pictures the other views of the home are taken too, without words, to lay them beside those of the design.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { readHome } from '../../../src/design/file.ts';
import { emptyPlan } from '../../../src/plan/types.ts';
import { openSample, SAMPLES } from '../../../src/samples/index.ts';
import { FIRST } from '../../../src/scene/first.ts';

/** How a page has to be opened for this picture. Without motion the first home stands still from the beginning. */
export const windowFor = (name, time) => ({ width: FIRST[name].width, height: FIRST[name].height, phone: name === 'tall', lang: name === 'wide-ar' ? 'ar' : 'en', calm: true, dark: time === 'evening' });

/** Shows the home of the first visit just as FIRST looks at it. What the page has already done by itself stays as it is. */
export async function showFirst(page, name, time) {
  await page.until(() => !!window.planner?.view.studio, 20000);
  await page.run(async ({ first, insets, time }) => {
    const { home, view: { studio } } = window.planner, rooms = plan => JSON.stringify(plan.rooms);
    if (rooms(home.getState().plan) !== rooms(first.plan)) home.getState().openHome(first);
    if (home.getState().design.lighting.time !== time) home.getState().setLight(time);
    await studio.settled();
    studio.setMode('orbit'); studio.setBigTape(true); studio.setSettings({ labels: false, walls: 'low' }); studio.setInsets(insets);
    // the page may tell it once more how it is set at present
    studio.setSettings = () => {}; studio.setInsets = () => false;
    studio.frame(); await studio.settled();
  }, { first: openSample(SAMPLES[0].id), insets: FIRST[name].insets, time });
}

/** Runs in the page: how far the live picture and the still one are apart, in percent, over the free part of the window: on average, and
 *  in the square of 20 pixels where they differ most. The third number is the average with the still picture two pixels aside. */
async function compare(address, { width, height, insets: { left, top, right, bottom } }) {
  const { studio } = window.planner.view, still = new Image(); still.src = address; await still.decode();
  const wide = width - left - right, high = height - top - bottom, SQUARE = 20;
  const read = (image, aside = 0) => {
    const paper = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });
    paper.imageSmoothingQuality = 'high'; paper.drawImage(image, aside, 0, width, height);
    return paper.getImageData(left, top, wide, high).data;
  };
  let live;
  // the canvas can be read only right after it was drawn; the last picture is the one at rest
  const stop = studio.onDrawn(() => { live = read(studio.canvas); });
  studio.wake(); await studio.settled(); stop();
  const other = read(still), percent = (sum, pixels) => (sum / (3 * pixels) / 255) * 100;
  const between = (one, two, x0, y0, w, h) => {
    let sum = 0;
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) for (let c = 0; c < 3; c++) { const i = 4 * (y * wide + x) + c; sum += Math.abs(one[i] - two[i]); }
    return percent(sum, w * h);
  };
  let worst = { apart: 0 };
  for (let y = 0; y + SQUARE <= high; y += SQUARE) for (let x = 0; x + SQUARE <= wide; x += SQUARE) {
    const apart = between(live, other, x, y, SQUARE, SQUARE);
    if (apart > worst.apart) worst = { apart, at: [left + x, top + y] };
  }
  return { apart: between(live, other, 0, 0, wide, high), worst, aside: between(live, read(still, 2), 0, 0, wide, high) };
}

const DESK = { width: 1440, height: 900, scale: 2 }, PHONE = { width: 390, height: 844, scale: 2, phone: true };
const inside = { from: [788, 168], to: [333, 263, 95] }, outside = { from: [748, 723], to: [563, 253, 105] }, room = [[403, 13], [838, 13], [838, 423], [403, 423]];
/** The names of the pictures in the design, their windows, and what is seen: `free` is the part of the window without cards, as left,
 *  top, width and height; a walker stands at a point, 1.60 m high, and looks to another one with a height. All in centimetres. */
const VIEWS = {
  '02-walking-desktop-en': { size: DESK, walk: inside, evening: true },
  '02-walking-desktop-ar': { size: DESK, walk: outside, evening: true },
  '02-walking-phone-en': { size: PHONE, walk: { from: [723, 723], to: [623, 233, 100] }, evening: true },
  '02-walking-phone-ar': { size: PHONE, walk: { from: [783, 183], to: [353, 253, 90] }, evening: true },
  '03-draw-empty-desktop-en': { size: DESK, home: 'empty', free: [300, 28, 840, 696] },
  '03-draw-empty-phone-en': { size: PHONE, home: 'empty', free: [10, 84, 370, 447] },
  '04-draw-pull-room-desktop-en': { size: DESK, home: 'drawn on', free: [390, 118, 636, 640] },
  '04-draw-pull-room-phone-en': { size: PHONE, home: 'drawn on', free: [50, 196, 316, 372] },
  '05-draw-room-selected-desktop-en': { size: DESK, home: 'drawn', free: [428, 118, 636, 640] },
  '05-draw-room-selected-desktop-ar': { size: DESK, home: 'drawn', free: [408, 118, 636, 640] },
  '05-draw-room-selected-phone-en': { size: PHONE, home: 'drawn', free: [56, 186, 326, 304] },
  '10-furnish-desktop-en': { size: DESK, look: { azimuth: 30, elevation: 44, height: 260 }, free: [338, 70, 800, 740], evening: true },
  '10-furnish-desktop-ar': { size: DESK, look: { azimuth: 30, elevation: 44, height: 260 }, free: [302, 70, 800, 740], evening: true },
  '10-furnish-phone-en': { size: PHONE, look: { azimuth: 30, elevation: 48, height: 260 }, free: [4, 76, 382, 330], evening: true },
};

/** Runs in the page: shows such a view, or what is there already, and gives it as a picture for a file. */
async function take({ walk, look, free, home: file, room, time, shown }) {
  const { home, view: { studio } } = window.planner, { innerWidth: width, innerHeight: height, devicePixelRatio: sharp } = window;
  if (file) home.getState().openHome(file);
  home.getState().setLight(time);
  await studio.settled();
  if (!shown) { studio.setSettings({ labels: false, walls: 'low' }); studio.setSettings = () => {}; }
  if (free) { studio.setInsets({ left: free[0], top: free[1], right: width - free[0] - free[2], bottom: height - free[1] - free[3] }); studio.setInsets = () => false; }
  if (walk) {
    const [dx, dy] = [0, 1].map(k => walk.to[k] - walk.from[k]);
    studio.setMode('walk'); await studio.settled();
    Object.assign(studio.player, { x: walk.from[0] / 100, z: walk.from[1] / 100, yaw: Math.atan2(-dx, -dy), pitch: Math.atan2(walk.to[2] - 160, Math.hypot(dx, dy)) });
    studio.wake();
  } else if (look) { studio.setMode('orbit'); await studio.moveCamera(studio.cameraFor(room, look), 0); } else if (!shown) { studio.setMode('plan'); studio.frame(); }
  await studio.settled();
  const insets = Object.fromEntries(Object.entries(studio.view.insets).map(([side, v]) => [side, v * sharp])), image = new Image();
  image.src = await studio.still(width * sharp, height * sharp, 'image/png', 1, insets); await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
  canvas.getContext('2d').drawImage(image, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
}

export default async ({ part, open, root, pictures }) => {
  await part('stills', 'the still pictures of the first visit lie on the live ones: less than 3 % difference in all six', async () => {
    const seen = [];
    for (const name of Object.keys(FIRST)) for (const time of ['day', 'evening']) {
      const page = await open('', windowFor(name, time));
      await showFirst(page, name, time);
      // without a graphics chip, as at GitHub, the picture is drawn in another way
      if ((await page.run(() => window.planner.view.studio.measure(800))).fps < 45) return 'not compared, because there is no graphics chip here';
      const still = await readFile(join(root, `src/scene/stills/${name}-${time}.webp`), 'base64'), { apart, worst, aside } = await page.run(compare, `data:image/webp;base64,${still}`, FIRST[name]);
      assert.ok(apart < 3, `${name}, ${time}: ${apart.toFixed(2)} % apart`);
      assert.ok(worst.apart < 12, `${name}, ${time}: ${worst.apart.toFixed(0)} % apart at ${worst.at.join(', ')}`);
      assert.ok(aside > apart + 0.5, `two pixels aside must be seen: ${aside.toFixed(2)} instead of ${apart.toFixed(2)} %`);
      seen.push(`${name} ${time} ${apart.toFixed(2)} % (at most ${worst.apart.toFixed(1)} %)`);
      await page.done();
    }
    return seen.join(', ');
  }, 240000);

  if (pictures) await part('stills', 'the views of the design are taken as pictures without words', async () => {
    const mine = readHome(await readFile(join(root, 'tests/homes/my-new-home.home.json'), 'utf8')).file, drawn = { ...mine, designs: [] }, { plan } = mine;
    const without = { ...plan, rooms: plan.rooms.filter(r => r.id !== 'bath'), doors: plan.doors.filter(d => d.id !== 'd4'), windows: plan.windows.filter(w => w.id !== 'w4'), fixtures: plan.fixtures.filter(f => f.id === 'sink') };
    const homes = { empty: { plan: emptyPlan(plan.name), designs: [], pictures: {} }, drawn, 'drawn on': { ...drawn, plan: without } }, taken = [];
    const save = async (name, time, picture) => { await writeFile(join(resolve(pictures), `${name}${time === 'day' ? '' : '-evening'}.jpg`), picture, 'base64'); taken.push(name); };
    await mkdir(resolve(pictures), { recursive: true });
    for (const [name, first] of [['01-first-visit-desktop-en', 'wide-en'], ['01-first-visit-desktop-ar', 'wide-ar'], ['01-first-visit-phone-en', 'tall']]) for (const time of ['day', 'evening']) {
      const page = await open('', { ...windowFor(first, time), scale: 2 });
      await showFirst(page, first, time);
      await save(name, time, await page.run(take, { time, shown: true }));
      await page.done();
    }
    for (const [name, { size, home, evening, ...view }] of Object.entries(VIEWS)) for (const time of evening ? ['day', 'evening'] : ['day']) {
      const page = await open(`&home=${SAMPLES[0].id}`, { ...size, calm: true });
      await save(name, time, await page.run(take, { ...view, room, home: homes[home], time }));
      await page.done();
    }
    return `${taken.length} pictures in ${pictures}`;
  }, 300000);
};
