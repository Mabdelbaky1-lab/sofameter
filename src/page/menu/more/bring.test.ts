import '../../testing.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hangAt, waiting } from './bring.ts';
import { freshItem } from '../../../core/store.ts';
import { emptyDesign, type FurnitureItem, type Vec3 } from '../../../design/types.ts';
import { twoRooms } from '../../../plan/testing.ts';
import type { Studio } from '../../../scene/studio.ts';
import { home, page, view } from '../../state.ts';

/** A frame of 90 by 60 centimetres. */
const frame: FurnitureItem = { ...freshItem('art-frame')!, size: [0.9, 0.6, 0.03] };
/** The picture says which wall is under the pointer; without one there is only the floor. */
const pointAt = (hit: { wall: string; point: Vec3 } | null): void => { view.studio = { wallPoint: () => hit } as unknown as Studio; };
const at = (point: [number, number] | null) => ({ x: 1, y: 1, point });
const begin = (): void => { home.getState().openHome({ plan: twoRooms(), designs: [emptyDesign('d', '')], pictures: {} }); };

test('the middle of the picture comes to the place on the wall that is pointed at', () => {
  begin();
  pointAt({ wall: 'right.wall.north', point: [5.0034, 1.5021, 0] });
  const hung = hangAt(frame, at([500, 200]))!;
  assert.deepEqual(hung.position, [5, 1.2, 0]); assert.equal(hung.rotationY, 0, 'its back is at the wall in the north'); assert.deepEqual(hung.size, frame.size);
  assert.equal(hung.size, frame.size, 'the 3D picture builds a frame anew when it gets another list of sizes');
  pointAt({ wall: 'right.wall.east', point: [7, 1, 1.2] });
  assert.equal(hangAt(frame, at([700, 120]))!.rotationY, 270);
});

test('it stays on the wall, whatever is pointed at', () => {
  begin();
  pointAt({ wall: 'right.wall.north', point: [3.11, 2.69, 0] });
  const [x, y] = hangAt(frame, at(null))!.position; assert.equal(x, 3.55, 'half of its width from the corner'); assert.ok(y + 0.6 <= home.getState().home.roomsById.get('right')!.ceiling!, `${y}`);
  pointAt({ wall: 'right.wall.north', point: [5, 0.1, 0] }); assert.equal(hangAt(frame, at(null))!.position[1], 0);
});

test('the floor of a room leads to its nearest wall, and nothing hangs outside', () => {
  begin();
  const usual = freshItem('art-frame')!.position[1];
  for (const without of [false, true]) {
    if (without) view.studio = null; else pointAt(null);
    const hung = hangAt(frame, at([500, 20]))!; assert.deepEqual([hung.position, hung.rotationY], [[5, usual, 0], 0], 'at the height where pictures usually hang');
    assert.equal(hangAt(frame, at([-200, 100])), null, 'in the garden'); assert.equal(hangAt(frame, at(null)), null, 'in the sky');
  }
  pointAt({ wall: 'building.outside', point: [5, 1.5, -0.25] }); assert.equal(hangAt(frame, at([500, 20])), null, 'from the street');
});

test('it is only waited for as long as its window is open', () => {
  begin();
  const picture = { id: 'p1', ratio: 1.5, file: new File([], 'a.jpg') };
  page.setState({ open: 'more' }); waiting.setState({ picture });
  page.setState({ touch: true }); assert.equal(waiting.getState().picture, picture);
  page.setState({ open: null }); assert.equal(waiting.getState().picture, null);
});
