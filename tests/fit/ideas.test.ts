import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planOf } from './check/samples.ts';
import type { Carry } from '../../src/fit/from-plan.ts';
import { fromPlan } from '../../src/fit/from-plan.ts';
import type { Idea } from '../../src/fit/ideas.ts';
import { ideaSteps, ideas } from '../../src/fit/ideas.ts';
import type { Plan } from '../../src/fit/plan-grid.ts';
import type { Answer } from '../../src/fit/solve.ts';
import { solve } from '../../src/fit/solve.ts';
import { flat } from './homes.ts';

const ask = (plan: Plan, carry: Carry): Answer => {
  const made = fromPlan(plan, carry);
  assert.ok('problem' in made);
  return solve(made.problem);
};
/** The ideas, each of them looked at with the whole solver: it has to do what it promises. */
function checked(plan: Plan, carry: Carry): { answer: Answer; list: Idea[] } {
  const answer = ask(plan, carry), list = ideas(plan, carry, answer);
  for (const idea of list) {
    const { verdict } = ask(plan, idea.carry);
    assert.ok(verdict === 'passes' || (answer.verdict === 'stuck' && verdict === 'tight'), `${JSON.stringify(idea)}: ${verdict}`);
    // as few doors as possible: with one of them back on its hinges it does not work any more
    for (const id of idea.leafOff) {
      const again = ask(plan, { ...idea.carry, doors: { ...idea.carry.doors, [id]: {} } });
      assert.ok(again.verdict === 'stuck' || (answer.verdict === 'tight' && again.verdict === 'tight'), `${id} is not needed`);
    }
  }
  return { answer, list };
}

test('a fridge that is 2 cm too wide for one door: this door comes off, and no other one', () => {
  const { answer, list } = checked(planOf('family'), { frontDoor: 'front', room: 'child-1', piece: { length: 75, depth: 75, height: 185 } });
  assert.deepEqual([answer.verdict, answer.spare], ['stuck', -2]);
  assert.deepEqual(list.map(({ leafOff, lower, tipped }) => [leafOff, lower, tipped]), [[['child-1-door'], 0, false]]);
});

test('without its legs a sofa gets in: exactly from this many centimetres on', () => {
  const plan = planOf('studio'), carry: Carry = { frontDoor: 'front', room: 'main', piece: { length: 220, depth: 95, height: 85 } };
  const { list } = checked(plan, carry), legs = list.find(idea => idea.lower > 0)!;
  assert.deepEqual([legs.lower, legs.leafOff, legs.carry.heightWithoutLegs], [7, [], 78]);
  assert.equal(ask(plan, { ...carry, heightWithoutLegs: 79 }).verdict, 'stuck');
  assert.equal(ideas(plan, { ...carry, heightWithoutLegs: 80 }, ask(plan, { ...carry, heightWithoutLegs: 80 })).some(idea => idea.lower > 0), false, 'the legs are off already');
});

test('only both together: legs and a door', () => {
  const { list } = checked(planOf('house'), { frontDoor: 'front', room: 'bath', piece: { length: 220, depth: 95, height: 85 } });
  assert.deepEqual(list.map(({ leafOff, lower }) => [leafOff, lower]), [[['bath-door'], 17]]);
});

test('it was not to be tipped over, but then it would get in', () => {
  const carry: Carry = { frontDoor: 'front', room: 'study', piece: { length: 200, depth: 160, height: 35 }, poses: ['flat'] }, { answer, list } = checked(flat(), carry);
  assert.equal(answer.verdict, 'stuck');
  assert.deepEqual(list.map(idea => idea.tipped), [true]);
});

test('no ideas when none are needed, when nothing helps, and when there is no question', () => {
  const plan = flat(), carry: Carry = { frontDoor: 'front', room: 'bed1', piece: { length: 100, depth: 50, height: 60 } };
  assert.deepEqual(checked(plan, carry).list, []);
  assert.deepEqual(checked(plan, { ...carry, piece: { length: 600, depth: 200, height: 220 } }).list, []);
  assert.deepEqual(ideas(plan, { ...carry, room: 'nowhere' }, ask(plan, carry)), []);
  assert.deepEqual(ideas(plan, { ...carry, piece: { length: 0, depth: 0, height: 0 } }, ask(plan, { ...carry, piece: { length: 0, depth: 0, height: 0 } })), []);
});

test('it works in small steps for a worker', () => {
  const plan = planOf('family'), carry: Carry = { frontDoor: 'front', room: 'pantry', piece: { length: 220, depth: 95, height: 85 } }, run = ideaSteps(plan, carry, ask(plan, carry));
  let steps = 0;
  for (let step = run.next(); !step.done; step = run.next()) { steps++; assert.ok(step.value >= 0 && step.value <= 1); }
  assert.ok(steps > 5, `${steps}`);
});
