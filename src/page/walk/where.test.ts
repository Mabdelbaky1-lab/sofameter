import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homeOf } from '../../plan/derive.ts';
import { fixture, twoRooms } from '../../plan/testing.ts';
import type { Hit } from '../../scene/studio.ts';
import { placeUnder, roomNear } from './where.ts';

const home = homeOf({ ...twoRooms(), fixtures: [fixture('sink', 'kitchen-sink', [0, 0], [120, 60], 'north')] });
const hit = (target: Hit['target'], height = 0): Hit => ({ target, point: [1.2, height, 0.8], distance: 2 }), surface = (id: string): Hit['target'] => ({ kind: 'surface', id });

test('a click on the floor leads to this place, and one on a thing leads to the thing', () => {
  assert.deepEqual(placeUnder(home, hit(surface('left.floor'))), { at: [120, 80], low: true });
  assert.deepEqual(placeUnder(home, hit({ kind: 'furniture', id: 'carpet' }, 0.01)), { at: [120, 80], low: true }, 'a carpet is as good as the floor');
  assert.deepEqual(placeUnder(home, hit({ kind: 'furniture', id: 'sofa' }, 0.45)), { at: [120, 80], low: false });
  assert.deepEqual(placeUnder(home, hit(surface('sink.top'), 0.9)), { at: [120, 80], low: false });
});

test('nobody walks to a wall, a ceiling, a window or a door frame', () => {
  for (const id of ['left.wall-1', 'left.ceiling', 'view.glass', 'front.frame']) assert.equal(placeUnder(home, hit(surface(id))), null, id);
  assert.equal(placeUnder(home, null), null, 'and nobody walks out of the home');
});

test('on the small plan a finger that touches a wall still means the room beside it', () => {
  assert.equal(roomNear(home, [100, 100], 0)?.id, 'left');
  assert.equal(roomNear(home, [304, 100], 0), null); assert.equal(roomNear(home, [304, 100], 30)?.id, 'left'); assert.equal(roomNear(home, [308, 100], 30)?.id, 'right');
  assert.equal(roomNear(home, [100, 290], 30), null, 'too far outside');
});
