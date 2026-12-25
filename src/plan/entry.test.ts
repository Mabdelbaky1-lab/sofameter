import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entryDoors } from './entry.ts';
import { box, door, plan, room, twoRooms } from './testing.ts';

test('the front door is the door that leads outside; doors between rooms are no way in', () => {
  assert.deepEqual(entryDoors(twoRooms()), [{ id: 'front', room: 'right', kind: 'front' }]);
});

test('a measured gate comes first, the door of the house is the front door, and the door to a walled yard is no way in', () => {
  const home = plan({
    walls: { outer: 15, inner: 10 },
    rooms: [room('living', box(0, 0, 500, 400), { use: 'living' }), room('yard', box(0, 410, 500, 700), { use: 'courtyard' })],
    doors: [door('street', [100, 0], [195, 0]), door('garden', [200, 400], [380, 400], { kind: 'slide' }), door('gate', [300, 700], [400, 700], { clearWidth: 91 })],
  });
  assert.deepEqual(entryDoors(home).map(d => `${d.id} ${d.room} ${d.kind}`), ['gate yard gate', 'street living front']);
  // without a gate somebody has to come over the yard
  assert.deepEqual(entryDoors({ ...home, doors: home.doors.slice(0, 2) }).map(d => `${d.id} ${d.kind}`), ['street front', 'garden other']);
});

test('a terrace comes before a balcony, and neither is called the front door', () => {
  const home = plan({
    rooms: [room('living', box(0, 0, 500, 400), { use: 'living' }), room('deck', box(0, 415, 500, 700), { use: 'terrace' }), room('high', box(515, 0, 700, 400), { use: 'balcony' })],
    doors: [door('up', [500, 50], [500, 250], { kind: 'slide' }), door('low', [100, 400], [240, 400], { kind: 'slide' }), door('hall', [0, 100], [0, 190])],
  });
  assert.deepEqual(entryDoors(home).map(d => `${d.id} ${d.kind}`), ['hall front', 'low other', 'up other']);
});

test('typing a clear width changes the order, not the names', () => {
  const home = plan({
    rooms: [room('living', box(0, 0, 500, 400), { use: 'living' }), room('kitchen', box(515, 0, 800, 400), { use: 'kitchen' })],
    doors: [door('back', [600, 400], [685, 400]), door('main', [0, 100], [0, 200])],
  });
  const names = (p: typeof home) => entryDoors(p).map(d => `${d.id} ${d.kind}`);
  assert.deepEqual(names(home), ['main front', 'back other']);
  assert.deepEqual(names({ ...home, doors: home.doors.map(d => (d.id === 'back' ? { ...d, clearWidth: 74 } : d)) }), ['back other', 'main front']);
  // two doors of the same width: the one that was drawn first
  assert.deepEqual(names({ ...home, doors: home.doors.map(d => (d.id === 'main' ? { ...d, to: [0, 185] as [number, number] } : d)) }), ['back front', 'main other']);
});
