import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../testing.ts';
import { emptyDesign } from '../../design/types.ts';
import { homeOf } from '../../plan/derive.ts';
import { door, twoRooms } from '../../plan/testing.ts';
import { thingsOf } from '../things.ts';
import { kindOf, targetOf } from './kinds.ts';

const plan = twoRooms();
plan.doors.push(door('gap', [310, 200], [310, 240], { kind: 'open' }), door('glass', [310, 5], [310, 70], { kind: 'slide' }));
plan.checks = [{ id: 'long', from: [0, 60], to: [700, 60], cm: 702 }];

test('everything that can be drawn has a kind, and a gap without a door is a kind of its own', () => {
  const kinds = ['left', 'between', 'glass', 'gap', 'view', 'long', 'sofa'].map(id => kindOf(plan, id));
  assert.deepEqual(kinds, ['room', 'door', 'door', 'opening', 'window', 'check', null]);
});

test('it is selected under the same name as in the picture and in the list that is read out', () => {
  const home = homeOf(plan), listed = thingsOf({ home, design: emptyDesign('d', '') }, 'en').map(({ target }) => target);
  assert.deepEqual([...plan.rooms, ...plan.doors, ...plan.windows].map(({ id }) => targetOf(plan, id)), listed);
  assert.deepEqual(targetOf(plan, 'long'), { kind: 'surface', id: 'long.tape' });
  assert.equal(targetOf(plan, 'sofa'), null);
});
