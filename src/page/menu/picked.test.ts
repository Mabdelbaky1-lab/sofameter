import '../testing.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { picked } from './picked.ts';
import { say } from '../texts.ts';
import { freshItem, type Selected } from '../../core/store.ts';
import { emptyDesign } from '../../design/types.ts';
import { itemName } from '../../export/list.ts';
import { surfacesOf } from '../../geometry/surfaces.ts';
import { homeOf } from '../../plan/derive.ts';
import { box, fixture, room, twoRooms } from '../../plan/testing.ts';
import type { Lang } from '../../plan/words.ts';
import { openSample, SAMPLES } from '../../samples/index.ts';
import type { Unit } from '../../units.ts';

const sofa = { ...freshItem('sofa-3')!, id: 'a', size: [2.28, 0.84, 0.95] as [number, number, number] };
const base = twoRooms(), plan = {
  ...base, name: 'Noor', ceiling: 280,
  // the third room is shaped like an L, the fourth lies outside
  rooms: [...base.rooms, room('corner', [[0, 260], [300, 260], [300, 535], [200, 535], [200, 410], [0, 410]], { use: 'study', name: 'My corner' }), room('yard', box(0, 600, 400, 800), { use: 'courtyard' })],
  fixtures: [fixture('sink', 'kitchen-sink', [100, 190], [120, 60], 'south'), fixture('basin', 'basin', [0, 100], [45, 70], 'west')],
};
const state = { plan, home: homeOf(plan), design: { ...emptyDesign('d', ''), furniture: [sofa, { ...sofa, id: 'b', name: '<b>Mine</b>' }] }, open: { id: 'x' } };
const tell = (target: Selected, units: Unit, lang: Lang): string | null => { const found = picked(target, state, units, lang); return found && [found.name, ...found.sizes.map(([what, size]) => `${say(lang, what)} ${size}`)].join(' | '); };
const surface = (id: string, units: Unit = 'm', lang: Lang = 'en'): string | null => tell({ kind: 'surface', id }, units, lang), piece = (id: string, units: Unit = 'm', lang: Lang = 'en'): string | null => tell({ kind: 'furniture', id }, units, lang);

test('a piece of furniture is told with its name and its three sizes, in the unit for small things', () => {
  assert.equal(piece('a'), `${itemName(sofa, 'en')} | Width 228 cm | Depth 95 cm | Height 84 cm`);
  assert.equal(piece('a', 'mm'), `${itemName(sofa, 'en')} | Width 2280 mm | Depth 950 mm | Height 840 mm`);
  assert.equal(piece('a', 'm', 'ar'), `${itemName(sofa, 'ar')} | العرض 228 سم | العمق 95 سم | الارتفاع 84 سم`);
  assert.equal(piece('b'), '<b>Mine</b> | Width 228 cm | Depth 95 cm | Height 84 cm');
});

test('a room is told with its area, and with two sides when it has only two', () => {
  assert.equal(surface('left.floor'), 'Kitchen | Width 3.00 m | Length 2.50 m | Area 7.5 m²'); assert.equal(surface('left.ceiling'), surface('left.floor'));
  assert.equal(surface('left.floor', 'cm'), 'Kitchen | Width 300 cm | Length 250 cm | Area 7.5 m²'); assert.equal(surface('left.floor', 'm', 'ar'), 'المطبخ | العرض 3.00 م | الطول 2.50 م | المساحة 7.5 م²');
  assert.equal(surface('corner.floor'), 'My corner | Area 5.8 m²');
});

test('walls, doors, windows and what is fixed to the wall have sizes, too', () => {
  assert.equal(surface('left.wall.north'), 'Kitchen, north wall | Length 3.00 m | Height 2.80 m');
  const [between] = state.home.doors, [view] = state.home.windows;
  assert.equal(surface('between.leaf'), `${between.names.en} | Width 90 cm | Height 210 cm`); assert.equal(surface('between.frame'), surface('between.leaf'));
  assert.equal(surface('view.glass'), `${view.names.en} | Width 120 cm | Height 120 cm | Above the floor 90 cm`);
  // the width runs along the wall it stands at
  assert.equal(surface('sink.counter'), 'Kitchen sink | Width 120 cm | Depth 60 cm'); assert.equal(surface('basin.body'), 'Washbasin | Width 70 cm | Depth 45 cm');
});

test('the building itself is told with the name of the home and all of its rooms', () => {
  assert.equal(surface('building.outside'), 'Noor | Inside 23.0 m² | Outside 8.0 m²');
  assert.deepEqual(picked({ kind: 'surface', id: 'building.top' }, { ...state, home: homeOf(base) }, 'm', 'en'), { name: 'Noor', sizes: [['rooms.inside', '17.3 m²']] }, 'nothing is said about an outside that is not there');
});

test('what is gone has no words, and everything in the sample homes has some', () => {
  assert.equal(piece('gone'), null); assert.equal(surface('gone.leaf'), null);
  for (const { id } of SAMPLES) for (const lang of ['en', 'ar'] as const) {
    const { plan: theirs, designs: [design] } = openSample(id), home = homeOf(theirs), all: Selected[] = [...[...surfacesOf(home).keys()].map(key => ({ kind: 'surface' as const, id: key })), ...design.furniture.map(f => ({ kind: 'furniture' as const, id: f.id }))];
    for (const target of all) {
      const found = picked(target, { plan: theirs, home, design, open: { id: 'x', sample: id } }, 'm', lang);
      assert.ok(found && found.name && found.sizes.length, `${id} ${target.id}`); assert.ok(found.sizes.every(([, size]) => /^[\d,.]+ /.test(size) && parseFloat(size) > 0), `${id} ${target.id}: ${JSON.stringify(found.sizes)}`);
    }
  }
});
