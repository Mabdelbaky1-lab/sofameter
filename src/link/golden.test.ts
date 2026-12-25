// Ten homes with the links that lead to them, made before the first version went online. A link that somebody has sent
// must open for ever, so nobody changes golden.json, whatever changes in the page. A new version of the format gets a
// file of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readHome, writeHome } from '../design/file.ts';
import golden from './golden.json' with { type: 'json' };
import { openLink } from './home-link.ts';

test('the ten golden links still open: packed, not packed, and out of a square code', async () => {
  assert.equal(golden.length, 10);
  // `unpacked` is the link as an older browser makes it, `code` the one that stands in the square code
  for (const { name, link, unpacked, code, home } of golden) for (const hash of [link, unpacked, code]) {
    const opened = await openLink(hash), { file, issues } = readHome(home);
    if ('problem' in opened) return assert.fail(`${name}: ${opened.problem}`);
    assert.deepEqual([opened.issues, issues], [[], []], name);
    assert.equal(writeHome(opened.file), writeHome(file!), name);
  }
});
