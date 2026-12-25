import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHomeStore, newGesture } from '../core/store.ts';
import { readHome } from '../design/file.ts';
import { clashes } from '../design/place.ts';
import type { FurnitureItem } from '../design/types.ts';
import { homeOf } from '../plan/derive.ts';
import { box, dice, door, fixture, plan, randomHome, room, window } from '../plan/testing.ts';
import { SIDES, type Plan, type Side } from '../plan/types.ts';
import { openSample } from '../samples/index.ts';
import { cm } from '../units.ts';
import visitorsHome from '../../tests/homes/my-new-home.home.json' with { type: 'json' };
import { seatsAlong, seatsThere, usualWalls, type Seating, type SeatSize } from './seats.ts';

const usual: SeatSize = { depth: 70, seat: 18, person: 60 };
const visitor = readHome(JSON.stringify(visitorsHome)).file!.plan;
const along = (home: Plan, walls: readonly Side[], size: Partial<SeatSize> = {}, id = 'majlis'): Seating => seatsAlong(homeOf(home), id, walls, { ...usual, ...size });
/** Side, centimetres, people. */
const inShort = ({ stretches }: Seating) => stretches.map(({ side, length, people }) => [side, cm(length), people]);
/** What the page itself would say if these pieces stood in the empty home. */
const complaints = (home: Plan, items: FurnitureItem[]) => items.flatMap(item => clashes(item, items, homeOf(home)).map(({ kind, id }) => `${item.id}: ${kind} ${id}`));
/** A majlis of 5 by 4 metres. */
const majlis = (more: Partial<Plan> = {}): Plan => plan({ rooms: [room('majlis', box(0, 0, 500, 400), { use: 'guest' })], ...more });

test('three walls of a living room: 13.10 metres and about 16 people', () => {
  const { stretches, metres, people, items } = along(visitor, ['north', 'south', 'west'], {}, 'living');
  assert.deepEqual(stretches.map(({ side, length, people: some }) => [side, cm(length), some]), [['north', 520, 7], ['south', 400, 5], ['west', 390, 4]]);
  assert.deepEqual([metres.toFixed(2), people], ['13.10', 16]);
  // the wall between the two corners keeps both, so nothing stands twice in a corner
  assert.deepEqual(items.map(({ position: [x, , y], size, rotationY }) => [cm(x), cm(y), ...size.map(cm), rotationY]), [[295, 35, 450, 60, 70, 0], [235, 355, 330, 60, 70, 180], [35, 195, 390, 60, 70, 90]]);
  assert.deepEqual(stretches.map(({ at }) => at.map(cm)), [[295, 25], [235, 365], [25, 195]]);
  assert.deepEqual(complaints(visitor, items), []);
});

test('the order in which the walls were chosen changes nothing in a normal room', () => {
  const sorted = (walls: Side[]) => inShort(along(visitor, walls, {}, 'living')).map(String).sort();
  assert.deepEqual(sorted(['west', 'south', 'north']), sorted(['north', 'south', 'west']));
});

test('one wall alone, and two walls that do not meet, lose nothing to a corner', () => {
  assert.deepEqual(inShort(along(majlis(), ['north'])), [['north', 500, 8]]);
  assert.deepEqual(inShort(along(majlis(), ['north', 'south'])), [['north', 500, 8], ['south', 500, 8]]);
  assert.deepEqual(along(majlis(), []), { stretches: [], metres: 0, people: 0, items: [] });
});

test('where two walls meet, both have their full length, and both lose the depth of the seat for the people', () => {
  assert.deepEqual(inShort(along(majlis(), ['north', 'east'])), [['north', 500, 7], ['east', 400, 5]]);
  assert.deepEqual(inShort(along(majlis(), ['north', 'east'], { depth: 110 })), [['north', 500, 6], ['east', 400, 4]]);
  const around = along(majlis(), SIDES);
  assert.deepEqual(inShort(around), [['north', 500, 6], ['east', 400, 4], ['south', 500, 6], ['west', 400, 4]]);
  // two of the four pieces are whole, the others stand between them
  assert.deepEqual(around.items.map(({ size }) => cm(size[0])), [500, 260, 500, 260]);
});

test('the number of people is rounded down, for the width that was typed', () => {
  assert.deepEqual([50, 60, 62, 63, 100].map(person => along(majlis(), ['north'], { person }).people), [10, 8, 8, 7, 5]);
});

