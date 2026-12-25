// The code for another phone, see src/link/qr.ts: Chrome has a reader of its own, and it must find in the drawn code
// what the page has put in.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { readHome, writeHome } from '../../../src/design/file.ts';
import { linkOf, openLink } from '../../../src/link/home-link.ts';
import { codeOf, QR_MOST } from '../../../src/link/qr.ts';
import { arrived, inventedHome } from '../../../src/link/testing.ts';
import { openSample } from '../../../src/samples/index.ts';

const ADDRESS = 'https://example.org/sofameter/', SQUARE = 3, EDGE = 4;
const codeFor = async home => codeOf((await linkOf(home, '', ADDRESS)).url);

/** Runs in the page: draws a code over everything else and hands back what Chrome reads in it. */
async function readDrawn(rows, square, edge) {
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d');
  canvas.width = canvas.height = (rows.length + 2 * edge) * square;
  canvas.style = 'position: fixed; top: 0; left: 0; z-index: 99';
  pen.fillStyle = 'white'; pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = 'black';
  rows.forEach((row, y) => [...row].forEach((dark, x) => { if (dark === '1') pen.fillRect((edge + x) * square, (edge + y) * square, square, square); }));
  document.body.append(canvas);
  return (await new BarcodeDetector({ formats: ['qr_code'] }).detect(canvas)).map(code => code.rawValue);
}

export default async function ({ part, open, root, pictures, SAMPLES }) {
  await part('qr', `Chrome reads the codes of all homes, drawn at ${SQUARE} pixels a square`, async () => {
    const homes = SAMPLES.map(id => [id, openSample(id)]);
    homes.push(['home of a visitor', readHome(await readFile(join(root, 'tests/homes/my-new-home.home.json'), 'utf8')).file]);
    const most = 17 + 4 * QR_MOST;
    for (let seed = 0; seed < 100 && homes.length < SAMPLES.length + 2; seed++) if ((await codeFor(inventedHome(seed)))?.size === most) homes.push(['the densest', inventedHome(seed)]);
    assert.equal(homes.length, SAMPLES.length + 2, `no invented home has a code of ${most} squares`);

    const side = (most + 2 * EDGE) * SQUARE, page = await open('', { width: side, height: side }), sizes = [];
    const reads = await page.run(async () => 'BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code'));
    if (!reads) { await page.done(); return 'this browser has no reader for codes, so nothing was read'; }
    for (const [name, home] of homes) {
      const { size, dark } = await codeFor(home), rows = Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => Number(dark(x, y))).join(''));
      const texts = await page.run(readDrawn, rows, SQUARE, EDGE);
      assert.equal(texts.length, 1, `${name}: Chrome found ${texts.length} codes`);
      assert.ok(texts[0].startsWith(`${ADDRESS}#q1`), `${name}: ${texts[0].slice(0, 60)}`);
      const { file, issues } = await openLink(texts[0].slice(ADDRESS.length));
      assert.deepEqual([issues, writeHome(file)], [[], writeHome(arrived(home))], name);
      sizes.push(`${name} ${size}`);
    }
    if (pictures) await page.picture(join(resolve(pictures), '21-share-link-code.png'));
    await page.done();
    return `${sizes.join(', ')} squares`;
  });
}
