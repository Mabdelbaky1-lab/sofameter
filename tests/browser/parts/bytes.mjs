// How much has to be downloaded before somebody sees the home. This does not depend on the computer, so it is checked with every build.
import assert from 'node:assert/strict';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { say } from '../../../src/page/texts.ts';
import { has, leftOut } from '../joined.mjs';

/** The most, in kB, compressed. If something grows beyond it, it has to become smaller, or to come later. */
const MOST = { tall: 130, wide: 350, program: 350, 'phone ar': 750, 'phone en': 620, 'desktop ar': 950, 'desktop en': 950, piece: 12 };
const STILL = /(tall|wide-en|wide-ar)-(day|evening)-[\w-]+\.webp$/, FONT = /\.woff2$/;

/** Runs in the page: keeps a list of what has come when the first live picture is there. */
function listen() {
  requestAnimationFrame(function wait() {
    if (!window.planner) { requestAnimationFrame(wait); return; }
    window.planner.page.subscribe(({ picture }) => {
      if (picture === 'live') window.came ??= [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')].map(r => ({ name: r.name, kB: r.encodedBodySize / 1000 }));
    });
  });
}
const sum = files => files.reduce((all, { kB }) => all + kB, 0);

export default async function ({ part, open, root, DEVICES }) {
  await part('bytes', 'the first visit: what has to be downloaded before the first live picture', async () => {
    const found = [], tooMuch = [];
    for (const device of ['phone', 'desktop']) for (const lang of ['ar', 'en']) {
      const who = `${device} ${lang}`, page = await open('', { ...DEVICES[device], lang, before: listen });
      await page.until(() => !!window.came, 20000);
      const came = await page.run(() => window.came), pictures = came.filter(({ name }) => name.endsWith('.webp')), stills = pictures.filter(({ name }) => STILL.test(name)), fonts = came.filter(({ name }) => FONT.test(name));
      const program = came.filter(file => !pictures.includes(file) && !fonts.includes(file));
      assert.ok(program.length > 3 && program.every(({ kB }) => kB > 0), `${who}: ${JSON.stringify(program)}`);
      assert.deepEqual(pictures.filter(file => !stills.includes(file)), [], `${who}: pictures that nobody sees yet`);
      assert.equal(stills.length, has('engine') ? 1 : 0, `${who}: one still picture, and only one`);
      for (const [what, files, most] of [['the still picture', stills, device === 'phone' ? MOST.tall : MOST.wide], ['the program', program, MOST.program], ['everything', came, MOST[who]]]) if (sum(files) > most) tooMuch.push(`${who}: ${what} has ${sum(files).toFixed(0)} kB and not ${most}: ${files.map(({ name, kB }) => `${name.split('/').at(-1)} ${kB.toFixed(1)}`).join(', ')}`);
      found.push(`${who}: still ${sum(stills).toFixed(0)}, program ${sum(program).toFixed(0)}, fonts ${sum(fonts).toFixed(0)}, together ${sum(came).toFixed(0)} kB`);
      await page.done();
    }
    assert.deepEqual(tooMuch, []);
    return `${found.join('\n        ')}${has('engine') ? '' : `\n        ${leftOut('engine')}`}`;
  });

  await part('small-pictures', 'the small pictures of the furniture are small, and they come with the list', async () => {
    if (!has('furnishing')) return leftOut('furnishing');
    const folder = join(root, 'dist/assets'), files = (await readdir(folder)).filter(name => name.endsWith('.webp') && !STILL.test(name)), sizes = await Promise.all(files.map(async name => [name, (await stat(join(folder, name))).size / 1000]));
    assert.ok(files.length > 40, `${files.length} pictures`); assert.deepEqual(sizes.filter(([, kB]) => kB > MOST.piece), []);
    const page = await open('', DEVICES.phone), asked = () => page.requests.filter(name => name.endsWith('.webp') && !STILL.test(name)).length;
    await page.clickOn('button', say('en', 'first.walk')); await page.settled(); assert.equal(asked(), 0, 'nobody has seen the list yet');
    await page.clickOn('.modes button', say('en', 'mode.furnish')); await page.settled(); await page.clickOn('.add');
    await page.until(() => [...document.querySelectorAll('.things img')].some(image => image.naturalWidth > 0), 10000); assert.ok(asked() > 0);
    await page.done();
    return `${files.length} pictures, the largest has ${Math.max(...sizes.map(([, kB]) => kB)).toFixed(1)} kB`;
  });
}
