import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPlan, hasErrors } from '../../plan/check.ts';
import { addRoom, rectCorners, setDoor, type Spot } from '../../plan/edit.ts';
import { box, door, plan, room, twoRooms } from '../../plan/testing.ts';
import type { Plan, PlanDoor, Rect } from '../../plan/types.ts';
import { boxOf, endsAt, nearCorner, nextWay, placeFor, placeForRoom, placeOn, withOpening, withWidth } from './places.ts';

const add = (to: Plan, rect: Rect): Plan => addRoom(to, { use: 'other', corners: rectCorners(rect) }).plan;

/** Its two ends. */
const long = ({ from, to }: Spot): number[] => [...from, ...to];

test('a room that is added with the button stands beside the last one, on the first side with room', () => {
  let home = plan({ walls: { outer: 20, inner: 15 } });
  const places: Rect[] = [];
  for (let i = 0; i < 4; i++) { const rect = placeForRoom(home); places.push(rect); home = add(home, rect); assert.ok(!hasErrors(checkPlan(home))); }
  assert.deepEqual(places, [[0, 0, 400, 300], [415, 0, 815, 300], [830, 0, 1230, 300], [1245, 0, 1645, 300]]);

  const last: Rect = [0, 0, 300, 250], right: Rect = [315, 0, 500, 250], below: Rect = [0, 265, 300, 500], left: Rect = [-200, 0, -15, 250], above: Rect = [0, -300, 300, -15];
  const beside = (...taken: Rect[]): Rect => placeForRoom(add(taken.reduce(add, plan({ walls: { outer: 20, inner: 15 } })), last));
  assert.deepEqual(beside(right), [0, 265, 400, 565]);
  assert.deepEqual(beside(right, below), [-415, 0, -15, 300]);
  assert.deepEqual(beside(right, below, left), [0, -315, 400, -15]);
  assert.deepEqual(beside(right, below, left, above), [515, -300, 915, 0], 'no side is free: to the right of the whole home');
});

test('beside a terrace stands the thick wall of the house', () => {
  assert.deepEqual(placeForRoom(plan({ walls: { outer: 20, inner: 15 }, rooms: [room('t', box(0, 0, 300, 250), { use: 'terrace' })] })), [320, 0, 720, 300]);
});

test('a click puts a door, a window or an opening where it was made, as wide as they usually are', () => {
  const home = twoRooms();
  assert.deepEqual(long(placeFor(home, 'door', [100, 246], 30) as Spot), [55, 250, 145, 250]);
  assert.deepEqual(long(placeFor(home, 'window', [500, 3], 30) as Spot), [425, 0, 575, 0]);
  assert.deepEqual(long(placeFor(home, 'opening', [700, 120], 30) as Spot), [700, 60, 700, 180]);
});

test('where the wall is short they are narrower, and they stay on the wall that was clicked', () => {
  const home = plan({ walls: { outer: 20, inner: 10 }, rooms: [room('hall', box(0, 0, 105, 500))] }), spot = placeFor(home, 'window', [60, 2], 60) as Spot;
  assert.deepEqual([spot.from, spot.to].map(p => p[1]), [0, 0], 'the long wall beside it is within reach, but it was not meant');
  assert.equal(Math.abs(spot.to[0] - spot.from[0]), 90);
});

