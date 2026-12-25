import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeOf } from '../plan/derive.ts';
import { explain } from '../plan/messages.ts';
import { writePlan } from '../plan/format.ts';
import { dice, fixture, twoRooms } from '../plan/testing.ts';
import { DOOR_KINDS, FIXTURE_KINDS, ROOM_USES, SIDES } from '../plan/types.ts';
import { surfacesOf } from '../geometry/surfaces.ts';
import { CATALOG, catalogById } from '../furniture/catalog.ts';
import { contentId } from '../ids.ts';
import { MATERIALS } from '../materials/library.ts';
import { isPicture, readHome, writeHome, type HomeFile } from './file.ts';
import { DESIGN_LIMITS, LIGHTING, emptyDesign, tidyItem, type Design, type FurnitureItem } from './types.ts';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const base = () => ({ ...twoRooms(), fixtures: [fixture('sink', 'kitchen-sink', [0, 0], [120, 60], 'north')] });
const file = (design: Record<string, unknown>, more: Record<string, unknown> = {}) => writePlan(base(), { designs: [design], ...more });
const without = (d: Design) => ({ ...d, id: '', furniture: d.furniture.map(f => ({ ...f, id: '' })) });

test('a furnished home is the same after saving and opening it', () => {
  const plan = base(), roll = dice(7);
  const furniture = CATALOG.filter(c => c.id !== 'own-model').map((c, i): FurnitureItem => {
    const ceiling = c.stand === 'ceiling';
    const item: FurnitureItem = { id: `x${i}`, catalogId: c.id, position: [roll(20, 280) / 100, ceiling ? 2.7 : c.stand === 'wall' ? roll(0, 150) / 100 : i % 4 ? 0 : 0.75, roll(20, 230) / 100], rotationY: roll(0, 359), size: i % 3 ? [...c.size] : [c.size[0] + 0.07, c.size[1], c.size[2]] };
    if (i % 5 === 0) item.name = 'قطعة «جديدة» <b>';
    if (i % 6 === 0) { item.price = 1299.5; item.notes = 'Measured twice'; item.locked = true; }
    if (i % 7 === 0) item.materials = { [c.build(c.size)[0].part]: { materialId: 'fabric-navy', color: '#112233', scale: 0.305 } };
    if (c.light && i % 2) item.light = { on: false, intensity: c.light.intensity, kelvin: 4100 };
    return tidyItem(item, ceiling ? 2.7 : 0);
  });
  const id = contentId('p-', PNG);
  const design: Design = {
    ...emptyDesign('one', 'Warm'), furniture, openDoors: ['between'], currency: 'EUR', lighting: { ...LIGHTING.evening, exposure: 1.15, sunFrom: 200 },
    surfaces: { 'left.floor': { materialId: 'ceramic-grey', scale: 0.45, groutWidth: 0.0025, groutColor: '#aabbcc', pattern: 'brick', rotation: 45 }, 'right.wall.north': { materialId: 'custom-image', textureAssetId: id, textureSize: 1.2 }, 'sink.counter': { materialId: 'marble-nero' } },
  };
  const home: HomeFile = { plan, designs: [design, emptyDesign('two', '')], pictures: { [id]: PNG } };
  const saved = writeHome(home), read = readHome(saved);
  assert.deepEqual(read.issues, []);
  assert.deepEqual(read.file!.plan, plan);
  assert.deepEqual(read.file!.pictures, home.pictures);
  assert.deepEqual(read.file!.designs.map(without), home.designs.map(without));
  assert.equal(writeHome(read.file!), saved);
  // a person can read it: one piece of furniture per line, and no line repeats what is usual
  assert.ok(saved.split('\n').filter(l => l.includes('"item"')).length === furniture.length);
  assert.ok(!saved.includes('"rotationY"') && !saved.includes('"position"'));
});

