import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readHome } from '../design/file.ts';
import { fromPlan } from '../fit/from-plan.ts';
import { solve, type Answer } from '../fit/solve.ts';
import type { FloorPart, Piece, Problem } from '../fit/types.ts';
import { explain } from '../fit/words.ts';
import { checkPlan } from '../plan/check.ts';
import { homeOf } from '../plan/derive.ts';
import { setHome, setRoom } from '../plan/edit.ts';
import { entryDoors } from '../plan/entry.ts';
import { box, door, plan, room } from '../plan/testing.ts';
import type { Plan } from '../plan/types.ts';
import { roomName } from '../plan/words.ts';
import { openSample, SAMPLES } from '../samples/index.ts';
import visitorsHome from '../../tests/homes/my-new-home.home.json' with { type: 'json' };
import {
  carryOf, ceilingThatCounts, doorsOnTheWay, doorThatMatters, guessedOnTheWay, isComplete, landingAt, lowDoors, lowestCeiling, namesOf, search, uprightAtFirst,
  type Choice, type Told,
} from './question.ts';
import { heldOf, signFor, signsOf, thenOf } from './signs.ts';
import { bend } from './testing.ts';
import type { GetInQuestion } from './types.ts';

const visitor = readHome(JSON.stringify(visitorsHome)).file!.plan;
const question = (width: number, depth: number, height: number, room = 'living'): GetInQuestion => ({ item: null, name: null, size: { width, depth, height }, room });
const choice = (door: string, more: Partial<Choice> = {}): Choice => ({ door, upright: false, outside: {}, leafOff: [], ...more });
const asked = (home: Plan, about: GetInQuestion, chosen: Choice) => {
  const carry = carryOf(home, about, chosen), made = fromPlan(home, carry);
  assert.ok('problem' in made, JSON.stringify(made));
  return { ...made, carry, answer: solve(made.problem) };
};
const allTold = (home: Plan, about: GetInQuestion, chosen: Choice, others: Choice[] = []): Told[] =>
  [...search({ plan: home, carry: carryOf(home, about, chosen), others: others.map(other => carryOf(home, about, other)) })].filter(told => !('part' in told));

test('the longer one of width and depth is the length, however the piece stands', () => {
  const lying = { length: 228, depth: 95, height: 83 };
  assert.deepEqual(carryOf(visitor, question(228, 95, 83), choice('d5')).piece, lying);
  assert.deepEqual(carryOf(visitor, question(95, 228, 83), choice('d5')).piece, lying);
  assert.deepEqual(carryOf(visitor, question(60, 60, 185), choice('d5')).piece, { length: 60, depth: 60, height: 185 });
});

test('nothing is asked before all three sizes are typed', () => {
  const complete = [[0, 0, 0], [228, 95, 0], [228, 0, 83], [0, 95, 83], [228, 95, 83]].map(([width, depth, height]) => isComplete({ width, depth, height }));
  assert.deepEqual(complete, [false, false, false, false, true]);
});

test('the clear widths come from the plan, everything else from the choice', () => {
  const carry = carryOf(visitor, question(280, 100, 80, 'bed'), choice('d5', { upright: true, legs: 68, leafOff: ['d3'], outside: { width: 150 } }));
  assert.deepEqual(carry, {
    frontDoor: 'd5', room: 'bed', piece: { length: 280, depth: 100, height: 80 }, poses: ['flat'],
    doors: { d5: { clearWidth: 91 }, d3: { leafOff: true } }, outside: { width: 150 }, heightWithoutLegs: 68,
  });
  // a door that was measured and has lost its leaf keeps the width that was measured
  assert.deepEqual(carryOf(visitor, question(280, 100, 80), choice('d5', { leafOff: ['d5'] })).doors, { d5: { clearWidth: 91, leafOff: true } });
  // a piece cannot get higher when its legs come off
  assert.equal(carryOf(visitor, question(280, 100, 60), choice('d5', { legs: 68 })).heightWithoutLegs, undefined);
});

test('a fridge, a cooker and a washing machine may not be tipped over, unless somebody says so', () => {
  assert.deepEqual(['fridge', 'cooker', 'washing-machine', 'sofa-3', 'wardrobe-3', 'nobody', null].map(uprightAtFirst), [true, true, true, false, false, false, false]);
});

