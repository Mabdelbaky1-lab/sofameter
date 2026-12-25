import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Reader, Writer } from './coder.ts';
import { fromHash, LINK, toHash } from './hash.ts';
import { codeHome, type LinkFile } from './home.ts';
import { dice, randomHome } from './testing.ts';
import { checkSum, fromSigns, toSigns } from './text.ts';

/** A home whose link is packed, and one of a single room, which would not get shorter by packing. */
const LARGE = randomHome(6);
const SMALL: LinkFile = { ...LARGE, rooms: LARGE.rooms.slice(0, 1), doors: [], windows: [], fixtures: [], designs: [{ light: 'day', furniture: [] }] };
const large = await toHash(LARGE), small = await toHash(SMALL);

const written = (write: (writer: Writer) => void): Uint8Array => { const writer = new Writer(); write(writer); return writer.bytes(); };
const contentOf = (home: LinkFile): Uint8Array => written(writer => codeHome(writer, home));
/** A link with the right check sum around any content, also around one that no page has ever written. */
async function sealed(plain: Uint8Array, pack = false): Promise<string> {
  const packer = new CompressionStream('deflate-raw'), sum = checkSum(plain);
  const content = pack ? new Uint8Array(await new Response(new Blob([plain]).stream().pipeThrough(packer)).arrayBuffer()) : plain;
  return LINK.mark + toSigns(Uint8Array.from([pack ? 1 : 0, sum >>> 24, sum >>> 16 & 255, sum >>> 8 & 255, sum & 255, ...content]));
}

