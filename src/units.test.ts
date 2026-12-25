import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSize } from './plan/typed.ts';
import { LIMITS } from './plan/types.ts';
import { LANGS } from './plan/words.ts';
import { cm, currencyName, metres, number, roomSize, sizeField, sizeText, squareMetres, type Unit } from './units.ts';

const UNITS: Unit[] = ['m', 'cm', 'mm'];

test('what stands in a field means the same size when somebody types it again, for every centimetre of a home', () => {
  for (let size = 0; size <= LIMITS.extent; size++) for (const unit of UNITS) {
    assert.deepEqual(readSize(sizeField(size, unit), unit), { cm: size, exact: true }, `${sizeField(size, unit)} in ${unit}`);
    // and with its unit it means the same in every field, as when it is copied from one place to another
    for (const lang of LANGS) for (const field of UNITS) assert.deepEqual(readSize(sizeText(size, unit, lang), field), { cm: size, exact: true }, `${sizeText(size, unit, lang)} in ${field}`);
  }
});

test('sizes, areas and rooms in both languages', () => {
  assert.deepEqual(UNITS.map(unit => sizeText(520, unit, 'en')), ['5.20 m', '520 cm', '5200 mm']);
  assert.deepEqual(UNITS.map(unit => sizeText(520, unit, 'ar')), ['5.20 م', '520 سم', '5200 مم']);
  assert.deepEqual([metres(4.2, 'en'), metres(4.2, 'ar'), squareMetres(12.44, 'en'), squareMetres(12, 'ar')], ['4.20 m', '4.20 م', '12.4 m²', '12.0 م²']);
  const hall = { polygon: [[0, 0], [4.2, 0], [4.2, 3.1], [0, 3.1]] as [number, number][], bounds: [0, 0, 4.2, 3.1] as [number, number, number, number], area: 13.02 };
  assert.deepEqual([roomSize(hall, 'en'), roomSize(hall, 'ar')], ['4.20 × 3.10 m', '4.20 × 3.10 م']);
  assert.equal(roomSize({ ...hall, polygon: [...hall.polygon, [0, 1], [1, 1]], area: 11.02 }, 'en'), '11.0 m²', 'a room with a corner has no width and depth');
  assert.deepEqual([cm(5.2), cm(0.29), cm(-0.001)], [520, 29, 0]);
  assert.deepEqual([number(12500, 'en'), number(12500, 'ar'), currencyName('SAR', 'ar'), currencyName('XYZ', 'ar')], ['12,500', '12,500', 'ر.س', 'XYZ']);
});
