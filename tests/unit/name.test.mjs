// The name of the tool may change. Then src/name.ts is changed, and nothing else: nobody loses a home, and no old name is left behind.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KEYS } from '../../src/core/keys.ts';
import { writeHome } from '../../src/design/file.ts';
import { NAME } from '../../src/name.ts';
import { openSample, SAMPLES } from '../../src/samples/index.ts';
import { written } from './files.mjs';

const holdsName = text => Object.values(NAME).some(name => text.toLowerCase().includes(name.toLowerCase()));
/** The README is for people who look for the tool by its name. */
const MAY = ['src/name.ts', 'README.md'];

test('the name of the tool stands in src/name.ts and in no other file', async () => {
  const files = await written();
  assert.ok(files.length > 100 && files.some(([path, text]) => path === 'src/name.ts' && holdsName(text)), 'the files were read');
  assert.deepEqual(files.filter(([path, text]) => !MAY.includes(path) && (holdsName(path) || holdsName(text))).map(([path]) => path), []);
});

test('what people keep does not hold the name: the storage of their browser and their files', () => {
  assert.deepEqual(Object.values(KEYS).filter(holdsName), []);
  for (const { id } of SAMPLES) assert.equal(holdsName(writeHome(openSample(id))), false, id);
});
