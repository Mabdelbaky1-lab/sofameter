import '../testing.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clashes } from '../../design/place.ts';
import type { FurnitureItem } from '../../design/types.ts';
import { roomAt } from '../../plan/derive.ts';
import { addRoom } from '../../plan/edit.ts';
import { FIXTURE_KINDS } from '../../plan/types.ts';
import { roomInUse } from '../question.ts';
import { go, home, openEmpty, openSampleHome, page } from '../state.ts';
import { add, newPiece, putDown } from './add.ts';
import { clearDesk, desk } from './desk.ts';

const start = (sample = 'courtyard'): void => { openSampleHome(sample); go('furnish'); clearDesk(); };
const chosen = (): FurnitureItem => { const { selection, design } = home.getState(); return design.furniture.find(f => f.id === selection!.id)!; };
const roomOf = ({ position: [x, , y] }: FurnitureItem): string | undefined => roomAt(home.getState().home, x, y)?.id;

test('a tap puts a piece into the room that is in use, selects it, and is one step', () => {
  start();
  const { past, design } = home.getState(), room = roomInUse();
  add('armchair');
  assert.equal(chosen().catalogId, 'armchair'); assert.equal(roomOf(chosen()), room);
  assert.equal(home.getState().past.length, past.length + 1); assert.equal(home.getState().design.furniture.length, design.furniture.length + 1);
});

test('after another room was chosen in the list, pieces stand there, and the list stays with it', () => {
  start(); desk.setState({ shelf: 'bedroom' });
  add('stool'); assert.equal(roomOf(chosen()), 'bedroom'); assert.equal(desk.getState().shelf, 'bedroom');
  home.getState().select({ kind: 'furniture', id: home.getState().design.furniture.find(f => roomOf(f) === 'living')!.id });
  assert.equal(desk.getState().shelf, null, 'whoever clicks into another room is done with this one');
});

test('a kind of room that this home does not have only changes the list', () => {
  start('studio'); desk.setState({ shelf: 'kind:bedroom' });
  const room = roomInUse(); add('bed-single'); assert.equal(roomOf(chosen()), room); assert.equal(desk.getState().shelf, 'kind:bedroom');
});

test('after "Place it in" the next piece has the three sizes and stands in that room, and the one after it is a usual one again', () => {
  start(); page.setState({ sized: { size: { width: 231, depth: 97, height: 84 }, room: 'bedroom' } });
  assert.deepEqual(newPiece('sofa-3')!.size, [2.31, 0.84, 0.97]);
  add('sofa-3'); assert.deepEqual(chosen().size, [2.31, 0.84, 0.97]); assert.equal(roomOf(chosen()), 'bedroom'); assert.equal(page.getState().sized, null);
  add('sofa-3'); assert.notEqual(chosen().size[0], 2.31);
});

test('what is built in goes to the room where people have it, to a free place at a wall', () => {
  for (const kind of FIXTURE_KINDS) {
    start('family');
    // the bathrooms of the sample are full, so a second bathtub gets a room of its own
    if (kind === 'bathtub') home.getState().editPlan(addRoom(home.getState().plan, { use: 'bathroom', corners: [[2000, 0], [2300, 0], [2300, 300], [2000, 300]] }));
    const { plan, past } = home.getState(); add(kind);
    const now = home.getState(), fixture = now.plan.fixtures.at(-1)!, [w, d] = fixture.size, x = (fixture.corner[0] + w / 2) / 100, y = (fixture.corner[1] + d / 2) / 100, room = roomAt(now.home, x, y)!;
    assert.equal(now.plan.fixtures.length, plan.fixtures.length + 1, kind); assert.equal(now.past.length, past.length + 1);
    assert.equal(room.use, kind === 'kitchen-sink' ? 'kitchen' : 'bathroom', kind);
    assert.ok(now.selection?.kind === 'surface' && now.selection.id.startsWith(`${fixture.id}.`));
    const body: FurnitureItem = { id: '', catalogId: 'base-cabinet', position: [x, room.floorLevel, y], rotationY: 0, size: [w / 100, 0.8, d / 100] };
    const { fixtures } = now.home, others = { ...now.home, fixtures: fixtures.filter(f => f.id !== fixture.id) };
    assert.deepEqual(clashes(body, now.design.furniture, others), [], `${kind} stands free`);
  }
});

test('when no wall is free it comes to the right room all the same, where it can be moved', () => {
  start(); const bath = home.getState().home.rooms.find(r => r.use === 'bathroom')!;
  add('bathtub'); const fixture = home.getState().home.fixtures.at(-1)!;
  assert.equal(fixture.kind, 'bathtub'); assert.equal(fixture.room, bath.id);
});

test('without a room there is no place for furniture, and the page says what comes first', () => {
  openEmpty(); go('furnish'); add('armchair'); add('toilet');
  assert.equal(home.getState().design.furniture.length, 0); assert.equal(home.getState().plan.fixtures.length, 0); assert.equal(page.getState().message?.key, 'mode.first');
});

test('a piece from the pointer stays where it was put down, and with Shift the next one hangs there', () => {
  start(); const item = newPiece('stool')!, at = (x: number): FurnitureItem => ({ ...item, position: [x, 0, 1.5] }), { past } = home.getState();
  desk.setState({ held: { item, at: at(2) } }); putDown(true);
  assert.deepEqual(home.getState().design.furniture.at(-1)!.position, [2, 0, 1.5]); assert.deepEqual(desk.getState().held, { item, at: null });
  assert.equal(home.getState().selection, null, 'the next one is in the hand, so nothing is chosen');
  desk.setState({ held: { item, at: at(3) } }); putDown(true); desk.setState({ held: { item, at: at(4) } }); putDown(false);
  assert.equal(home.getState().past.length, past.length + 3, 'three pieces are three steps'); assert.equal(desk.getState().held, null);
  desk.setState({ held: { item, at: null } }); putDown(false); assert.equal(home.getState().past.length, past.length + 3, 'beside the picture nothing is put down');
});
