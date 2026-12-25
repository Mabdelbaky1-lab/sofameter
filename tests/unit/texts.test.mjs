// The words of the page: all of them in src/page/texts.json, each one used, and one word for one thing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';
import { written } from './files.mjs';

const files = await written('src'), code = [...files, ...(await written()).filter(([path]) => path === 'vite.config.ts')].filter(([path]) => /\.tsx?$/.test(path) && !path.endsWith('.test.ts'));
const table = JSON.parse(files.find(([path]) => path === 'src/page/texts.json')[1]), keys = Object.keys(table);
/** Everything has to be there before the page is published. While it is being built, a test only tells what is missing. */
const release = process.env.RELEASE === '1';

test('every text is used', t => {
  const all = code.map(([, text]) => text).join('\n');
  // say(`mode.${name}`) uses all texts that begin like this
  const families = [...all.matchAll(/`([a-z][\w.-]*\.)\$\{/g)].map(m => m[1]), unused = keys.filter(key => !all.includes(`'${key}'`) && !families.some(start => key.startsWith(start)));
  if (release) assert.deepEqual(unused, []);
  else if (unused.length) t.diagnostic(`${unused.length} of ${keys.length} texts are not used yet: ${unused.join(' ')}`);
});

test('every step that can be taken back has a name', () => {
  const names = files.find(([path]) => path === 'src/core/store.ts')[1].match(/type StepName = ([^;]+);/)[1].match(/[\w-]+/g);
  assert.ok(names.length > 10);
  assert.deepEqual(names.filter(name => !keys.includes(`step.${name}`)), []);
});

test('no words stand in the code of the page, where nobody would translate them', () => {
  const SPOKEN = /^(title|label|alt|placeholder|aria-(label|description|valuetext|roledescription))$/, found = [];
  for (const [path, text] of code.filter(([path]) => path.startsWith('src/page/'))) {
    const visit = node => {
      const words = ts.isJsxText(node) ? node.text : ts.isJsxAttribute(node) && SPOKEN.test(node.name.getText()) && node.initializer && ts.isStringLiteral(node.initializer) ? node.initializer.text : '';
      if (/\p{L}{2}/u.test(words)) found.push(`${path}: ${words.trim()}`);
      if (ts.isStringLiteralLike(node) && /\p{Script=Arabic}/u.test(node.text)) found.push(`${path}: ${node.text}`);
      ts.forEachChild(node, visit);
    };
    visit(ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
  }
  assert.deepEqual(found, []);
});

test('one word for one thing: the words that were replaced are gone', t => {
  const OLD = ['المنزل', 'غرفة المعيشة', 'تلفاز', 'بمفصلات', 'منزلق', 'Hallway', 'Guest lounge', 'Outside door'], found = [];
  for (const [path, text] of files.filter(([path]) => !path.endsWith('.test.ts'))) for (const word of OLD) if (text.includes(word)) found.push(`${path}: ${word}`);
  assert.deepEqual(found.filter(where => release || where.startsWith('src/page/')), []);
  if (found.length) t.diagnostic(`still in the lists of the engine: ${found.join(', ')}`);
});
