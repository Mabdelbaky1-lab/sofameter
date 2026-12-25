// Questions that nobody should ask, plans that nobody should draw, and what has gone wrong once.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { manyRooms } from './check/questions.ts';
import { planOf } from './check/samples.ts';
import type { Carry } from '../../src/fit/from-plan.ts';
import { fromPlan } from '../../src/fit/from-plan.ts';
import { ideas } from '../../src/fit/ideas.ts';
import type { Plan, PlanDoor, Point, Side } from '../../src/fit/plan-grid.ts';
import type { Answer } from '../../src/fit/solve.ts';
import { LIMITS, solve } from '../../src/fit/solve.ts';
import type { Piece, Problem, Rect } from '../../src/fit/types.ts';
import { flat, twoRooms } from './homes.ts';
import { faults } from './judge.ts';
import { furnished } from './random.ts';

const sofa: Piece = { length: 200, depth: 90, height: 80 };
const holds = (problem: Problem, { route, spare }: Answer) => assert.deepEqual(faults(problem, route, Math.max(0, spare ?? 0), (spare ?? -1) >= 0), []);
function carried(plan: Plan, change: Partial<Carry> = {}): { problem: Problem; answer: Answer } {
  const made = fromPlan(plan, { frontDoor: 'front', room: 'bed1', piece: sofa, ...change });
  assert.ok('problem' in made, JSON.stringify(made));
  return { problem: made.problem, answer: solve(made.problem) };
}

const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const swing = (id: string, from: Point, to: Point, opens: Side, hinge: 'from' | 'to' = 'from'): PlanDoor => ({ id, kind: 'swing', from, to, height: 210, hinge, opens });
test('pieces that are longer than any room', () => {
  const { problem, answer } = carried(flat(), { piece: { length: 900, depth: 60, height: 60 } });
  assert.deepEqual([answer.verdict, answer.code, answer.spare, answer.stuckAt!.name], ['stuck', 'too-long', null, 'room:hall']);
  holds(problem, answer);
  assert.equal(carried(flat(), { piece: { length: 1000, depth: 1000, height: 1000 } }).answer.verdict, 'stuck');
  // straight on it is no problem: through three doors in a row into a hall
  const row: Problem = {
    id: 'row', piece: { length: 900, depth: 60, height: 60 }, poses: ['flat', 'back', 'end'],
    floor: [0, 1, 2, 3].flatMap(i => [{ rect: [410 * i, 0, 410 * i + 400, 300] as Rect, top: 250 }, { rect: [410 * i + 400, 100, 410 * i + 410, 180] as Rect, top: 205 }]),
    start: [[0, 0, 400, 300], [400, 100, 410, 180], [410, 0, 810, 300], [810, 100, 820, 180], [820, 0, 1220, 300]], goal: [[0, 0, 1640, 300]],
  };
  assert.equal(solve(row).spare, 20);
});

test('sizes that cannot be right, by way of a plan', () => {
  for (const length of [0, -5, NaN, Infinity]) assert.equal(carried(flat(), { piece: { ...sofa, length } }).answer.code, 'bad-input', String(length));
  assert.equal(carried(flat(), { piece: { ...sofa, length: 1e9 } }).answer.code, 'too-large');
});

test('an empty or senseless field counts as not measured', () => {
  const usual = JSON.stringify(fromPlan(flat(), { frontDoor: 'front', room: 'bed1', piece: sofa }));
  for (const value of [0, -5, NaN, undefined]) {
    const changes: Partial<Carry>[] = [{ doors: { front: { clearWidth: value } } }, { outside: { width: value, depth: value } }, { heightWithoutLegs: value }];
    for (const change of changes) assert.equal(JSON.stringify(fromPlan(flat(), { frontDoor: 'front', room: 'bed1', piece: sofa, ...change })), usual, `${value}`);
  }
});

test('floors that touch, almost touch, or overlap; walls of one centimetre', () => {
  const door = (x0: number, x1: number, wall = 15) => {
    const problem = twoRooms({ length: 200, depth: 80, height: 85 }, ['flat']);
    problem.floor[1].rect = [x0, 120, x1, 206];
    problem.floor[2].rect = [400 + wall, 0, 815, 400];
    problem.goal = [[400 + wall, 0, 815, 400]];
    const answer = solve(problem);
    if (answer.route.length) holds(problem, answer);
    return answer.code ?? answer.spare;
  };
  assert.equal(door(400, 415), 6);
  assert.equal(door(300, 500), 6);
  assert.equal(door(400.001, 415), 'no-way');
  assert.equal(door(400, 401, 1), 6);
});

