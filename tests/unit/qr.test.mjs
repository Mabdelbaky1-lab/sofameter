import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeOf, fromDigits, QR_MOST } from '../../src/link/qr.ts';
import { squaresOf } from '../../src/link/squares.ts';
import { toSigns } from '../../src/link/text.ts';
import { dice } from '../../src/plan/testing.ts';
import { pointsOfMasks, readCode } from './qr-read.mjs';

const roll = dice(18004);
const digits = count => Array.from({ length: count }, () => roll(0, 9)).join('');
/** A link with that many random bytes behind the mark. */
const link = (address, count) => `${address}#h1${toSigns(Uint8Array.from({ length: count }, () => roll(0, 255)))}`;
const ADDRESSES = ['a/', 'https://example.org/home-plan/', 'http://127.0.0.1:4173/'];
/** 300 links from one byte up to nearly as much as the largest code holds. */
const LINKS = Array.from({ length: 300 }, (_, n) => link(ADDRESSES[n % ADDRESSES.length], 1 + 4 * n)), CODES = LINKS.map(codeOf);
const hashIn = text => text.slice(text.indexOf('#'));
const codeFrom = rows => ({ size: rows.length, dark: (x, y) => rows[y][x] });

test('the second reader reads codes that another program has made', () => {
  const code = (size, rows) => codeFrom(rows.split(/\s+/).map(row => Array.from(BigInt(`0x${row}`).toString(2).padStart(size, '0'), s => s === '1')));
  assert.deepEqual(readCode(code(25, `1fce87f 1043941 174e15d 1757b5d 175515d 104cc41 1fd557f 0008700 18ed818 1ea6fbe 0fc8f2b 0494569 02dd361
    16b6b22 16e4e7b 17aa0ed 1743df4 001a510 1fdf951 1055711 174fff6 174e1c3 1744a0d 10583b1 1fd5549`)),
  { text: 'https://example.org/our-home', parts: [{ kind: 'bytes', text: 'https://example.org/our-home' }], version: 2, mask: 5, repaired: 0, wrong: 0 });
  const text = '0123456789'.repeat(35);
  assert.deepEqual(readCode(code(45, `1fd43f1b917f 104f0492fa41 1759edc37a5d 17567ec25b5d 175b77f94f5d 104c9d1e9041 1fd55555557f 000469128400 1e5d87ffb19d
    1d32151ade69 0adfaf93b27c 0a2126cce657 037bc594a222 1a3280a13dc1 10eb4f38e234 041055fe96ca 197a8050f87d 050789494807 01e3bbb82496 06379fc9cde7
    03ffcdf35df8 1f124f1f5515 0b5a535a3352 1b1e01136f1b 07f135f075f6 1f0df8085425 0dcd9fdea21d 0f1684e89e5c 02d69ccac2e5 0d9bf30dfa9f 0d79fa15eb31
    099a2990515c 136e78ccced4 07992fc6e470 0144973776cc 0f1421d9ffe1 1359cdfa61fe 001c6118fb1c 1fca995f0750 104f911c071a 174a53ffebf3 175337f42a6c
    175c7fbdd902 105158aa53f7 1fd05333172a`)), { text, parts: [{ kind: 'digits', text }], version: 7, mask: 3, repaired: 0, wrong: 0 });
});

test('300 links come back from their code, and every size up to the largest is among them', () => {
  const versions = new Set();
  for (const [n, url] of LINKS.entries()) {
    const read = readCode(CODES[n]), address = url.slice(0, url.indexOf('#'));
    assert.deepEqual(read.parts.map(p => p.kind), ['bytes', 'digits']);
    assert.equal(read.parts[0].text, `${address}#q1`);
    assert.equal(fromDigits(hashIn(read.text)), hashIn(url));
    assert.deepEqual([read.repaired, read.wrong], [0, 0]);
    versions.add(read.version);
  }
  assert.deepEqual([...versions].sort((a, b) => a - b), Array.from({ length: QR_MOST }, (_, n) => n + 1));
});