test('every room and every door that an answer can speak of has the name that the page gives it', () => {
  let count = 0;
  for (const home of [visitor, ...SAMPLES.map(s => openSample(s.id).plan)]) for (const lang of ['en', 'ar'] as const) {
    const derived = homeOf(home), names = namesOf(home, derived, lang);
    for (const { id } of home.rooms) assert.equal(names[`room:${id}`], roomName(home, id, lang));
    const doors = home.doors.map(({ id }) => ({ name: derived.doorsById.get(id)!.names[lang], shown: names[`door:${id}`] }));
    for (const { name, shown } of doors) assert.ok(doors.filter(other => other.name === name).length > 1 ? shown.startsWith(name) : shown === name, shown);
    // nobody could know which of two doors to measure if both had the same name
    assert.equal(new Set(doors.map(({ shown }) => shown)).size, doors.length, doors.map(({ shown }) => shown).join(', '));
    for (const { id } of entryDoors(home)) for (const goal of home.rooms) {
      const made = fromPlan(home, carryOf(home, question(200, 90, 80, goal.id), choice(id)));
      if (!('problem' in made)) continue;
      for (const { name } of made.problem.floor) if (name !== 'outside') { assert.ok(names[name!], `${name} has no name`); count++; }
    }
  }
  assert.ok(count > 1000, `${count} parts of a floor`);
});

test('two doors with the same name also say where they lead', () => {
  const between = plan({
    walls: { outer: 15, inner: 15 },
    rooms: [room('hall', box(0, 0, 200, 300), { use: 'hall' }), room('kitchen', box(215, 0, 515, 300), { use: 'kitchen' }), room('own', box(530, 0, 930, 300), { use: 'living', name: 'Salon' })],
    doors: [door('front', [50, 300], [140, 300]), door('one', [200, 100], [200, 190], { opens: 'east' }), door('two', [515, 100], [515, 190], { opens: 'east' })],
  });
  const names = (home: Plan, lang: 'en' | 'ar') => ['one', 'two'].map(id => namesOf(home, homeOf(home), lang)[`door:${id}`]);
  assert.deepEqual(names(between, 'en'), [`Kitchen door (${roomName(between, 'hall', 'en')})`, 'Kitchen door (Salon)']);
  assert.deepEqual(names(between, 'ar'), [`باب المطبخ (${roomName(between, 'hall', 'ar')})`, 'باب المطبخ (Salon)']);
  const alone = { ...between, doors: between.doors.filter(({ id }) => id !== 'two') };
  assert.equal(names(alone, 'en')[0], 'Kitchen door');
});

test('the free space in front of the door is asked for where it can change the answer', () => {
  const about = question(228, 95, 83), blocked = { ...visitor, doors: visitor.doors.filter(({ id }) => id === 'd5') };
  const at = (plan: Plan, size: ReturnType<typeof question>, outside: Choice['outside']) => landingAt(asked(plan, size, choice('d5', { outside })).answer, !!outside.width && !!outside.depth);
  assert.equal(landingAt(null, false), 'answer');
  assert.equal(at(visitor, about, {}), 'answer', 'a yes counts on it');
  assert.equal(at(visitor, question(280, 100, 80), {}), 'help', 'a no does not');
  assert.equal(at(visitor, about, { width: 300, depth: 300 }), 'fold', 'nobody types it twice');
  assert.equal(at(visitor, about, { width: 150, depth: 150 }), 'help', 'but this is where it gets stuck');
  assert.equal(at(blocked, about, {}), 'fold', 'without a way the space in front of the door changes nothing');
});

