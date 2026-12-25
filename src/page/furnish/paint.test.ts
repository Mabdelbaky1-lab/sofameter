import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openSample } from '../../samples/index.ts';
import { surfacesOf } from '../../geometry/surfaces.ts';
import { materialsById } from '../../materials/library.ts';
import { homeOf } from '../../plan/derive.ts';
import { asked, choicesFor, findMaterials, groupsFor, kindOf, paintNow, scopeOf, scopesOf, sideOf, withColour, withMaterial } from './paint.ts';

const { plan, designs: [design] } = openSample('courtyard'), home = homeOf(plan), all = surfacesOf(home), of = (id: string) => all.get(id)!;
const living = home.roomsById.get('living')!, wall = of(living.walls[0].id), leaf = [...all.values()].find(s => s.type === 'leaf')!;

test('this wall, this room, whole home', () => {
  assert.deepEqual(scopesOf(home, wall), ['one', 'room', 'home']);
  assert.deepEqual(asked(home, wall, 'one'), [wall.id]);
  assert.deepEqual(asked(home, wall, 'room').sort(), living.walls.map(w => w.id).sort());
  const whole = asked(home, wall, 'home');
  assert.ok(whole.length > living.walls.length); assert.ok(whole.every(id => of(id).type === 'wall'));
  assert.deepEqual(whole.filter(id => home.roomsById.get(of(id).room!)!.outdoor), [], 'the walls around the courtyard are not meant');
});

test('the choice of the last time counts where it is possible, and at first a click paints the room', () => {
  assert.equal(scopeOf(['one', 'room', 'home'], null), 'room'); assert.equal(scopeOf(['one', 'room', 'home'], 'one'), 'one'); assert.equal(scopeOf(['one', 'room', 'home'], 'home'), 'home');
  assert.equal(scopeOf(['one', 'home'], 'room'), 'one', 'a single door'); assert.equal(scopeOf(['one'], 'home'), 'one');
});

test('a floor or a ceiling is always the whole room, and a door can be the only one', () => {
  assert.deepEqual(scopesOf(home, of('living.floor')), ['room', 'home']); assert.deepEqual(asked(home, of('living.floor'), 'room'), ['living.floor']);
  assert.ok(asked(home, of('living.ceiling'), 'home').every(id => id.endsWith('.ceiling')));
  assert.deepEqual(scopesOf(home, leaf), ['one', 'home']);
  const door = (id: string) => home.doorsById.get(of(id).owner!)!;
  assert.ok(asked(home, leaf, 'home').every(id => of(id).type === 'leaf' && door(id).exterior === door(leaf.id).exterior), 'the front door is not one of the inner doors');
  assert.deepEqual(scopesOf(home, of('building.outside')), ['one'], 'there is only one');
  const glass = of(`${home.windows[0].id}.glass`);
  assert.ok(asked(home, glass, 'home').every(id => home.windowsById.has(of(id).owner!)), 'the glass of the windows, not of the shower');
});

test('nothing that cannot be painted is ever asked for', () => {
  for (const s of all.values()) for (const scope of scopesOf(home, s)) {
    const ids = asked(home, s, scope);
    assert.ok(ids.includes(s.id), `${s.id}, ${scope}`); assert.ok(ids.every(id => of(id).editable || id === s.id));
  }
});

test('from a wall to the floor and the ceiling of the same room, and back', () => {
  assert.equal(sideOf(home, wall, 'ceiling'), 'living.ceiling'); assert.equal(sideOf(home, of('living.ceiling'), 'floor'), 'living.floor');
  assert.ok(living.walls.some(w => w.id === sideOf(home, of('living.floor'), 'wall')));
  const yard = home.rooms.find(r => r.ceiling === null)!; assert.equal(sideOf(home, of(`${yard.id}.floor`), 'ceiling'), null, 'the sky has no ceiling');
  assert.equal(sideOf(home, leaf, 'floor'), null);
});

