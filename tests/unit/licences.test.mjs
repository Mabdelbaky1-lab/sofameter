// Everything that other people made and that is inside the page has its licence in THIRD-PARTY.md. What is inside is asked from the
// build itself, so nothing can be forgotten there.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { build } from 'vite';
import { PAGE } from '../../src/name.ts';
import { root } from './files.mjs';

const read = path => readFile(join(root, path), 'utf8'), words = text => text.replace(/^> ?/gm, '').replace(/\s+/g, ' ').trim();
/** The chapters of THIRD-PARTY.md: heading, and the licence that stands in it. */
const chapters = (await read('THIRD-PARTY.md')).split(/^### /m).slice(1).map(text => ({ heading: text.split('\n')[0], licence: words(text.match(/```text\n([\s\S]*?)```/)?.[1] ?? '') }));
/** Small pieces that the build adds by itself. Their licences lie inside the one of vite. */
const ADDED = [['\0vite/', 'vite'], ['\0commonjsHelpers', '@rollup/plugin-commonjs']];
const isOurs = id => id.startsWith(root) && !id.includes('/node_modules/');

test('every program inside the page', async () => {
  const { output } = await build({ root, configFile: join(root, 'vite.config.ts'), logLevel: 'silent', build: { write: false } }), inside = new Set();
  for (const { modules = {} } of output) for (const [id, { renderedLength }] of Object.entries(modules)) {
    if (!renderedLength || isOurs(id)) continue;
    inside.add([...id.matchAll(/node_modules\/((?:@[^/]+\/)?[^/]+)\//g)].at(-1)?.[1] ?? ADDED.find(([start]) => id.startsWith(start))?.[1] ?? id);
  }
  assert.ok(inside.has('three') && inside.has('react-dom'), [...inside].join());
  for (const name of inside) {
    const from = ADDED.some(([, added]) => added === name) ? 'vite' : name, chapter = chapters.find(({ heading }) => heading.startsWith(`${name} `));
    assert.ok(chapter, `${name} is not in THIRD-PARTY.md`);
    assert.ok(chapter.heading.endsWith(` ${JSON.parse(await read(`node_modules/${from}/package.json`)).version}`), `the version of ${name}: ${chapter.heading}`);
    const [file] = (await readdir(join(root, 'node_modules', from))).filter(f => /^licen[cs]e/i.test(f));
    for (const part of ['Copyright', 'Permission is hereby granted', 'WITHOUT WARRANTY OF ANY KIND']) assert.ok(chapter.licence.includes(part), `${name}: ${part}`);
    assert.ok(words(await read(`node_modules/${from}/${file}`)).includes(chapter.licence), `the licence of ${name} is the one that comes with it`);
  }
});

test('every font, with its licence beside it', async () => {
  const files = await readdir(join(root, 'src/fonts')), licences = await Promise.all(files.filter(f => f.endsWith('.txt')).map(f => read(`src/fonts/${f}`)));
  assert.equal(licences.length, 2);
  for (const text of licences) assert.ok(chapters.some(({ licence }) => licence === words(text)), text.split('\n')[0]);
  for (const font of files.filter(f => !f.endsWith('.txt'))) {
    // IBMPlexSansArabic-Regular.woff2 → IBM Plex Sans Arabic
    const family = font.replace(/[-.].*/, '').replace(/([a-z]|IBM)(?=[A-Z])/g, '$1 ');
    assert.ok(chapters.some(({ heading }) => heading.includes(family)), `${family} is not in THIRD-PARTY.md`);
  }
});

test('the page itself is under the MIT licence, and its address is known', async () => {
  const licence = await read('LICENSE');
  assert.match(licence, /^MIT License\n\nCopyright \(c\) \d{4} \p{L}+ \p{L}+/u);
  assert.equal(JSON.parse(await read('package.json')).license, 'MIT');
  assert.match(PAGE, /^https:\/\/.+\/$/);
});