test('a piece may come through a gate or a back door, so no sentence calls that door the front door', () => {
  const { plan: yard } = openSample('courtyard'), sofa = question(228, 95, 83), gate = choice('d-gate');
  const cases = [asked(yard, sofa, gate), asked(yard, sofa, { ...gate, outside: { width: 120, depth: 120 } }), asked({ ...yard, doors: yard.doors.filter(({ id }) => id === 'd-gate') }, sofa, gate)];
  assert.deepEqual(cases.map(({ answer }) => answer.stuckAt?.name ?? answer.code ?? answer.verdict), ['passes', 'outside', 'no-way']);
  for (const { answer, problem, assumptions } of cases) for (const lang of ['en', 'ar'] as const) {
    const { places, notes, counted } = explain(answer, problem.piece, lang, { 'door:d-gate': 'Gate' }, assumptions);
    for (const text of [...places, ...notes, ...counted]) assert.doesNotMatch(text, /front door|باب البيت/i);
  }
});

test('the ceiling counts when the piece stands on its end on the way, and the one that comes closest to it is named', () => {
  const sofa = question(228, 95, 83), passes = asked(bend({ ceiling: 250 }), sofa, choice('front'));
  assert.deepEqual([passes.answer.verdict, passes.answer.spare], ['passes', 7]);
  assert.deepEqual(ceilingThatCounts(passes.problem, passes.answer), { room: 'hall', cm: 250, stands: true });
  // ten centimetres lower the piece cannot stand up any more: there is another way, and it says nothing about the ceiling
  const stuck = asked(bend({ ceiling: 240 }), sofa, choice('front'));
  assert.deepEqual([stuck.answer.verdict, stuck.answer.spare, ceilingThatCounts(stuck.problem, stuck.answer)], ['stuck', -19, null]);
});

test('a wardrobe never stands on its end, but to be tipped over it needs more height than any door has', () => {
  const shelf = question(80, 40, 250), { problem, answer } = asked(visitor, shelf, choice('d5'));
  assert.deepEqual([answer.verdict, answer.spare], ['passes', 38]);
  assert.deepEqual(ceilingThatCounts(problem, answer), { room: 'living', cm: 300, stands: false });
  // under a ceiling of 250 it cannot be set up again: now this is what stops it, so the ceiling still has its field
  const low = asked({ ...visitor, ceiling: 250 }, shelf, choice('d5'));
  assert.deepEqual([low.answer.code, low.answer.stuckAt?.name, ceilingThatCounts(low.problem, low.answer)], ['too-tall', 'room:living', { room: 'living', cm: 250, stands: false }]);
});

test('no yes keeps quiet about a height on which it hangs: with the lowest ceiling, or with lower doors, it is only worse where the card has said so', () => {
  const rank = ({ verdict, spare }: Answer): number => (verdict === 'stuck' ? -1 : spare!), told = { ceiling: 0, doors: 0 };
  const lowRooms = { ...visitor, ceiling: lowestCeiling(visitor, homeOf(visitor)) }, lowerDoors = { ...visitor, doors: visitor.doors.map(one => ({ ...one, height: one.height - 4 })) };
  for (const [width, depth, height, upright] of [[80, 40, 250], [60, 60, 230], [150, 60, 220], [120, 60, 211, true], [100, 45, 208], [62, 66, 186, true], [228, 95, 83]] as const) {
    const at = (home: Plan) => asked(home, question(width, depth, height), choice('d5', { upright })), { problem, answer, assumptions } = at(visitor), what = `${width} x ${depth} x ${height}`;
    assert.notEqual(answer.verdict, 'stuck', what);
    if (rank(at(lowRooms).answer) < rank(answer)) { assert.ok(ceilingThatCounts(problem, answer), `${what}: the ceiling`); told.ceiling++; }
    if (rank(at(lowerDoors).answer) < rank(answer)) { assert.ok(lowDoors(problem, answer, assumptions).length, `${what}: the doors`); told.doors++; }
  }
  assert.ok(told.ceiling > 1 && told.doors > 0, JSON.stringify(told));
});

test('a door that is hardly higher than the piece: how much height it needs there, and how much we count on', () => {
  const under = (height: number) => { const { problem, answer, assumptions } = asked(visitor, question(120, 60, height), choice('d5')); return lowDoors(problem, answer, assumptions); };
  assert.deepEqual([206, 207, 211].map(under), [[], [{ door: 'd5', needs: 207, height: 211 }], [{ door: 'd5', needs: 211, height: 211 }]]);
  // higher than that it has to be carried on its side, and there it is only as high as it was wide
  assert.deepEqual(under(230), []);
  // two doors: the one that leaves less comes first
  const doors = visitor.doors.map(one => (one.id === 'd1' ? { ...one, height: 209 } : one));
  const { problem, answer, assumptions } = asked({ ...visitor, doors }, question(70, 60, 208, 'kitchen'), choice('d5', { upright: true }));
  assert.deepEqual(lowDoors(problem, answer, assumptions), [{ door: 'd1', needs: 208, height: 209 }, { door: 'd5', needs: 208, height: 211 }]);
});

