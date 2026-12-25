// The questions whose answers stand in the pictures, on the first screen and in the text of this project. When one of them changes,
// the pictures and the texts must change, too. The sizes of doors that were measured come from the plan files.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { filmOf } from '../../src/fit/film.ts';
import { fromPlan, type Carry } from '../../src/fit/from-plan.ts';
import { ideas } from '../../src/fit/ideas.ts';
import { solve } from '../../src/fit/solve.ts';
import { explain } from '../../src/fit/words.ts';
import { readHome } from '../../src/design/file.ts';
import type { Plan } from '../../src/plan/types.ts';
import { openSample } from '../../src/samples/index.ts';

const visitor = readHome(readFileSync(new URL('../homes/my-new-home.home.json', import.meta.url), 'utf8')).file!.plan;
const measured = (plan: Plan): Carry['doors'] => Object.fromEntries(plan.doors.filter(d => 'clearWidth' in d && d.clearWidth).map(d => [d.id, { clearWidth: (d as { clearWidth: number }).clearWidth }]));
function ask(plan: Plan, carry: Carry) {
  const q = fromPlan(plan, carry);
  assert.ok('problem' in q, JSON.stringify(q));
  const answer = solve(q.problem);
  return { ...q, answer, film: filmOf(answer.route, q.problem.piece), said: explain(answer, q.problem.piece, 'en', {}, q.assumptions) };
}

test('is it wired up right? Four pieces into the studio, as the description of the module gives them', () => {
  const { plan } = openSample('studio'), size = ([length, depth, height]: number[]) => ({ length, depth, height });
  const asked = [[220, 95, 85], [200, 180, 40], [200, 60, 220], [75, 75, 185]].map(s => { const { answer } = ask(plan, { frontDoor: 'front', room: 'main', piece: size(s) }); return [answer.verdict, answer.spare]; });
  assert.deepEqual(asked, [['stuck', -7], ['passes', 38], ['passes', 18], ['tight', 3]]);
});

test('the first screen: the sofa through the gate of the courtyard home', () => {
  const { plan } = openSample('courtyard'), question = { frontDoor: 'd-gate', room: 'living', piece: { length: 228, depth: 95, height: 83 } };
  const { answer, film, said } = ask(plan, { ...question, doors: measured(plan) });
  assert.deepEqual([answer.verdict, answer.spare, answer.narrow[0].name, answer.route.length, film!.seconds.toFixed(1)], ['passes', 8, 'door:d-gate', 6, '8.6']);
  assert.equal(said.headline, 'It gets in, with 8 cm to spare');
  // nobody measured the gate: the guess is careful
  assert.deepEqual([ask(plan, question).answer.spare, ask(plan, question).assumptions.some(a => a.code === 'clear-way' && a.door === 'd-gate')], [5, true]);
});

test('the pictures of the visitor’s home: it gets in, it gets stuck, and what helps', () => {
  const to = { frontDoor: 'd5', room: 'living', doors: measured(visitor) }, big = { length: 280, depth: 100, height: 80 };
  assert.deepEqual(measured(visitor), { d5: { clearWidth: 91 } });
  assert.equal(ask(visitor, { ...to, piece: { length: 228, depth: 95, height: 83 } }).answer.spare, 8);
  const { answer, said } = ask(visitor, { ...to, piece: big });
  assert.deepEqual([answer.verdict, answer.spare, answer.stuckAt!.name, said.headline], ['stuck', -2, 'door:d5', 'It gets stuck: 2 cm missing']);
  assert.equal(ask(visitor, { ...to, piece: big, doors: { d5: { clearWidth: 91, leafOff: true } } }).answer.spare, 8);
  assert.equal(ask(visitor, { ...to, piece: big, heightWithoutLegs: 68 }).answer.spare, 10);
  // every idea keeps what it promises
  const found = ideas(visitor, { ...to, piece: big }, answer);
  assert.ok(found.length);
  for (const idea of found) assert.ok(ask(visitor, idea.carry).answer.spare! >= 0);
});
