import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Assumption, Carry } from '../../src/fit/from-plan.ts';
import { fromPlan } from '../../src/fit/from-plan.ts';
import type { Plan } from '../../src/fit/plan-grid.ts';
import { solve } from '../../src/fit/solve.ts';
import type { Problem, Rect } from '../../src/fit/types.ts';
import { usualClear } from '../../src/plan/typed.ts';
import { flat } from './homes.ts';
import { faults } from './judge.ts';

const sofa = { length: 200, depth: 90, height: 80 };
function made(change: Partial<Carry> = {}, plan: Plan = flat()): { problem: Problem; assumptions: Assumption[] } {
  const result = fromPlan(plan, { frontDoor: 'front', room: 'bed1', piece: sofa, ...change });
  assert.ok('problem' in result, JSON.stringify(result));
  return result;
}
const rects = ({ floor }: Problem, name: string): Rect[] => floor.filter(part => part.name === name).map(part => part.rect);
const onFloor = ({ floor }: Problem, x: number, y: number) => floor.some(({ rect: r }) => r[0] <= x && x <= r[2] && r[1] <= y && y <= r[3]);
const find = <C extends Assumption['code']>(list: Assumption[], code: C, door?: string) => list.find(a => a.code === code && (!door || ('door' in a && a.door === door)));

test('a door that nobody measured: less 8 cm for the frame and 4 cm for the open leaf, on the side of the hinges', () => {
  const { problem, assumptions } = made();
  assert.deepEqual(rects(problem, 'door:front'), [[518, 1180, 606, 1200]]);          // the opening is 510 to 610
  assert.deepEqual(find(assumptions, 'clear-way', 'front'), { code: 'clear-way', door: 'front', width: 88, height: 206 });
  assert.equal(problem.floor.find(part => part.name === 'door:front')!.top, 206);    // the frame takes 4 cm of the 210
  assert.equal(onFloor(problem, 516, 1100), false, 'here stands the leaf, 100 cm into the hall');
  assert.ok(onFloor(problem, 516, 1079) && onFloor(problem, 513, 1100) && onFloor(problem, 519, 1100));
});

test('what was measured counts, and a leaf that is taken off is gone', () => {
  const measured = made({ doors: { front: { clearWidth: 91.5 } } });
  assert.deepEqual(rects(measured.problem, 'door:front'), [[514.5, 1180, 606, 1200]]);   // 4 cm of frame, the rest on the side of the hinges
  assert.deepEqual(find(measured.assumptions, 'clear-way', 'front'), { code: 'clear-way', door: 'front', width: undefined, height: 206 });

  const off = made({ doors: { front: { leafOff: true } } });
  assert.deepEqual(rects(off.problem, 'door:front'), [[514, 1180, 606, 1200]]);
  assert.ok(onFloor(off.problem, 516, 1100) && find(off.assumptions, 'leaf-off', 'front'));

  const wide = made({ doors: { front: { clearWidth: 120 } } });
  assert.deepEqual(rects(wide.problem, 'door:front'), [[510, 1180, 610, 1200]]);
  assert.deepEqual(find(wide.assumptions, 'narrower-than-measured'), { code: 'narrower-than-measured', door: 'front', width: 100 });
});

test('the other end, the other side: hinges and opening direction', () => {
  const plan = flat(), study = plan.doors.find(door => door.id === 'study-door')!;   // opening 1080 to 1170, hinges in the east
  assert.deepEqual(rects(made({ room: 'study' }).problem, 'door:study-door'), [[1084, 390, 1162, 400]]);
  assert.equal(onFloor(made({ room: 'study' }).problem, 1164, 350), false);
  study.opens = 'south';
  const { problem } = made({ room: 'study' }, plan);
  assert.ok(onFloor(problem, 1164, 350));
  assert.equal(onFloor(problem, 1164, 440), false, 'now it stands in the hall');
  study.from = [1170, 390]; study.to = [1080, 390];
  assert.deepEqual(rects(made({ room: 'study' }, plan).problem, 'door:study-door'), [[1088, 390, 1166, 400]]);
});

