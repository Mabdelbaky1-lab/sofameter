import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Wishes } from './wishes.ts';

test('changes for a while can be taken back in any order, and only once', () => {
  let told = 0;
  const cuts = new Wishes<number>(() => told++), low = cuts.add(34), lower = cuts.add(10);
  assert.equal(cuts.last, 10);
  low(); assert.equal(cuts.last, 10); low(); assert.equal(told, 3, 'taken back twice is told once');
  lower(); assert.equal(cuts.last, null); assert.equal(told, 4);
  const hidden = new Wishes<readonly string[]>(() => {}), one = hidden.add(['sofa', 'rug']); hidden.add(['rug']);
  one(); assert.ok(hidden.some(ids => ids.includes('rug')), 'somebody else still wants it'); assert.ok(!hidden.some(ids => ids.includes('sofa')));
});