test('the seat height changes how high the pieces are, and nothing else', () => {
  const [low, high] = [18, 40].map(seat => along(majlis(), ['north'], { seat }));
  assert.deepEqual([low, high].map(({ items }) => cm(items[0].size[1])), [60, 82]);
  assert.deepEqual(inShort(low), inShort(high));
});

test('a door cuts the wall in two, and 13 cm beside it stay free', () => {
  const seating = along(majlis({ doors: [door('in', [250, 400], [340, 400])] }), ['south']);
  assert.deepEqual(seating.items.map(({ position: [x], size: [w] }) => [cm(x - w / 2), cm(x + w / 2)]), [[353, 500], [0, 237]]);
  assert.deepEqual(inShort(seating), [['south', 147, 2], ['south', 237, 3]]);
});

test('sliding doors, open passages and windows down to the floor count like doors, other windows do not', () => {
  const windowFrom = (sill: number) => majlis({ windows: [window('view', [100, 0], [300, 0], { sill, top: 210 })] });
  assert.deepEqual(inShort(along(windowFrom(90), ['north'])), [['north', 500, 8]]);
  assert.deepEqual(inShort(along(windowFrom(0), ['north'])), [['north', 87, 1], ['north', 187, 3]]);
  for (const kind of ['slide', 'open'] as const) assert.deepEqual(inShort(along(majlis({ doors: [door('in', [100, 0], [300, 0], { kind })] }), ['north'])), [['north', 87, 1], ['north', 187, 3]], kind);
});

test('a stretch that is too short for one person gets no seat', () => {
  const home = majlis({ doors: [door('in', [100, 400], [190, 400])] });
  assert.deepEqual(inShort(along(home, ['south'], { person: 87 })), [['south', 297, 3], ['south', 87, 1]]);
  assert.deepEqual(inShort(along(home, ['south'], { person: 88 })), [['south', 297, 3]]);
});

test('a door in the next wall can still open, and there is room to go through it', () => {
  // the leaf is 79 cm wide, swings into the room and comes to rest beside the north wall
  const inwards = majlis({ doors: [door('in', [0, 20], [0, 110], { opens: 'east' })] });
  assert.deepEqual(inShort(along(inwards, ['north'])), [['north', 420, 7]]);
  assert.deepEqual(complaints(inwards, along(inwards, ['north']).items), []);
  // when it opens to the other side, only 60 cm for a person have to stay free
  assert.deepEqual(inShort(along(majlis({ doors: [door('in', [0, 20], [0, 110], { opens: 'west' })] }), ['north'])), [['north', 440, 7]]);
});

test('what is fixed to the floor keeps its place', () => {
  const home = majlis({ fixtures: [fixture('for-hands', 'basin', [200, 0], [60, 45], 'north')] });
  assert.deepEqual(inShort(along(home, ['north'])), [['north', 200, 3], ['north', 240, 4]]);
  assert.deepEqual(complaints(home, along(home, ['north']).items), []);
});

test('where a room is open to the next one there is no wall for a seat', () => {
  const home = plan({ rooms: [room('majlis', box(0, 0, 500, 400), { use: 'guest' }), room('hall', box(500, 0, 700, 150), { use: 'hall' })] });
  assert.deepEqual(inShort(along(home, ['east'])), [['east', 250, 4]]);
});

test('in a narrow room the wall that was chosen first keeps its seats', () => {
  const home = plan({ rooms: [room('majlis', box(0, 0, 500, 130), { use: 'guest' })] });
  assert.deepEqual(inShort(along(home, ['north', 'south'])), [['north', 500, 8]]);
  assert.deepEqual(inShort(along(home, ['south', 'north'])), [['south', 500, 8]]);
  // narrower seats have room on both sides, and deeper ones than the room itself on none
  assert.deepEqual(inShort(along(home, ['north', 'south'], { depth: 60 })), [['north', 500, 8], ['south', 500, 8]]);
  assert.deepEqual(inShort(along(home, ['north'], { depth: 140 })), []);
});

