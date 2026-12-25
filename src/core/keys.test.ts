import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEYS } from './keys.ts';

test('the names in the browser storage never change', () => {
  assert.deepEqual(KEYS, { homes: 'home-plan', settings: 'home-plan-settings', files: 'home-plan-files-' });
});
