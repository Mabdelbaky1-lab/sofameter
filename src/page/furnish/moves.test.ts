import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freshItem } from '../../core/store.ts';
import { placeItem } from '../../design/place.ts';
import type { FurnitureItem } from '../../design/types.ts';
import { openSample } from '../../samples/index.ts';
import { homeOf, roomAt } from '../../plan/derive.ts';
import { emptyPlan } from '../../plan/types.ts';
import { along, heightsFor, movedBy, nudge, turnedBy, type Arrow } from './moves.ts';

const home = homeOf(openSample('courtyard').plan), living = home.roomsById.get('living')!;
const put = (catalogId: string, x: number, y: number, rotationY = 0): FurnitureItem => placeItem({ ...freshItem(catalogId)!, id: 'x', rotationY }, x, y, home, { snap: false });
const go = (item: FurnitureItem, arrow: Arrow, by = 10, azimuth = 0, hop = false): FurnitureItem => nudge(item, arrow, by, azimuth, home, [], hop);

test('an arrow key moves the way it points on the screen, wherever the camera stands', () => {
  const ways = (azimuth: number): string[] => (['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown'] as const).map(a => along(a, azimuth).join(' '));
  assert.deepEqual(ways(0), ['1 0', '0 -1', '-1 0', '0 1'], 'from the south: up is north');
  assert.deepEqual(ways(90), ['0 -1', '-1 0', '0 1', '1 0'], 'from the east: up is west');
  assert.deepEqual(ways(180), ['-1 0', '0 1', '1 0', '0 -1']); assert.deepEqual(ways(-90), ways(270));
  assert.deepEqual(ways(35), ways(0)); assert.deepEqual(ways(62), ways(90));
  for (const azimuth of [45, 135, 225, 315]) assert.equal(new Set(ways(azimuth)).size, 4, 'two keys never mean the same');
});

test('ten centimetres are ten centimetres, and a wall stops it', () => {
  const [mx, my] = living.labelPos, chair = put('armchair', mx, my);
  const right = go(chair, 'ArrowRight'); assert.ok(Math.abs(right.position[0] - chair.position[0] - 0.1) < 1e-9); assert.equal(right.position[2], chair.position[2]);
  assert.ok(Math.abs(go(chair, 'ArrowUp', 1).position[2] - chair.position[2] + 0.01) < 1e-9);
  let at = chair;
  for (let i = 0; i < 200; i++) at = go(at, 'ArrowUp');
  assert.equal(roomAt(home, at.position[0], at.position[2])?.id, 'living');
  assert.ok(Math.abs(at.position[2] - at.size[2] / 2 - living.bounds[1]) < 0.011, `its back touches the wall: ${at.position}`);
});

test('pressed once more at a wall, it goes on in the next room', () => {
  const bed = home.roomsById.get('bedroom')!, chair = put('stool', (bed.bounds[0] + bed.bounds[2]) / 2, living.bounds[3] - 0.3);
  let at = chair;
  for (let i = 0; i < 20; i++) at = go(at, 'ArrowDown');
  assert.equal(roomAt(home, at.position[0], at.position[2])?.id, 'living');
  const next = go(at, 'ArrowDown', 10, 0, true);
  assert.equal(roomAt(home, next.position[0], next.position[2])?.id, 'bedroom');
  let north = chair; for (let i = 0; i < 80; i++) north = go(north, 'ArrowUp', 10, 0, true);
  assert.equal(roomAt(home, north.position[0], north.position[2])?.id, 'living', 'behind the last wall there is no room');
});

test('what hangs on a wall goes along it and up and down', () => {
  const [x0, y0, x1] = living.bounds, picture = put('art-frame', (x0 + x1) / 2, y0 + 0.05);
  assert.equal(picture.rotationY, 0, 'it hangs on the north wall');
  const right = go(picture, 'ArrowRight'); assert.ok(right.position[0] > picture.position[0]); assert.equal(right.position[1], picture.position[1]); assert.equal(right.position[2], picture.position[2]);
  const up = go(picture, 'ArrowUp'); assert.ok(Math.abs(up.position[1] - picture.position[1] - 0.1) < 1e-9); assert.equal(up.position[0], picture.position[0]);
  assert.ok(go(picture, 'ArrowRight', 10, 180).position[0] < picture.position[0], 'seen from behind the wall, right is the other way');
  let down = picture; for (let i = 0; i < 40; i++) down = go(down, 'ArrowDown');
  assert.equal(down.position[1], 0, 'not below the floor');
});

test('a picture hangs somewhere between the floor and the ceiling of its room', () => {
  const [x0, y0, x1] = living.bounds, picture = put('art-frame', (x0 + x1) / 2, y0 + 0.05), highest = living.ceiling! - picture.size[1];
  assert.deepEqual(heightsFor(picture, home), [0, highest]);
  assert.deepEqual(heightsFor({ ...picture, position: [picture.position[0], 9, picture.position[2]] }, home), [0, highest], 'wherever it hangs now');
  assert.deepEqual(heightsFor(picture, homeOf(emptyPlan())), [0, 5.9], 'without a wall every height that a plan can have');
});

test('the last movement says which gaps matter', () => {
  const chair = put('armchair', 3, 2), at = (x: number, y: number): FurnitureItem => ({ ...chair, position: [x, 0, y] });
  assert.equal(movedBy(at(3, 2), at(3.4, 2.1)), 'x'); assert.equal(movedBy(at(3, 2), at(3, 1.5)), 'y'); assert.equal(movedBy(at(3, 2), at(3, 2)), null);
});

test('a turn stays between 0 and 360 degrees', () => {
  const chair = put('armchair', 3, 2);
  assert.equal(turnedBy(chair, 90), 90); assert.equal(turnedBy({ ...chair, rotationY: 270 }, 90), 0); assert.equal(turnedBy({ ...chair, rotationY: 350 }, 15), 5);
});
