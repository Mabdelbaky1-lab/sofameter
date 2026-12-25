import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Motions } from './motion.ts';

test('a motion goes from 0 to 1 in its time, and tells once that it is over', () => {
  const motions = new Motions(), seen: number[] = [];
  let ended = 0;
  motions.run('sofa', 0.2, share => { seen.push(share); }, () => { ended++; });
  assert.deepEqual(seen, [0]);
  assert.ok(motions.has('sofa'));
  assert.ok(motions.step(0.05) && motions.step(0.1) && motions.step(0.1), 'the last step still moves something');
  assert.ok(!motions.step(0.1) && !motions.has('sofa'));
  assert.deepEqual(seen.map(s => Math.round(s * 100)), [0, 25, 75, 100]);
  assert.equal(ended, 1);
});

test('a motion without any time is there at once', () => {
  const motions = new Motions(), seen: number[] = [];
  let ended = 0;
  motions.run('sofa', 0, share => { seen.push(share); }, () => { ended++; });
  assert.deepEqual([seen, ended, motions.step(0.1)], [[1], 1, false]);
});

test('a second motion of the same thing takes the place of the first one, others go on', () => {
  const motions = new Motions(), seen: string[] = [];
  motions.run('sofa', 1, share => { seen.push(`first ${share}`); }, () => { seen.push('first is over'); });
  motions.run('table', 1, share => { seen.push(`table ${share}`); });
  motions.run('sofa', 1, share => { seen.push(`second ${share}`); });
  seen.length = 0; motions.step(0.5);
  assert.deepEqual(seen.sort(), ['second 0.5', 'table 0.5']);
  motions.drop('table'); seen.length = 0; motions.step(0.25);
  assert.deepEqual(seen, ['second 0.75'], 'what is dropped is left as it is');
});

test('everything can be at its end at once, for good or only for a look', () => {
  const motions = new Motions();
  let sofa = 0, table = 0, over = 0;
  motions.run('sofa', 1, share => { sofa = share; }, () => { over++; });
  motions.run('table', 2, share => { table = share; });
  motions.step(0.5);
  assert.deepEqual(motions.ended(() => [sofa, table]), [1, 1]);
  assert.deepEqual([sofa, table, over], [0.5, 0.25, 0], 'after the look the motion goes on');
  motions.finish();
  assert.deepEqual([sofa, table, over, motions.step(1)], [1, 1, 1, false]);
});