test('two leaves, a sliding door, a passage without a door', () => {
  const plan = flat();
  Object.assign(plan.doors[0], { from: [500, 1200], to: [630, 1200] });
  const wide = made({}, plan);
  assert.deepEqual(rects(wide.problem, 'door:front'), [[508, 1180, 622, 1200]]);
  assert.ok(find(wide.assumptions, 'both-leaves', 'front'));
  assert.ok(!onFloor(wide.problem, 506, 1150) && !onFloor(wide.problem, 624, 1150) && onFloor(wide.problem, 506, 1100), 'both leaves are 65 cm long');

  const { problem, assumptions } = made({ room: 'balcony' });
  assert.deepEqual(rects(problem, 'door:balcony-door'), [[0, 1016, 20, 1096]]);      // half of 200, less 20
  assert.deepEqual(find(assumptions, 'half-open'), { code: 'half-open', door: 'balcony-door', width: 80, height: 216 });
  assert.deepEqual(rects(problem, 'door:passage'), [[150, 800, 350, 810]]);
  assert.equal(problem.floor.find(part => part.name === 'door:passage')!.top, 230);
});

test('a narrow sliding door has one panel, which goes aside as a whole, and counts as much as the page says', () => {
  const plan = flat();
  Object.assign(plan.doors[0], { kind: 'slide', to: [plan.doors[0].from[0] + 90, 1200] });
  const { problem, assumptions } = made({}, plan), [[x0, , x1]] = rects(problem, 'door:front');
  assert.equal(x1 - x0, usualClear('slide', 90));
  assert.deepEqual(find(assumptions, 'clear-way', 'front'), { code: 'clear-way', door: 'front', width: 70, height: 206 });
  assert.equal(find(assumptions, 'half-open', 'front'), undefined);
});

test('fixtures stand in the way, ceilings differ, a balcony has the sky', () => {
  const { problem } = made({ room: 'bath' });
  assert.ok(!onFloor(problem, 1100, 660) && !onFloor(problem, 840, 670) && onFloor(problem, 1100, 600));
  const top = (name: string, from = problem) => new Set(from.floor.filter(part => part.name === name).map(part => part.top));
  assert.deepEqual([top('room:bath'), top('room:hall'), top('outside')], [new Set([240]), new Set([280]), new Set([280])]);
  assert.deepEqual(top('room:balcony', made({ room: 'balcony' }).problem), new Set([1000]));
});

test('doors beside the way stand open, unless their leaf would stand in the way', () => {
  const { problem, assumptions } = made();
  assert.deepEqual(find(assumptions, 'side-doors-shut'), { code: 'side-doors-shut', doors: ['store-door'] });
  assert.deepEqual(find(assumptions, 'side-doors-open'), { code: 'side-doors-open', doors: ['living-door', 'kitchen-door', 'bath-door', 'bed2-door', 'study-door'] });
  assert.ok(rects(problem, 'room:store').length === 0 && rects(problem, 'room:dining').length > 0);
  assert.equal(find(made({ room: 'store' }).assumptions, 'side-doors-shut'), undefined, 'on the way to the store it has to be open');

  // a second way to the living room makes both of its doors part of the way
  const plan = flat();
  plan.doors.push({ id: 'dining-door', kind: 'swing', from: [100, 520], to: [190, 520], height: 210, hinge: 'from', opens: 'north' });
  const twice = made({ room: 'living' }, plan);
  assert.ok(find(twice.assumptions, 'clear-way', 'dining-door') && find(twice.assumptions, 'clear-way', 'living-door'));
  assert.deepEqual(find(made({}, plan).assumptions, 'side-doors-shut'), { code: 'side-doors-shut', doors: ['store-door', 'dining-door'] });
});