test('a desk whose terrace is gone: the text stays the same when it is opened and saved again', () => {
  // the terrace lay two centimetres lower than the ground where no room is
  const desk: FurnitureItem = { id: 'desk', catalogId: 'desk', position: [20, -0.02, 20], rotationY: 0, size: [...catalogById.get('desk')!.size] };
  const text = writeHome({ plan: base(), designs: [{ ...emptyDesign('one', ''), furniture: [desk] }], pictures: {} });
  assert.equal(writeHome(readHome(text).file!), text);
});

test('what a file may say about furniture, in short', () => {
  const { file: home, issues } = readHome(file({ furniture: [{ item: 'armchair', at: [500, 100] }, { item: 'mirror', at: [320, 100], turn: 90 }, { item: 'pendant', at: [500, 100] }, { item: 'table-lamp', at: [500, 100], up: 50, lamp: false }] }));
  assert.deepEqual(issues, []);
  const [chair, mirror, pendant, lamp] = home!.designs[0].furniture;
  assert.deepEqual([chair.position, chair.size, chair.rotationY], [[5, 0, 1], catalogById.get('armchair')!.size, 0]);
  assert.equal(mirror.position[1], catalogById.get('mirror')!.mount);
  assert.equal(pendant.position[1], 2.7);
  assert.equal(lamp.position[1], 0.5); assert.equal(lamp.light!.on, false);
});

test('a file without furniture gets one empty design', () => {
  const { file: home, issues } = readHome(writePlan(base()));
  assert.deepEqual(issues, []); assert.equal(home!.designs.length, 1); assert.equal(home!.designs[0].furniture.length, 0);
});

test('what cannot be used is left out and named, and the home still opens', () => {
  const { file: home, issues } = readHome(file({
    light: 'noon', openDoors: ['between', 'front', 'nowhere', 5],
    paint: { 'left.floor': 'gold', 'attic.floor': 'terrazzo', 'left.ceiling': { material: 'paint-white', color: 'red; background: url(//x)' }, 'building.step': 'terrazzo' },
    furniture: [{ item: 'spaceship', at: [100, 100] }, { item: 'spaceship', at: [150, 100] }, { item: 'desk' }, { item: 'desk', at: [100, 'x'] }, { item: 'desk', at: [100, 100], size: [1, 2] }, 'desk', { item: 'constructor', at: [1, 1] }],
  }, { pictures: { logo: 'https://example.org/logo.png', drawing: 'data:image/svg+xml;base64,PHN2Zz4=', fake: 'data:image/png;base64,PHN2Zz4=' } }));
  const d = home!.designs[0];
  assert.deepEqual(d.openDoors, ['between', 'front']);
  assert.deepEqual(d.surfaces, { 'left.ceiling': { materialId: 'paint-white' } });
  assert.deepEqual(d.furniture.map(f => f.catalogId), ['desk']);
  assert.deepEqual(home!.pictures, {});
  const count = (code: string) => issues.filter(i => i.code === code).length;
  assert.equal(count('unknown-item'), 2); assert.equal(count('unknown-material'), 1); assert.equal(count('unknown-surface'), 2); assert.equal(count('bad-picture'), 3);
  assert.ok(issues.every(i => i.level === 'warning'));
  for (const i of issues) {
    assert.ok(explain(i, home!.plan, 'en').length > 20);
    assert.match(explain(i, home!.plan, 'ar'), /[\u0600-\u06ff]/);
  }
});

test('a plan with a mistake is not opened, and the reasons are given', () => {
  const broken = base();
  broken.rooms[1].corners = [[200, 0], [700, 0], [700, 250], [200, 250]];
  const { file: home, issues, plan } = readHome(writePlan(broken));
  assert.equal(home, null); assert.ok(plan); assert.ok(issues.some(i => i.code === 'rooms-overlap'));
});

