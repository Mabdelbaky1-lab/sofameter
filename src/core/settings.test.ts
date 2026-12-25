import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepSettings, loadSettings } from './settings.ts';

/** The few things of a browser that the settings need. */
function browser(kept: string | null, language = 'en-GB', search = ''): { kept: string | null } {
  const box = { kept }, set = (name: string, value: unknown): void => { Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); };
  set('window', { matchMedia: () => ({ matches: false }) }); set('navigator', { languages: [language], language }); set('location', { search });
  set('localStorage', { getItem: () => box.kept, setItem: (_: string, text: string) => { box.kept = text; } });
  return box;
}

test('without settings the page speaks the language of the browser, and what is kept comes back', () => {
  browser(null); assert.equal(loadSettings().lang, 'en');
  const box = browser(null, 'ar-SA'), first = loadSettings();
  assert.equal(first.lang, 'ar'); assert.equal(first.walk.eye, 160);
  assert.equal(first.walls, 'low', 'the first look goes over the walls into the rooms');
  const mine = { ...first, units: 'cm' as const, step: 5, map: false, favourites: { items: ['armchair'], materials: ['terrazzo'] }, colours: ['#a1b2c3'], walk: { ...first.walk, way: 'game' as const, eye: 171 } };
  assert.ok(keepSettings(mine)); assert.deepEqual(loadSettings(), mine); assert.ok(box.kept);
  browser(box.kept, 'ar-SA', '?lang=en'); assert.equal(loadSettings().lang, 'en', 'the address wins');
});

test('damaged or foreign settings never harm the page', () => {
  browser(null); const usual = loadSettings();
  for (const text of ['', '{', '[]', 'null', '7', '{"walk":null,"favourites":7,"colours":{"0":"#ffffff"},"step":"5","units":"mile"}', '{"walk":{"eye":1e9,"speed":-1,"body":"x"},"favourites":{"items":[1,null]},"colours":["red","url(x)"]}']) {
    browser(text); assert.deepEqual(loadSettings(), usual, text);
  }
});
