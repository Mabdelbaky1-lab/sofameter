import { readdirSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readHome } from '../design/file.ts';
import { clashes, doorNeeds, strays } from '../design/place.ts';
import { doorColliders, rectsOverlap } from '../geometry/collision.ts';
import { checkPlan } from '../plan/check.ts';
import { homeOf } from '../plan/derive.ts';
import { setDoor } from '../plan/edit.ts';
import { entryDoors } from '../plan/entry.ts';
import { explain } from '../plan/messages.ts';
import { openSample, SAMPLES } from './index.ts';

test('all sample homes can be read without a word, and no furniture stands in the way', () => {
  for (const s of SAMPLES) {
    const { file, issues, plan } = readHome(s.data);
    assert.deepEqual([...issues, ...checkPlan(file!.plan)].map(i => explain(i, plan, 'en')), [], s.id);
    const home = homeOf(file!.plan);
    for (const d of file!.designs) {
      assert.ok(d.furniture.length > 20, `${s.id} is furnished`);
      assert.deepEqual(strays(d.furniture, home), [], s.id);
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

test('the first home is the small one with a courtyard, and each of the four has its front door', () => {
  assert.deepEqual(SAMPLES.map(s => [s.id, ...entryDoors(openSample(s.id).plan).map(e => `${e.id} ${e.kind}`)]), [
    ['courtyard', 'd-gate gate', 'd-front front'], ['studio', 'front front', 'balcony-door other'], ['family', 'front front', 'balcony-door other'], ['house', 'front front', 'terrace-door other'],
  ]);
});

test('typing how wide a door really is changes no name and not the start of the walk', () => {
  for (const s of SAMPLES) for (const { start, ...rest } of [openSample(s.id).plan]) for (const plan of [rest, { ...rest, start }]) {
    const before = homeOf(plan);
    for (const { id } of entryDoors(plan)) {
      const measured = setDoor(plan, id, { clearWidth: 71 }).plan, after = homeOf(measured);
      assert.equal(measured.doors.find(d => d.id === id)!.clearWidth, 71);
      assert.deepEqual([after.doors.map(d => d.names), after.start], [before.doors.map(d => d.names), before.start], `${s.id} ${id}`);
    }
  }
});

test('everything in the four homes has a name in both languages, and every room its own', () => {
  for (const s of SAMPLES) {
    const { plan, designs } = openSample(s.id), home = homeOf(plan), named = [s, { names: s.hint }, ...home.rooms, ...home.doors, ...home.windows, ...home.fixtures];
    for (const { names } of named) {
      assert.match(names.en, /^[A-Za-z0-9’ ]+$/); assert.match(names.ar, /^[\u0621-\u0652\u0660-\u0669 0-9]+$/);
      for (const text of [names.en, names.ar]) assert.doesNotMatch(text, /منزل|غرفة المعيشة|تلفاز|بمفصلات|منزلق|hallway|guest lounge|outside door/i, text);
    }
    for (const lang of ['en', 'ar'] as const) assert.equal(new Set(home.rooms.map(r => r.names[lang])).size, home.rooms.length, `${s.id}: two rooms with the same name`);
    // a typed name has only one language, so the homes that everybody gets have none
    assert.deepEqual([plan.name, ...plan.rooms.map(r => r.name), ...designs.flatMap(d => [d.name, ...d.furniture.map(f => f.name)])].filter(Boolean), [], s.id);
  }
});

test('a door in the family flat is named after the room it closes', () => {
  const { doorsById } = homeOf(openSample('family').plan), names = (...ids: string[]) => ids.map(id => doorsById.get(id)!.names.en);
  assert.deepEqual(names('front', 'kitchen-door', 'pantry-door', 'child-2-door', 'parents-door', 'parents-bath-door'), ['Front door', 'Kitchen door', 'Storage 1 door', 'Children’s room 2 door', 'Bedroom door', 'Bathroom 3 door']);
});

test('the four homes and those in tests/homes are the only plans in the project', () => {
  const root = new URL('../../', import.meta.url), ours = readdirSync(root).filter(name => !/^(\.|node_modules|dist)/.test(name));
  const files = ours.flatMap(name => (statSync(new URL(name, root)).isDirectory() ? readdirSync(new URL(`${name}/`, root), { recursive: true }).map(file => `${name}/${file}`) : [name])).filter(file => file.endsWith('.json'));
  const plans = files.filter(file => readFileSync(new URL(file, root), 'utf8').slice(0, 400).match(/"format":\s*"home-plan"/)).filter(file => !file.startsWith('tests/homes/'));
  assert.deepEqual(plans.sort(), SAMPLES.map(s => `src/samples/${s.id}.home.json`).sort());
});