test('only real pictures and models are accepted', () => {
  assert.ok(isPicture(PNG));
  assert.ok(isPicture('data:image/jpeg;base64,/9j/4AAQ')); assert.ok(isPicture('data:image/webp;base64,UklGRiQAAAA=')); assert.ok(isPicture('data:model/gltf-binary;base64,Z2xURgIAAAA='));
  for (const bad of ['', 'x', 'https://a.b/c.png', 'data:text/html;base64,iVBORw0KGgo', 'data:image/svg+xml;base64,iVBORw0KGgo', `${PNG}"onload=`, PNG.replace('AAA', 'A A'), PNG.replace('png;', 'png;charset=x;'), 'data:image/png;base64,Z2xUR']) assert.ok(!isPicture(bad), bad);
});

/** Puts a wrong value in a random place of a file, again and again. */
function damage(value: unknown, roll: (a: number, b: number) => number, depth = 0): unknown {
  const junk: unknown[] = [null, -1, 1e308, 0.5, '', 'x', '<img src=x onerror=alert(1)>', [], {}, true, [[]], { toString: 5 }, '\u202e', 1e9, 'constructor', '__proto__'];
  if (typeof value !== 'object' || value === null || depth > 6 || roll(0, 14) === 0) return roll(0, 3) ? value : junk[roll(0, junk.length - 1)];
  if (Array.isArray(value)) return value.map(v => damage(v, roll, depth + 1));
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [roll(0, 30) ? k : 'constructor', damage(v, roll, depth + 1)]));
}

