import assert from 'node:assert/strict';
import { test } from 'node:test';
import './testing.ts';
import { ask, placeSeats, placeSized, roomInUse, sizeTyped, trySeats } from './question.ts';
import { go, home, openEmpty, page, tell, undo } from './state.ts';
import { freshItem } from '../core/store.ts';
import { emptyDesign } from '../design/types.ts';
import { twoRooms } from '../plan/testing.ts';

function open(more: { link?: boolean } = {}): void {
  tell(null); page.setState({ question: null, sized: null, majlisRoom: null });
  home.getState().openHome({ plan: twoRooms(), designs: [emptyDesign('d', '')], pictures: {} }, more);
}
const sofa = (): string => home.getState().addFurniture({ ...freshItem('sofa-3')!, position: [5, 0, 1.2] });
const question = () => page.getState().question;
const furniture = () => home.getState().design.furniture;

test('the question starts in the room that was used last, otherwise in the living room, otherwise in the largest one', () => {
  open(); assert.equal(roomInUse(), 'right');
  home.getState().select({ kind: 'surface', id: 'left.wall.north' }); home.getState().select(null); assert.equal(roomInUse(), 'left');
  ask(null); assert.deepEqual(question(), { item: null, name: null, size: { width: 0, depth: 0, height: 0 }, room: 'left' });
  const id = sofa(), [item] = furniture();
  ask(id);
  assert.equal(question()?.item, id); assert.equal(question()?.room, 'right'); assert.ok(question()?.name);
  assert.deepEqual(question()?.size, { width: Math.round(item.size[0] * 100), depth: Math.round(item.size[2] * 100), height: Math.round(item.size[1] * 100) });
  assert.equal(roomInUse(), 'right', 'a piece counts for the room it stands in');
  const { plan } = home.getState(); home.getState().setPlan({ ...plan, rooms: plan.rooms.map(r => ({ ...r, use: 'other' as const })) });
  home.getState().openHome(home.getState().homeFile()); assert.equal(roomInUse(), 'right', 'the largest one');
  openEmpty(); assert.equal(roomInUse(), null);
});

test('a size that is typed on the card changes the piece in the home, as one step', () => {
  open(); const id = sofa(), before = home.getState().past.length;
  ask(id);
  for (const width of [231, 232, 233]) sizeTyped({ width, depth: 96, height: 84 });
  assert.deepEqual(furniture()[0].size, [2.33, 0.84, 0.96]); assert.deepEqual(question()?.size, { width: 233, depth: 96, height: 84 });
  assert.equal(home.getState().past.length, before + 1);
  undo(); assert.equal(question()?.size.width, Math.round(furniture()[0].size[0] * 100), 'the card follows its piece'); assert.notEqual(question()?.size.width, 233);
});

test('the card follows its piece into another room, and goes with it', () => {
  open(); const id = sofa(); ask(id);
  home.getState().changeFurniture(id, { position: [1.5, 0, 1.2] }); assert.equal(question()?.room, 'left');
  home.getState().removeFurniture([id]); assert.equal(question(), null);
});

test('a piece from a shop: its sizes only live on the card, and then they belong to the next piece that is chosen', () => {
  open(); go('furnish'); ask(null);
  sizeTyped({ width: 210, depth: 0, height: 0 }); assert.equal(furniture().length, 0);
  sizeTyped({ width: 210, depth: 95, height: 88 }); assert.deepEqual(question()?.size, { width: 210, depth: 95, height: 88 });
  const room = question()!.room;
  placeSized();
  const { place, sized } = page.getState();
  assert.equal(question(), null); assert.equal(place, 'furnish'); assert.deepEqual(sized, { size: { width: 210, depth: 95, height: 88 }, room });
  ask(null); assert.equal(room, 'right'); placeSized('left'); assert.equal(page.getState().sized?.room, 'left', 'another room was chosen on the card');
});

test('majlis seats that are tried out do not change the home, and when they are wanted all of them are one step', () => {
  open(); page.setState({ majlisRoom: 'right' });
  const seat = { ...freshItem('majlis')!, id: 'seat-1', position: [4, 0, 0.4] as [number, number, number], rotationY: 90 }, seats = [seat, { ...seat, id: 'seat-2', position: [5, 0, 0.4] as [number, number, number] }];
  trySeats(seats);
  assert.equal(furniture().length, 0); assert.deepEqual(page.getState().tried, seats);
  placeSeats(seats);
  assert.equal(furniture().length, 2); assert.equal(home.getState().past.length, 1); assert.deepEqual(page.getState().tried, []); assert.equal(page.getState().majlisRoom, null);
  assert.ok(furniture().every(f => !f.id.startsWith('seat')), 'they get names of their own'); assert.equal(home.getState().selection, null, 'no single one of them is meant');
  undo(); assert.equal(furniture().length, 0);
});

test('new majlis seats take the place of those that stood there before', () => {
  open(); const table = sofa(), seat = { ...freshItem('majlis')!, id: 'seat', position: [4, 0, 0.4] as [number, number, number] };
  placeSeats([seat, seat]);
  const before = furniture().map(f => f.id).filter(id => id !== table);
  placeSeats([seat], before);
  assert.equal(furniture().length, 2); assert.ok(furniture().some(f => f.id === table) && !furniture().some(f => before.includes(f.id)));
  placeSeats([], furniture().map(f => f.id).filter(id => id !== table)); assert.deepEqual(furniture().map(f => f.id), [table], 'and they can be taken away without new ones');
});
