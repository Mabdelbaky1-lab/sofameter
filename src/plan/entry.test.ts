import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entryDoors, frontDoor } from './entry.ts';
import { box, door, plan, room, twoRooms } from './testing.ts';
import type { PlanDoor } from './types.ts';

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
  // a yard without a gate comes between the two, although each door is wider than the one before it; and from the terrace something can be carried into the yard
  const yard = { ...home, rooms: [...home.rooms, room('yard', box(0, -300, 500, -15), { use: 'courtyard' }), room('side', box(515, 415, 700, 700), { use: 'courtyard' })],
    doors: [...home.doors, door('garden', [100, 0], [270, 0], { kind: 'slide' }), door('past', [500, 500], [500, 590])] };
  assert.deepEqual(entryDoors(yard).map(d => `${d.id} ${d.room}`), ['hall living', 'low living', 'past side', 'garden living', 'up living']);
});

test('typing a clear width changes the order, not the names', () => {
  const home = plan({
    rooms: [room('living', box(0, 0, 500, 400), { use: 'living' }), room('kitchen', box(515, 0, 800, 400), { use: 'kitchen' })],
    doors: [door('back', [600, 400], [685, 400]), door('main', [0, 100], [0, 200])],
  });
  const names = (p: typeof home) => entryDoors(p).map(d => `${d.id} ${d.kind}`), withDoor = (p: typeof home, id: string, more: Partial<PlanDoor>) => ({ ...p, doors: p.doors.map(d => (d.id === id ? { ...d, ...more } : d)) });
  assert.deepEqual(names(home), ['main front', 'back other']);
  assert.deepEqual(names(withDoor(home, 'back', { clearWidth: 74 })), ['back other', 'main front']);
  // two doors of the same width: the one that was drawn first
  const same = withDoor(home, 'main', { to: [0, 185] });
  assert.deepEqual([names(same), names(withDoor(same, 'main', { clearWidth: 74 }))], [['back front', 'main other'], ['main other', 'back front']]);
});

test('a door for the family and one for the guests: when both have the same width, the one into the hall is the front door', () => {
  const rooms = [room('majlis', box(0, 0, 500, 400), { use: 'guest' }), room('corridor', box(515, 0, 700, 400), { use: 'hall' }), room('hall', box(715, 0, 900, 400), { use: 'entrance' })];
  const guests = door('guests', [100, 0], [200, 0]), side = door('side', [550, 0], [650, 0]), family = door('family', [750, 0], [850, 0]);
  const ways = (...doors: ReturnType<typeof door>[]) => entryDoors(plan({ rooms, doors })).map(d => `${d.id} ${d.kind}`);
  assert.deepEqual(ways(guests, side, family), ['family front', 'side other', 'guests other']);
  assert.deepEqual(ways(guests, side), ['side front', 'guests other']);
  // a wider one is the front door, wherever it leads, and the measured one is only the first to begin with
  assert.deepEqual(ways({ ...guests, to: [201, 0] }, side, family), ['guests front', 'family other', 'side other']);
  assert.deepEqual(ways({ ...guests, clearWidth: 88 }, side, family), ['guests other', 'family front', 'side other']);
});

test('a house that is only entered over its yard: the front door is the one from the yard into the hall', () => {
  const rooms = [room('hall', box(0, 0, 150, 400), { use: 'entrance' }), room('majlis', box(160, 0, 600, 400), { use: 'guest' }), room('yard', box(0, 415, 600, 800), { use: 'courtyard' })];
  const house = door('house', [30, 400], [125, 400]), guests = door('guests', [300, 400], [430, 400]), gate = door('gate', [200, 800], [320, 800]), back = door('back', [600, 100], [600, 180]);
  const front = (...doors: ReturnType<typeof door>[]) => frontDoor(plan({ rooms, doors }));
  assert.equal(front(gate, guests, house), 'house');
  assert.equal(front(gate, guests), 'guests');
  assert.equal(frontDoor(plan({ rooms: rooms.map(r => ({ ...r, use: r.id === 'hall' ? 'storage' as const : r.use })), doors: [gate, house, guests] })), 'guests', 'without a hall it is the widest one');
  // a terrace beside the yard is not the house, however wide the door to it is
  const deck = [...rooms, room('deck', box(615, 415, 900, 800), { use: 'terrace' })], out = door('out', [600, 450], [600, 650], { kind: 'slide' });
  assert.deepEqual([[gate, out], [gate, out, guests]].map(doors => frontDoor(plan({ rooms: deck, doors }))), [null, 'guests']);
  // a door straight into the house comes first; and where the yard has no gate, nobody comes in over the yard
  assert.equal(front(gate, guests, house, back), 'back');
  assert.deepEqual([front(guests, house), front(gate), front()], [null, null, null]);
  // it leads to the yard and not to the street, so nothing can begin its way there
  assert.deepEqual(entryDoors(plan({ rooms, doors: [gate, guests, house] })).map(d => d.id), ['gate']);
});