test('a room with a bend has two walls on one side, and a corner that points into the room takes no place away', () => {
  const home = plan({ rooms: [room('majlis', [[0, 0], [600, 0], [600, 250], [350, 250], [350, 450], [0, 450]], { use: 'guest' })] });
  assert.deepEqual(inShort(along(home, ['south'])), [['south', 250, 4], ['south', 350, 5]]);
  // the wall that points into the room: 200 cm from the bend down to the corner with the south wall
  assert.deepEqual(inShort(along(home, ['south', 'east'])), [['south', 250, 3], ['south', 350, 4], ['east', 250, 3], ['east', 200, 2]]);
  assert.deepEqual(complaints(home, along(home, SIDES).items), []);
});

test('a seat that would lie completely in the corner of another one is none', () => {
  // the wall at the end of the niche is only 65 cm long, the one below it 235 cm
  const home = plan({ rooms: [room('majlis', [[0, 0], [300, 0], [300, 300], [200, 300], [200, 65], [0, 65]], { use: 'guest' })] });
  assert.deepEqual(inShort(along(home, ['west'], { depth: 65 })), [['west', 235, 3], ['west', 65, 1]]);
  assert.deepEqual(inShort(along(home, ['north', 'west'], { depth: 65 })), [['north', 300, 5], ['west', 235, 3]]);
  assert.deepEqual(inShort(along(home, ['west', 'north'], { depth: 65 })), [['west', 235, 3], ['north', 300, 5]]);
});

test('a room that is no longer there has no seats', () => {
  assert.deepEqual(along(majlis(), SIDES, {}, 'gone'), { stretches: [], metres: 0, people: 0, items: [] });
  assert.deepEqual(usualWalls(homeOf(majlis()), 'gone', usual), []);
});

test('the card begins with the walls on which the most people can sit', () => {
  // the fourth wall of the living room has 100 cm beside the passage: with it, one person less could sit there
  assert.deepEqual(usualWalls(homeOf(visitor), 'living', usual), ['north', 'south', 'west']);
  assert.equal(along(visitor, SIDES, {}, 'living').people, 15);
  assert.deepEqual(usualWalls(homeOf(majlis()), 'majlis', usual), ['north', 'south', 'east', 'west']);
});

test('a wall at which the kitchen or a bed stands is only suggested when there is no other one', () => {
  const { plan: made, designs: [{ furniture }] } = openSample('courtyard'), home = homeOf(made);
  // the half of the sliding door that opens takes a place from the east wall
  assert.deepEqual(usualWalls(home, 'living', usual), ['north', 'west', 'east', 'south']);
  assert.deepEqual(usualWalls(home, 'living', usual, furniture), ['east', 'south']);
  // a sofa can be given away, a kitchen cannot
  assert.deepEqual(usualWalls(homeOf(visitor), 'living', usual, readHome(JSON.stringify(visitorsHome)).file!.designs[0].furniture), ['north', 'south', 'west']);
  const places: FurnitureItem['position'][] = [[2.5, 0, 1], [4, 0, 2], [2.5, 0, 3], [1, 0, 2]];
  const beds = places.map((position, i): FurnitureItem => ({ id: `bed-${i}`, catalogId: 'bed-double', position, rotationY: 0, size: [1.8, 1, 2] }));
  assert.deepEqual(usualWalls(homeOf(majlis()), 'majlis', usual, beds.slice(0, 1)), ['south', 'east', 'west']);
  assert.deepEqual(usualWalls(homeOf(majlis()), 'majlis', usual, beds), ['north', 'south', 'east', 'west']);
});

test('the pieces stand on the floor of their room, and each has a name of its own', () => {
  const home = plan({ rooms: [room('majlis', box(0, 0, 500, 400), { use: 'courtyard' }), room('living', box(0, 415, 500, 800))] });
  const { floorLevel } = homeOf(home).roomsById.get('majlis')!, { items } = along(home, SIDES);
  assert.ok(floorLevel < 0 && items.length > 0);
  assert.ok(items.every(({ catalogId, position }) => catalogId === 'majlis' && position[1] === floorLevel));
  assert.equal(new Set(items.map(({ id }) => id)).size, items.length);
});

