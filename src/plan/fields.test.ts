import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readHome, writeHome } from '../design/file.ts';
import { checkPlan, hasErrors } from './check.ts';
import { setDoor } from './edit.ts';
import { explain } from './messages.ts';
import { readPlan } from './read.ts';
import { dice, randomHome } from './testing.ts';
import { openingFor, typedSizes, widenDoor } from './typed.ts';
import type { Plan } from './types.ts';

const home = (more: Record<string, unknown> = {}, room: Record<string, unknown> = {}, door: Record<string, unknown> = {}) => ({
  format: 'home-plan', version: 1, name: '', ceiling: 270, walls: { outer: 20, inner: 10 },
  rooms: [{ id: 'a', use: 'living', corners: [[0, 0], [500, 0], [500, 400], [0, 400]], ...room }, { id: 'b', use: 'kitchen', corners: [[510, 0], [800, 0], [800, 400], [510, 400]] }],
  doors: [{ id: 'd', kind: 'swing', from: [0, 100], to: [0, 195], height: 210, ...door }, { id: 'e', kind: 'open', from: [500, 100], to: [500, 200], height: 210 }], ...more,
});
const read = (value: unknown): Plan => { const { plan, issues } = readPlan(value); assert.ok(plan, JSON.stringify(issues)); return plan; };

test('typed sizes, clear widths and long sizes survive saving and opening', () => {
  const value = home({ checks: [{ id: 'long', from: [0, 200], to: [800, 200], cm: 803 }] }, { typed: [0, 1] }, { clearWidth: 84 }), { file, issues } = readHome(value);
  assert.deepEqual(issues, []);
  assert.deepEqual(typedSizes(file!.plan), [{ room: 'a', side: 0, cm: 500 }, { room: 'a', side: 1, cm: 400 }]);
  const again = readHome(writeHome(file!)).file!;
  assert.deepEqual(again.plan, file!.plan);
  assert.deepEqual([again.plan.rooms[0].typed, again.plan.doors[0].clearWidth, again.plan.checks], [[0, 1], 84, [{ id: 'long', from: [0, 200], to: [800, 200], cm: 803 }]]);
});

test('a file without the new fields stays exactly as it was', () => {
  const plan = read(home());
  assert.ok(!('typed' in plan.rooms[0]) && !('clearWidth' in plan.doors[0]) && !('checks' in plan));
});

test('marks that do not fit the outline are left out, and the file still opens', () => {
  for (const room of [{ typed: [0, 7] }, { typed: 'width' }, { typed: [0], corners: [[0, 0], [250, 0], [500, 0], [500, 400], [0, 400]] }, { typed: [0], corners: [[0, 0], [0, 400], [500, 400], [500, 0]] }]) {
    const { plan, issues } = readPlan(home({}, room));
    assert.ok(plan);
    assert.deepEqual(issues.map(i => [i.code, i.level]), [['typed-lost', 'warning']]);
    for (const lang of ['en', 'ar'] as const) assert.ok(explain(issues[0], plan, lang).length > 20);
  }
});

test('a clear width cannot be wider than its door', () => {
  const good = read(home({}, {}, { clearWidth: 84 }));
  const plan = setDoor(good, 'd', { clearWidth: 84 }).plan, wide = { ...plan, doors: plan.doors.map(d => (d.id === 'd' ? { ...d, clearWidth: 120 } : d)) }, issues = checkPlan(wide);
  assert.ok(hasErrors(issues));
  assert.match(explain(issues.find(i => i.code === 'clear-wide')!, wide, 'en'), /120 cm .* 95 cm/);
  // making the door narrower than what was measured takes the measurement away instead of refusing the change
  assert.equal(setDoor(good, 'd', { from: [0, 100], to: [0, 190] }).plan.doors[0].clearWidth, 84);
  assert.ok(!('clearWidth' in setDoor(good, 'd', { from: [0, 100], to: [0, 180] }).plan.doors[0]));
  assert.ok(!('clearWidth' in setDoor(good, 'd', { clearWidth: undefined }).plan.doors[0]));
});