test('a door that is a little too low for the piece: the no hangs on a height that nobody measured, too', () => {
  const upright = (width: number, depth: number, height: number, room: string, plan = visitor) => {
    const { problem, answer, assumptions } = asked(plan, question(width, depth, height, room), choice(entryDoors(plan)[0].id, { upright: true }));
    return { low: lowDoors(problem, answer, assumptions), missing: answer.code === 'too-tall' ? -answer.narrow[0].spare : 0 };
  };
  assert.deepEqual(upright(70, 75, 212, 'kitchen'), { low: [{ door: 'd5', needs: 212, height: 211 }], missing: 1 });
  assert.deepEqual(upright(70, 75, 215, 'kitchen'), { low: [{ door: 'd5', needs: 215, height: 211 }], missing: 4 });
  // no tape finds so much more
  assert.deepEqual(upright(70, 75, 216, 'kitchen'), { low: [], missing: 5 });
  // the front door lets it pass with 2 cm, the next one is too low: both have to be as high as the piece
  assert.deepEqual(upright(70, 60, 209, 'bed'), { low: [{ door: 'd5', needs: 209, height: 211 }, { door: 'd3', needs: 209, height: 206 }], missing: 3 });
  // the way ends at the first door that is too low. The next one is just as low: somebody who measures only the first one buys a piece that gets stuck
  assert.deepEqual(upright(70, 60, 208, 'living', bend()), { low: ['front', 'in'].map(door => ({ door, needs: 208, height: 206 })), missing: 2 });
  // both are too low, the second one more than the first
  assert.deepEqual(upright(70, 60, 212, 'bed', { ...visitor, doors: visitor.doors.map(one => (one.id === 'd3' ? { ...one, height: 213 } : one)) }),
    { low: [{ door: 'd5', needs: 212, height: 211 }, { door: 'd3', needs: 212, height: 209 }], missing: 3 });
  // a higher door is no help for a piece that is too wide as well, and nobody measures a door because of a ceiling
  assert.deepEqual(upright(200, 100, 212, 'living'), { low: [], missing: 1 });
  assert.deepEqual(upright(60, 60, 211, 'living', { ...visitor, ceiling: 210 }), { low: [], missing: 1 });
});

