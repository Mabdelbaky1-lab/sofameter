import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FurnitureItem } from '../design/types.ts';
import { catalogById } from '../furniture/catalog.ts';
import { homeOf } from '../plan/derive.ts';
import type { Vec2 } from '../plan/home.ts';
import { box, door, plan, room } from '../plan/testing.ts';
import { lampsOf, nearby, roomByRoom } from './lamps.ts';

const home = homeOf(plan({ rooms: [room('large', box(0, 0, 600, 500)), room('small', box(610, 0, 760, 200)), room('yard', box(0, 510, 600, 800), { use: 'courtyard' })] }));
const piece = (catalogId: string, position: [number, number, number], more: Partial<FurnitureItem> = {}) => {
  const def = catalogById.get(catalogId)!;
  return { def, item: { id: catalogId, catalogId, position, rotationY: 0, size: def.size, ...more } };
};
const off = { on: false, intensity: 1, kelvin: 3000 };
const near = (value: number, wanted: number) => Math.abs(value - wanted) < 0.02;
/** The lights in one part of the home. */
const within = (lamps: ReturnType<typeof lampsOf>, [x0, z0, x1, z1]: number[]) => lamps.filter(({ at: [x, , z] }) => x > x0 && x < x1 && z > z0 && z < z1);
const LARGE = [0, 0, 6, 5], SMALL = [6.1, 0, 7.6, 2], YARD = [0, 5.1, 6, 8];

test('a lamp shines from its shade, also when it is turned or higher than usual', () => {
  const [wall] = within(lampsOf(home, [piece('wall-light', [3, 1.6, 1], { rotationY: 90 })], false), LARGE);
  assert.ok(near(wall.at[0], 3.2) && near(wall.at[1], 1.73) && near(wall.at[2], 1), `in front of the wall, not at ${wall.at}`);
  const high = piece('floor-lamp', [3, 0, 1], { size: [0.42, 2, 0.42] }), [low] = lampsOf(home, [piece('floor-lamp', [3, 0, 1])], false), [tall] = lampsOf(home, [high], false);
  assert.ok(tall.at[1] > low.at[1] + 0.3 && tall.at[1] < 2, 'the shade of a higher lamp is higher');
});

test('a person can make a lamp stronger and choose its colour', () => {
  const [usual] = lampsOf(home, [piece('floor-lamp', [3, 0, 1])], false), { intensity, kelvin } = catalogById.get('floor-lamp')!.light!;
  const [other] = lampsOf(home, [piece('floor-lamp', [3, 0, 1], { light: { on: true, intensity: intensity * 2, kelvin: kelvin * 2 } })], false);
  assert.ok(near(other.power, usual.power * 2) && other.color.b > usual.color.b, 'twice as strong, and colder');
});

test('nobody sees a lamp on the ceiling from outside, but its light is there', () => {
  const pendant = piece('pendant', [3, 2.7, 1]), [outside] = within(lampsOf(home, [pendant], false), LARGE), [inside] = within(lampsOf(home, [pendant], true), LARGE);
  assert.ok(inside.at[1] < 2.7 - pendant.def.size[1] && inside.at[1] > 1.4, 'a walker sees the light come from below the shade');
  assert.equal(outside.at[0], 3); assert.ok(outside.at[1] > 1.7 && outside.at[1] < 2, 'from outside it fills the room');
});

test('no room is dark because nobody has put a lamp there yet', () => {
  const lamps = lampsOf(home, [], false), [large] = within(lamps, LARGE), [small] = within(lamps, SMALL);
  assert.equal(lamps.length, 3); assert.ok(large.power > small.power * 1.5 && large.reach > small.reach, 'a large room needs more light');
  assert.ok(small.power >= 3 && small.reach > 3, 'seen from above, a small room is as bright as a large one');
  assert.equal(within(lampsOf(home, [piece('table-lamp', [1, 0.5, 1])], false), LARGE).length, 1, 'a room with a lamp has only that one');
  assert.equal(within(lampsOf(home, [piece('table-lamp', [1, 0.5, 1], { light: off })], false), LARGE).length, 0, 'whoever switches off the lamps of a room wants it dark');
});

test('in a yard the light stands on the small table', () => {
  const [plain] = within(lampsOf(home, [], false), YARD), [table] = within(lampsOf(home, [piece('coffee-table-round', [1, 0, 7])], false), YARD);
  assert.ok(near(plain.at[0], 3) && near(plain.at[2], 6.55), 'in the middle, without a table'); assert.ok(near(table.at[0], 1) && near(table.at[2], 7) && table.at[1] < 1);
});

test('when a home has more lamps than there are lights, every room is lit before one gets its second lamp, the large rooms first', () => {
  const lamps = roomByRoom(lampsOf(home, [piece('table-lamp', [3, 0.5, 2.5]), piece('floor-lamp', [1, 0, 1]), piece('pendant', [5, 2.7, 4])], false));
  assert.deepEqual(lamps.map(l => l.room?.id), ['large', 'yard', 'small', 'large', 'large']);
  assert.ok(lamps[0].power > lamps[3].power && lamps[3].power > lamps[4].power, 'the strongest lamp of a room comes first');
});

test('a walker has light in the rooms he can look into, before any lamp behind the wall beside him', () => {
  // he stands at the end of a long hall, beside him a closet behind a door, at the other end a room behind a passage without one
  const flat = homeOf(plan({
    rooms: [room('hall', box(0, 0, 500, 150)), room('closet', box(0, 160, 200, 300)), room('far', box(510, 0, 900, 300))],
    doors: [door('beside', [60, 160], [140, 160], { opens: 'south' }), door('passage', [510, 30], [510, 120], { kind: 'open' })],
  }));
  const at: Vec2 = [0.5, 0.7], order = (closed: boolean) => nearby(lampsOf(flat, [], true), flat, at, d => closed && d.kind === 'swing').map(l => l.room?.id);
  assert.deepEqual(order(true), ['hall', 'far', 'closet'], 'the door is closed');
  assert.deepEqual(order(false), ['closet', 'hall', 'far'], 'the door is open: the nearest lamp first');
});
