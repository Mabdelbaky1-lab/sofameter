import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeOf } from '../plan/derive.ts';
import { box, door, fixture, plan as planOf, randomHome, room, twoRooms } from '../plan/testing.ts';
import { emptyDesign, type Design, type FurnitureItem } from '../design/types.ts';
import { CATALOG } from '../furniture/catalog.ts';
import { doorLeaves, leafDirection } from '../geometry/doors.ts';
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

test('a courtyard has its walls in the drawing, and every door that opens outwards has room on the paper', () => {
  for (const { id } of SAMPLES) for (const sizes of [true, false]) {
    const h = homeOf(openSample(id).plan), svg = planDrawing(h, null, { lang: 'en', sizes }), [vx, vy, vw, vh] = /viewBox="([^"]*)"/.exec(svg)![1].split(' ').map(Number);
    const dark = [...svg.matchAll(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="#16302b"[^>]*>/g)].map(m => m.slice(1).map(Number));
    for (const [x0, y0, x1, y1] of h.structure.yard) assert.ok(dark.some(([x, y, w, d]) => Math.abs(x - x0 * 100) < 0.1 && Math.abs(y - y0 * 100) < 0.1 && Math.abs(w - (x1 - x0) * 100) < 0.1 && Math.abs(d - (y1 - y0) * 100) < 0.1), `${id}: ${[x0, y0, x1, y1]}`);
    assert.equal(h.structure.yard.length > 0, id === 'courtyard');
    for (const d of h.doors) for (const leaf of doorLeaves(d)) for (const open of [0, 1]) {
      const way = leafDirection(leaf, open), x = (leaf.hinge[0] + way[0] * leaf.width) * 100, y = (leaf.hinge[1] + way[1] * leaf.width) * 100;
      assert.ok(x > vx + 5 && x < vx + vw - 5 && y > vy + 5 && y < vy + vh - 5, `${id}: ${d.id} leaves the paper at ${x}, ${y}`);
    }
  }
});

test('a wide sliding door is drawn as two panels, one behind the other, and a narrow one as a single one', () => {
  for (const [width, panels] of [[240, [[100, 123], [217, 123]]], [90, [[100, 90]]]] as const) {
    const svg = planDrawing(homeOf(planOf({ rooms: [room('a', box(0, 0, 400, 300))], doors: [door('d', [100, 300], [100 + width, 300], { kind: 'slide' })] })), null, { lang: 'en' });
    assert.deepEqual([...svg.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)" height="4" fill="#ffffff"/g)].map(m => [Number(m[1]), Number(m[2])]), panels, `${width} cm`);
  }
});

test('the scale on the drawing with sizes is as long as it says, and nothing lies over it', () => {
  for (const { id } of SAMPLES) for (const lang of ['en', 'ar'] as const) {
    const h = homeOf(openSample(id).plan), svg = planDrawing(h, null, { lang, sizes: true }), [vx, vy, vw, vh] = /viewBox="([^"]*)"/.exec(svg)![1].split(' ').map(Number);
    const [, x, y, w, d] = (/<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="#ffc629"/.exec(svg) ?? []).map(Number), said = new RegExp(`>(\\d+) ${lang === 'ar' ? 'م' : 'm'}</text>`).exec(svg)!;
    assert.equal(Number(said[1]) * 100, w, id); assert.ok(w <= 500 && w >= 100 && w < vw / 2);
    assert.ok(y > h.bounds[3] * 100 && y + d < vy + vh && x >= vx && x + w < vx + vw, `${id}: ${[x, y, w, d]}`);
    for (const leaf of h.doors.flatMap(doorLeaves)) { const way = leafDirection(leaf, 1), at = [(leaf.hinge[0] + way[0] * leaf.width) * 100, (leaf.hinge[1] + way[1] * leaf.width) * 100]; assert.ok(!(at[0] > x - 5 && at[0] < x + w + 5 && at[1] > y - 5 && at[1] < y + d + 5), id); }
    assert.ok(!planDrawing(h, null, { lang }).includes('#ffc629'), 'a small preview has none');
  }
});

test('round things are round, and a rug lies below what stands on it', () => {
  const on = (catalogId: string, size: FurnitureItem['size'], y = 0) => item({ id: catalogId, catalogId, size, position: [1, y, 1], rotationY: 0 });
  const svg = planDrawing(home, { ...design, furniture: [on('coffee-table-round', [0.9, 0.4, 0.9]), on('bed-double', [1.6, 1, 2.1]), on('rug', [2, 0.01, 1.4])] }, { lang: 'en', names: false });
  const order = [...svg.matchAll(/<(rect|ellipse)[^>]*transform="translate\(100 100\)/g)].map(m => m[1]);
  assert.deepEqual(order, ['rect', 'rect', 'ellipse']); assert.ok(/<rect x="-100"[^>]*transform/.exec(svg)!.index < /<rect x="-80"[^>]*transform/.exec(svg)!.index, 'the rug first');
});

test('the page can use its own colours', () => {
  const svg = planDrawing(home, design, { lang: 'en', colours: { wall: 'var(--ink)' } });
  assert.ok(svg.includes('fill="var(--ink)"') && !svg.includes('#16302b"/>'));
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