test('the ceiling: the closest one in all rooms that the piece touches while it stands on its end, and no door and no sky', () => {
  const part = (rect: FloorPart['rect'], top: number, name: string): FloorPart => ({ rect, top, name }), piece: Piece = { length: 200, depth: 90, height: 80 };
  const problem: Problem = {
    id: '', piece, poses: ['flat', 'back', 'end'], start: [], goal: [],
    floor: [
      part([0, 0, 300, 300], 280, 'outside'), part([300, 100, 315, 200], 210, 'door:a'),
      part([315, 0, 600, 300], 260, 'room:low'), part([600, 0, 900, 300], 240, 'room:lower'), part([900, 0, 1200, 300], 1000, 'room:yard'),
    ],
  };
  const way = (...stops: [x: number, pose: 'flat' | 'back' | 'end', angle?: number][]): Answer => (
    { verdict: 'passes', spare: 9, narrow: [], poses: ['end'], route: stops.map(([x, pose, angle = 0]) => ({ x, y: 150, angle, pose })) }
  );
  assert.deepEqual(ceilingThatCounts(problem, way([150, 'end'])), { room: null, cm: 280, stands: true });
  assert.deepEqual(ceilingThatCounts(problem, way([150, 'end'], [450, 'end'])), { room: 'low', cm: 260, stands: true });
  // its edge already stands under the lower ceiling of the next room, 40 cm from its middle, or 45 when it is turned
  assert.deepEqual([way([565, 'end']), way([555, 'end']), way([565, 'end', 90]), way([556, 'end', 90])].map(one => ceilingThatCounts(problem, one)?.room), ['lower', 'low', 'lower', 'lower']);
  assert.deepEqual(ceilingThatCounts(problem, way([450, 'flat'], [750, 'back'])), null);
  assert.deepEqual(ceilingThatCounts(problem, way([1050, 'end'])), null);
  // it is carried upright from one place to the other, and between them the ceiling is lower
  assert.deepEqual(ceilingThatCounts(problem, way([450, 'end'], [1050, 'end'])), { room: 'lower', cm: 240, stands: true });
  // a ceiling is close when little is left under it: 200 cm under 240 are further away than the 219 cm that it takes to put it on its end under 250
  const close = { ...problem, floor: problem.floor.map(part => (part.name === 'room:low' ? { ...part, top: 250 } : part)) };
  assert.equal(ceilingThatCounts(close, way([400, 'back'], [400, 'end', 90], [750, 'end', 90]))?.room, 'low');
  // tipping it up takes more floor than standing there: it already reaches into the lower room (on its end, 90 degrees mean that its length went along x)
  assert.deepEqual([way([500, 'end', 90]), way([500, 'back'], [500, 'end', 90]), way([500, 'end', 90], [500, 'back'])].map(one => ceilingThatCounts(problem, one)?.room), ['low', 'lower', 'lower']);
  // laid on its back, a cupboard needs more height than it has, but it never stands on its end. One that is as high as it is long does
  const cupboard = (length: number) => ({ ...problem, piece: { length, depth: 60, height: 215 } });
  assert.deepEqual(ceilingThatCounts(cupboard(230), way([450, 'back'], [450, 'flat'])), { room: 'low', cm: 260, stands: false });
  assert.deepEqual([215, 214].map(length => ceilingThatCounts(cupboard(length), way([450, 'end']))?.stands), [true, false]);
  // as it stands it came through a door, and every ceiling is higher than the doors under it
  assert.deepEqual(ceilingThatCounts(cupboard(230), way([450, 'flat'])), null);
  // an armchair on its end is far away from every ceiling
  assert.deepEqual(ceilingThatCounts({ ...problem, piece: { length: 90, depth: 85, height: 80 } }, way([150, 'end'])), null);
});

test('a ceiling is typed as low as the doors and windows under it allow, and not one centimetre lower', () => {
  // the bathroom has a ceiling of its own, so it does not follow the one of the home
  const home: Plan = { ...visitor, rooms: visitor.rooms.map(one => (one.id === 'bath' ? { ...one, ceiling: 260 } : one)) };
  const high = (next: Plan): boolean => checkPlan(next).some(({ code }) => code === 'opening-high');
  for (const [change, room] of [[(ceiling: number) => setHome(home, { ceiling }).plan], [(ceiling: number) => setRoom(home, 'bath', { ceiling }).plan, 'bath']] as const) {
    const lowest = lowestCeiling(home, homeOf(home), room);
    assert.deepEqual([high(change(lowest)), high(change(lowest - 1))], [false, true], `${room}: ${lowest}`);
  }
  assert.equal(lowestCeiling(bend(), homeOf(bend())), 210);
  assert.equal(lowestCeiling({ ...bend(), doors: [] }, homeOf({ ...bend(), doors: [] })), 200);
});

test('the doors on the way, what nobody measured, and the door that matters', () => {
  const sofa = question(228, 95, 83), { assumptions, answer } = asked(bend({ living: null }), sofa, choice('front'));
  assert.deepEqual(doorsOnTheWay(bend({ living: null }), assumptions), [{ door: 'front', clear: 92, measured: true }, { door: 'in', clear: 88, measured: false }]);
  assert.deepEqual(guessedOnTheWay(assumptions, answer), ['in']);
  // before there is an answer it is the narrowest one, afterwards the one where the answer says that it is tight
  assert.equal(doorThatMatters(bend({ living: null }), assumptions, null), 'in');
  const at = (...names: string[]): Answer => ({ ...answer, narrow: names.map(name => ({ ...answer.narrow[0], name })) });
  assert.equal(doorThatMatters(bend({ living: null }), assumptions, at('room:hall', 'door:front')), 'front');
  assert.equal(doorThatMatters(bend({ living: null }), assumptions, at('room:hall')), 'in');
  // nobody measured either of them: the tighter one comes first
  const both = asked(bend({ front: null, living: null }), sofa, choice('front')).assumptions;
  assert.deepEqual(guessedOnTheWay(both, at('door:in')), ['in', 'front']);
  assert.deepEqual(guessedOnTheWay(both, at()), ['front', 'in']);
  // a passage has no leaf, and there is nothing to measure
  assert.deepEqual(doorsOnTheWay(visitor, asked(visitor, sofa, choice('d5')).assumptions).map(d => d.door), ['d5']);
});