test('the link of a small home, byte by byte: this is the format, and it stays as it is', async () => {
  const home: LinkFile = {
    format: 'home-plan', version: 1, unit: 'cm', name: 'Our flat', ceiling: 270, walls: { outer: 20, inner: 10 },
    rooms: [
      { id: 'r1', use: 'living', corners: [[0, 0], [400, 0], [400, 300], [0, 300]], typed: [0, 1] },
      { id: 'r2', name: 'Bath', use: 'bathroom', corners: [[410, 0], [410, 300], [610, 300], [610, 0]], ceiling: 240 },
    ],
    doors: [
      { id: 'd1', kind: 'slide', from: [50, 300], to: [140, 300], height: 210 },
      { id: 'd2', kind: 'swing', from: [405, 100], to: [405, 20], height: 200, hinge: 'to', opens: 'south', clearWidth: 70 },
    ],
    windows: [{ id: 'w1', from: [100, 0], to: [220, 0], sill: 90, top: 210 }],
    fixtures: [{ id: 'f1', kind: 'toilet', corner: [560, 0], size: [40, 60], back: 'north' }],
    checks: [{ id: 'c1', from: [0, 150], to: [400, 150], cm: 401 }],
    start: { at: [100, 100], look: 90 },
    designs: [{
      name: 'Blue', light: 'evening', openDoors: ['d1'],
      paint: { 'r1.floor': 'wood-oak', 'building.outside': { material: 'paint-white', color: '#3f5b73', size: 60 } },
      furniture: [
        { item: 'sofa-3', at: [200, 45], turn: 180, name: 'Our flat', paint: { cushions: 'fabric-linen' } },
        { item: 'floor-lamp', at: [350, 40], up: 5, size: [30, 160, 30], locked: true, lamp: { on: true, power: 0.8, kelvin: 2700 } },
      ],
    }],
  };
  const text = (signs: string): number[] => [1, signs.length, ...new TextEncoder().encode(signs)];
  // names are places in the lists of lists.ts, beginning with 1; answers are the sum of 1 for yes to the first question,
  // 2 for the second, 4 for the third...; ways are twice as long as in the plan, and one less when they go back
  const bytes = [
    ...text('Our flat'), 142, 2, 20, 10,             // ceiling 270 = 14 + 2 * 128, and 14 + 128 says that a byte follows
    2,                                               // rooms
    1, 4, 4, 0, 0, 160, 6, 216, 4, 3,                // living; answers; 4 corners from 0, 0 on: 400 along x, 300 along y; typed sides
    5, 11, ...text('Bath'), 240, 1,                  // bathroom; answers; name; ceiling 240
    4, 180, 6, 0, 216, 4, 144, 3,                    // 4 corners: 410 further along x than the one before, 300 along y, 200 along x
    2,                                               // doors
    2, 8, 207, 5, 216, 4, 180, 1, 210, 1,            // slide; answers: it is open; from 50, 300 on; 90 wide, 210 high
    1, 55, 198, 5, 143, 3, 159, 1, 200, 1, 70,       // swing; answers; from 405, 100 on; 80 back; 200 high; 70 to walk through
    1, 0, 225, 4, 199, 1, 240, 1, 90, 210, 1,        // windows: not along y; from 100, 0 on; 120 wide; from 90 to 210
    1, 1, 152, 7, 0, 40, 60, 1,                      // fixtures: toilet; at 560, 0; 40 by 60; its back to the north
    1, 223, 8, 172, 2, 160, 6, 0, 145, 3,            // long sizes: from 0, 150 on; 400 along x; measured 401
    1, 215, 4, 99, 90,                               // there is a place to start; 100, 100; looking to 90 degrees
    ...text('Blue'), 2, 0,                           // the design; evening, not changed
    2, 1, 5, 12, 0,                                  // paint: owner 1 is r1; floor; wood-oak; no changes
    0, 13, 1, 33, 63, 91, 115, 224, 93,              // owner 0 is the building; outside; paint-white; answers; colour; size 60.00
    2, 1, 41, 200, 1, 109, 180, 1, 2, 1, 25, 37, 0,  // furniture: sofa; answers; place; turn; the first text again; cushions of linen
    41, 150, 1, 172, 2, 9, 5, 30, 160, 1, 30,        // floor lamp; answers; place; 5 up; three sizes
    1, 192, 12, 140, 21,                             // it is on; power 0.800; 2700 kelvin
  ];
  assert.deepEqual([...contentOf(home)], bytes);
  const link = '#h1AEr4gnxT5cLKFJ96Jk2F10ALD2s5aULg0ADUSkbz1FsnAFZf7ZxyokJAZCK8FDCmo7AKqpoQi0uxeAJquqAsbtOPATRDn8yOm5qTTvqPfjH7pgAFVT6tOZpdaAFWbFQDEWP8ADA6dTK3byKAFZf8PYPpPSAKpWh5ONNNPC08eN7seUUpDkY0ZB8flrbCJ0TaV4OihMAwAy3mArJMMADb4x';
  assert.equal(await toHash(home), link);
  assert.deepEqual(await fromHash(link), { file: home });
});

