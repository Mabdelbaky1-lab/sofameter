import '../testing.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { materialsById } from '../../materials/library.ts';
import { tuned, tuningOf, type Tuning } from './tuning.ts';

const names = (materialId: string): string[] => tuningOf({ materialId }).map(t => t.name);

test('only numbers that change something are offered', () => {
  assert.deepEqual(names('paint-white'), ['shine', 'metal', 'clear']);
  assert.deepEqual(names('glass-clear'), ['shine', 'clear']);
  assert.deepEqual(names('ceramic-white'), ['size', 'turn', 'pattern', 'joint', 'jointColour', 'shine', 'relief', 'metal', 'clear']);
  assert.deepEqual(names('wood-oak'), ['size', 'turn', 'shine', 'relief', 'metal', 'clear']);
  assert.deepEqual(names('concrete'), ['shine', 'relief', 'metal', 'clear'], 'nobody can see which way concrete lies');
  assert.deepEqual(tuningOf({ materialId: 'custom-image', textureAssetId: 'x' }).map(t => t.name), ['width', 'turn', 'shine', 'metal', 'clear']);
});

test('what is not set has the value of the library, in centimetres, millimetres and percent', () => {
  const def = materialsById.get('ceramic-white')!, value = (name: Tuning['name'], paint = {}): unknown => tuningOf({ materialId: def.id, ...paint }).find(t => t.name === name)!.value;
  assert.equal(value('size'), Math.round(def.scale * 1000) / 10); assert.equal(value('shine'), Math.round((1 - def.roughness) * 100));
  assert.equal(value('joint'), 3); assert.equal(value('joint', { groutWidth: 0.0045 }), 4.5); assert.equal(value('clear'), 0); assert.equal(value('pattern'), 'grid');
  assert.equal(value('pattern', { pattern: 'brick' }), 'brick'); assert.equal(value('clear', { opacity: 0.4 }), 60); assert.equal(value('relief', { normalIntensity: 1.5 }), 150);
});

test('a number goes into the paint and comes out as the same number', () => {
  for (const [name, value] of [['size', 32.5], ['turn', 45], ['pattern', 'brick'], ['joint', 4.5], ['jointColour', '#335577'], ['shine', 85], ['relief', 120], ['metal', 30], ['clear', 25]] as const) {
    const before = { materialId: 'ceramic-white', color: '#aabbcc' }, paint = tuned(before, name, value);
    assert.equal(tuningOf(paint).find(t => t.name === name)!.value, value, name); assert.equal(paint.color, '#aabbcc'); assert.deepEqual(before, { materialId: 'ceramic-white', color: '#aabbcc' });
  }
  assert.equal(tuned({ materialId: 'custom-image', textureAssetId: 'x' }, 'width', 120).textureSize, 1.2);
  assert.equal(tuned({ materialId: 'wood-oak' }, 'turn', 405).rotation, 45, 'once around is where it was'); assert.equal(tuned({ materialId: 'wood-oak' }, 'turn', -90).rotation, 270);
  assert.equal(tuned({ materialId: 'glass-clear' }, 'clear', 100).opacity, 0.05, 'nothing becomes invisible, because nobody could click it any more');
});
