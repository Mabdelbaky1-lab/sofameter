import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layersOf } from '../../src/fit/layers.ts';
import { firstRoute, rulesFor } from '../../src/fit/route.ts';
import { Search } from '../../src/fit/search.ts';
import type { Answer } from '../../src/fit/solve.ts';
import { solve, steps } from '../../src/fit/solve.ts';
import type { Piece, Problem, Rect } from '../../src/fit/types.ts';
import { corner, pillars, twoRooms } from './homes.ts';
import { faults } from './judge.ts';
import { furnished, randomHome } from './random.ts';
import { slowlyThere } from './slow.ts';

const names = (answer: Answer) => answer.narrow.map(place => place.name);
/** Never more than the truth, at most 2 cm less, and the route holds in the eyes of the judge. */
function near(problem: Problem, truth: number): Answer {
  const answer = solve(problem), { spare, route } = answer;
  assert.ok(spare! <= truth + 1e-9 && spare! > truth - 2, `${JSON.stringify(problem.piece)}: ${spare} instead of ${truth}`);
  if (spare! >= 0) assert.deepEqual(faults(problem, route, spare!), []);
  return answer;
}

test('a corner of two equal halls: the longest piece that turns is 2.828 x hall - 2 x depth', () => {
  for (const hall of [90, 100, 120, 150]) for (const depth of [30, 45, 60]) for (const length of [160, 200, 250]) {
    // both sides grow by the spare s: length + s = 2.828 hall - 2 (depth + s)
    const turning = (2 * Math.SQRT2 * hall - 2 * depth - length) / 3;
    near(corner(hall, { length, depth, height: 70 }), Math.min(hall - depth, Math.max(turning, hall - length)));
  }
});

test('a corner: a piece that is not longer than the hall is wide passes sideways', () => {
  for (const [hall, length, depth] of [[100, 100, 100], [120, 118, 116], [90, 85, 84], [90, 90, 85]]) {
    const { spare, route } = near(corner(hall, { length, depth, height: 70 }), hall - length);
    assert.equal(spare, hall - length);
    assert.ok(route.every(at => Math.abs(at.angle - route[0].angle) < 1e-9), 'it does not have to turn');
  }
});

test('a straight hall: hall minus depth, without turning and without stops', () => {
  for (const [hall, depth] of [[100, 95], [100, 100], [120, 60], [90, 92]]) {
    const problem: Problem = {
      id: 'hall', floor: [{ rect: [0, 0, 900, hall], top: 250, name: 'hall' }], start: [[0, 0, 300, hall]], goal: [[600, 0, 900, hall]],
      piece: { length: 200, depth, height: 70 }, poses: ['flat'],
    };
    const { spare, route } = near(problem, hall - depth);
    assert.equal(spare, hall - depth);
    if (hall >= depth) { assert.equal(route.length, 2); assert.equal(route[0].angle, route[1].angle); }
  }
});

test('a door: the verdict, the place and the end of the film', () => {
  const sofa = (depth: number): Piece => ({ length: 200, depth, height: 90 });
  const verdict = (depth: number) => { const { verdict, spare } = solve(twoRooms(sofa(depth), ['flat'])); return [verdict, spare]; };
  assert.deepEqual([80, 81, 82, 86, 87, 90].map(verdict), [['passes', 6], ['passes', 5], ['tight', 4], ['tight', 0], ['stuck', -1], ['stuck', -4]]);

  const passes = solve(twoRooms(sofa(80), ['flat'])), stuck = solve(twoRooms(sofa(90), ['flat']));
  assert.deepEqual([passes.narrow[0].name, passes.narrow[0].spare, passes.stuckAt], ['door', 6, undefined]);
  assert.deepEqual([stuck.narrow[0].name, stuck.stuckAt!.name, stuck.stuckAt!.spare], ['door', 'door', -4]);
  const end = stuck.route.at(-1)!;
  assert.ok(end.x + 100 <= 400.1 && end.x + 100 > 395, 'the film ends where the piece touches the wall beside the door');
  assert.deepEqual(faults(twoRooms(sofa(90), ['flat']), stuck.route, 0, false), []);
});