test('up to eight materials to begin with, all of them good for the place', () => {
  assert.deepEqual(choicesFor('wall').map(c => c.words), ['paint.paint', 'paint.plaster', 'paint.stripes', 'paint.lattice', 'paint.tile', 'paint.wood', 'paint.stone', 'paint.concrete']);
  for (const [kind, count] of [['wall', 8], ['floor', 8], ['ceiling', 3], ['furniture', 8], ['glass', 2]] as const) {
    const choices = choicesFor(kind);
    assert.equal(choices.length, count, kind); assert.deepEqual(choices.filter(c => !c.def.suits.includes(kind)).map(c => c.def.id), []);
  }
  assert.deepEqual([kindOf(wall), kindOf(of('living.floor')), kindOf(of('living.ceiling')), kindOf(leaf), kindOf(of('building.outside')), kindOf(of('living.skirting'))], ['wall', 'floor', 'ceiling', 'furniture', 'wall', 'furniture']);
});

test('without paint a surface has its usual material', () => {
  const bare = { ...design, surfaces: {} };
  assert.ok(materialsById.has(paintNow(home, bare, of('bedroom.floor')).materialId));
  assert.deepEqual(paintNow(home, { ...bare, surfaces: { [wall.id]: { materialId: 'concrete', rotation: 45 } } }, wall), { materialId: 'concrete', rotation: 45 });
});

test('a colour stays when paint becomes plaster, and goes when it becomes wood', () => {
  const green = { materialId: 'paint-white', color: '#b4c3b0' };
  assert.deepEqual(withMaterial(green, 'plaster-lime'), { materialId: 'plaster-lime', color: '#b4c3b0' });
  assert.deepEqual(withMaterial(green, 'wood-oak'), { materialId: 'wood-oak' });
  assert.deepEqual(withMaterial(green, 'paint-navy'), { materialId: 'paint-navy' }, 'navy is a colour itself');
  assert.deepEqual(withMaterial(green, 'paint-white'), green, 'pressed twice, nothing is lost');
  assert.deepEqual(withMaterial({ materialId: 'paint-sage' }, 'plaster-lime'), { materialId: 'plaster-lime', color: materialsById.get('paint-sage')!.color }, 'a colour of the library as well');
  assert.deepEqual(withColour({ materialId: 'ceramic-white', scale: 0.2 }, '#b4c3b0'), { materialId: 'ceramic-white', scale: 0.2, color: '#b4c3b0' }, 'green tiles');
  assert.deepEqual(withColour({ materialId: 'custom-image', textureAssetId: 'p-1', textureSize: 1 }, '#b4c3b0'), green, 'a picture has no colour');
});

test('all materials stand under their kind, and the search finds them in both languages', () => {
  const groups = groupsFor('floor', ''), ids = groups.flatMap(g => g.materials.map(m => m.id));
  assert.deepEqual(ids.slice().sort(), [...materialsById.values()].filter(m => m.suits.includes('floor') && m.id !== 'custom-image').map(m => m.id).sort());
  assert.ok(groups.every(g => g.materials.every(m => m.category === g.category))); assert.equal(new Set(groups.map(g => g.category)).size, groups.length);
  const found = (text: string, kind: 'wall' | 'floor' | 'furniture' = 'wall'): string[] => findMaterials(text, kind).map(m => m.id);
  assert.ok(found('marble').length >= 2); assert.ok(found('رخام').length >= 2); assert.ok(found('Oak herr').includes('parquet-herringbone-oak'));
  assert.deepEqual(found('بلاط ابيض'), found('بلاط أبيض'), 'with or without the hamza'); assert.ok(found('بلاط ابيض').includes('ceramic-white')); assert.deepEqual(found('خرسانه'), found('خرسانة')); assert.ok(found('خرسانه').length > 0);
  assert.deepEqual(found('xyzxyz'), []); assert.ok(found('fabric', 'furniture').length >= 3); assert.deepEqual(found('fabric', 'floor'), []);
});
