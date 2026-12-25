import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NAME, PAGE } from '../name.ts';
import { cardOf } from './card.ts';
import { say } from './texts.ts';

test('a link to the page shows both names, what it is for in both languages, and one picture', () => {
  const lines = cardOf('https://example.org/home/');
  const content = (name: string): string | undefined => lines.match(new RegExp(`property="${name}" content="([^"]*)"`))?.[1];
  for (const lang of ['en', 'ar'] as const) {
    assert.ok(content('og:title')?.includes(NAME[lang]));
    assert.ok(content('og:description')?.includes(say(lang, 'app.description')));
  }
  assert.equal(content('og:url'), 'https://example.org/home/');
  assert.equal(content('og:image'), 'https://example.org/home/preview.jpg');
});

test('without a public address there is no card', () => {
  assert.equal(cardOf(''), '');
  assert.match(PAGE, /^https:\/\/.+\/$/, 'messengers ask for the picture with a whole address');
});
