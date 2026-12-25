import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homeOf } from '../../plan/derive.ts';
import { emptyPlan, type Plan } from '../../plan/types.ts';
import { doorAhead } from './ahead.ts';

const NORTH = 0, EAST = 90, SOUTH = 180, WEST = 270;

/** Two rooms beside each other. The door between them and a wide sliding door to the south meet in a corner of the left one. */
const plan: Plan = {
  ...emptyPlan(),
  rooms: [
    { id: 'left', use: 'living', corners: [[0, 0], [400, 0], [400, 400], [0, 400]] },
    { id: 'right', use: 'bedroom', corners: [[410, 0], [800, 0], [800, 400], [410, 400]] },
  ],
  doors: [
    { id: 'between', kind: 'swing', from: [400, 300], to: [400, 390], height: 210, hinge: 'from', opens: 'west' },
    { id: 'garden', kind: 'slide', from: [90, 400], to: [390, 400], height: 210, hinge: 'from', opens: 'south' },
    { id: 'arch', kind: 'open', from: [100, 0], to: [200, 0], height: 210, hinge: 'from', opens: 'north' },
  ],
};
const home = homeOf(plan), ahead = (at: [number, number], look: number, room: string | null) => doorAhead(home, { at, look, room });

test('the plan of this test is as it was meant', () => {
  assert.deepEqual(home.doors.map(d => [d.id, d.kind]).sort(), [['arch', 'open'], ['between', 'swing'], ['garden', 'slide']]);
  assert.deepEqual([...home.doorsById.get('between')!.rooms].sort(), ['left', 'right']);
});

test('the door in front of the walker is found, from both sides', () => {
  assert.equal(ahead([280, 290], EAST, 'left'), 'between');
  assert.equal(ahead([520, 345], WEST, 'right'), 'between');
});

test('it has to be close, and in the middle of what he sees', () => {
  assert.equal(ahead([100, 290], EAST, 'left'), null, 'three metres away');
  assert.equal(ahead([280, 290], NORTH, 'left'), null, 'the door is at his side');
  assert.equal(ahead([280, 290], WEST, 'left'), null, 'the door is in his back');
});

test('a wide door counts over its whole width, and the closer one of two wins', () => {
  assert.equal(ahead([110, 300], SOUTH, 'left'), 'garden');
  assert.equal(ahead([370, 300], 200, 'left'), 'garden');
  assert.equal(ahead([320, 300], 135, 'left'), 'between');
  assert.equal(ahead([250, 330], 135, 'left'), 'garden');
});

test('nobody opens the door of another room through a wall', () => {
  assert.equal(ahead([460, 370], 215, 'left'), 'garden', 'without the wall it would be close enough');
  assert.equal(ahead([460, 370], 215, 'right'), null);
  assert.equal(ahead([150, 60], NORTH, 'left'), null, 'a doorway without a door has nothing to open');
});

test('whoever stands on the threshold belongs to no room, and still closes the door', () => {
  assert.equal(ahead([405, 345], NORTH, null), 'between');
});