test('what the worker says, in this order: how far it is, the answer, what to measure, ideas, other doors, the end', () => {
  // nobody measured the front door, and a second door leads into the kitchen
  const home: Plan = {
    ...visitor, windows: visitor.windows.filter(w => w.id !== 'w2'),
    doors: [...visitor.doors.map(d => (d.id === 'd5' ? { ...d, clearWidth: undefined } : d)), door('back', [650, 0], [735, 0], { opens: 'south' })],
  };
  const sofa = question(280, 100, 80), steps = [...search({ plan: home, carry: carryOf(home, sofa, choice('d5')), others: [carryOf(home, sofa, choice('back'))] })];
  const told = steps.filter(one => !('part' in one)), at = steps.indexOf(told[0]);
  assert.deepEqual(told.map(one => ('help' in one ? one.help.kind : Object.keys(one)[0])), ['answer', 'measure', 'idea', 'idea', 'door', 'finished']);
  assert.deepEqual([told[1], told.at(-1)], [{ help: { kind: 'measure', door: 'd5' } }, { finished: true }]);
  // the bar goes once from left to right before the answer, and once more while help is looked for. It never goes back
  for (const parts of [steps.slice(0, at), steps.slice(at)].map(some => some.flatMap(one => ('part' in one ? [one.part] : [])))) {
    assert.ok(parts[0] < 0.1 && parts.at(-1)! > 0.7, `from ${parts[0]} to ${parts.at(-1)}`);
    parts.forEach((part, i) => assert.ok(part >= (parts[i - 1] ?? 0) && part <= 1, `${parts[i - 1]} and then ${part}`));
  }
});

test('every row of help keeps its promise: the same choice, asked again, gives the answer that the row showed', () => {
  const homes: [Plan, GetInQuestion, string, string[]][] = [
    [visitor, question(280, 100, 80), 'd5', []],
    [visitor, question(300, 100, 80), 'd5', []],
    [visitor, question(230, 88, 88, 'bed'), 'd5', []],
    [openSample('family').plan, question(75, 75, 185, 'child-1'), 'front', []],
    [openSample('house').plan, question(220, 95, 85, 'bath'), 'front', entryDoors(openSample('house').plan).map(d => d.id).filter(id => id !== 'front')],
    [openSample('courtyard').plan, question(260, 100, 95), 'd-gate', ['d-front']],
  ], small = { width: 260, depth: 150 };
  let rows = 0;
  for (const [home, about, front, others] of homes) {
    const told = allTold(home, about, choice(front), others.map(id => choice(id, { outside: small })));
    for (const one of told) {
      if (!('help' in one) || one.help.kind === 'measure') continue;
      const { help } = one, chosen = help.kind === 'door' ? choice(help.door, { outside: small })
        : choice(front, { leafOff: help.idea.leafOff, ...(help.idea.lower && { legs: about.size.height - help.idea.lower }) });
      const again = asked(home, about, chosen).answer;
      assert.deepEqual([again.verdict, again.spare], [help.answer.verdict, help.answer.spare], JSON.stringify(chosen));
      if (help.kind === 'idea') assert.ok(again.spare! >= 0, 'an idea has to help');
      rows++;
    }
  }
  assert.ok(rows >= 8, `${rows} rows`);
});

