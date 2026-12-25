// What a small window on a computer does not show, but every phone does. It is looked up in the style sheets of the page.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { written } from './files.mjs';

/** Every rule without its frame, as [file, selector, declarations]. A rule inside @media counts like any other. */
const files = await written('src');
/** Every rule of every style sheet: file, selector and lines. */
const rules = files.filter(([path]) => path.endsWith('.css')).flatMap(([path, text]) => (
  [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{([^{}]*)\}/g)]
    .map(([, selector, body]) => [path, selector.trim(), body.split(';').map(line => line.trim()).filter(Boolean)])
));
const where = ([path, selector], what) => `${path}, ${selector}: ${what}`;

test('the style sheets were read', () => { assert.ok(rules.length > 300, `${rules.length} rules`); });

test('the style sheet of the page comes first, so that the one of a part can change its rules', () => {
  const [, main] = files.find(([path]) => path.endsWith('main.tsx')), own = [...main.matchAll(/^import .*'(\.[^']*)';$/gm)].map(m => m[1]);
  assert.ok(own.length > 5); assert.equal(own[0], './page/page.css');
});

/** The next line says the same in dvh: for the whole property or, like inset-block-end after inset, for the one part that needs it. */
const follows = (line, next = '') => {
  const [property] = line.split(':'), [name, value] = next.split(/:\s*/), all = line.replace(/(\d)v(h|min|max)\b/g, '$1dv$2');
  return name.startsWith(property) && /\ddv/.test(value) && all.endsWith(value) && !/\ddv/.test(all.slice(0, -value.length));
};
test('100vh is higher than the free window of a phone, so the same line with dvh follows', () => {
  const right = [['height: 100vh', 'height: 100dvh'], ['inset: 0 0 20vh', 'inset-block-end: 20dvh']];
  const wrong = [['height: 100vh', 'width: 100dvh'], ['height: 100vh', 'height: 90dvh'], ['inset: 10vh 0 20vh', 'inset-block-end: 20dvh'], ['height: 100vh']];
  assert.deepEqual([right, wrong].map(all => all.map(lines => follows(...lines))), [[true, true], [false, false, false, false]]);
  assert.deepEqual(rules.flatMap(rule => rule[2].flatMap((line, i) => (/\d(vh|vmin|vmax)\b/.test(line) && !follows(line, rule[2][i + 1]) ? [where(rule, line)] : []))), []);
});

test('no field has letters under 16 px, because an iPhone would enlarge the page', () => {
  const size = line => Number(line.match(/^font(?:-size)?:.*?([\d.]+)px/)?.[1] ?? 16), field = /(^|[\s>+~,(])(input|select|textarea)(?![\w-])/;
  assert.deepEqual(rules.flatMap(rule => (field.test(rule[1]) ? rule[2].filter(line => size(line) < 16).map(line => where(rule, line)) : [])), []);
});

test('what must not be selected by a finger that stays down says so for every browser', () => {
  assert.deepEqual(rules.filter(([, , lines]) => lines.includes('user-select: none') && !(lines.includes('-webkit-user-select: none') && lines.includes('-webkit-touch-callout: none'))).map(rule => where(rule, 'user-select')), []);
});

/** What a place hands over with each thing: the colour of a swatch. */
const HANDED = ['--c'];
test('every colour and size that is asked for by name exists', () => {
  const code = files.filter(([path]) => /\.tsx?$/.test(path)).flatMap(([, text]) => [...text.matchAll(/'(--[\w-]+)'/g)].map(m => m[1]));
  const named = new Set([...HANDED, ...code, ...rules.flatMap(([, , lines]) => lines.flatMap(line => line.match(/^(--[\w-]+):/)?.[1] ?? []))]);
  assert.deepEqual(rules.flatMap(rule => rule[2].flatMap(line => [...line.matchAll(/var\((--[\w-]+)\)/g)].filter(m => !named.has(m[1])).map(m => where(rule, m[1])))), []);
});

test('colours for the mouse are only there where there is one, because after a tap they would stay on the button', () => {
  const withMouse = /@media \(hover: hover\) \{(?:[^{}]*\{[^{}]*\})*\s*\}/g;
  assert.deepEqual(files.filter(([path]) => path.endsWith('.css')).flatMap(([path, text]) => (text.replace(withMouse, '').includes(':hover') ? [path] : [])), []);
});

test('a name and its mark stand apart, because Arabic letters would join over a border between two words on one line', () => {
  const beside = rules.filter(([, selector, lines]) => selector.endsWith('.size small') && lines.some(line => line.startsWith('display:')));
  assert.ok(beside.length); assert.deepEqual(beside.filter(([, , lines]) => lines.includes('display: inline')).map(rule => where(rule, 'display: inline')), []);
});
