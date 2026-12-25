import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readNumber } from './numbers.ts';

test('prices and angles are read as people write them', () => {
  const read: [string, number | null][] = [
    ['1250', 1250], [' 1250 ', 1250], ['1,250', 1250], ['1.250', 1250], ['1 250', 1250], ['1,250.50', 1250.5], ['1.250,50', 1250.5], ['12,5', 12.5], ['12.5', 12.5],
    ['1,250,000', 1250000], ['0', 0], ['-15', -15], ['\u221215', -15], ['45\u00b0', 45], ['.5', 0.5],
    // the digits, the comma and the thousands sign of an Arabic keyboard
    ['\u0661\u0662\u0665\u0660', 1250], ['\u0661\u066c\u0662\u0665\u0660\u066b\u0665', 1250.5], ['\u06f4\u06f5', 45],
    ['', null], ['about 200', null], ['12-5', null], ['--5', null], ['1.2.3', null], ['Infinity', null], ['1e5', null],
  ];
  for (const [text, number] of read) assert.equal(readNumber(text), number, JSON.stringify(text));
});