test('measuring comes first, but only where the width of a door was a guess and another number could change the answer', () => {
  const kinds = (home: Plan, about: GetInQuestion, front: string) => allTold(home, about, choice(front)).flatMap(one => ('help' in one ? [one.help.kind] : []));
  const unknown: Plan = { ...visitor, doors: visitor.doors.map(d => (d.id === 'd5' ? { ...d, clearWidth: undefined } : d)) };
  assert.deepEqual([kinds(unknown, question(280, 100, 80), 'd5')[0], kinds(visitor, question(280, 100, 80), 'd5')[0]], ['measure', 'idea']);
  // it is stuck at the corner of the hall, and both doors are wide: another number for them would change nothing
  const hall = bend({ ceiling: 240, hall: 130, opening: 118, front: null, living: null }), { answer, assumptions } = asked(hall, question(228, 95, 83), choice('front'));
  assert.deepEqual([answer.verdict, answer.stuckAt?.name, guessedOnTheWay(assumptions, answer).length], ['stuck', 'room:hall', 2]);
  assert.ok(!kinds(hall, question(228, 95, 83), 'front').includes('measure'));
  // this wardrobe is too tall for three doors that nobody measured. How wide they are does not matter then
  const { plan: family } = openSample('family'), wardrobe = question(240, 60, 230, 'child-1'), tall = asked(family, wardrobe, choice('front'));
  assert.deepEqual([tall.answer.code, tall.answer.narrow[0].low, guessedOnTheWay(tall.assumptions, tall.answer).length], ['too-tall', true, 3]);
  assert.ok(!kinds(family, wardrobe, 'front').includes('measure'));
  // at most a door is as wide as its opening, and the guess is 12 cm less. This bed misses by far more, so nobody is sent for the tape
  const bed = question(185, 215, 110, 'bed'), far = asked(visitor, bed, choice('d5'));
  assert.deepEqual([far.answer.narrow[0].name, far.answer.spare, guessedOnTheWay(far.assumptions, far.answer)], ['door:d3', -35, ['d3']]);
  assert.deepEqual(kinds(visitor, bed, 'd5'), []);
  // it just fits, and the door may well be wider than the guess. In the other home it just fits in the hall, and there the doors do not matter
  const corner = bend({ ceiling: 240, hall: 140, opening: 118, front: null, living: null }), sofa = question(228, 95, 83);
  const [door, turn] = [asked(unknown, sofa, choice('d5')), asked(corner, sofa, choice('front'))].map(({ answer: { spare, narrow } }) => [spare, narrow[0].name]);
  assert.deepEqual([door, turn], [[0, 'door:d5'], [0, 'room:hall']]);
  assert.deepEqual([kinds(unknown, sofa, 'd5')[0], kinds(corner, sofa, 'front')], ['measure', ['idea']]);
});

test('a tight answer gets help as well, one with room to spare needs none, and where no way leads there is none', () => {
  // the sofa has 1 cm to spare. A little lower it would have more
  const narrow: Plan = { ...visitor, doors: visitor.doors.map(d => (d.id === 'd5' ? { ...d, clearWidth: 84 } : d)) }, [tight, lower] = allTold(narrow, question(228, 95, 83), choice('d5'));
  assert.ok('answer' in tight && tight.answer.verdict === 'tight' && tight.answer.spare === 1);
  assert.ok('help' in lower && lower.help.kind === 'idea' && lower.help.answer.spare! > 1);
  assert.deepEqual(allTold(visitor, question(228, 95, 83), choice('d5')).map(one => Object.keys(one)[0]), ['answer', 'finished']);
  // no door leads into this room
  const walled: Plan = { ...visitor, doors: visitor.doors.filter(d => d.id !== 'd3') }, told = allTold(walled, question(120, 60, 80, 'bed'), choice('d5'));
  assert.ok('answer' in told[0] && told[0].answer.code === 'no-way' && told[0].answer.spare === null);
  assert.deepEqual(told.slice(1), [{ finished: true }]);
});

