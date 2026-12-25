// The version in one file is meant to be handed on: in a message, on a stick. What lies beside it would be left behind.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

export default async function ({ part, root }) {
  await part('single', 'the one-file version is one file', async () => {
    const folder = join(root, 'dist-single');
    if (!existsSync(folder)) return 'left out, it is not built: npm run build:single';
    assert.deepEqual(await readdir(folder), ['index.html']);
  });
}
