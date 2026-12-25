import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPlan, hasErrors } from './check.ts';
import { reshapeRoom } from './edit.ts';
import { joinsOf } from './join.ts';
import { insideOutline } from './outline.ts';
import { snapRect } from './snap.ts';
import { box, plan, room, someHomes, twoRooms } from './testing.ts';
import type { Rect } from './types.ts';

const hall = plan({ walls: { outer: 15, inner: 15 }, rooms: [room('hall', box(0, 0, 460, 130), { use: 'entrance' })] });

test('a hall with a corner: wherever the second rectangle begins, it can become part of the hall', () => {
  for (let y = 60; y <= 160; y++) {
    const drawn = snapRect(hall, [331, y, 458, 484]), [first] = joinsOf(hall, drawn);
    assert.equal(first?.room, 'hall', `from ${y}`);
    const joined = reshapeRoom(hall, 'hall', first.add!, 'add')!.plan;
    assert.equal(joined.rooms.length, 1);
    assert.equal(joined.rooms[0].corners.length, 6, `from ${y}: ${JSON.stringify(joined.rooms[0].corners)}`);
    assert.ok(!hasErrors(checkPlan(joined)));
  }
});

test('only what works is offered: no wall away, no other room in the way, no hole', () => {
  assert.deepEqual(joinsOf(hall, [0, 191, 300, 500]), []);                                     // 61 cm away: that is no wall any more
  assert.deepEqual(joinsOf(hall, [100, 40, 200, 90]), []);                                     // in the middle: nothing to add, and a hole is no room
  assert.deepEqual(joinsOf(hall, [100, 40, 200, 130]), [{ room: 'hall', add: null, cut: true }]);
  assert.deepEqual(joinsOf(hall, [100, 40, 200, 300]).map(j => [j.room, j.add !== null, j.cut]), [['hall', true, true]]);
  // over the wall between two rooms: it would run into the other one, so it can only be cut out of one of them
  assert.ok(joinsOf(twoRooms(), [250, 50, 350, 100]).every(j => j.add === null));
});

test('a room can grow on each of its sides, whether the rectangle touches it or a wall is between them', () => {
  const home = plan({ rooms: [room('a', box(0, 0, 400, 300))] });
  const beside: [drawn: Rect, added: Rect][] = [
    [[410, 50, 600, 250], [400, 50, 600, 250]], [[-200, 50, -10, 250], [-200, 50, 0, 250]], [[50, 310, 300, 500], [50, 300, 300, 500]], [[50, -200, 300, -60], [50, -200, 300, 0]],
  ];
  for (const [drawn, add] of beside) for (const rect of [drawn, add]) assert.deepEqual(joinsOf(home, rect), [{ room: 'a', add, cut: false }], `${rect}`);
  assert.deepEqual(joinsOf(home, [410, 300, 600, 500]), [], 'only a corner');
});

test('in the corner of a room both walls go, so that no piece of wall is left standing there', () => {
  const home = plan({ rooms: [room('a', [[0, 0], [400, 0], [400, 100], [100, 100], [100, 400], [0, 400]])] });
  const added = (...rect: Rect) => joinsOf(home, rect)[0].add;
  assert.deepEqual([added(110, 110, 300, 300), added(100, 110, 300, 300), added(110, 80, 300, 300)], [[100, 100, 300, 300], [100, 100, 300, 300], [100, 80, 300, 300]]);
  // a space that is wider than the walls of this home was drawn on purpose
  assert.deepEqual([added(110, 140, 300, 300), added(140, 80, 300, 300)], [[100, 140, 300, 300], [140, 80, 300, 300]]);
  // as wide on both sides: the longer one of the two goes
  assert.deepEqual([added(120, 120, 300, 200), added(120, 120, 180, 300)], [[120, 100, 300, 200], [100, 120, 180, 300]]);
});

test('along a wall with a small step no slit is left either', () => {
  const home = plan({ rooms: [room('a', [[0, 0], [400, 0], [400, 95], [200, 95], [200, 100], [0, 100]])] });
  assert.deepEqual([[50, 105, 350, 300], [50, 100, 350, 300]].map(rect => joinsOf(home, rect as Rect)[0].add), [[50, 95, 350, 300], [50, 95, 350, 300]]);
});

test('the room that a rectangle shares the most with comes first', () => {
  const rooms = [room('left', box(0, 0, 300, 300)), room('right', box(310, 0, 600, 200))];
  for (const home of [plan({ rooms }), plan({ rooms: [...rooms].reverse() })]) {
    const names = (...rect: Rect) => joinsOf(home, rect).map(j => j.room);
    assert.deepEqual([names(100, -300, 500, -10), names(120, -300, 520, -10)], [['left', 'right'], ['right', 'left']]);
    // it lies on both, so it can only be cut out of one of them
    assert.deepEqual([names(200, 100, 370, 300), names(200, 0, 500, 200)], [['left', 'right'], ['right', 'left']]);
  }
});

test('300 random homes and the real ones: what is offered can be done, and the drawn rectangle is then inside the room or gone', () => {
  let added = 0, cut = 0;
  for (const [name, home, roll] of someHomes(300)) {
    const x = roll(-200, 900), y = roll(-200, 900), rect = snapRect(home, [x, y, x + roll(80, 400), y + roll(80, 400)] as Rect);
    for (const { room: id, add, cut: canCut } of joinsOf(home, rect)) {
      const middle = [(rect[0] + rect[2]) / 2 + 0.25, (rect[1] + rect[3]) / 2 + 0.25] as const;
      if (add) { const next = reshapeRoom(home, id, add, 'add')!; assert.ok(!hasErrors(checkPlan(next.plan)), name); assert.ok(insideOutline(...middle, next.plan.rooms.find(r => r.id === id)!.corners), name); added++; }
      if (canCut) { const next = reshapeRoom(home, id, rect, 'cut')!; assert.ok(!hasErrors(checkPlan(next.plan)), name); assert.ok(!insideOutline(...middle, next.plan.rooms.find(r => r.id === id)!.corners), name); cut++; }
    }
  }
  assert.ok(added > 50 && cut > 10, `${added} added, ${cut} cut`);
});
