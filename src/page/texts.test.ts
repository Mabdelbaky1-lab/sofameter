import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NAME } from '../name.ts';
import table from './texts.json' with { type: 'json' };
import { say, type Forms, type TextKey } from './texts.ts';
import { sizeField, sizeText } from '../units.ts';

const all = Object.entries(table) as [TextKey, Record<'en' | 'ar', string | Forms>][];
const sentences = (text: string | Forms): string[] => (typeof text === 'string' ? [text] : Object.entries(text).filter(([k]) => k !== 'by').map(([, v]) => v as string));
const places = (text: string | Forms): string => [...new Set(sentences(text).flatMap(s => s.match(/\{\w+\}/g) ?? []))].sort().join();
/** Arabic says "the piece was removed" without its name, because the verb would have to agree with it. */
const WITHOUT_NAME = ['menu.removed', 'draw.removed', 'furnish.removed', 'design.removed'];

test('every text stands in both languages, with the same values in it', () => {
  for (const [key, { en, ar }] of all) {
    for (const s of [...sentences(en), ...sentences(ar)]) assert.ok(s.trim() && s === s.trim(), key);
    if (!WITHOUT_NAME.includes(key)) assert.equal(places(en), places(ar), key);
  }
});

test('counted things have the right form', () => {
  const people = (n: number) => say('ar', 'majlis.people', { n });
  assert.deepEqual([2, 7, 16, 100].map(people), ['تتسع لشخصين تقريبًا', 'تتسع لنحو 7 أشخاص', 'تتسع لنحو 16 شخصًا', 'تتسع لنحو 100 شخص']);
  assert.equal(say('en', 'check.short', { n: 1 }), '1 cm is missing on this way');
  assert.equal(say('ar', 'check.near', { n: 2, k: 3 }), 'الفرق 2 سم، وهذا طبيعي لمسافة من 3 أجزاء.');
  assert.equal(say('en', 'check.near', { n: 1, k: 1 }), '1 cm apart. That is normal.');
});

test('the name of the tool is filled in, and a name that a person typed cannot turn a sentence around', () => {
  for (const lang of ['en', 'ar'] as const) assert.ok(say(lang, 'app.title').startsWith(`${NAME[lang]}: `));
  assert.equal(say('en', 'draw.join', { room: 'المطبخ' }), 'Add it to \u2068المطبخ\u2069');
});

test('a size reads the same in a field, on a sign and in a sentence', () => {
  assert.deepEqual((['m', 'cm', 'mm'] as const).map(unit => sizeField(520, unit)), ['5.20', '520', '5200']);
  for (const lang of ['en', 'ar'] as const) for (const unit of ['m', 'cm', 'mm'] as const) assert.equal(sizeText(520, unit, lang), `${sizeField(520, unit)} ${say(lang, `unit.${unit}`)}`);
});