test('two thousand damaged files: nothing throws, and whatever is accepted is sound', () => {
  const good = JSON.parse(file({
    name: 'A', light: { time: 'day', exposure: 1.1 }, openDoors: ['between'], paint: { 'left.floor': { material: 'terrazzo', size: 30, joint: 0.2 }, 'right.wall.north': 'paint-sage' },
    furniture: [{ item: 'sofa-3', at: [500, 60], paint: { cushions: 'fabric-navy' } }, { item: 'mirror', at: [320, 100], turn: 90, up: 120 }, { item: 'floor-lamp', at: [600, 100], lamp: { on: true, power: 1, kelvin: 3000 } }, { item: 'desk', at: [150, 200], turn: 180, size: [120, 75, 60], name: 'D', price: 5 }],
  }, { pictures: { a: PNG } }));
  const materials = new Set(MATERIALS.map(m => m.id));
  let opened = 0;
  for (let seed = 1; seed <= 2000; seed++) {
    const { designs, pictures, ...plan } = good, roll = dice(seed);
    // half of the time the plan stays whole, so that the furniture part is really reached
    const { file: home, issues } = readHome({ ...(seed % 2 ? plan : damage(plan, roll) as object), designs: damage(designs, roll), pictures: damage(pictures, roll) });
    issues.forEach(i => { explain(i, home?.plan ?? null, 'en'); explain(i, home?.plan ?? null, 'ar'); });
    if (!home) continue;
    opened++;
    const scene = homeOf(home.plan), known = surfacesOf(scene);
    for (const d of home.designs) {
      assert.ok(typeof d.name === 'string' && d.furniture.length <= DESIGN_LIMITS.furniture);
      assert.ok(Object.values(d.lighting).every(v => typeof v !== 'number' || Number.isFinite(v)));
      for (const [key, a] of Object.entries(d.surfaces)) { assert.ok(known.has(key)); assert.ok(materials.has(a.materialId)); assert.ok(a.color === undefined || /^#[0-9a-f]{6}$/.test(a.color)); }
      for (const f of d.furniture) {
        assert.ok(catalogById.has(f.catalogId)); assert.ok([...f.position, ...f.size, f.rotationY].every(Number.isFinite));
        assert.ok(f.size.every(v => v >= 0.01 && v <= 12)); assert.ok(f.name === undefined || typeof f.name === 'string');
      }
    }
    // what was read once can be saved and read again without a word
    assert.deepEqual(readHome(writeHome(home)).issues.filter(i => i.path), []);
  }
  assert.ok(opened > 900, `only ${opened} files were opened`);
});

test('a home that was saved with version 1 opens for ever, with every field', () => {
  const text = readFileSync(new URL('../../tests/homes/version-1.home.json', import.meta.url), 'utf8'), saved = JSON.parse(text);
  // This file stands for the homes that people have saved. When this test fails, the program is wrong, never the file.
  assert.equal(contentId('', text), '1xl7gjk1ota3d');

  const { file: home, issues } = readHome(text), { plan, designs: [one, two, three], pictures } = home!;
  assert.deepEqual(issues, []);
  // nothing in it was left out: written again, it says the same
  assert.deepEqual(JSON.parse(writeHome(home!)), saved);
  // every word that a version-1 plan may use, and every piece and material of the day it was written
  const all = (values: string[], known: readonly string[]) => assert.deepEqual([...new Set(values)].sort(), [...known].sort());
  all(plan.rooms.map(r => r.use), ROOM_USES); all(plan.doors.map(d => d.kind), DOOR_KINDS); all(plan.fixtures.map(f => f.kind), FIXTURE_KINDS);
  all(plan.doors.filter(d => d.kind === 'swing').map(d => d.opens), SIDES); all(plan.fixtures.map(f => f.back), SIDES);
  assert.deepEqual([one.furniture.length, new Set(Object.values(one.surfaces).map(a => a.materialId)).size, Object.keys(pictures).length], [54, 48, 4]);

  // and the numbers still mean the same
  assert.deepEqual(plan.rooms.find(r => r.id === 'living'), { id: 'living', use: 'living', corners: [[660, 0], [1200, 0], [1200, 400], [900, 400], [900, 520], [660, 520]], typed: [0, 3, 5] });
  assert.deepEqual([plan.ceiling, plan.walls, plan.start, plan.checks![0]], [290, { outer: 20, inner: 10 }, { at: [1100, 465], look: 270 }, { id: 'long-1', from: [0, 700], to: [1200, 700], cm: 1203 }]);
  assert.deepEqual(plan.doors[0], { id: 'd-front', kind: 'swing', from: [1200, 420], to: [1200, 510], height: 215, hinge: 'from', opens: 'west', clearWidth: 83 });
  assert.deepEqual([two.name, two.currency, two.openDoors, three.lighting, one.lighting], ['Evening "with friends" · مساء مع الأصدقاء', 'EUR', ['d-front', 'd-yard', 'd-kitchen'], LIGHTING.night, LIGHTING.day]);
  assert.deepEqual(two.lighting, { time: 'evening', exposure: 1.15, sunFrom: 275, sunElevation: 8, sunIntensity: 1.9, skyIntensity: 0.4, lamps: true, lampLevel: 1.3 });
  assert.deepEqual(two.surfaces['living.floor'], { materialId: 'wood-oak', color: '#d9be97', roughness: 0.6, metalness: 0, normalIntensity: 0.8, opacity: 1, scale: 0.16, rotation: 90, groutWidth: 0.002, groutColor: '#8a7355', pattern: 'planks' });
  const { id, ...sofa } = two.furniture[0], [, , , plant, , pendant, floorLamp] = two.furniture, model = two.furniture.at(-1)!, tiles = two.surfaces['entrance.floor'];
  assert.deepEqual(sofa, {
    catalogId: 'sofa-3', position: [9.3, 0, 3.3], rotationY: 180, size: [2.28, 0.83, 0.95], name: 'The sofa from the shop · كنبة المتجر', price: 3499.5, notes: 'Two parts, 12 weeks. قطعتان، التوصيل 12 أسبوعًا.', locked: true,
    materials: { cushions: { materialId: 'fabric-linen', color: '#e8ddc8', roughness: 0.95 }, legs: { materialId: 'oak' } },
  });
  assert.deepEqual([plant.position, pendant.position[1], pendant.light, floorLamp.light!.on], [[9.3, 0.42, 2], 2.9, { on: true, intensity: 1.4, kelvin: 2700 }, false]);
  assert.match(pictures[tiles.textureAssetId!], /^data:image\/png/); assert.equal(tiles.textureSize, 0.2); assert.match(pictures[model.modelId!], /^data:model\/gltf-binary/);
});
