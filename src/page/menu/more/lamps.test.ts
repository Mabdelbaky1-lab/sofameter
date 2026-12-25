import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../testing.ts';
import { isUsual, lampsOf, switchLamp, usualLight } from './lamps.ts';
import { emptyDesign, LIGHTING } from '../../../design/types.ts';
import { freshItem } from '../../../core/store.ts';
import { home } from '../../state.ts';
import { twoRooms } from '../../../plan/testing.ts';

/** Two rooms with three lamps and a sofa. One lamp stands outside of both rooms. */
function lit(time: 'day' | 'evening'): void {
  const plan = twoRooms(), at = (id: string, x: number, y: number, name?: string) => ({ ...freshItem('floor-lamp')!, id, ...(name ? { name } : {}), position: [x, 0, y] as [number, number, number] });
  const [first, second] = plan.rooms.map(r => r.corners), middle = (c: readonly (readonly number[])[]): [number, number] => [0, 1].map(i => c.reduce((sum, p) => sum + p[i], 0) / c.length / 100) as [number, number];
  const furniture = [at('far', -50, -50), at('b', ...middle(second), 'Reading lamp'), { ...freshItem('sofa-3')!, id: 'sofa', position: [1, 0, 1] as [number, number, number] }, at('a', ...middle(first))];
  home.getState().openHome({ plan, designs: [{ ...emptyDesign('d', ''), furniture, lighting: { ...LIGHTING[time] } }], pictures: {} });
}
const shining = (): string[] => lampsOf(home.getState(), 'en').filter(l => l.lit).map(l => l.id);

test('every lamp with its name and its room, in the order of the rooms', () => {
  lit('evening');
  const { home: { rooms } } = home.getState();
  assert.deepEqual(lampsOf(home.getState(), 'en').map(l => [l.id, l.name, l.room]), [['a', 'Floor lamp', rooms[0].names.en], ['b', 'Reading lamp', rooms[1].names.en], ['far', 'Floor lamp', null]]);
  assert.equal(lampsOf(home.getState(), 'ar')[0].room, rooms[0].names.ar);
});

test('in the evening one press switches one lamp', () => {
  lit('evening');
  assert.deepEqual(shining(), ['a', 'b', 'far']);
  switchLamp('b', false); assert.deepEqual(shining(), ['a', 'far']);
  switchLamp('b', false); assert.deepEqual(shining(), ['a', 'far'], 'it is off already');
  switchLamp('b', true); assert.deepEqual(shining(), ['a', 'b', 'far']);
});

test('by day the first press lights the lamps, and the one that was pressed shines for certain', () => {
  lit('evening'); switchLamp('b', false); home.getState().setLight('day');
  assert.deepEqual(shining(), []);
  switchLamp('b', true); assert.ok(shining().includes('b')); assert.equal(home.getState().design.lighting.lamps, true);
});

test('back to the usual light: the sun, the sky, and every lamp that was switched off', () => {
  lit('evening'); assert.equal(isUsual(home.getState().design), true);
  home.getState().setLight({ sunIntensity: 3 }); assert.equal(isUsual(home.getState().design), false);
  usualLight(); assert.equal(isUsual(home.getState().design), true);
  switchLamp('a', false); assert.equal(isUsual(home.getState().design), false);
  home.getState().setLight({ sunIntensity: 3, lamps: false }); usualLight();
  assert.deepEqual(home.getState().design.lighting, LIGHTING.evening); assert.deepEqual(shining(), ['a', 'b', 'far']); assert.equal(isUsual(home.getState().design), true);
});
