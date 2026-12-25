import '../testing.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { go, home, openSampleHome, undo } from '../state.ts';
import { currenciesFor, setCurrency } from './money.ts';

test('another currency is one step, and the prices stay', () => {
  openSampleHome('courtyard'); go('furnish');
  const { addFurniture } = home.getState(), id = addFurniture({ catalogId: 'armchair', position: [2, 0, 2], rotationY: 0, size: [0.9, 0.85, 0.95], price: 850 }), { past, revision } = home.getState();
  setCurrency('KWD');
  const now = home.getState();
  assert.equal(now.design.currency, 'KWD'); assert.equal(now.designs.find(d => d.id === now.active)!.currency, 'KWD'); assert.equal(now.past.length, past.length + 1); assert.ok(now.revision > revision, 'it is saved');
  assert.equal(now.design.furniture.find(f => f.id === id)!.price, 850); assert.equal(now.open.sample, undefined);
  setCurrency('KWD'); assert.equal(home.getState().past.length, past.length + 1, 'the same one is no step');
  undo(); assert.equal(home.getState().design.currency, 'SAR'); assert.equal(home.getState().design.furniture.find(f => f.id === id)!.price, 850);
});

test('the currencies around Riyadh come first, and a rare one from a file is not lost', () => {
  assert.equal(currenciesFor('SAR', 'en')[0].code, 'SAR'); assert.ok(currenciesFor('SAR', 'en').length >= 10);
  assert.ok(!currenciesFor('SAR', 'en').some(c => c.code === 'JPY')); assert.ok(currenciesFor('JPY', 'en').some(c => c.code === 'JPY'));
  for (const lang of ['en', 'ar'] as const) for (const { code, name } of currenciesFor('XYZ', lang)) { assert.ok(name.length > 0, code); if (code !== 'XYZ') assert.notEqual(name, code, `${code} has a name in ${lang}`); }
});
