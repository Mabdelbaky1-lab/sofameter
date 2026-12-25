import '../testing.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATALOG } from '../../furniture/catalog.ts';
import { freshItem } from '../../core/store.ts';
import { COLOURS_MOST } from '../../core/settings.ts';
import { LANGS } from '../../plan/words.ts';
import { page } from '../state.ts';
import { say } from '../texts.ts';
import { PIECE_TONES, WALL_TONES, colourOfPiece, keepColour, mainParts, readCode, usualOf } from './colours.ts';

test('a colour code is read the way people copy it', () => {
  assert.equal(readCode('#B4C3B0'), '#b4c3b0'); assert.equal(readCode(' b4c3b0 '), '#b4c3b0'); assert.equal(readCode('#abc'), '#aabbcc');
  assert.equal(readCode('#\u0661\u0662\u0663\u0664\u0665\u0666'), '#123456', 'typed on an Arabic keyboard');
  for (const wrong of ['', '#', '#12', '#12345', 'green', '#ggg', '#1234567', 'url(x)']) assert.equal(readCode(wrong), null, wrong);
});

test('the last twelve own colours stay, the last one first and each one once', () => {
  const kept = (): string[] => page.getState().settings.colours;
  for (let i = 0; i < 15; i++) keepColour(`#0000${String(i).padStart(2, '0')}`);
  assert.equal(kept().length, COLOURS_MOST); assert.equal(kept()[0], '#000014'); assert.equal(kept().at(-1), '#000003');
  keepColour('#000010'); assert.equal(kept()[0], '#000010'); assert.equal(kept().length, COLOURS_MOST); assert.equal(new Set(kept()).size, COLOURS_MOST);
});

test('the colours of the card have names, and no colour is there twice', () => {
  for (const tones of [WALL_TONES, PIECE_TONES]) {
    assert.equal(tones.length, 5); assert.equal(new Set(tones.map(t => t.color)).size, 5); for (const lang of LANGS) assert.equal(new Set(tones.map(t => say(lang, t.name))).size, 5);
    for (const { color, name } of tones) { assert.equal(readCode(color), color); assert.match(say('ar', name), /[\u0600-\u06ff]/); }
  }
});

test('the colour of a piece is the colour of what people see of it', () => {
  const has = (id: string, ...parts: string[]): void => { assert.deepEqual(mainParts(freshItem(id)!).sort(), parts.sort(), id); };
  has('sofa-3', 'frame', 'back', 'arms', 'cushions'); has('bed-double', 'cover'); has('bookshelf', 'frame', 'shelves'); has('plant', 'pot'); has('floor-lamp', 'shade');
  has('curtain', 'curtain'); has('fridge', 'body', 'doors');
  for (const { id } of CATALOG.filter(d => d.id !== 'own-model')) {
    const item = freshItem(id)!, parts = mainParts(item), all = usualOf(item);
    assert.ok(parts.length > 0, id); assert.deepEqual(parts.filter(part => !all.has(part)), [], id);
  }
  assert.deepEqual(mainParts(freshItem('own-model')!), [], 'a model brings its own colours');
});

test('a painted piece says its new colour', () => {
  const sofa = freshItem('sofa-3')!;
  assert.equal(colourOfPiece({ ...sofa, materials: { back: { materialId: 'fabric-linen', color: '#a15f52' }, frame: { materialId: 'fabric-linen', color: '#a15f52' }, arms: { materialId: 'fabric-linen', color: '#a15f52' }, cushions: { materialId: 'fabric-linen', color: '#a15f52' } } }), '#a15f52');
  assert.notEqual(colourOfPiece(sofa), '#a15f52');
});
