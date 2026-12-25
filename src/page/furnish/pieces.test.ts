import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATALOG } from '../../furniture/catalog.ts';
import { newHomePlan } from '../../plan/edit.ts';
import { FIXTURE_KINDS, ROOM_USES, type Plan, type PlanRoom, type RoomUse } from '../../plan/types.ts';
import { LANGS, roomName, useNames } from '../../plan/words.ts';
import { drawingOf, findThings, isFixture, piecesFor, shelvesOf, thingOf } from './pieces.ts';

const all = (): string[] => [...CATALOG.map(d => d.id), ...FIXTURE_KINDS];

test('every kind of room offers pieces that exist, each one once', () => {
  for (const use of ROOM_USES) {
    const ids = piecesFor(use);
    assert.ok(ids.length >= 6, `${use} offers ${ids.length}`);
    assert.deepEqual(ids.filter(id => !all().includes(id)), [], use);
    assert.equal(new Set(ids).size, ids.length, `${use} offers something twice`);
  }
});

test('everything that can be bought or built in stands in some room', () => {
  const offered = new Set(ROOM_USES.filter(use => use !== 'other').flatMap(piecesFor));
  assert.deepEqual(all().filter(id => id !== 'own-model' && !offered.has(id)), []);
  assert.deepEqual(new Set(piecesFor('other')), new Set(all().filter(id => id !== 'own-model')), 'a room without a use offers everything');
});

test('a living room begins with what most people look for', () => {
  assert.deepEqual(piecesFor('living').slice(0, 12), ['sofa-3', 'sofa-2', 'majlis', 'armchair', 'coffee-table-round', 'tv-unit', 'rug', 'plant', 'side-table', 'floor-lamp', 'bookshelf', 'dining-table-round']);
  for (const [use, first] of [['bedroom', 'bed-king'], ['guest', 'majlis'], ['kitchen', 'base-cabinet'], ['bathroom', 'toilet']] as const) assert.equal(piecesFor(use)[0], first);
});

test('everything has a name in both languages, a size in centimetres and a drawing', () => {
  for (const id of all()) for (const lang of LANGS) {
    const { name, size } = thingOf(id, lang);
    assert.match(name, lang === 'ar' ? /[\u0600-\u06ff]/ : /^[A-Z0-9]/, `${id} in ${lang}: ${name}`);
    assert.ok(size.every(v => Number.isInteger(v) && v > 0), `${id}: ${size}`);
    assert.match(drawingOf(id), /^data:image\/svg\+xml,/);
  }
  const names = FIXTURE_KINDS.map(kind => thingOf(kind, 'ar').name);
  assert.deepEqual(names.filter(name => name.startsWith('\u0627\u0644')), [], 'as in a shop: without the article');
  assert.equal(new Set(FIXTURE_KINDS.map(drawingOf)).size, FIXTURE_KINDS.length, 'each fixture has a drawing of its own');
});

test('the search finds pieces and what is built in, in both languages', () => {
  for (const id of all()) for (const lang of LANGS) assert.ok(findThings(thingOf(id, lang).name, lang).includes(id), `${thingOf(id, lang).name} finds ${id}`);
  assert.deepEqual(findThings('xyzxyz', 'en'), []);
  assert.ok(findThings('toil', 'en').includes('toilet')); assert.ok(isFixture('toilet')); assert.ok(!isFixture('sofa-3'));
});

test('the shelves: the rooms of the home and what no home is without, then every other kind of room', () => {
  const room = (id: string, use: RoomUse, name?: string): PlanRoom => ({ id, use, corners: [[0, 0], [300, 0], [300, 300], [0, 300]], ...(name ? { name } : {}) });
  const plan: Plan = { ...newHomePlan(), rooms: [room('yard', 'courtyard'), room('bath', 'bathroom'), room('noura', 'bedroom', 'Noura'), room('guests', 'bedroom'), room('living', 'living')] };
  const shelves = shelvesOf(plan, 'en');
  assert.deepEqual(shelves.slice(0, 6).map(s => s.room ?? s.use), ['living', 'noura', 'guests', 'kitchen', 'bath', 'yard']);
  assert.deepEqual(shelves.slice(1, 4).map(s => s.name), ['Noura', roomName(plan, 'guests', 'en'), useNames.en.kitchen]);
  assert.ok(shelves.slice(6).every(s => s.room === null)); assert.ok(!shelves.slice(6).some(s => ['living', 'bedroom', 'bathroom', 'courtyard', 'kitchen'].includes(s.use)));
  assert.equal(new Set(shelves.map(s => s.key)).size, shelves.length);
  assert.equal(new Set(shelvesOf(newHomePlan(), 'ar').map(s => s.use)).size, ROOM_USES.length, 'an empty plan still shows what there is');
});
