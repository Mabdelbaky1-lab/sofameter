// Writes golden.json: ten homes with their links. They stand for the links that people have sent, so this runs once,
// when the sample homes are final, and never again. A new version of the format gets a file of its own.
//
//   node src/link/make-golden.mjs           writes golden.json beside this file, unless there is one
//   node src/link/make-golden.mjs <file>    writes to another place, to see what would come out
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { readHome, writeHome } from '../design/file.ts';
import { layOut } from '../plan/format.ts';
import { openSample, SAMPLES } from '../samples/index.ts';
import { linkOf, openLink } from './home-link.ts';
import * as lists from './lists.ts';
import { arrived, inventedHome } from './testing.ts';
import { fromSigns, toDigits } from './text.ts';

/** What a link has to carry for this home: every field, and every name that has a place in the lists. */
function usedBy(file) {
  const { rooms, doors, fixtures, designs: [design], ...home } = JSON.parse(writeHome(file)), { light, furniture } = design, used = new Set();
  const fields = (of, thing) => Object.keys(thing).forEach(field => used.add(`${of}.${field}`));
  const name = (list, word) => used.add(`${list} ${lists[list].includes(word) ? word : 'written out'}`);
  const paint = (colours = {}) => Object.entries(colours).forEach(([key, look]) => {
    name('PARTS', key.slice(key.indexOf('.') + 1));
    name('MATERIALS', look.material ?? look);
    if (look.material) fields('paint', look);
    if (look.pattern) name('PATTERNS', look.pattern);
  });
  fields('home', home); fields('design', design); paint(design.paint);
  name('TIMES', light.time ?? light); used.add(`design.light ${typeof light}`);
  for (const room of rooms) { fields('room', room); name('USES', room.use); }
  for (const door of doors) { fields('door', door); name('DOORS', door.kind); used.add(`door.hinge ${door.hinge}, opens ${door.opens}`); }
  for (const { kind, back } of fixtures) { name('FIXTURES', kind); name('SIDES', back); }
  for (const item of furniture) { fields('furniture', item); name('ITEMS', item.item); paint(item.paint); used.add(`furniture.lamp ${typeof item.lamp}`); }
  return used;
}

const visitor = readHome(readFileSync(new URL('../../tests/homes/my-new-home.home.json', import.meta.url), 'utf8')).file;
const entry = (name, file) => ({ name, file, used: usedBy(file) });
const homes = [...SAMPLES.map(({ id }) => entry(id, openSample(id))), entry('home of a visitor', visitor)];

// five invented homes for what these do not use: each time the one that adds the most
const invented = Array.from({ length: 100 }, (_, seed) => entry(`invented ${seed}`, inventedHome(seed)));
const missing = new Set(invented.flatMap(({ used }) => [...used])), news = ({ used }) => [...used].filter(one => missing.has(one)).length;
homes.forEach(({ used }) => used.forEach(one => missing.delete(one)));
while (homes.length < 10) {
  const next = invented.reduce((best, home) => (news(home) > news(best) ? home : best));
  homes.push(next);
  next.used.forEach(one => missing.delete(one));
}
assert.deepEqual([...missing], [], 'no golden link carries these');

const { CompressionStream } = globalThis, linkTo = async file => (await linkOf(file, '', '')).url, golden = [];
for (const { name, file } of homes) {
  const link = await linkTo(file), code = `#q1${toDigits(fromSigns(link.slice(3)))}`;
  globalThis.CompressionStream = undefined;
  const unpacked = await linkTo(file);   // as an older browser makes it
  globalThis.CompressionStream = CompressionStream;
  const home = writeHome(arrived(file));
  for (const hash of [link, unpacked, code]) {
    const opened = await openLink(hash);
    assert.deepEqual([opened.issues, opened.file && writeHome(opened.file)], [[], home], name);
  }
  golden.push({ name, link, unpacked, code, home: JSON.parse(home) });
  console.log(`${name.padEnd(20)}${String(link.length).padStart(6)} signs, unpacked ${String(unpacked.length).padStart(5)}, ${String(code.length).padStart(5)} in a code`);
}
const elsewhere = process.argv[2];
writeFileSync(elsewhere ?? new URL('golden.json', import.meta.url), `${layOut(golden)}\n`, { flag: elsewhere ? 'w' : 'wx' });
