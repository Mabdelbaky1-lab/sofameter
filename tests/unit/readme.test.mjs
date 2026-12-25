// The README is what many people see first: its links lead somewhere, both languages tell the same, and nothing is forgotten.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { PAGE } from '../../src/name.ts';
import { root } from './files.mjs';

const readme = await readFile(join(root, 'README.md'), 'utf8'), shown = readme.replace(/<!--[\s\S]*?-->/g, ''), [english, arabic] = shown.split('<div dir="rtl">');
const links = [...shown.matchAll(/\]\(([^)]+)\)|src="([^"]+)"/g)].map(m => m[1] ?? m[2]);

test('the first line leads to the page, and the links between the parts work', () => {
  assert.ok(shown.split('\n')[0].endsWith(`](${PAGE})`));
  const parts = [...shown.matchAll(/^#+ (.+)$/gm)].map(m => `#${m[1].toLowerCase().replaceAll(' ', '-')}`), inside = links.filter(link => link.startsWith('#'));
  assert.ok(inside.length); assert.deepEqual(inside.filter(link => !parts.includes(link)), []);
});

test('Arabic has everything that English has', () => {
  const count = text => ({ pictures: text.match(/docs\/[\w-]+\.webp/g)?.length, abilities: text.match(/^\*\*[^[\n]+\*\* /gm)?.length, steps: text.match(/^\d\. /gm)?.length, limits: text.match(/^- (?!\[)/gm)?.length, page: text.includes(`](${PAGE})`) });
  assert.deepEqual(count(arabic), count(english)); assert.equal(count(english).abilities, 3);
});

/** Pictures and numbers can only be made from the finished page, which is not published without them. While it is being built, a test
 *  only tells what is missing. */
test('nothing is missing: every file that is linked, every picture and every number', t => {
  const files = links.filter(link => !/^(https:|#)/.test(link)), missing = [...files.filter(file => !existsSync(join(root, file))), ...[...readme.matchAll(/<!-- MISSING: (.*)/g)].map(m => m[1].replace(/ -->$/, ''))];
  assert.ok(files.length > 5);
  if (process.env.RELEASE === '1') assert.deepEqual(missing, []);
  else if (missing.length) t.diagnostic(`still missing in the README: ${missing.join(' | ')}`);
});