test('when there is no place, it is known why', () => {
  const home = twoRooms();
  assert.equal(placeFor(home, 'door', [150, 125], 30), 'far');
  assert.equal(placeFor(home, 'window', [305, 210], 20), 'inside', 'a wall between two rooms');
  // the longer room looks out beyond the end of the other one, but nobody has clicked there
  const stepped = plan({ walls: { outer: 15, inner: 15 }, rooms: [room('long', box(0, 0, 520, 390)), room('short', box(535, 0, 765, 310))] });
  assert.equal(placeFor(stepped, 'window', [522, 240], 5), 'inside');
  assert.deepEqual(long(placeFor(stepped, 'window', [522, 300], 5) as Spot), [520, 325, 520, 385], 'a little beside the place it still slides there');
  assert.deepEqual(long(placeFor(stepped, 'window', [522, 240], 5, Infinity) as Spot), [520, 325, 520, 385], 'a button that only knows the wall finds it');
  const narrow = plan({ rooms: [room('a', box(0, 0, 70, 70))], doors: [door('d', [5, 0], [60, 0])] });
  assert.equal(placeFor(narrow, 'door', [35, 0], 20), 'full');
  assert.equal(placeFor(plan({ rooms: [room('t', box(0, 0, 300, 250), { use: 'terrace' })] }), 'door', [150, 0], 20), 'far', 'a terrace has no walls');
});

test('the distance is measured in the room into which the door opens, from the nearer corner', () => {
  const home = twoRooms(), between = placeOn(home, 'between')!, front = placeOn(home, 'front')!, view = placeOn(home, 'view')!;
  assert.deepEqual(between, { room: 'right', axis: 1, face: 310, into: 1, lo: 0, hi: 250, s0: 80, s1: 170 });
  assert.equal(nearCorner(between), 'lo');
  assert.deepEqual(front, { room: 'right', axis: 0, face: 250, into: -1, lo: 310, hi: 700, s0: 500, s1: 600 }, 'the outside has no corner');
  assert.equal(nearCorner(front), 'hi');
  assert.deepEqual(view, { room: 'left', axis: 0, face: 0, into: 1, lo: 0, hi: 300, s0: 60, s1: 180 });
  const turned = setDoor(home, 'between', { opens: 'west' }).plan;
  assert.deepEqual(placeOn(turned, 'between'), { room: 'left', axis: 1, face: 300, into: -1, lo: 0, hi: 250, s0: 80, s1: 170 });
  assert.equal(placeOn(home, 'left'), null);
});

test('a front door that opens outwards is measured inside', () => {
  const home = setDoor(twoRooms(), 'front', { opens: 'south' }).plan;
  assert.equal(placeOn(home, 'front')!.room, 'right');
});

test('a wider opening keeps its distance from the corner, as long as the wall is long enough', () => {
  const home = twoRooms(), place = placeOn(home, 'between')!;
  assert.deepEqual(withWidth(place, 'lo', 100), [80, 180]);
  assert.deepEqual(withWidth(place, 'hi', 100), [70, 170]);
  assert.deepEqual(withWidth(place, 'lo', 200), [50, 250], 'moved up as far as it has to be');
  assert.deepEqual(withWidth(place, 'hi', 200), [0, 200]);
});

test('the end with the hinges stays the same one', () => {
  const { doors: [between, front] } = twoRooms();
  assert.deepEqual(endsAt(between, 20, 90), { from: [310, 20], to: [310, 90] });
  assert.deepEqual(endsAt(front, 400, 480), { from: [480, 250], to: [400, 250] });
});

test('a door opens in four ways, one after the other, and then again the first way', () => {
  const { doors: [first] } = twoRooms();
  const ways: string[] = [];
  let now: PlanDoor = first;
  for (let i = 0; i < 4; i++) { ways.push(`${now.hinge} ${now.opens}`); now = { ...now, ...nextWay(now, 1) }; }
  assert.equal(new Set(ways).size, 4); assert.deepEqual(now, first);
  // each step changes one thing, so that people can follow it
  assert.deepEqual(ways, ['from east', 'from west', 'to west', 'to east']);
});

test('a gate with two leaves has hinges at both ends, so it only opens to the other side', () => {
  const { doors: [first] } = twoRooms(), other = nextWay(first, 2);
  assert.deepEqual(other, { hinge: first.hinge, opens: 'west' });
  assert.deepEqual(nextWay({ ...first, ...other }, 2), { hinge: first.hinge, opens: 'east' });
});