test('a code with one wrong square is still read', () => {
  for (const [n, url] of LINKS.entries()) {
    const { size, dark } = CODES[n], x = roll(0, size - 1), y = roll(0, size - 1);
    assert.equal(fromDigits(hashIn(readCode({ size, dark: (i, j) => dark(i, j) !== (i === x && j === y) }).text)), hashIn(url), `${size} squares, wrong at ${x}, ${y}`);
  }
});

test('every size holds exactly as much as the standard says, and what is too big gets no code', () => {
  // table 7, level L: digits and bytes in the versions 1 to 25
  const most = {
    digits: [41, 77, 127, 187, 255, 322, 370, 461, 552, 652, 772, 883, 1022, 1101, 1250, 1408, 1548, 1725, 1903, 2061, 2232, 2409, 2620, 2812, 3057],
    bytes: [17, 32, 53, 78, 106, 134, 154, 192, 230, 271, 321, 367, 425, 458, 520, 586, 644, 718, 792, 858, 929, 1003, 1091, 1171, 1273],
  };
  for (const [kind, counts] of Object.entries(most)) counts.forEach((count, n) => {
    const text = digits(count + 1), full = codeFrom(squaresOf([{ kind, text: text.slice(1) }], QR_MOST));
    assert.equal(full.size, 21 + 4 * n);
    assert.equal(readCode(full).text, text.slice(1));
    assert.equal(squaresOf([{ kind, text }], QR_MOST)?.length, counts[n + 1] && full.size + 4);
  });
});

test('of the eight masks a code gets the one that is easiest to read', () => {
  const taken = new Set();
  for (let n = 0; n < CODES.length; n += 6) {
    const points = pointsOfMasks(CODES[n]), { mask } = readCode(CODES[n]);
    assert.equal(points[mask], Math.min(...points), `mask ${mask}: ${points}`);
    taken.add(mask);
  }
  assert.ok(taken.size > 4, `only the masks ${[...taken]}`);
});

test('a home that is too big for a code, and a link without a home, get none', () => {
  const address = ADDRESSES[1];
  assert.equal(codeOf(link(address, 1223)).size, 17 + 4 * QR_MOST);
  for (const more of [1224, 1225, 3000, 11_000]) assert.equal(codeOf(link(address, more)), null, `${more} bytes`);
  for (const url of ['', address, `${address}#top`, `${address}#h1`, `${address}#h1A`, `${address}#h1AB-D`]) assert.equal(codeOf(url), null, url);
});

test('around a code everything is light', () => {
  const { size, dark } = CODES[1];
  assert.equal(dark(0, 0), true);
  for (const [x, y] of [[-1, 0], [0, -1], [size, 0], [0, size], [size + 9, size + 9]]) assert.equal(dark(x, y), false);
});

test('7 bytes are 17 digits, and nothing else is taken for a home', () => {
  const pairs = [[[0], '000'], [[255], '255'], [[1, 0], '00256'], [[1, 0, 0], '00065536'], [[255, 255, 255, 255], '4294967295'], [[0, 0, 0, 0, 7], '0000000000007'],
    [[255, 255, 255, 255, 255, 255], '281474976710655'], [[255, 255, 255, 255, 255, 255, 255], '72057594037927935'], [[0, 0, 0, 0, 0, 0, 1, 2], '00000000000000001002']];
  for (const [bytes, text] of pairs) assert.equal(fromDigits(`#q1${text}`), `#h1${toSigns(Uint8Array.from(bytes))}`);
  const others = ['#q1', '#q10', '#q11', '#q112', '#q10000', '#q1256', '#q199999', '#q11234', '#q199999999999999999', '#q112x', '#h1123', '#q2123', '123', '', `#q1${'0'.repeat(17_000)}`, `#q1${'7'.repeat(5_000_000)}`];
  for (const other of others) assert.equal(fromDigits(other), null, other.slice(0, 30));
  // some apps read a code out in capitals or cut it into lines, and people copy words along with it
  for (const same of ['#Q100256', '#q1 002\n56', '#q100256%20', '#q100256\u200e', '#q1 002\n56 our new home', '#q100256?utm_source=7']) assert.equal(fromDigits(same), fromDigits('#q100256'), same);
});