test('a plan with sixty rooms', () => {
  const plan = manyRooms(10, 6), begin = process.cpuUsage();
  const { problem, answer } = carried(plan, { room: '9-5', piece: { length: 200, depth: 60, height: 220 } });
  assert.deepEqual([answer.verdict, answer.spare], ['passes', 18]);
  holds(problem, answer);
  assert.equal(carried(plan, { room: '9-5', piece: { length: 240, depth: 110, height: 95 } }).answer.verdict, 'stuck');
  const { user, system } = process.cpuUsage(begin);
  assert.ok(user + system < 10e6, `${(user + system) / 1e6} s`);
});

test('forty fixtures in one room do not cut the floor into thousands of strips', () => {
  const plan = flat();
  for (let i = 0; i < 40; i++) plan.fixtures.push({ corner: [30 + (i * 61) % 340, 30 + (i * 97) % 330], size: [9, 9] });
  const { problem, answer } = carried(plan, { room: 'bed2' });
  assert.ok(problem.floor.length < 250, `${problem.floor.length} parts`);
  assert.notEqual(answer.code, 'too-large');
  assert.ok(carried(plan).problem.floor.length < 250);
});

test('the open door stands exactly in the way', () => {
  // The hall is 100 wide. The bedroom door is hinged at its near end and opens into the hall: its leaf stands across.
  const plan = (leaf: number): Plan => ({
    ceiling: 270, walls: { outer: 20 }, windows: [], fixtures: [], rooms: [{ id: 'hall', use: 'hall', corners: box(0, 0, 100, 600) }, { id: 'bed1', use: 'bedroom', corners: box(110, 200, 510, 600) }],
    doors: [swing('front', [5, 600], [95, 600], 'north'), swing('bed1-door', [105, 320 - leaf], [105, 320], 'west', 'to')],
  });
  const piece: Piece = { length: 120, depth: 60, height: 70 }, { problem, answer } = carried(plan(90), { piece });
  assert.deepEqual([answer.verdict, answer.spare, answer.stuckAt!.name], ['stuck', -50, 'room:hall']);
  holds(problem, answer);
  assert.equal(carried(plan(100), { piece }).answer.code, 'no-way', 'as long as the hall is wide: it closes the hall');
  for (const leaf of [90, 100]) {
    const question = { frontDoor: 'front', room: 'bed1', piece }, stuck = carried(plan(leaf), question).answer, [idea, ...more] = ideas(plan(leaf), question, stuck);
    assert.deepEqual([idea.leafOff, idea.lower, more], [['bed1-door'], 0, []]);
    assert.ok(carried(plan(leaf), idea.carry).answer.spare! >= 0);
  }
});

test('it is there already, and a room that is smaller than the piece', () => {
  const problem = twoRooms(sofa, ['flat']);
  const there = solve({ ...problem, goal: problem.start });
  assert.deepEqual([there.verdict, there.route.length], ['passes', 1]);
  const small = solve({ ...problem, piece: { ...sofa, depth: 80 }, goal: [[415, 0, 600, 70]] });     // 200 and 80, and there is 185 and 70
  assert.deepEqual([small.verdict, small.spare, small.stuckAt!.name], ['stuck', -15, 'right room']);
});

test('from its back onto its end the side "height" stays where it is', () => {
  // A cupboard 120 x 50 x 180. The first hall is so low that it only gets through on its back, 120 across and 180 along the
  // hall. In the second one it is tipped up: that takes 130 across (120 and 50 together) of the 140. Now it stands with its
  // 180 still along the hall and goes straight through a door of 58. If it had turned by 90 degrees, the 180 would lie across.
  const problem: Problem = {
    id: 'tip up', piece: { length: 120, depth: 50, height: 180 }, poses: ['flat', 'back', 'end'],
    floor: [{ rect: [0, 0, 300, 140], top: 60, name: 'low hall' }, { rect: [300, 0, 600, 140], top: 150, name: 'hall' }, { rect: [600, 40, 615, 98], top: 130, name: 'door' }, { rect: [615, -200, 1200, 400], top: 300, name: 'room' }],
    start: [[0, 0, 300, 140]], goal: [[615, -200, 1200, 400]],
  };
  const answer = solve(problem), { spare, poses, route } = answer;
  assert.deepEqual([spare, poses], [8, ['back', 'end', 'flat']]);
  const up = route.findIndex(at => at.pose === 'end');
  assert.deepEqual([route[up - 1].pose, Math.abs(route[up].angle - route[up - 1].angle)], ['back', 90]);
  holds(problem, answer);
});

test('comfortable as it stands: then nobody tips it over for a few centimetres more', () => {
  const problem = twoRooms({ length: 200, depth: 80, height: 50 }, ['flat', 'back', 'end']);
  const easy = solve(problem), widest = solve(problem, { widest: true });
  assert.deepEqual([easy.spare, easy.poses], [6, ['flat']]);
  assert.equal(widest.spare, 36);
  assert.ok(widest.poses.length > 1);
});

