import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readHome } from '../design/file.ts';
import { clashes, doorNeeds } from '../design/place.ts';
import { doorColliders, rectsOverlap } from '../geometry/collision.ts';
import { homeOf } from '../plan/derive.ts';
import { explain } from '../plan/messages.ts';
import { SAMPLES } from './index.ts';

test('all sample homes can be read without a word, and no furniture stands in the way', () => {
  for (const s of SAMPLES) {
    const { file, issues, plan } = readHome(s.data);
    assert.deepEqual(issues.map(i => explain(i, plan, 'en')), [], s.id);
    const home = homeOf(file!.plan);
    for (const d of file!.designs) {
      assert.ok(d.furniture.length > 20, `${s.id} is furnished`);
      const found = d.furniture.flatMap(f => clashes(f, d.furniture, home).map(c => `${f.catalogId} at ${Math.round(f.position[0] * 100)}, ${Math.round(f.position[2] * 100)}: ${c.kind} ${c.kind === 'furniture' ? d.furniture.find(o => o.id === c.id)!.catalogId : c.id}`));
      assert.deepEqual(found, [], s.id);
    }
  }
});

test('no open door of a sample stands in the way of another one', () => {
  for (const s of SAMPLES) {
    const { doors } = homeOf(readHome(s.data).file!.plan), found: string[] = [];
    for (const a of doors) for (const leaf of doorColliders(a, 1)) for (const b of doors) if (a !== b && [...doorColliders(b, 1), ...doorNeeds(b).slice(-1)].some(c => rectsOverlap(leaf, c, -0.01))) found.push(`${a.id} and ${b.id}`);
    assert.deepEqual(found, [], s.id);
  }
});
