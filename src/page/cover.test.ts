import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FIRST } from '../scene/first.ts';
import { coveredBelow, freeInsets, freeOn, isCutOff, type Box, type Free } from './cover.ts';

/** left, top, width, height: as the panels stand in the pictures of the design. */
const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, right: left + width, bottom: top + height });
const mirrored = (panels: Box[], width: number): Box[] => panels.map(p => ({ ...p, left: width - p.right, right: width - p.left }));

const slips = [box(24, 20, 484, 52), box(984, 20, 432, 52)], places = box(512, 816, 416, 60);
const drawing = [...slips, box(24, 88, 312, 535), box(1080, 600, 336, 276), places];

test('drawing: the plan stands between the card and the small window', () => {
  assert.deepEqual(freeInsets(drawing, 1440, 900, 24), { left: 360, top: 96, right: 384, bottom: 108 });
  assert.deepEqual(freeInsets(mirrored(drawing, 1440), 1440, 900, 24), { left: 384, top: 96, right: 360, bottom: 108 });
});

test('furnishing: the room stands between the list and the card', () => {
  assert.deepEqual(freeInsets([...slips, box(24, 88, 312, 788), box(1104, 88, 312, 540), places], 1440, 900, 24), { left: 360, top: 96, right: 360, bottom: 108 });
});

test('nothing but the bar and the places: the home has the whole width', () => {
  assert.deepEqual(freeInsets([...slips, places], 1440, 900, 24), { left: 24, top: 96, right: 24, bottom: 108 });
  assert.deepEqual(freeInsets([], 1440, 900, 24), { left: 24, top: 24, right: 24, bottom: 24 });
});

test('phone: the plan stands under the small window and over the sheet', () => {
  const panels = [box(10, 10, 187, 48), box(286, 10, 94, 48), box(256, 66, 124, 89), box(0, 523, 390, 258), box(0, 781, 390, 63)];
  assert.deepEqual(freeInsets(panels, 390, 844, 10), { left: 10, top: 165, right: 10, bottom: 331 });
});

test('a phone held sideways: the plan stands beside the sheet', () => {
  const panels = [box(10, 8, 230, 52), box(700, 8, 134, 52), box(10, 68, 300, 312), box(684, 68, 150, 107), box(504, 328, 330, 52)];
  const free = freeInsets(panels, 844, 390, 10);
  assert.equal(free.left, 320); assert.equal(free.right, 170);
});

test('a large screen: the home stands under the bar, not in the gap of the bar', () => {
  const panels = [box(24, 20, 401, 52), box(1464, 20, 432, 52), box(24, 88, 312, 968), box(1584, 88, 312, 647), box(752, 996, 416, 60)], free = { left: 360, top: 96, right: 360, bottom: 108 };
  assert.deepEqual(freeInsets(panels, 1920, 1080, 24), free);
  assert.deepEqual(freeInsets(mirrored(panels, 1920), 1920, 1080, 24), free);
});

test('a phone held sideways, a home from a link: it stands beside the note and above the places, not under the note', () => {
  assert.deepEqual(freeInsets([box(623, 8, 211, 52), box(10, 8, 290, 52), box(534, 88, 300, 126), box(10, 328, 229, 52)], 844, 390, 10), { left: 10, top: 70, right: 320, bottom: 72 });
  assert.deepEqual(freeInsets([box(10, 8, 284, 52), box(506, 8, 328, 52), box(10, 88, 300, 157), box(577, 328, 257, 52)], 844, 390, 10), { left: 320, top: 70, right: 10, bottom: 72 });
});

test('phones held sideways: the whole home can be seen, beside the note, under the bar and above the places', () => {
  for (const [width, height] of [[915, 412], [852, 393], [812, 375], [800, 360], [667, 375], [640, 360]]) {
    const panels = [box(10, 8, 284, 52), box(width - 338, 8, 328, 52), box(10, 88, 300, 157), box(width - 267, height - 62, 257, 52)], free = freeInsets(panels, width, height, 10);
    const over = panels.filter(p => p.right > free.left && p.left < width - free.right && p.bottom > free.top && p.top < height - free.bottom);
    assert.deepEqual(over, [], `${width} × ${height}: ${JSON.stringify(free)}`);
  }
});

test('where little is free, the home runs under the largest panel and stays large enough to be seen', () => {
  // a high card on a small phone leaves 88 pixels
  const free = freeInsets([box(8, 10, 359, 48), box(0, 166, 375, 438), box(0, 604, 375, 63)], 375, 667, 10);
  assert.equal(free.top, 68);
  assert.equal(667 - free.top - free.bottom, 200);
  // a narrow window with a card beside the picture
  const narrow = freeInsets([box(24, 88, 312, 380)], 600, 500, 24);
  assert.equal(narrow.right, 24);
  assert.equal(600 - narrow.left - narrow.right, 246);
});

test('the first page has no panels, but its home stands beside the words, on the other side in Arabic', () => {
  const free: Free = { width: 1440, height: 900, insets: { left: 24, top: 24, right: 24, bottom: 24 } };
  const en: Free = { ...free, words: { lang: 'en', left: 56, top: 200, right: 460 } }, ar: Free = { ...free, words: { lang: 'ar', left: 980, top: 200, right: 1384 } };
  assert.deepEqual(freeOn('first', en), { ...en, insets: FIRST['wide-en'].insets });
  assert.deepEqual(freeOn('first', ar), { ...ar, insets: FIRST['wide-ar'].insets });
  assert.equal(freeOn('first', free), free, 'the words are not there yet');
  for (const place of ['draw', 'furnish', 'walk', 'look'] as const) assert.equal(freeOn(place, ar), ar);
});

test('no window is too small', () => {
  const free = freeInsets([box(0, 0, 200, 150), box(0, 150, 200, 150)], 200, 300, 10);
  assert.ok(200 - free.left - free.right > 0 && 300 - free.top - free.bottom > 0);
});

test('what stands at the lower edge of a phone: the places, and the sheet on top of them', () => {
  const bar = box(10, 10, 187, 48), places390 = box(0, 781, 390, 63), sheet = box(0, 523, 390, 258), small = box(256, 66, 124, 89);
  assert.equal(coveredBelow([bar, places390], 390, 844), 63);
  assert.equal(coveredBelow([sheet, bar, small, places390], 390, 844), 321);
  assert.equal(coveredBelow([bar, sheet], 390, 844), 0, 'a sheet in the air covers nothing below');
  assert.equal(coveredBelow([box(512, 816, 416, 60)], 1440, 900), 0, 'on a computer nothing goes from side to side');
});

test('"Show all" is offered when a room is cut off, and not for the place where an L-shaped home has no room', () => {
  const home: { corners: [number, number][] }[] = [{ corners: [[0, 0], [300, 0], [300, 900], [0, 900]] }, { corners: [[315, 500], [900, 500], [900, 900], [315, 900]] }];
  const free: Free = { width: 1000, height: 1000, insets: { left: 100, top: 100, right: 100, bottom: 100 } };
  // the corner in the north east, where nothing stands, lies outside
  const view = ([x, y]: [number, number]): [number, number] => [x * 0.85 + 100, y * 0.85 + 100 - (x > 800 ? 300 : 0)];
  assert.equal(isCutOff(home, view, free), false);
  assert.equal(isCutOff(home, ([x, y]) => [x + 100, y + 200], free), true);
  assert.equal(isCutOff(home, () => null, free), true);
});