test('a saved plan always opens: a wrong clear width or long size is left out with a sentence', () => {
  const long = { from: [0, 200], to: [800, 200], cm: 803 };
  const wrong: [Record<string, unknown>, Record<string, unknown>, string][] = [
    [{}, { clearWidth: 120 }, 'clear-lost'], [{}, { clearWidth: 84.5 }, 'clear-lost'], [{}, { clearWidth: '84' }, 'clear-lost'], [{}, { clearWidth: 3 }, 'clear-lost'],
    [{ checks: 'long' }, {}, 'check-off'], [{ checks: [7] }, {}, 'check-off'], [{ checks: [{ ...long, cm: 0 }] }, {}, 'check-off'], [{ checks: [{ ...long, to: [800] }] }, {}, 'check-off'],
    [{ checks: [long, { ...long, from: null }] }, {}, 'check-off'], [{ checks: Array(41).fill(long) }, {}, 'check-off'],
  ];
  for (const [more, door, code] of wrong) {
    const { plan, issues } = readPlan(home(more, {}, door));
    assert.ok(plan, JSON.stringify(issues));
    assert.deepEqual(issues.map(i => [i.code, i.level]), [[code, 'warning']]);
    assert.ok(!('clearWidth' in plan.doors[0]));
    for (const lang of ['en', 'ar'] as const) assert.ok(explain(issues[0], plan, lang).length > 20);
  }
  assert.equal(readPlan(home({ checks: [long, { ...long, from: null }] })).plan!.checks!.length, 1);
});

test('a door that is wider than its opening: the opening grows around the same place, and only that', () => {
  const plan = read(home()), old = plan.doors[0];                                       // 95 cm wide, in a wall of 400 cm
  assert.deepEqual([openingFor('swing', 91), openingFor('swing', 107), openingFor('swing', 108), openingFor('slide', 91), openingFor('open', 91)], [103, 119, 124, 222, 91]);
  const wide = widenDoor(plan, 'd', 97)!.plan;
  assert.deepEqual(wide.doors[0], { ...old, from: [0, 93], to: [0, 202], clearWidth: 97 });
  assert.deepEqual([wide.rooms, wide.doors[1]], [plan.rooms, plan.doors[1]]);
  assert.ok(!hasErrors(checkPlan(wide)));
  // drawn from the other end, the hinge stays on its side
  const turned = { ...plan, doors: [{ ...old, from: old.to, to: old.from }, plan.doors[1]] }, back = widenDoor(turned, 'd', 97)!.plan.doors[0];
  assert.deepEqual([back.from, back.to, back.hinge], [[0, 202], [0, 93], old.hinge]);
  // in a corner it grows to the free side
  const corner = { ...plan, doors: [{ ...old, from: [0, 0] as [number, number], to: [0, 95] as [number, number] }, plan.doors[1]] };
  assert.deepEqual([widenDoor(corner, 'd', 97)!.plan.doors[0].from, widenDoor(corner, 'd', 97)!.plan.doors[0].to], [[0, 0], [0, 109]]);
  // the wall is too short
  assert.equal(widenDoor(plan, 'd', 390), null);
  assert.equal(widenDoor(plan, 'nobody', 97), null);
});

test('200 random homes: a widened door is right, contains the old one and changes no room', () => {
  let done = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const plan = randomHome(seed), roll = dice(seed);
    for (const door of plan.doors) {
      const clear = roll(90, 160), next = widenDoor(plan, door.id, clear);
      if (!next) continue;
      const at = next.plan.doors.find(d => d.id === door.id)!, lengths = (d: typeof door) => Math.abs(d.to[0] - d.from[0]) + Math.abs(d.to[1] - d.from[1]);
      assert.ok(!hasErrors(checkPlan(next.plan)), `${seed} ${door.id}`);
      assert.deepEqual([at.clearWidth, lengths(at), next.plan.rooms], [clear, openingFor(door.kind, clear), plan.rooms]);
      assert.ok(at.from[0] <= door.from[0] && at.from[1] <= door.from[1] && at.to[0] >= door.to[0] && at.to[1] >= door.to[1], `${seed} ${door.id}`);
      done++;
    }
  }
  assert.ok(done > 200, `${done}`);
});