test('the smaller trouble is told: 10 cm of height, not the width that is missing on its back', () => {
  const problem = twoRooms({ length: 100, depth: 60, height: 215 }, ['flat', 'back']);
  assert.deepEqual([solve(problem, { widest: true }).code, solve(problem, { widest: true }).spare], [undefined, -14]);
  const { code, narrow } = solve(problem);
  assert.deepEqual([code, narrow[0].spare, narrow[0].low], ['too-tall', -10, true]);
});

test('a piece that gets stuck goes as far as it can', () => {
  const plan = planOf('studio'), { problem, answer } = carried(plan, { room: 'bath', piece: { length: 75, depth: 75, height: 185 } });
  assert.deepEqual([answer.verdict, answer.spare, answer.stuckAt!.name], ['stuck', -7, 'door:bath-door']);
  holds(problem, answer);
});

test('when a number may be too careful it says so', () => {
  const { tiles, tilesToDecide, tilesToBeSure } = LIMITS;
  Object.assign(LIMITS, { tiles: 700, tilesToDecide: 700, tilesToBeSure: 0 });
  const answers = Array.from({ length: 25 }, (_, seed) => { const problem = furnished(seed), answer = solve(problem); if (answer.route.length) holds(problem, answer); return answer; });
  Object.assign(LIMITS, { tiles, tilesToDecide, tilesToBeSure });
  const codes = new Set(answers.map(answer => answer.code));
  assert.ok(codes.has('at-most') && codes.has('too-complex'), Array.from(codes).join());
  assert.ok(answers.every(({ code, spare }) => code !== 'at-most' || spare! < 0), 'only for what gets stuck');
});

test('a narrow place always has a name, also for a piece that is far too big', () => {
  const plan = planOf('family'), bed: Piece = { length: 200, depth: 180, height: 40 };
  for (const { id: room } of plan.rooms) {
    const { answer: { narrow, stuckAt } } = carried(plan, { room, piece: bed });
    for (const place of [...narrow, ...(stuckAt ? [stuckAt] : [])]) assert.match(String(place.name), /^(door|room):|^outside$/, `${room}: ${JSON.stringify(place)}`);
  }
  // it was "a room" once: the bed does not get round the corner into the corridor
  const { answer } = carried(plan, { room: 'corridor', piece: bed });
  assert.deepEqual([answer.verdict, answer.stuckAt!.name], ['stuck', 'room:corridor']);
});

test('one centimetre between "tight" and "passes": this question gets more time', () => {
  const cases: { problem: Problem }[] = JSON.parse(readFileSync(new URL('./check/flats.json', import.meta.url), 'utf8'));
  const { problem } = cases.find(({ problem: { id } }) => id === 'f086')!, { verdict, spare } = solve(problem);
  assert.deepEqual([verdict, spare], ['passes', 5]); // the slow checker: 5.07 to 5.20. With less work it was 4, and "tight"
});

test('the same home seen from another side: the same number', () => {
  const cases: { problem: Problem }[] = JSON.parse(readFileSync(new URL('./check/flats.json', import.meta.url), 'utf8'));
  const { problem } = cases.find(({ problem: { id } }) => id === 'f137')!, turn = ([a, b, c, d]: Rect): Rect => [b, a, d, c];
  const turned: Problem = { ...problem, floor: problem.floor.map(part => ({ ...part, rect: turn(part.rect) })), start: problem.start.map(turn), goal: problem.goal.map(turn) };
  // the slow checker: 6.61 to 6.68. Turned by a quarter it was 3, because one size took too much work and was never asked again
  assert.deepEqual([problem, turned].map(seen => solve(seen, { widest: true }).spare), [6, 6]);
});

test('a door beside the wall of a wide landing: the door is narrow, not the landing', () => {
  // the landing ends 2 cm before the door does, so 73 cm of the 75 are left
  const problem = (depth: number): Problem => ({
    id: 'beside', piece: { length: 92, depth, height: 170 }, poses: ['flat'], start: [[0, 0, 270, 270]], goal: [[271, 0, 650, 300]],
    floor: [
      { rect: [0, 0, 270, 270], top: 260, name: 'landing' }, { rect: [270, 197, 271, 272], top: 203, name: 'door' }, { rect: [271, 0, 650, 300], top: 260, name: 'room' },
    ],
  });
  const tight = solve(problem(72)), stuck = solve(problem(74));
  assert.deepEqual([tight.verdict, tight.spare, tight.narrow[0].name], ['tight', 1, 'door']);
  assert.deepEqual([stuck.verdict, stuck.spare, stuck.stuckAt!.name], ['stuck', -1, 'door']);
  // it begins where there is room, and gets as far as the door
  assert.equal(stuck.route.length, 2);
  for (const answer of [tight, stuck]) assert.ok(270 - answer.route[0].y - 37 > 10, `begins ${270 - answer.route[0].y - 37} cm from the wall`);
  holds(problem(72), tight);
  holds(problem(74), stuck);
});