test('1,000 random homes come out of their link as they went in', async () => {
  for (let seed = 1; seed <= 1000; seed++) {
    const home = randomHome(seed), hash = await toHash(home);
    assert.match(hash, /^#h1[A-Za-z0-9]+$/);
    assert.deepEqual(await fromHash(hash), { file: home }, `seed ${seed}`);
  }
});

test('a link that was cut or changed is never opened', async () => {
  assert.deepEqual([large, small].map(hash => fromSigns(hash.slice(3))?.[0]), [1, 0], 'one is packed, the other is not');
  const signs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-%'.split(''), d = dice(11);
  for (const hash of [large, small]) {
    for (let end = 0; end < hash.length; end++) assert.deepEqual(await fromHash(hash.slice(0, end)), { problem: end < 2 ? 'none' : 'broken' }, `cut at ${end}`);
    for (let i = 0; i < 2000; i++) {
      const at = d.whole(3, hash.length - 1), sign = d.one(signs);
      if (sign !== hash[at]) assert.ok('problem' in await fromHash(hash.slice(0, at) + sign + hash.slice(at + 1)), `sign ${at} to ${sign}`);
    }
  }
});

test('says why it cannot open a link', async () => {
  const signs = large.slice(3), [, ...rest] = fromSigns(signs)!, hashes = {
    none: ['', '#', '#top', '#hello', '#h-1', '#question', 'h1', 'x#h1'],
    broken: ['#h', '#q', '#h1', '#q1', '#H1', '#h0abc', `#h0${signs}`, `#q1${signs}`, '#h1%', '#h1%E0%A4%A', '#q1123', await sealed(Uint8Array.from([...contentOf(SMALL), 0]))],
    // a new version, or a new way to pack
    newer: ['#h2abc', '#h9', '#H2abc', '#q2123', `#h2${signs}`, ...[2, 255].map(way => `#h1${toSigns(Uint8Array.from([way, ...rest]))}`)],
  };
  for (const [problem, all] of Object.entries(hashes)) for (const hash of all) assert.deepEqual(await fromHash(hash), { problem }, hash);
});

test('what messengers and mail programs leave in a link does no harm', async () => {
  const signs = large.slice(3), every = (count: number, stray: string) => LINK.mark + signs.replace(new RegExp(`.{${count}}`, 'g'), part => part + stray);
  const dirty = {
    'spaces and line breaks': [every(70, ' '), every(70, '%20'), every(70, '%2520'), every(76, '\r\n'), every(76, '%0D%0A'), every(76, '=\r\n'), every(40, '\t'), every(1, ' '), `${large} `],
    'signs that nobody sees': [
      every(60, '\u200b'), every(60, '%E2%80%8B'), every(60, '\u00ad'), every(60, '%c2%ad'),
      `${large}\u200e`, `${large}%E2%80%8F`, `#h1\u2066${signs}\u2069`, `${large}\ufeff`,
    ],
    'the end of a sentence': ['.', ',', ')', '>', '"', '*', '%22', '؟', '،', '%D8%9F', ' 🛋', ' شوفوا البيت'].map(end => large + end),
    'what apps count with': ['?utm_source=share', '&fbclid=IwAR0a1b2', '%3Futm_source=share', '?a=1&b=2', '.?x'].flatMap(end => [large + end, every(76, '\r\n') + end]),
    'words that were copied along': [' look at this', '%20Room%207', '\nشوفوا البيت 2026', ', our new home!', '. 😀 ok']
      .flatMap(end => [large + end, every(76, '\r\n') + end]),
    'other ways to write it': [`#H1${signs}`, `#h1${signs.replace(/./g, sign => `%${sign.charCodeAt(0).toString(16)}`)}`],
  };
  for (const [what, all] of Object.entries(dirty)) for (const hash of all) assert.deepEqual(await fromHash(hash), { file: LARGE }, `${what}: ${hash.slice(0, 90)}`);
});

test('a link that lost its capitals or its end is broken, and not unknown', async () => {
  const lost = [large.toUpperCase(), large.toLowerCase(), `${large.slice(0, -9)}...`, `${large.slice(0, 200)}…`, `${large.slice(0, 200)}%E2%80%A6 read more`];
  for (const hash of lost) assert.deepEqual(await fromHash(hash), { problem: 'broken' }, hash.slice(-40));
});

test('an older browser makes longer links, and says so when it cannot open a packed one', async () => {
  const { CompressionStream, DecompressionStream } = globalThis;
  // some do not have the tool at all, others know only other ways to pack
  const others = class { constructor(kind: string) { throw new TypeError(`Unsupported compression format: '${kind}'`); } };
  for (const tool of [undefined, others]) {
    Object.assign(globalThis, { CompressionStream: tool, DecompressionStream: tool });
    try {
      const long = await toHash(LARGE);
      assert.ok(long.length > large.length);
      assert.deepEqual(await fromHash(long), { file: LARGE });
      for (const hash of [large, `${large.slice(0, 5)} ${large.slice(5)}`]) assert.deepEqual(await fromHash(hash), { problem: 'old-browser' }, hash.slice(0, 20));
      assert.deepEqual(await fromHash(large.slice(0, 9)), { problem: 'broken' });
    } finally { Object.assign(globalThis, { CompressionStream, DecompressionStream }); }
  }
  assert.deepEqual(await fromHash(large), { file: LARGE });
});

// ---------- made to do harm ----------

test('64 KB of content are read, and not one byte more', async () => {
  const far = 2 ** 50, check = { from: [far, far], to: [0, 0], cm: far };   // five numbers of eight bytes
  const home = (checks: number, name: string): LinkFile => ({ ...SMALL, name, checks: Array.from({ length: checks }, (_, i) => ({ id: `c${i + 1}`, ...check })) });
  const base = contentOf(home(1000, 'x')).length;
  for (const [size, opens] of [[65_536, true], [65_537, false]] as const) {
    const file = home(1000 + Math.floor((size - base) / 40), 'x'.repeat((size - base) % 40 + 1)), content = contentOf(file);
    assert.equal(content.length, size);
    assert.deepEqual(await fromHash(await sealed(content, true)), opens ? { file } : { problem: 'broken' }, `${size} bytes`);
  }
});

test('hostile input ends quickly', async () => {
  // eleven million zeros fit into 15,000 signs
  const bombs = await Promise.all([11_000_000, LINK.bytesMost + 1, LINK.bytesMost, 0].map(count => sealed(new Uint8Array(count), true)));
  const much = 5_000_000, hashes = {
    none: ['x'.repeat(much), '#'.repeat(much), '%23h1'.repeat(much / 5)],
    broken: [
      ...['A', '9', '%', '?', ' ', '%20', '%41', '\u202e'].map(sign => '#h1' + sign.repeat(much)), '#H1' + 'A'.repeat(much), '#h' + '1'.repeat(much), '#q1' + '7'.repeat(much),
      large + ' '.repeat(much), large.repeat(1000), '#h1' + 'A'.repeat(LINK.readMost - 3), '#h1' + 'A '.repeat(LINK.readMost / 2 - 2),
      ...bombs, ...bombs.map(bomb => bomb.replace(/.{99}/g, '$& ')),
    ],
  };
  for (const [problem, all] of Object.entries(hashes)) for (const hash of all) {
    const started = performance.now();
    assert.deepEqual(await fromHash(hash), { problem }, hash.slice(0, 20));
    const took = performance.now() - started;
    assert.ok(took < 500, `${Math.round(took)} ms for ${hash.slice(0, 20)}...`);
  }
});

test('any content with the right check sum opens or is broken: 3,000 damaged and random ones', async () => {
  const d = dice(5), contents = [2, 3, 4, 7].map(seed => contentOf(randomHome(seed))), any = (count: number) => Array.from({ length: count }, () => d.whole(0, 255));
  const damages: ((bytes: number[]) => number[])[] = [
    bytes => bytes.map(byte => (d.whole(0, bytes.length) < 3 ? d.whole(0, 255) : byte)),
    bytes => bytes.slice(0, d.whole(0, bytes.length)),
    bytes => { const at = d.whole(0, bytes.length); return [...bytes.slice(0, at), ...any(d.whole(0, 9)), ...bytes.slice(at + d.whole(0, 9))]; },
    // a count or a length that is far too large
    bytes => { const at = d.whole(0, 40); return [...bytes.slice(0, at), ...any(d.whole(1, 7)).map(byte => byte | 128), 1, ...bytes.slice(at + 1)]; },
    () => any(d.whole(1, 400)),
    () => { const [a, b] = any(2); return Array.from({ length: d.whole(1, 20_000) }, (_, i) => (i % 2 ? a : b)); },
  ];
  let opened = 0;
  for (let i = 0; i < 3000; i++) {
    const damaged = damages[i % damages.length]([...d.one(contents)]), hash = await sealed(Uint8Array.from(damaged));
    const started = performance.now(), found = await fromHash(hash), took = performance.now() - started;
    if ('file' in found) opened++; else assert.deepEqual(found, { problem: 'broken' });
    assert.ok(took < 500, `${Math.round(took)} ms`);
  }
  assert.ok(opened > 100 && opened < 1500, `${opened} of them opened`);
});

test('8 bytes are 11 signs, and signs that no bytes give are refused', () => {
  const pairs: [number[], string][] = [[[0], 'AA'], [[255], 'EH'], [[1, 0], 'AEI'], [[255, 255, 255, 255, 255, 255, 255, 255], 'V8qRkBGKRiP'], [[0, 0, 0, 0, 0, 0, 0, 1, 2], 'AAAAAAAAAABAC']];
  for (const [bytes, signs] of pairs) assert.deepEqual([toSigns(Uint8Array.from(bytes)), [...fromSigns(signs)!]], [signs, bytes]);
  for (const signs of ['A', 'AAAA', 'AAAAAAAA', 'AAAAAAAAAAAA', 'EI', '99', '99999999999', 'A-', 'B-', 'B A', 'Bé']) assert.equal(fromSigns(signs), null, signs);
});

test('numbers keep their value however large they are', () => {
  const uints = [0, 1, 127, 128, 16_383, 16_384, 2 ** 31, 2 ** 32, 2 ** 49, Number.MAX_SAFE_INTEGER];
  const ints = uints.slice(0, -1).flatMap(n => [n, -n - 1]), parts = [0.35, -7.125, 0.001];
  const reader = new Reader(written(writer => { uints.forEach(n => writer.uint(n)); ints.forEach(n => writer.int(n)); parts.forEach(n => writer.part(1000, n)); }));
  assert.deepEqual([uints.map(() => reader.uint()), ints.map(() => reader.int()), parts.map(() => reader.part(1000))], [uints, ints, parts]);
  assert.equal(reader.atEnd(), true);
  for (const bad of [-1, NaN, Infinity, 2 ** 53]) assert.throws(() => new Writer().uint(bad), String(bad));
});

test('the reader refuses what no writer has written', () => {
  const text = (length: number, there: number) => [...written(writer => { writer.uint(1); writer.uint(length); }), ...Array.from({ length: there }, () => 65)];
  const list = (length: number) => [...written(writer => writer.uint(length)), ...Array.from({ length }, () => 0)];
  const contents: [ask: (reader: Reader) => unknown, answers: Record<string, number[][]>][] = [
    [r => r.uint(), { 'too short': [[], [128], [255, 255]], 'number too long': [[255, 255, 255, 255, 255, 255, 255, 16], [128, 128, 128, 128, 128, 128, 128, 128, 0]] }],
    [r => r.colour(), { 'too short': [[1, 2]], fine: [[1, 2, 3]] }],
    [r => r.text(), { 'unknown text': [[2], [9]], 'text too long': [text(401, 401), text(3, 2)], fine: [[0], text(400, 400), text(3, 3)] }],
    [r => r.one(['a', 'b']), { 'unknown name': [[3], [0, 0]], fine: [[1], [2], [0, ...text(1, 1)]] }],
    [r => r.list(undefined, () => r.uint()), { 'too short': [[2, 7]], 'list too long': [list(2001)], fine: [[0], list(2000)] }],
  ];
  const answer = (ask: (reader: Reader) => unknown, bytes: number[]): string => {
    try { ask(new Reader(Uint8Array.from(bytes))); return 'fine'; } catch (error) { return (error as Error).message; }
  };
  for (const [ask, answers] of contents) {
    for (const [expected, all] of Object.entries(answers)) for (const bytes of all) assert.equal(answer(ask, bytes), expected, `${ask}: ${bytes.slice(0, 9)}`);
  }
  // two bytes that are no letter in UTF-8
  assert.throws(() => new Reader(Uint8Array.from([1, 2, 0xc3, 0x28])).text());
});
