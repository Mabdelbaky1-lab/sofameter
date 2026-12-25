// Takes all still pictures with the program itself, so they show exactly what it draws. Build it first: npm run build
//   npm run stills               all of them
//   npm run stills -- first      the first visit, src/scene/stills/
//   npm run stills -- pieces     the furniture list, src/furniture/pictures/
//   npm run stills -- card       what messengers show beside a link, public/preview.jpg
// Then build once more, so that the page gets the new ones.
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { CATALOG } from '../src/furniture/catalog.ts';
import { NAME } from '../src/name.ts';
import { emptyPlan } from '../src/plan/types.ts';
import { FIRST } from '../src/scene/first.ts';
import { CUT_TOP, TAPE } from '../src/scene/look.ts';
import { stampOfPieces, stampOfStills } from '../src/scene/stamp.ts';
import { launch, serve } from '../tests/browser/driver.mjs';
import { showFirst, windowFor } from '../tests/browser/parts/stills.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), kinds = { first, pieces, card }, wanted = process.argv.slice(2);
if (!existsSync(join(root, 'dist/index.html'))) stop('There is no built page yet: npm run build');
if (wanted.some(w => !kinds[w])) stop(`Only these can be asked for: ${Object.keys(kinds).join(', ')}`);

const server = await serve(join(root, 'dist')), chrome = await launch();
try {
  for (const [kind, take] of Object.entries(kinds)) if (!wanted.length || wanted.includes(kind)) await take();
} finally { await chrome.close(); await server.close(); }

function stop(why) { console.error(why); process.exit(1); }

async function open(options) {
  const page = await chrome.page(options);
  await page.goto(server.url);
  await page.run(packing);
  return page;
}

/** Runs in the page: `pack` turns a picture into a smaller kind, as good as it can be with at most so many bytes. */
function packing() {
  window.pack = async (address, { type, best, most }) => {
    const image = new Image(); image.src = address; await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
    canvas.getContext('2d').drawImage(image, 0, 0);
    for (let quality = best; quality > 0.4; quality -= 0.02) {
      const data = canvas.toDataURL(type, quality).split(',')[1], bytes = Math.ceil(data.length * 0.75);
      if (bytes <= most) return { data, quality };
    }
    throw new Error(`This picture does not fit into ${most} bytes.`);
  };
}

async function save(file, content) {
  const path = join(root, file);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

async function savePicture(file, { data, quality }) {
  const bytes = Buffer.from(data, 'base64');
  await save(file, bytes);
  console.log(`${(bytes.length / 1000).toFixed(1).padStart(6)} kB  quality ${Math.round(quality * 100)}  ${file}`);
}

async function saveStamp(folder, stamp) { await save(`${folder}/stamp.json`, `${JSON.stringify(stamp, null, 2)}\n`); }

/** The home of the first visit, by day and in the evening, twice as fine as its window. */
async function first() {
  for (const name of Object.keys(FIRST)) for (const time of ['day', 'evening']) {
    const page = await open(windowFor(name, time));
    await showFirst(page, name, time);
    await savePicture(`src/scene/stills/${name}-${time}.webp`, await page.run(async ({ width, height, insets }, most) => {
      const free = Object.fromEntries(Object.entries(insets).map(([side, v]) => [side, 2 * v]));
      return pack(await window.planner.view.studio.still(2 * width, 2 * height, 'image/png', 1, free), { type: 'image/webp', best: 0.86, most });
    }, FIRST[name], name === 'tall' ? 130_000 : 350_000));
    await page.close();
  }
  await saveStamp('src/scene/stills', stampOfStills());
}

/** One small picture for every piece of the list. */
async function pieces() {
  const [{ output: [program] }] = await build({ root, configFile: false, logLevel: 'error', build: { write: false, target: 'es2022', lib: { entry: 'src/furniture/portrait.ts', name: 'studio', formats: ['iife'] } } });
  const page = await open();
  await page.run(program.code);
  const pictures = await page.run(async ids => {
    const pictures = {};
    await studio.portraits(ids, (id, png) => { pictures[id] = png; });
    for (const id of ids) pictures[id] = await pack(pictures[id], { type: 'image/webp', best: 0.9, most: 12_000 });
    return pictures;
  }, CATALOG.map(c => c.id).filter(id => id !== 'own-model'));
  await page.close();
  for (const [id, picture] of Object.entries(pictures)) await savePicture(`src/furniture/pictures/${id}.webp`, picture);
  await saveStamp('src/furniture/pictures', stampOfPieces());
}

/** The sofa beside the tape, with both names and without any home: the same picture stands beside a link to somebody's own home. */
async function card() {
  const page = await open({ width: 1200, height: 630, calm: true }), sofa = { id: 'card', catalogId: 'sofa-3', position: [3, -0.12, 3.7], rotationY: 0, size: [2.28, 0.83, 0.95] };
  await page.until(() => !!window.planner?.view.studio, 20000);
  const { font, ...picture } = await page.run(async (plan, sofa, names, { TAPE, CUT_TOP }) => {
    const { home, view: { studio } } = window.planner, free = { left: 40, top: 210, right: 40, bottom: 30 };
    home.getState().openHome({ plan, designs: [], pictures: {} });
    await studio.settled();
    studio.setMode('orbit'); studio.setBigTape(true); studio.add(studio.piece(sofa));
    await studio.moveCamera(studio.cameraFor([[-20, 300], [640, 300], [-20, 500], [640, 500]], { azimuth: 12, elevation: 24 }, free), 0);
    const image = new Image(); image.src = await studio.still(1200, 630, 'image/png', 1, free); await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: 1200, height: 630 }), paper = canvas.getContext('2d');
    paper.drawImage(image, 0, 0);
    const FONT = "600 66px 'Reem Kufi', sans-serif", font = (await document.fonts.load(FONT, names.en + names.ar)).length > 0;
    // each name on its own piece of tape, on the side where its language begins
    for (const [name, right] of [[names.en, false], [names.ar, true]]) {
      paper.font = FONT; paper.textBaseline = 'middle'; paper.textAlign = right ? 'right' : 'left'; paper.direction = right ? 'rtl' : 'ltr';
      const width = Math.round(paper.measureText(name).width) + 76, x = right ? 1200 - 48 - width : 48, y = 44, height = 104;
      paper.fillStyle = TAPE; paper.fillRect(x, y, width, height);
      paper.fillStyle = CUT_TOP; paper.fillRect(right ? x + width - 10 : x, y, 10, height);
      for (let tick = 20; tick < width - 4; tick += 20) paper.fillRect(right ? x + width - tick - 3 : x + tick, y + height - 13, 3, 13);
      paper.fillText(name, right ? x + width - 40 : x + 40, y + height / 2 - 4);
    }
    return { font, ...(await pack(canvas.toDataURL(), { type: 'image/jpeg', best: 0.92, most: 300_000 })) };
  }, emptyPlan(), sofa, NAME, { TAPE, CUT_TOP });
  await page.close();
  await savePicture('public/preview.jpg', picture);
  if (!font) console.warn('The page has no font "Reem Kufi" yet, so both names stand there in another one.');
}