test('in front of the front door: free space that is reported, never through the house or over a balcony', () => {
  const guessed = made();
  assert.deepEqual(guessed.problem.start, [[425, 1200, 695, 1470]]);                 // the diagonal of the sofa and 50 cm
  assert.deepEqual(find(guessed.assumptions, 'space-outside'), { code: 'space-outside', width: 270, depth: 270 });
  const typed = made({ outside: { width: 180, depth: 140 } });
  assert.deepEqual(typed.problem.start, [[470, 1200, 650, 1340]]);
  assert.equal(find(typed.assumptions, 'space-outside'), undefined);

  const plan = flat();
  plan.rooms.push({ id: 'terrace', use: 'terrace', corners: [[200, 1200], [480, 1200], [480, 1500], [200, 1500]] });
  assert.ok(made({}, plan).problem.start.every(r => r[0] >= 490), '10 cm for the railing');
  // when the front door leads to the terrace itself, this is where the piece starts
  plan.rooms.at(-1)!.corners = [[400, 1200], [800, 1200], [800, 1500], [400, 1500]];
  assert.deepEqual(made({}, structuredClone(plan)).problem.start, [[425, 1200, 695, 1470]]);
});

test('without its legs a piece is lower', () => {
  const { problem, assumptions } = made({ heightWithoutLegs: 68 });
  assert.equal(problem.piece.height, 68);
  assert.deepEqual(find(assumptions, 'legs-off'), { code: 'legs-off', height: 68 });
  assert.equal(made({ heightWithoutLegs: 95 }).problem.piece.height, 80);
});

test('questions that the plan cannot answer', () => {
  const fault = (change: Partial<Carry>, plan = flat()) => { const result = fromPlan(plan, { frontDoor: 'front', room: 'bed1', piece: sofa, ...change }); return 'fault' in result && result.fault; };
  assert.equal(fault({ frontDoor: 'nowhere' }), 'unknown-door');
  assert.equal(fault({ room: 'nowhere' }), 'unknown-room');
  assert.equal(fault({ frontDoor: 'bed1-door' }), 'door-inside');
  const plan = flat();
  Object.assign(plan.doors[0], { from: [510, 1300], to: [610, 1300] });
  assert.equal(fault({}, plan), 'door-off-wall');
  const { doors } = plan;
  doors[0] = flat().doors[0];
  plan.doors = doors.filter(door => door.id !== 'bed1-door');
  assert.equal(solve(made({}, plan).problem).code, 'no-way');
});

test('whole plans: the bed goes in standing on its end, the wardrobe as it stands, the sofa gets stuck at the bedroom door', () => {
  const answer = (change: Partial<Carry>) => {
    const { problem } = made(change), result = solve(problem);
    assert.deepEqual(faults(problem, result.route, Math.max(0, result.spare!), result.spare! >= 0), []);
    return result;
  };
  const bed = answer({ room: 'study', piece: { length: 200, depth: 160, height: 35 } });
  assert.deepEqual([bed.verdict, bed.spare, bed.poses, bed.narrow[0].name], ['passes', 15, ['end', 'flat'], 'door:study-door']);
  const wardrobe = answer({ room: 'bed2', piece: { length: 150, depth: 60, height: 200 } });
  assert.deepEqual([wardrobe.verdict, wardrobe.poses], ['passes', ['flat']]);
  const large = answer({ piece: { length: 220, depth: 95, height: 85 } });
  assert.deepEqual([large.verdict, large.narrow[0].name, large.stuckAt!.name], ['stuck', 'door:bed1-door', 'door:bed1-door']);
  assert.deepEqual(large.poses[0], 'back', 'as it stands the front door is too narrow');
});

test('12 x 12 m, ten rooms, three poses: less than a second of work', () => {
  const pieces = [sofa, { length: 200, depth: 160, height: 35 }, { length: 150, depth: 60, height: 200 }];
  const times = flat().rooms.filter(room => room.id !== 'hall').flatMap(room => pieces.map(piece => {
    const { problem } = made({ room: room.id, piece }), before = process.cpuUsage();
    solve(problem);
    const { user, system } = process.cpuUsage(before);
    return (user + system) / 1000;
  })).sort((a, b) => a - b);
  console.log(`27 questions: half of them within ${times[13].toFixed(0)} ms, the slowest ${times[26].toFixed(0)} ms`);
  assert.ok(times[13] < 1000);
});