test('a sliding door goes to the one side or to the other one, however wide it is', () => {
  const door = { ...twoRooms().doors[0], kind: 'slide' as const };
  for (const leaves of [1, 2] as const) {
    const other = nextWay(door, leaves);
    assert.deepEqual(other, { hinge: door.hinge === 'from' ? 'to' : 'from', opens: door.opens }); assert.deepEqual(nextWay({ ...door, ...other }, leaves), { hinge: door.hinge, opens: door.opens });
  }
});

test('a new door really stands in the wall', () => {
  const home = twoRooms(), { plan: next } = withOpening(home, 'door', placeFor(home, 'door', [100, 250], 30) as Spot);
  assert.ok(!hasErrors(checkPlan(next))); assert.equal(next.doors.at(-1)!.kind, 'swing');
});

test('a door opens into the bedroom and not into the corridor, with the hinges at the nearer corner', () => {
  // the corridor is the smaller room, and the wall between them is above it, below it, or on one of its sides
  const beside = (hall: Rect, use: 'hall' | 'other', at: [number, number], bed: Rect = [0, 0, 400, 350]): Pick<PlanDoor, 'hinge' | 'opens'> => {
    const home = plan({ walls: { outer: 15, inner: 15 }, rooms: [room('bed', rectCorners(bed), { use: 'bedroom' }), room('hall', rectCorners(hall), { use })] });
    const { hinge, opens } = withOpening(home, 'door', placeFor(home, 'door', at, 10) as Spot).plan.doors[0];
    return { hinge, opens };
  };
  assert.deepEqual(beside([0, 365, 400, 465], 'hall', [70, 357]), { hinge: 'from', opens: 'north' });
  assert.deepEqual(beside([0, 365, 400, 465], 'hall', [330, 357]), { hinge: 'to', opens: 'north' });
  assert.deepEqual(beside([415, 0, 515, 350], 'hall', [407, 80]), { hinge: 'from', opens: 'west' });
  assert.deepEqual(beside([0, 0, 400, 100], 'hall', [70, 107], [0, 115, 400, 465]), { hinge: 'from', opens: 'south' });
  assert.deepEqual(beside([0, 0, 100, 350], 'hall', [107, 80], [115, 0, 515, 350]), { hinge: 'from', opens: 'east' });
  assert.equal(beside([0, 365, 400, 465], 'other', [70, 357]).opens, 'south', 'between two rooms it opens into the smaller one');
});

test('a front door opens into the corridor, because there is nothing else', () => {
  const home = plan({ rooms: [room('hall', box(0, 0, 400, 120), { use: 'entrance' })] });
  assert.equal(withOpening(home, 'door', placeFor(home, 'door', [200, 0], 10) as Spot).plan.doors[0].opens, 'south');
});

test('a gap has no door leaf, and a window begins above the floor', () => {
  const home = twoRooms(), gap = withOpening(home, 'opening', placeFor(home, 'opening', [100, 250], 30) as Spot), window = withOpening(home, 'window', placeFor(home, 'window', [500, 3], 30) as Spot);
  assert.equal(gap.plan.doors.at(-1)!.kind, 'open'); assert.equal(gap.id, gap.plan.doors.at(-1)!.id);
  assert.equal(window.plan.windows.at(-1)!.sill, 90); assert.equal(window.id, window.plan.windows.at(-1)!.id);
});

test('the box of a room holds all of its corners, and that of a door is as wide as its opening', () => {
  const home = plan({ rooms: [room('hall', [[0, 0], [400, 0], [400, 120], [150, 120], [150, 300], [0, 300]])], doors: [door('d', [400, 20], [400, 110])] });
  assert.deepEqual(boxOf(home, 'hall'), [0, 0, 400, 300]);
  assert.deepEqual(boxOf(home, 'd'), [400, 20, 400, 110]);
  assert.equal(boxOf(home, 'gone'), null);
});
