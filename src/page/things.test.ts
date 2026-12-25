import assert from 'node:assert/strict';
import { test } from 'node:test';
import { thingsOf } from './things.ts';
import { freshItem } from '../core/store.ts';
import { emptyDesign, type Design } from '../design/types.ts';
import { itemName } from '../export/list.ts';
import { homeOf } from '../plan/derive.ts';
import { twoRooms } from '../plan/testing.ts';
import { openSample, SAMPLES } from '../samples/index.ts';
import { surfacesOf } from '../geometry/surfaces.ts';

const plain = (words: string): string => words.replace(/[\u2068\u2069]/g, '');
const sofa = { ...freshItem('sofa-3')!, id: 'a', size: [2.28, 0.84, 0.95] as [number, number, number], position: [5, 0, 1.2] as [number, number, number] };
const home = homeOf(twoRooms()), design: Design = { ...emptyDesign('d', ''), furniture: [sofa, { ...sofa, id: 'b', position: [50, 0, 50] }] };

test('rooms, openings and pieces are told with their name, their size and their place', () => {
  const said = (lang: 'en' | 'ar') => thingsOf({ home, design }, lang).map(t => plain(t.words));
  const en = said('en'), ar = said('ar');
  assert.ok(en.includes('Kitchen, 3.00 by 2.50 m')); assert.ok(en.some(t => /door, 90 cm wide$/.test(t)));
  assert.ok(en.includes(`${itemName(sofa, 'en')}, 228 by 95 cm, Living room`), en.join(' | ')); assert.ok(en.includes(`${itemName(sofa, 'en')}, 228 by 95 cm, Outside`), 'a piece without a room');
  assert.equal(en.length, 2 + 3 + 2); assert.equal(ar.length, en.length); assert.ok(ar.includes('المطبخ، 3.00 في 2.50 م'), ar.join(' | '));
});

test('everything in the sample homes is on the list once, and it can be selected', () => {
  for (const { id } of SAMPLES) {
    const { plan, designs: [shown] } = openSample(id), built = homeOf(plan), things = thingsOf({ home: built, design: shown }, 'en'), surfaces = surfacesOf(built);
    const openings = built.doors.length + built.windows.length, passages = built.doors.filter(d => d.kind === 'open').length;
    assert.equal(things.length, built.rooms.length + openings + shown.furniture.length, id);
    assert.equal(new Set(things.map(t => t.target.id)).size, things.length, id);
    assert.equal(things.filter(t => t.target.kind === 'surface' && !surfaces.has(t.target.id)).length, passages, 'only a passage has nothing that could be painted');
  }
});
