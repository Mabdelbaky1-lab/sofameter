import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPlan, hasErrors } from './check.ts';
import { reshapeRoom } from './edit.ts';
import { joinsOf } from './join.ts';
import { insideOutline } from './outline.ts';
import { snapRect } from './snap.ts';
import { box, plan, randomHome, dice, room, twoRooms } from './testing.ts';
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

test('300 random homes: what is offered can be done, and the drawn rectangle is then inside the room or gone', () => {
  const roll = dice(11);
  let added = 0, cut = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const home = randomHome(seed), x = roll(-200, 900), y = roll(-200, 900), rect = snapRect(home, [x, y, x + roll(80, 400), y + roll(80, 400)] as Rect);
    for (const { room: id, add, cut: canCut } of joinsOf(home, rect)) {
      const middle = [(rect[0] + rect[2]) / 2 + 0.25, (rect[1] + rect[3]) / 2 + 0.25] as const;
      if (add) { const next = reshapeRoom(home, id, add, 'add')!; assert.ok(!hasErrors(checkPlan(next.plan)), `${seed}`); assert.ok(insideOutline(...middle, next.plan.rooms.find(r => r.id === id)!.corners), `${seed}`); added++; }
      if (canCut) { const next = reshapeRoom(home, id, rect, 'cut')!; assert.ok(!hasErrors(checkPlan(next.plan)), `${seed}`); assert.ok(!insideOutline(...middle, next.plan.rooms.find(r => r.id === id)!.corners), `${seed}`); cut++; }
    }
  }
  assert.ok(added > 50 && cut > 10, `${added} added, ${cut} cut`);
});