test('nobody tips the piece over without need', () => {
  const { poses } = solve(twoRooms({ length: 200, depth: 60, height: 85 }, ['flat', 'back', 'end']));
  assert.deepEqual(poses, ['flat']);
  // only on its back does it go through: 80 deep, 50 high, a door of 60
  assert.deepEqual(solve(twoRooms({ length: 200, depth: 80, height: 50 }, ['flat', 'back', 'end'], { door: 60 })).poses, ['back', 'flat']);
});

test('a door head that is too low for a piece on its end', () => {
  const upright = (head: number) => solve(twoRooms({ length: 200, depth: 80, height: 50 }, ['flat', 'end'], { door: 90, head }));
  const narrow = (head: number) => solve(twoRooms({ length: 200, depth: 80, height: 50 }, ['flat', 'end'], { door: 70, head }));
  assert.equal(upright(195).spare, 10);
  assert.deepEqual([narrow(200).spare, narrow(200).poses], [20, ['end', 'flat']]);     // 50 cm wide through 70
  assert.deepEqual([narrow(199).spare, narrow(199).verdict], [-10, 'stuck']);          // now only 80 cm wide
});

test('a change of the pose needs a high ceiling: here 206.2 cm', () => {
  const tipped = (ceiling: number) => solve(twoRooms({ length: 200, depth: 80, height: 50 }, ['flat', 'end'], { door: 70, ceiling }));
  assert.equal(tipped(207).verdict, 'passes');
  assert.equal(tipped(206).spare, -10);
});

test('no room to put it down again: the place is the room, not the door beside it', () => {
  const problem = twoRooms({ length: 200, depth: 160, height: 40 }, ['flat', 'back']), hall: Rect = [415, 110, 815, 210];
  problem.floor[2].rect = hall;
  problem.goal = [hall];
  const { spare, stuckAt, poses } = solve(problem);     // tipping it needs 164.9 cm, the hall is 100 wide
  assert.deepEqual([spare, stuckAt!.name, stuckAt!.spare, poses], [-65, 'right room', -65, ['back', 'flat']]);
});

test('too tall: how much height is missing, and where', () => {
  const { verdict, code, spare, narrow, route } = solve(twoRooms({ length: 100, depth: 60, height: 215 }, ['flat']));
  assert.deepEqual([verdict, code, spare, narrow[0].name, narrow[0].spare], ['stuck', 'too-tall', null, 'door', -10]);
  assert.ok(route.at(-1)!.x < 400);
});

test('a piece that does not fit where it starts', () => {
  const problem = twoRooms({ length: 200, depth: 80, height: 85 }, ['flat', 'back']);
  problem.floor.push({ rect: [100, 400, 200, 420], top: 210, name: 'front door' }, { rect: [60, 420, 240, 560], top: 250, name: 'outside' });
  problem.start = [[60, 420, 240, 560]];
  const { verdict, route, stuckAt } = solve(problem);
  assert.equal(verdict, 'stuck');
  assert.equal(stuckAt!.name, 'outside');
  assert.equal(route.length, 1);
});

test('questions without a number', () => {
  const problem = twoRooms({ length: 200, depth: 80, height: 85 }, ['flat', 'back', 'end']);
  const code = (change: object) => { const { verdict, code, spare, route } = solve({ ...problem, ...change }); assert.deepEqual([spare, route], [null, []]); return `${verdict} ${code}`; };
  const without = problem.floor.filter(part => part.name !== 'door');
  assert.equal(code({ floor: without }), 'stuck no-way');
  assert.equal(code({ floor: [...without, { rect: [400, 400, 415, 420], top: 210 }] }), 'stuck no-way', 'only corners touch');
  assert.equal(code({ start: [[-200, 0, -100, 100]] }), 'unknown no-start');
  assert.equal(code({ goal: [] }), 'unknown no-goal');
  for (const piece of [null, {}, { length: 0, depth: 80, height: 85 }, { length: -5, depth: 80, height: 85 }, { length: NaN, depth: 80, height: 85 }, { length: '200', depth: 80, height: 85 }]) {
    assert.equal(code({ piece }), 'unknown bad-input');
  }
  for (const change of [{ poses: [] }, { poses: ['back'] }, { poses: ['flat', 'upside'] }, { poses: ['flat', 'flat'] }, { floor: null }, { start: 5 }, { goal: [[0, 0, 1]] },
    { floor: [{ rect: [0, 0, 100, NaN], top: 250 }] }, { floor: [{ rect: [100, 0, 0, 100], top: 250 }] }, { floor: [null] }, { floor: [{ rect: [0, 0, 9, 9] }] }]) {
    assert.equal(code(change), 'unknown bad-input', JSON.stringify(change));
  }
  assert.equal(solve(null as unknown as Problem).code, 'bad-input');
});