test('the sign in the picture has the number of the headline, and stands where it is true', () => {
  const home = homeOf(visitor), signs = (w: number, d: number, h: number, room?: string) => signsOf(asked(visitor, question(w, d, h, room), choice('d5')).answer, home);
  const [frontDoor, bedroomDoor] = [[495.5, 652.5], [387.5, 491.5]];
  assert.deepEqual(signs(228, 95, 83), [{ at: frontDoor, text: 'way.spare', n: 8, wrong: false }]);
  assert.deepEqual(signs(280, 100, 80), [{ at: frontDoor, text: 'way.miss', n: 2, wrong: true }]);
  // it just fits, so nothing is missing
  assert.deepEqual(signFor({ x: 495, y: 652, angle: 0, pose: 'flat', name: 'door:d5', spare: 0 }, home), { at: frontDoor, text: 'way.spare', n: 0, wrong: false });
  // it stops in the hall, where 1 cm is missing. The headline speaks of the bedroom door, which is tighter still
  const [door, hall] = signs(228, 95, 83, 'bed');
  assert.deepEqual(door, { at: bedroomDoor, text: 'way.miss', n: 9, wrong: true });
  assert.deepEqual([hall.text, hall.n, hall.at.map(Math.round)], ['way.miss', 1, [494, 526]]);
});

test('where it gets stuck nobody is told to carry it in a way that does not help either, only that this was tried', () => {
  const said = (chosen: Choice) => { const { answer, problem } = asked(visitor, question(280, 100, 80), chosen); return (['en', 'ar'] as const).map(lang => heldOf(answer, problem.piece, lang)); };
  assert.deepEqual(said(choice('d5')), ['We tried carrying it \u2068on its back\u2069, too.', 'جرّبنا نقلها \u2068على ظهرها\u2069 أيضًا.']);
  // it may not be tipped over, so nothing else was tried
  assert.deepEqual(said(choice('d5', { upright: true })), [null, null]);
});

test('without an honest number there is none on the sign, and in no row of help', () => {
  const home = homeOf(visitor), place = { x: 495, y: 652, angle: 0, pose: 'flat', name: 'door:d5', spare: -40 } as const;
  const stuck = (code: Answer['code'], spare: number | null = null): Answer => ({ verdict: 'stuck', code, spare, route: [], narrow: [place], stuckAt: place, poses: ['flat'] });
  const texts = (answer: Answer) => signsOf(answer, home).map(({ text, n, wrong }) => [text, n, wrong]);
  assert.deepEqual([stuck('too-tall'), stuck('too-long'), stuck('at-most', -40)].map(texts), [[['way.miss.tall', undefined, true]], [['way.miss.long', undefined, true]], [['way.miss.most', 40, true]]]);
  assert.deepEqual(texts({ verdict: 'stuck', code: 'no-way', spare: null, route: [], narrow: [], poses: [] }), []);
  // the words stand where it stops, not at another door that is even lower
  assert.deepEqual(signsOf({ ...stuck('too-tall'), stuckAt: { ...place, name: 'room:hall', x: 300, y: 500 } }, home)[0].at, [300, 500]);
  const then = (answer: Answer) => (['en', 'ar'] as const).map(lang => thenOf(answer, { length: 228, depth: 95, height: 83 }, lang));
  assert.deepEqual(then(stuck('at-most', -40)), ['It gets stuck: up to 40 cm missing', 'تعلق في الطريق: ينقص 40 سم على الأكثر']);
  assert.deepEqual(then(stuck('too-long')), ['It gets stuck: it is far too long', 'تعلق في الطريق: أطول من اللازم بكثير']);
  assert.deepEqual(then(stuck(undefined, -3)), ['still stuck, 3 cm missing', 'تبقى عالقة، وينقص 3 سم']);
  const gets = (verdict: Answer['verdict'], spare: number): Answer => ({ verdict, spare, route: [], narrow: [{ ...place, spare }], poses: ['flat'] });
  assert.deepEqual(then(gets('passes', 8)), ['then it gets in, 8 cm to spare', 'عندها تدخل، ويبقى 8 سم']);
  assert.deepEqual(then(gets('tight', 3)), ['then it just gets in, 3 cm to spare', 'عندها تدخل بصعوبة، ويبقى 3 سم']);
  // "0 cm to spare" would sound as if something were left
  assert.deepEqual(then(gets('tight', 0)), ['Tight: it just fits, with nothing to spare', 'تدخل بالمقاس تمامًا، ولا يبقى شيء']);
});
