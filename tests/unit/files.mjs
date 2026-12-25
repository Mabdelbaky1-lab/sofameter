// The files that people write, for the tests that look at the words in them. What was downloaded or built is left out.
import { readdir, readFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const LEFT_OUT = ['node_modules', 'dist', 'dist-single', '.git'], WRITTEN = ['.ts', '.tsx', '.mjs', '.json', '.css', '.html', '.md', '.yml', '.txt'];

/** Path and content of every written file below a folder of the project: [['src/main.tsx', '…'], …] */
export async function written(folder = '.') {
  const found = [];
  for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (LEFT_OUT.includes(entry.name)) continue;
    if (entry.isDirectory()) found.push(...(await written(path)));
    else if (WRITTEN.includes(extname(entry.name)) || entry.name === 'LICENSE') found.push([path, await readFile(join(root, path), 'utf8')]);
  }
  return found;
}
