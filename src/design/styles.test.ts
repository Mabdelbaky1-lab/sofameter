import { test } from 'node:test';
import assert from 'node:assert/strict';
import { surfacesOf, type SurfaceType } from '../geometry/surfaces.ts';
import { materialsById, type SurfaceKind } from '../materials/library.ts';
import { homeOf } from '../plan/derive.ts';
import { box, door, plan, realHomes, room, window } from '../plan/testing.ts';
import { ROOM_USES } from '../plan/types.ts';
import { STYLES, stylePaint, usualMaterial, zoneOf } from './styles.ts';

/** What a surface is offered in the list of materials. */
const KIND: Partial<Record<SurfaceType, SurfaceKind>> = { wall: 'wall', floor: 'floor', ceiling: 'ceiling', glass: 'glass' };

test('every surface of a home has a usual material that suits it, and so has every room in every style', () => {
  assert.deepEqual(ROOM_USES.filter(use => !zoneOf[use]), []);
  for (const [name, plan] of realHomes()) {
    const home = homeOf(plan);
    for (const surface of surfacesOf(home).values()) {
      const material = materialsById.get(usualMaterial(home, surface)), kind = KIND[surface.type];
      assert.ok(material && (!kind || material.suits.includes(kind)), `${name}: ${surface.id} is ${material?.id}`);
    }
    for (const style of STYLES) for (const [id, { materialId }] of Object.entries(stylePaint(home, style))) assert.ok(materialsById.get(materialId)!.suits.includes(KIND[surfacesOf(home).get(id)!.type]!), `${name}, ${style.id}: ${id} is ${materialId}`);
  }
});

test('a home that nobody has painted is light: pale wood, white tiles, white doors, and dark slim frames around glass', () => {
  const home = homeOf(plan({
    rooms: [room('living', box(0, 0, 500, 400), { use: 'living' }), room('bath', box(510, 0, 800, 400), { use: 'bathroom' }), room('kitchen', box(0, 410, 500, 700), { use: 'kitchen' })],
    doors: [door('front', [0, 100], [0, 200]), door('garden', [100, 0], [300, 0], { kind: 'slide' })], windows: [window('w', [600, 0], [700, 0])],
  }));
  const usual = (id: string): string => usualMaterial(home, surfacesOf(home).get(id)!);
  assert.deepEqual(['living.floor', 'bath.floor', 'kitchen.floor'].map(usual), ['wood-ash', 'ceramic-white', 'ceramic-white']);
  assert.deepEqual(['front.leaf', 'front.frame', 'garden.frame', 'w.frame', 'building.outside'].map(usual), ['paint-white', 'paint-white', 'metal-black', 'metal-black', 'plaster-lime']);
});
