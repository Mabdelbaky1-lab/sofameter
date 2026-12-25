// What belongs to a wall or a room goes along with it: doors, windows, washbasins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPlan } from './check.ts';
import { moveRoom, moveWall, setHome } from './edit.ts';
import { homeOf } from './derive.ts';
import { box, door, fixture, plan, room, window } from './testing.ts';
import { typeSize } from './typed.ts';
import type { Plan, PlanDoor, PlanRoom, Point } from './types.ts';

const at = (p: Plan, id: string): [Point, Point] => { const o = [...p.doors, ...p.windows].find(d => d.id === id)!; return [o.from, o.to]; };
const joined = (p: Plan, id: string): string => homeOf(p).doorsById.get(id)!.rooms.join();

test('a door goes along with the room that moves, and its hinge stays on the same side, whichever way it was drawn', () => {
  // the living room gets wider and pushes the kitchen; the storage room above or below the kitchen stays
  for (const flip of [false, true]) for (const back of [false, true]) {
    const turn = ([x, y]: Point): Point => [x, flip ? 610 - y : y], put = (r: PlanRoom): PlanRoom => ({ ...r, corners: flip ? r.corners.map(turn).reverse() : r.corners });
    const draw = (id: string, from: Point, to: Point): PlanDoor => door(id, turn(back ? to : from), turn(back ? from : to), { hinge: 'from' });
    const home = plan({
      rooms: [room('living', box(0, 0, 500, 300)), room('kitchen', box(510, 0, 800, 300)), room('storage', box(510, 310, 800, 610))].map(put),
      doors: [draw('between', [500, 100], [500, 190]), draw('store', [600, 300], [690, 300])],
    });
    const side = home.rooms[0].corners.findIndex((c, i, all) => c[1] === all[(i + 1) % 4][1]), { plan: next, moved } = typeSize(home, 'living', side, 520), where = `${flip} ${back}`;
    assert.deepEqual(moved, [{ room: 'kitchen', by: 20 }], where);
    for (const id of ['between', 'store']) assert.deepEqual([at(next, id), next.doors.find(d => d.id === id)!.hinge], [at(home, id).map(([x, y]) => [x + 20, y]), 'from'], `${where}: ${id}`);
    assert.deepEqual([joined(next, 'between'), joined(next, 'store').split(',').sort()], ['living,kitchen', ['kitchen', 'storage']], where);
  }
});

test('when its place is taken, a door stays between the same two rooms, also when another wall is nearer', () => {
  const above = room('a', box(0, 0, 300, 300)), hall = room('hall', box(0, 310, 900, 440), { use: 'hall' }), doors = [door('d', [205, 310], [295, 310])];
  // the hall goes 90 cm to the right, and there the wall between the two upper rooms, or the end of the first one, meets the door
  for (const rooms of [[above, room('b', box(310, 0, 600, 300)), hall], [above, hall]]) {
    const { plan: next, dropped } = moveRoom(plan({ rooms, doors }), 'hall', 90, 0);
    assert.deepEqual([at(next, 'd'), joined(next, 'd'), dropped], [[[210, 310], [300, 310]], 'a,hall', []]);
  }
});

test('a window stays in its part of the wall when a room has two parts that end at the same line', () => {
  const home = plan({ rooms: [room('u', [[0, 0], [600, 0], [600, 400], [400, 400], [400, 200], [200, 200], [200, 400], [0, 400]])], windows: [window('left', [10, 400], [60, 400]), window('right', [450, 400], [550, 400])] });
  const wide = moveWall(home, 'u', 1, 50).plan, long = moveWall(home, 'u', 2, 30).plan;
  assert.deepEqual([at(wide, 'left'), at(wide, 'right')], [at(home, 'left'), at(home, 'right')]);
  assert.deepEqual([at(long, 'left'), at(long, 'right')], [at(home, 'left'), [[450, 430], [550, 430]]]);
});

test('what stands free in a room is pushed inside when a wall comes too near, and what stands at a wall goes with it', () => {
  const home = plan({ rooms: [room('bath', box(0, 0, 400, 400), { use: 'bathroom' })], doors: [door('d', [0, 20], [0, 110])], fixtures: [fixture('tub', 'bathtub', [290, 280], [70, 80], 'north'), fixture('basin', 'basin', [340, 100], [60, 45], 'east')] });
  const corners = (p: Plan) => p.fixtures.map(f => f.corner), low = moveWall(home, 'bath', 2, -60).plan, both = moveWall(low, 'bath', 1, -55).plan;
  assert.deepEqual([low.rooms[0].corners[2], corners(low)], [[400, 340], [[290, 260], [340, 100]]]);
  assert.deepEqual([both.rooms[0].corners[2], corners(both)], [[345, 340], [[275, 260], [285, 100]]]);
  assert.deepEqual(checkPlan(both), []);
});

test('what stands in a room that nobody changes stays exactly where it is, also when it is closer to a wall than a person would put it', () => {
  const home = plan({
    rooms: [room('a', box(0, 0, 300, 300)), room('b', box(310, 0, 600, 300))], doors: [door('d', [0, 20], [0, 110])],
    fixtures: [fixture('basin', 'basin', [308, 100], [60, 45], 'west')], start: { at: [590, 290], look: 270 },
  });
  for (const [next, corner] of [[moveWall(home, 'a', 2, 40).plan, [300, 340]], [typeSize(home, 'a', 1, 260).plan, [300, 260]], [moveWall(home, 'a', 1, -20, true).plan, [280, 300]]] as const) {
    assert.deepEqual([next.rooms[0].corners[2], next.fixtures, next.start], [corner, home.fixtures, home.start]);
  }
});

test('a door close to a corner of the building goes aside when the wall around that corner gets thicker', () => {
  // the wall of the kitchen ends at 200 + 15, and there the door and the window of the living room begin
  const home = plan({
    walls: { outer: 15, inner: 10 }, rooms: [room('living', box(0, 0, 500, 500)), room('kitchen', box(510, 0, 800, 200))],
    doors: [door('d', [500, 305], [500, 215], { hinge: 'to' })], windows: [window('w', [500, 305], [500, 405])],
  });
  const thick = setHome(home, { outer: 25 });
  assert.deepEqual([at(thick.plan, 'd'), at(thick.plan, 'w'), thick.dropped, checkPlan(thick.plan)], [[[500, 315], [500, 225]], [[500, 315], [500, 415]], [], checkPlan(home)]);
  const thin = setHome(thick.plan, { outer: 10 });
  assert.deepEqual([at(thin.plan, 'd'), checkPlan(thin.plan)], [at(thick.plan, 'd'), checkPlan(home)], 'nothing pushes it back');
});

test('walls that are too thick for a window do not take it away: the plan is refused and names it', () => {
  // half of the window looks into a shaft of 1 m, and walls of 55 cm fill it
  const home = plan({ rooms: [room('a', box(0, 0, 200, 300)), room('b', box(130, 400, 200, 700))], windows: [window('w', [10, 300], [170, 300])] }), { plan: filled, dropped } = setHome(home, { outer: 55 });
  assert.deepEqual([filled.windows, dropped], [home.windows, []]);
  assert.deepEqual(checkPlan(filled).filter(i => i.level === 'error').map(i => [i.code, i.ids]), [['opening-past-end', ['w']]]);
});