test('seats that were put there earlier are known again, until somebody moves one of them', () => {
  const home = homeOf(visitor), size = { depth: 85, seat: 25, person: 60 }, store = createHomeStore({ plan: visitor, designs: [], pictures: {} });
  const known = (room = 'living', person = 60) => seatsThere(home, room, store.getState().design.furniture, person);
  assert.equal(known(), null);
  // by hand, so it belongs to nobody's arrangement
  store.getState().addFurniture({ catalogId: 'majlis', position: [1.2, 0, 5], rotationY: 0, size: [2, 0.6, 0.7] });
  assert.equal(known('bed'), null);

  const gesture = newGesture(), ids = seatsAlong(home, 'living', ['west', 'north'], size).items.map(item => store.getState().addFurniture(item, { gesture }));
  assert.deepEqual(known(), { ids, walls: ['west', 'north'], depth: 85, seat: 25 });
  store.getState().changeFurniture(ids[1], { position: [3, 0, 1.2] });
  assert.equal(known(), null);
  store.getState().undo();
  store.getState().addFurniture({ catalogId: 'majlis', position: [3, 0, 3], rotationY: 0, size: [2, 0.6, 0.7] });
  assert.equal(known(), null);
});

test('in 500 rooms the pieces stay in the room, do not overlap and stand in no door, and no free wall is forgotten', () => {
  let rooms = 0, seats = 0, corners = 0;
  for (let seed = 1; rooms < 500; seed++) {
    const roll = dice(seed * 7919), made = randomHome(seed);
    for (const { id } of homeOf(made).rooms) {
      rooms++;
      const size = { depth: roll(50, 110), seat: roll(10, 45), person: roll(45, 80) };
      const walls = SIDES.map(side => ({ side, place: roll(0, 999) })).sort((a, b) => a.place - b.place).slice(0, roll(1, 4)).map(({ side }) => side);
      const { stretches, metres, people, items } = along(made, walls, size, id), about = `home ${seed}, ${id}, ${walls}, ${JSON.stringify(size)}`;
      const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
      assert.deepEqual(complaints(made, items), [], about);
      assert.equal(items.length, stretches.length, about);
      assert.deepEqual([cm(metres), people], [sum(stretches.map(({ length }) => cm(length))), sum(stretches.map(stretch => stretch.people))], about);
      // in a corner only one of the two pieces is whole, and the people lose the depth on both walls
      const shared = (cm(metres) - sum(items.map(({ size: [length] }) => cm(length)))) / size.depth, forPeople = cm(metres) - 2 * shared * size.depth;
      assert.ok(Number.isInteger(shared) && shared >= 0 && shared <= 4, `${about}: ${shared} corners`);
      assert.ok(people * size.person <= forPeople && forPeople < (people + stretches.length) * size.person + 1, `${about}: ${people} people`);
      seats += items.length;
      corners += shared;
      nothingForgotten(made, id, walls[0], size, about);
    }
  }
  assert.ok(seats > 700 && corners > 300, `only ${seats} seats and ${corners} corners in ${rooms} rooms`);
});

/** Moves a piece of 2 cm along one wall and asks the page where it may stand. Where it can stand all the time, there must be a seat. */
function nothingForgotten(made: Plan, id: string, side: Side, size: SeatSize, about: string): void {
  const home = homeOf(made), { items } = along(made, [side], size, id), deep = size.depth / 100;
  for (const { a, b, length, inward } of home.roomsById.get(id)!.walls.filter(wall => wall.side === side)) {
    const at = (s: number): [number, number] => [0, 1].map(k => a[k] + ((b[k] - a[k]) * s) / length + (inward[k] * deep) / 2) as [number, number];
    let free: number[] = [];
    for (let s = 0.05; s < length + 0.1; s += 0.1) {
      const [x, y] = at(s);
      // clashes() lets things touch each other by 3 cm, so the piece is that much deeper on both sides
      const probe: FurnitureItem = { id: 'probe', catalogId: 'majlis', position: [x, 0, y], rotationY: { north: 0, west: 90, south: 180, east: 270 }[side], size: [0.02, 0.6, deep + 0.06] };
      if (s < length && !clashes(probe, [], home).length) { free.push(s); continue; }
      // the seat may begin 13 cm beside a door, and the piece moves by 10 cm
      const [first, last] = [free[0], free.at(-1)!];
      if (last - first - 0.5 >= size.person / 100) for (const inside of free.filter(place => place > first + 0.25 && place < last - 0.25)) {
        const [px, py] = at(inside);
        assert.ok(items.some(({ position, size: [w] }) => Math.hypot(position[0] - px, position[2] - py) <= w / 2 + 0.01), `${about}: no seat at ${side} ${inside.toFixed(2)}`);
      }
      free = [];
    }
  }
}
