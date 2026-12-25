import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../testing.ts';
import { usualMaterial } from '../../design/styles.ts';
import { emptyDesign } from '../../design/types.ts';
import { surfacesOf } from '../../geometry/surfaces.ts';
import { materialsById } from '../../materials/library.ts';
import { homeOf } from '../../plan/derive.ts';
import { box, plan, room } from '../../plan/testing.ts';
import { FLOORS, floorOf } from './floors.ts';

test('the four floors are real materials, and their small pictures have the colours of these', () => {
  assert.deepEqual(FLOORS.map(f => f.category), ['wood', 'tile', 'stone', 'carpet']);
  for (const { material, category, picture } of FLOORS) {
    const known = materialsById.get(material)!, drawn = decodeURIComponent(picture);
    assert.equal(known.category, category); assert.ok(known.suits.includes('floor'));
    assert.ok(drawn.startsWith('data:image/svg+xml,<svg ') && drawn.endsWith('</svg>') && drawn.includes(known.color));
  }
  assert.equal(new Set(FLOORS.map(f => f.picture)).size, 4);
});

test('a room shows which floor it has, also when nobody has chosen one', () => {
  const home = homeOf(plan({ rooms: [room('bed', box(0, 0, 400, 300)), room('kitchen', box(410, 0, 800, 300), { use: 'kitchen' })] })), design = emptyDesign('d', '');
  assert.deepEqual([floorOf(home, design, 'bed'), floorOf(home, design, 'kitchen')], ['wood', 'tile']);
  assert.equal(FLOORS[0].material, usualMaterial(home, surfacesOf(home).get('bed.floor')!), 'choosing the wood that is there already changes nothing');
  assert.equal(floorOf(home, { ...design, surfaces: { 'bed.floor': { materialId: 'carpet-grey' } } }, 'bed'), 'carpet');
  // herringbone is wood, too, and so is a colour of one's own on planks
  assert.equal(floorOf(home, { ...design, surfaces: { 'bed.floor': { materialId: 'parquet-herringbone-oak', color: '#333333' } } }, 'bed'), 'wood');
  assert.equal(floorOf(home, { ...design, surfaces: { 'bed.floor': { materialId: 'custom-image' } } }, 'bed'), null);
});
