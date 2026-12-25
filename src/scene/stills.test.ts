import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { CATALOG } from '../furniture/catalog.ts';
import { FIRST, type StillName } from './first.ts';
import { stampOfPieces, stampOfStills } from './stamp.ts';

const STILLS = new URL('./stills/', import.meta.url), PIECES = new URL('../furniture/pictures/', import.meta.url), CARD = new URL('../../public/preview.jpg', import.meta.url);
const pictures = (folder: URL): string[] => readdirSync(folder).filter(f => f.endsWith('.webp')).sort();
const stampIn = (folder: URL): unknown => JSON.parse(readFileSync(new URL('stamp.json', folder), 'utf8'));

/** Width and height from the head of a webp file; one with a transparent ground has another head. */
function sizeOf(b: Uint8Array): [number, number] {
  if (String.fromCharCode(...b.subarray(12, 16)) === 'VP8X') return [1 + b[24] + (b[25] << 8), 1 + b[27] + (b[28] << 8)];
  return [b[26] + ((b[27] & 63) << 8), b[28] + ((b[29] & 63) << 8)];
}

test('the still pictures of the first visit are as new as the home, the camera and the look', () => {
  assert.deepEqual(stampIn(STILLS), stampOfStills(), 'The still pictures are old. Make new ones: npm run build && npm run stills');
});

test('the small pictures are as new as the pieces they show', () => {
  assert.deepEqual(stampIn(PIECES), stampOfPieces(), 'The small pictures are old. Make new ones: npm run build && npm run stills -- pieces');
});

test('six still pictures, twice as fine as the window they are made for, and small enough for a phone', () => {
  const names = Object.keys(FIRST) as StillName[];
  assert.deepEqual(pictures(STILLS), names.flatMap(n => [`${n}-day.webp`, `${n}-evening.webp`]).sort());
  for (const name of names) for (const time of ['day', 'evening']) {
    const file = readFileSync(new URL(`${name}-${time}.webp`, STILLS));
    assert.deepEqual(sizeOf(file), [2 * FIRST[name].width, 2 * FIRST[name].height], name);
    assert.ok(file.length <= (name === 'tall' ? 130_000 : 350_000), `${name}-${time} has ${file.length} bytes`);
  }
});

test('one small picture for every piece of the list', () => {
  const ids = CATALOG.map(c => c.id).filter(id => id !== 'own-model');
  assert.equal(ids.length, 53);
  assert.deepEqual(pictures(PIECES), ids.map(id => `${id}.webp`).sort());
  for (const id of ids) {
    const file = readFileSync(new URL(`${id}.webp`, PIECES));
    assert.deepEqual(sizeOf(file), [408, 276], id);
    assert.ok(file.length <= 12_000, `${id} has ${file.length} bytes`);
  }
});

test('the picture for messengers is there and small enough', () => {
  const file = readFileSync(CARD);
  assert.ok(file[0] === 0xff && file[1] === 0xd8, 'it is a JPEG');
  assert.ok(file.length > 20_000 && file.length <= 300_000, `it has ${file.length} bytes`);
});
