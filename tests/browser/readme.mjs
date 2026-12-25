// Takes the pictures of the README from the finished page: node tests/browser/run.mjs --only readme
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { linkOf } from '../../src/link/home-link.ts';
import { say } from '../../src/page/texts.ts';
import { openSample } from '../../src/samples/index.ts';

const WINDOW = { width: 1200, height: 750, scale: 2 }, PHONE = { width: 390, height: 844, scale: 2, phone: true };
/** Milliseconds from one picture to the next, and how long the last one stays. */
const STEP = 80, LAST = 2500;

/** Runs in the page: from now on time only goes on when step() is called, so a busy computer leaves no gaps in the film. */
function ownClock() {
  let now = performance.now(), waiting = [];
  window.requestAnimationFrame = run => waiting.push(run);
  window.step = ms => { now += ms; const all = waiting; waiting = []; for (const run of all) run(now); };
}

/** Runs in an empty page: what is different from the picture before, as a small file with its place. null: nothing is. */
async function changed(picture) {
  const image = await createImageBitmap(await (await fetch(picture)).blob()), { width, height } = image, whole = new OffscreenCanvas(width, height), pen = whole.getContext('2d', { alpha: false });
  pen.drawImage(image, 0, 0);
  const now = pen.getImageData(0, 0, width, height).data, old = window.shown;
  let [left, top, right, bottom] = old ? [width, height, -1, -1] : [0, 0, width - 1, height - 1];
  if (old) for (let i = 0; i < now.length; i += 4) {
    // smaller differences are only the noise of a soft shadow
    if (Math.abs(now[i] - old[i]) + Math.abs(now[i + 1] - old[i + 1]) + Math.abs(now[i + 2] - old[i + 2]) < 18) continue;
    const x = (i / 4) % width, y = Math.floor(i / 4 / width); left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  if (right < 0) return null;
  window.shown = now;
  // the format only knows even places
  left -= left % 2; top -= top % 2;
  const size = [right - left + 1, bottom - top + 1], part = new OffscreenCanvas(...size); part.getContext('2d', { alpha: false }).drawImage(whole, left, top, ...size, 0, 0, ...size);
  const bytes = new Uint8Array(await (await part.convertToBlob({ type: 'image/webp', quality: 0.72 })).arrayBuffer());
  return { at: [left, top], size, data: btoa(Array.from(bytes, b => String.fromCharCode(b)).join('')) };
}

const number = (value, bytes) => Buffer.from(Array.from({ length: bytes }, (_, i) => (value >> (8 * i)) & 255));
const chunk = (name, ...data) => { const all = Buffer.concat(data); return Buffer.concat([Buffer.from(name), number(all.length, 4), all, Buffer.alloc(all.length % 2)]); };
/** The picture inside a WebP file, without the frame and the colour profile around it. */
function picture(file) {
  for (let at = 12; at < file.length;) { const size = 8 + file.readUInt32LE(at + 4), end = at + size + (size % 2); if (file.toString('latin1', at, at + 4) === 'VP8 ') return file.subarray(at, end); at = end; }
  throw new Error('there is no picture in this file');
}
/** Many pictures as one moving WebP: https://developers.google.com/speed/webp/docs/riff_container */
function film([width, height], pictures) {
  const less = value => number(value - 1, 3), MOVES = 2, ON_TOP = 2;
  const frames = pictures.map(({ at, size, data, ms }) => chunk('ANMF', ...at.map(v => number(v / 2, 3)), ...size.map(less), number(ms, 3), number(ON_TOP, 1), picture(Buffer.from(data, 'base64'))));
  return chunk('RIFF', Buffer.from('WEBP'), chunk('VP8X', number(MOVES, 4), less(width), less(height)), chunk('ANIM', number(0, 6)), ...frames);
}

export async function readme({ open, chrome, server, root }) {
  const folder = join(root, 'docs'), told = []; await mkdir(folder, { recursive: true });
  const keep = async (name, data) => { await writeFile(join(folder, `${name}.webp`), data); told.push(`${name} ${(data.length / 1000).toFixed(0)} kB`); };
  const take = async page => Buffer.from((await page.tell('Page.captureScreenshot', { format: 'webp', quality: 86 })).data, 'base64');

  for (const lang of ['en', 'ar']) {
    const t = (key, values) => say(lang, key, values), named = name => (lang === 'en' ? name : `${name}-${lang}`);

    // the sofa on its whole way, from outside to its place
    const first = await open('', { ...WINDOW, lang }), empty = await chrome.page(), pictures = [], again = words => document.querySelector('.again').textContent === words;
    await first.clickOn('.again'); await first.until(again, 10000, t('first.again')); await first.settled();
    await first.run(ownClock); await first.clickOn('.again');
    for (let i = 0; i < 250 && (i < 5 || !(await first.run(again, t('first.again')))); i++) {
      await first.run(() => { window.step(0); }); await first.run(ms => { window.step(ms); }, STEP);
      const { data } = await first.tell('Page.captureScreenshot', { format: 'png' }), next = await empty.run(changed, `data:image/png;base64,${data}`);
      if (next) pictures.push({ ...next, ms: STEP }); else pictures.at(-1).ms += STEP;
    }
    pictures.at(-1).ms += LAST; await first.done(); await empty.close();
    const moving = film(pictures[0].size, pictures), seconds = pictures.reduce((sum, { ms }) => sum + ms, 0) / 1000;
    assert.ok(moving.length < 3e6 && seconds >= 10 && seconds <= 20, `${seconds} seconds, ${moving.length} bytes`); await keep(named('gets-in'), moving);

    const way = await open('&home=courtyard', { ...WINDOW, lang });
    await way.run(() => { const { design, select } = window.planner.home.getState(); window.planner.page.setState({ place: 'furnish' }); select({ kind: 'furniture', id: design.furniture.find(({ catalogId }) => catalogId === 'sofa-3').id }); });
    await way.clickOn('.ask', t('way.ask')); await way.until(() => !!document.querySelector('.way .answer'), 30000); await way.settled(); await keep(named('way'), await take(way)); await way.done();

    const check = await open('', { ...WINDOW, lang });
    await check.drop(join(root, 'tests/homes/my-new-home.home.json')); await check.until(() => !window.planner.home.getState().open.sample); await check.run(() => { window.planner.page.setState({ message: null }); });
    await check.clickOn('.modes button', t('mode.draw')); await check.clickOn('.tools button', t('draw.check')); await check.settled(); await check.drag(await check.at(3, 200), await check.at(800, 204));
    await check.typeSize(t('check.tape'), '8.17'); await check.settled(); await keep(named('check'), await take(check)); await check.done();

    const file = openSample('courtyard'), { hash } = new URL((await linkOf(file, file.designs[0].id, server.url)).url), sent = await open(hash, { ...PHONE, lang });
    await sent.settled(); await keep(named('link'), await take(sent)); await sent.done();
  }
  return told.join(', ');
}
