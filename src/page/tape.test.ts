import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marksAround, nextStep, pulledTo } from './tape.ts';

test('plus and minus go to the next full 10 cm in metres and to the next centimetre in centimetres', () => {
  assert.equal(nextStep(523, 'm', 1), 530);
  assert.equal(nextStep(523, 'm', -1), 520);
  assert.equal(nextStep(520, 'm', 1), 530);
  assert.equal(nextStep(520, 'm', -1), 510);
  assert.equal(nextStep(87, 'cm', 1), 88);
  assert.equal(nextStep(87, 'cm', -1), 86);
  assert.equal(nextStep(87, 'mm', 1), 88);
});

test('pulling the tape to the left makes the size longer, in steps that can be hit with a finger', () => {
  // one metre is 96 px long, one centimetre 5 px
  assert.equal(pulledTo(520, -96, 'm'), 620);
  assert.equal(pulledTo(520, 48, 'm'), 470);
  assert.equal(pulledTo(523, -1, 'm'), 525, 'a typed size snaps to the next 5 cm as soon as it is pulled');
  assert.equal(pulledTo(87, -10, 'cm'), 89);
  assert.equal(pulledTo(87, 12, 'cm'), 85);
});

test('a metre tape has a mark every 5 cm and a number every half metre', () => {
  const { thin, thick, numbers } = marksAround(500, 100, 'm');
  // 100 px to each side are 104 cm: from 3.96 to 6.04
  assert.deepEqual(numbers.map(n => n.text), ['4', '4.5', '5', '5.5', '6']);
  assert.deepEqual(numbers.map(n => n.small), [false, true, false, true, false]);
  assert.equal(numbers[2].x, 0, 'the size itself lies under the red line');
  assert.equal(thick.match(/M/g)?.length, 3);
  assert.equal(thin.match(/M/g)?.length, 41 - 3);
  assert.ok(thin.includes('46v-14') && thin.includes('46v-8'));
});

test('a centimetre tape has a mark for every centimetre and a number every ten', () => {
  const { thin, thick, numbers } = marksAround(87, 50, 'cm');
  assert.deepEqual(numbers.map(n => [n.text, n.x]), [['80', -35], ['90', 15]]);
  assert.equal(thick.match(/M/g)?.length, 2);
  assert.equal(thin.match(/M/g)?.length, 21 - 2);
  assert.deepEqual(marksAround(87, 50, 'mm').numbers.map(n => n.text), ['800', '900'], 'the same tape, counted in millimetres');
});

test('the tape begins at zero', () => {
  const { numbers } = marksAround(3, 100, 'cm');
  assert.equal(numbers[0].text, '0');
  assert.equal(numbers[0].x, -15);
});
