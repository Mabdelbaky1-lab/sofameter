import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeOf } from '../plan/derive.ts';
import { fixture, randomHome, twoRooms } from '../plan/testing.ts';
import { emptyDesign, type Design, type FurnitureItem } from '../design/types.ts';
import { CATALOG } from '../furniture/catalog.ts';
import { planDrawing } from './drawing.ts';
import { itemDrawing } from './itemDrawing.ts';
import { furnitureList } from './list.ts';
import { SAMPLES, openSample } from '../samples/index.ts';

const plan = twoRooms();
plan.rooms[0].name = '<script>alert("1")</script> & \'x\'';
const home = homeOf({ ...plan, fixtures: [fixture('t', 'toilet', [0, 180], [40, 65], 'south'), fixture('s', 'shower', [200, 150], [90, 90], 'east')] });
const item = (more: Partial<FurnitureItem>): FurnitureItem => ({ id: 'a', catalogId: 'desk', position: [5, 0, 1], rotationY: 90, size: [1.4, 0.74, 0.65], ...more });
const design: Design = { ...emptyDesign('d', ''), furniture: [item({ id: 'b', name: '=HYPERLINK("http://x")', price: 12.5, notes: 'a, "b"\nc' }), item({ position: [1, 0, 1], notes: '+1' })] };

test('the furniture list is sorted by room and holds no formulas', () => {
  const lines = furnitureList(home, design, 'en').split('\r\n');
  assert.equal(lines.length, 4);
  assert.ok(lines[0].startsWith('\ufeffRoom,Item,Width (cm)'));
  assert.ok(lines[1].includes(',Desk,140,65,74,,,') && lines[1].endsWith("'+1"));
  assert.ok(lines[2].startsWith('Living room,"\'=HYPERLINK(""http://x"")",140,65,74,12.5,SAR,'));
  assert.match(furnitureList(home, design, 'ar'), /الغرفة,القطعة/);
});

/** Is every tag closed? Enough to notice a name that breaks out of its text. */
function wellFormed(svg: string): boolean {
  const open: string[] = [];
  for (const [, close, name, rest] of svg.matchAll(/<(\/?)([a-z]+)((?:"[^"]*"|[^">])*)>/g)) {
    if (close) { if (open.pop() !== name) return false; } else if (!rest.endsWith('/')) open.push(name);
  }
  return open.length === 0;
}

test('the drawing is sound, and names are only text', () => {
  for (const lang of ['en', 'ar'] as const) {
    const svg = planDrawing(home, design, { lang, sizes: true });
    assert.ok(wellFormed(svg)); assert.ok(!svg.includes('<script')); assert.ok(svg.includes('&lt;script&gt;')); assert.ok(!/NaN|undefined|Infinity/.test(svg));
  }
  for (let seed = 1; seed <= 100; seed++) { const svg = planDrawing(homeOf(randomHome(seed)), null, { lang: 'en' }); assert.ok(wellFormed(svg) && !/NaN|undefined/.test(svg), `home ${seed}`); }
});

test('names in the drawing are large enough to read and stay in their room', () => {
  const texts = (svg: string) => [...svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" font-size="([\d.]+)"[^>]*>([^<]*)</g)].map(([, x, y, size, text]) => ({ x: +x / 100, y: +y / 100, size: +size, text }));
  for (const { id } of SAMPLES) for (const lang of ['en', 'ar'] as const) {
    const h = homeOf(openSample(id).plan), all = texts(planDrawing(h, null, { lang }));
    for (const r of h.rooms) {
      const [x0, y0, x1, y1] = r.labelRect, t = all.find(k => k.text === r.names[lang] && k.x > x0 && k.x < x1 && k.y > y0 && k.y < y1);
      assert.ok(t, `${id}: the whole name of ${r.id}`); assert.ok(t.size >= 11 && (t.text.length * t.size * 0.58) / 100 <= x1 - x0, `${id}: ${r.id} ${t.size}`);
    }
  }
  const long = twoRooms(); long.rooms[0].name = 'A very long name that nobody could ever put into a room like this one';
  const [first] = texts(planDrawing(homeOf(long), null, { lang: 'en' }));
  assert.ok(first.text.startsWith('A very long') && first.text.endsWith('…') && (first.text.length * first.size * 0.58) / 100 <= 3, first.text);
});

test('every piece of the catalogue can be drawn', () => {
  for (const c of CATALOG) { const svg = itemDrawing(c); assert.ok(wellFormed(svg) && svg.includes('<rect') && !/NaN|undefined|Infinity/.test(svg), c.id); }
});
