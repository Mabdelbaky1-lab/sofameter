import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Answer } from '../fit/solve.ts';
import { openSample, SAMPLES } from '../samples/index.ts';
import first from './first.json' with { type: 'json' };
import { firstQuestion, firstWay } from './first-way.ts';
import { wayOf } from './way.ts';

test('the stored way of the first visit is the one that is calculated today', () => {
  assert.deepEqual(first, firstWay(), 'the home or the calculation has changed: node tools/first-way.mjs');
});

test('the first picture: the sofa of the living room is in the gate, with 8 cm to spare', () => {
  assert.deepEqual([first.item, first.piece, first.spare, first.narrow[0].name], ['sofa-3', { length: 228, depth: 95, height: 83 }, 8, 'door:d-gate']);
  const { x, y } = wayOf(first as Answer & typeof first, first.piece, true)!.at(first.from), gate = openSample(SAMPLES[0].id).plan.doors.find(({ id }) => id === 'd-gate')!;
  for (const [what, across, down] of [['the middle of the sofa', x, y], ['the sign', first.at.x, first.at.y]] as [string, number, number][]) {
    assert.ok(across > gate.from[0] && across < gate.to[0] && down > gate.from[1] && down < gate.from[1] + 15, `${what} is at ${across}, ${down}`);
  }
});

test('in another home, or with another sofa, the stored way does not count', () => {
  const { plan, designs: [design] } = openSample(SAMPLES[0].id), sum = (about: Parameters<typeof firstQuestion>[0]) => firstQuestion(about)?.sum;
  assert.equal(sum({ plan, design }), first.home);
  assert.notEqual(sum({ plan: { ...plan, ceiling: plan.ceiling - 10 }, design }), first.home);
  assert.notEqual(sum({ plan, design: { ...design, furniture: design.furniture.map(item => ({ ...item, size: [item.size[0] + 0.1, item.size[1], item.size[2]] })) } }), first.home);
  assert.equal(sum({ plan, design: { ...design, furniture: [] } }), undefined);
  assert.equal(sum({ plan: { ...plan, doors: [] }, design }), undefined);
});
