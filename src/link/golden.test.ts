// Ten homes with the links that lead to them, made before the first version went online. A link that somebody has sent
// must open for ever, so nobody changes golden.json, whatever changes in the page. A new version of the format gets a
// file of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readHome, writeHome } from '../design/file.ts';
import { openLink } from './home-link.ts';

declare module 'node:test' {
  export function test(name: string, options: { skip: string | false }, run: () => Promise<void>): void;
}
/** `unpacked` is the link as an older browser makes it, `code` the one that stands in the square code. */
interface Golden { name: string; link: string; unpacked: string; code: string; home: unknown }

// the file is written when the sample homes are final; before that there is nothing to test, but no release either
const file = './golden.json', golden: Golden[] | null = await import(file, { with: { type: 'json' } }).then(json => json.default, error => {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  return null;
});
const release = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.RELEASE === '1';
const skip = !golden && !release && 'golden.json is not there yet: node src/link/make-golden.mjs';

test('the ten golden links still open: packed, not packed, and out of a square code', { skip }, async () => {
  assert.equal(golden?.length, 10, 'src/link/golden.json');
  for (const { name, link, unpacked, code, home } of golden!) for (const hash of [link, unpacked, code]) {
    const opened = await openLink(hash), { file, issues } = readHome(home);
    if ('problem' in opened) return assert.fail(`${name}: ${opened.problem}`);
    assert.deepEqual([opened.issues, issues], [[], []], name);
    assert.equal(writeHome(opened.file), writeHome(file!), name);
  }
});
