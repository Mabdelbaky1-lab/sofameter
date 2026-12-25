import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layers, nextLayer } from './layers.ts';

test('the thing that came last lies on top, and when it goes the one below is on top again', () => {
  const pile = layers<string>(); assert.deepEqual(pile.fromTop(), []);
  const place = pile.add('place'), card = pile.add('card'), menu = pile.add('menu'); assert.deepEqual(pile.fromTop(), ['menu', 'card', 'place']);
  card(); assert.deepEqual(pile.fromTop(), ['menu', 'place']); card(); assert.deepEqual(pile.fromTop(), ['menu', 'place'], 'twice is not too often');
  menu(); assert.deepEqual(pile.fromTop(), ['place']); place(); assert.deepEqual(pile.fromTop(), []);
});

test('a card lies above its place although it was added first', () => {
  const pile = layers<string>(), place = nextLayer(), card = nextLayer();
  pile.add('card', card); pile.add('place', place); assert.deepEqual(pile.fromTop(), ['card', 'place']);
  pile.add('menu'); assert.deepEqual(pile.fromTop(), ['menu', 'card', 'place']);
});

test('somebody can go while all are asked', () => {
  const pile = layers<() => void>(), asked: string[] = [];
  pile.add(() => { asked.push('place'); });
  const card = pile.add(() => { asked.push('card'); card(); });
  for (const ask of pile.fromTop()) ask();
  assert.deepEqual(asked, ['card', 'place']); assert.equal(pile.fromTop().length, 1);
});
