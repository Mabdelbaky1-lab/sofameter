// The colours are calculated from the variables in page.css: words need a contrast of 4.5, borders and large signs 3.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { root } from './files.mjs';

const css = await readFile(join(root, 'src/page/page.css'), 'utf8');
const colours = selector => Object.fromEntries([...css.match(new RegExp(`^${selector} \\{([^}]*)\\}`, 'm'))[1].matchAll(/(--[\w-]+): (#[0-9A-F]{6});/g)].map(m => [m[1], m[2]]));
const day = colours(':root'), LIGHTS = { day, evening: { ...day, ...colours('\\[data-light="evening"\\]') } };

/** How bright a colour is and how two of them stand against each other, as WCAG 2 calculates it. */
const brightness = colour => [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [light, dark] = [brightness(a), brightness(b)].sort((x, y) => y - x); return (light + 0.05) / (dark + 0.05); };

const WORDS = [
  ['--on-mat', '--mat'], ['--on-mat-soft', '--mat'], ['--ink', '--paper'], ['--ink', '--paper-low'], ['--ink', '--press'], ['--ink-soft', '--paper'], ['--ink-soft', '--paper-low'], ['--ink-soft', '--press'],
  ['--on-fill', '--fill'], ['--on-tape', '--tape'], ['--stop', '--paper'], ['--stop', '--stop-low'], ['--ink', '--stop-low'],
  // always the same, by day and in the evening: the paper button on the mat, the dark strip, the red flag
  ['#16302B', '#FBFCFA'], ['#FFFFFF', '#16302B'], ['#FFFFFF', '#B23325'],
];
const SIGNS = [['--field', '--paper'], ['--tape', '--mat'], ['--ink', '--paper']];

test('the contrast is calculated as WCAG says', () => {
  assert.equal(contrast('#000000', '#FFFFFF').toFixed(1), '21.0'); assert.equal(contrast('#777777', '#FFFFFF').toFixed(2), '4.48');
});

for (const [light, named] of Object.entries(LIGHTS)) {
  test(`words, borders and signs can be read: ${light}`, () => {
    const faint = (pairs, least) => pairs.map(pair => [pair.join(' on '), contrast(...pair.map(name => named[name] ?? name))]).filter(([, value]) => value < least).map(([names, value]) => `${names}: ${value.toFixed(2)}`);
    assert.deepEqual(faint(WORDS, 4.5), []); assert.deepEqual(faint(SIGNS, 3), []);
  });
}