test('large and hostile questions end soon, and never keep a worker busy for long', () => {
  const door = twoRooms({ length: 200, depth: 80, height: 85 }, ['flat']);
  assert.equal(solve(pillars(31)).code, 'too-large');
  assert.equal(solve({ ...door, piece: { length: 1001, depth: 80, height: 85 } }).code, 'too-large');
  assert.equal(solve({ ...door, start: [[0, 0, 1e9, 1e9]] }).code, 'too-large');

  const seconds = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1e6; };
  const begin = seconds(), run = steps(pillars(20));
  let pause = 0, last = begin;
  for (let step = run.next(); ; step = run.next()) {
    pause = Math.max(pause, seconds() - last);
    last = seconds();
    if (step.done) { assert.equal(step.value.verdict, 'passes'); break; }
  }
  assert.ok(last - begin < 20 && pause < 2, `${last - begin} s, longest pause ${pause} s`);
});

test('it tells how far it is, and can be stopped', () => {
  const problem = furnished(3), seen: number[] = [];
  solve(problem, { onProgress: done => { seen.push(done); } });
  assert.ok(seen.length > 5 && seen.every((done, i) => done >= 0 && done <= 1 && done >= (seen[i - 1] ?? 0)), 'it only grows');
  let asked = 0;
  const { verdict, code } = solve(problem, { shouldStop: () => ++asked === 5 });
  assert.deepEqual([verdict, code, asked], ['unknown', 'stopped', 5]);
  assert.equal(steps(problem).next().done, false, 'a worker can do the same work in small steps');
});

test('random homes: every route holds, and no place is said to be wider than it is', () => {
  const seen: Record<string, number> = {};
  for (let seed = 0; seed < 60; seed++) {
    const problem = seed % 3 ? furnished(seed) : randomHome(seed), { verdict, spare, route, narrow } = solve(problem);
    seen[verdict] = (seen[verdict] ?? 0) + 1;
    if (!route.length) continue;
    assert.deepEqual(faults(problem, route, Math.max(0, spare ?? 0), (spare ?? -1) >= 0), [], problem.id);
    assert.ok(narrow.length <= 3 && narrow.every((place, i) => place.spare >= (narrow[i - 1]?.spare ?? -Infinity)), 'the tightest first');
    if (spare !== null) assert.equal(narrow[0].spare, spare);
  }
  assert.ok(seen.passes > 5 && seen.tight > 1 && seen.stuck > 5 && !seen.unknown, JSON.stringify(seen));
});

test('the search alone: whenever it finds a way, this way holds in the exact check', () => {
  const finish = <T>(run: Generator<void, T>): T => { for (;;) { const step = run.next(); if (step.done) return step.value; } };
  let found = 0;
  for (let seed = 0; seed < 30; seed++) {
    const problem = furnished(seed), layers = layersOf(problem), { spare } = solve(problem);
    for (const size of spare === null ? [] : [spare, spare - 1, spare - 7]) {
      const search = new Search(layers, size);
      if (!finish(search.run())) continue;
      found++;
      assert.ok(rulesFor(layers, size).all(finish(firstRoute(search))), `${problem.id} ${size}`);
    }
  }
  assert.ok(found > 60, `${found}`);
});

test('small homes: a slow search on a grid never finds a way for a piece that is 2 cm larger', () => {
  for (let seed = 0; seed < 8; seed++) {
    const problem = randomHome(seed, 340, 4), { spare } = solve(problem, { widest: true });
    if (spare === null) continue;
    assert.equal(slowlyThere(problem, spare + 2, 2, 3), false, problem.id);
    assert.equal(slowlyThere(problem, spare - 8, 2, 3), true, problem.id);
  }
});
