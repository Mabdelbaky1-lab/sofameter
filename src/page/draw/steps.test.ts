import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../testing.ts';
import { emptyDesign } from '../../design/types.ts';
import { box, door, plan, room, twoRooms } from '../../plan/testing.ts';
import type { Plan } from '../../plan/types.ts';
import { home, openEmpty, page, tell, undo } from '../state.ts';
import { chooseTool, clearDesk, desk, followHome, pickUp, selectedId } from './desk.ts';
import { addNextRoom, addOpeningTo, buildRoom, nudge, offers, putOpening, removeSelected, takeOffer } from './steps.ts';

const walls = { outer: 15, inner: 15 }, now = (): Plan => home.getState().plan, said = (): string | undefined => page.getState().message?.key;
followHome();
function open(of: Plan | null): void {
  if (of) home.getState().openHome({ plan: of, designs: [emptyDesign('d', '')], pictures: {} }); else openEmpty();
  clearDesk(); tell(null);
}
const past = (): number => home.getState().past.length;

test('the first room is a living room, and the button puts the next ones beside it, each one selected with the cursor in its width', () => {
  open(null);
  addNextRoom(); addNextRoom();
  assert.deepEqual(now().rooms.map(r => [r.use, r.corners[0], r.corners[2]]), [['living', [0, 0], [400, 300]], ['other', [415, 0], [815, 300]]]);
  assert.equal(selectedId(), now().rooms[1].id); assert.equal(desk.getState().wanted, 0); assert.equal(past(), 2);
});

test('a rectangle beside a hall becomes its corner with one click and one step', () => {
  open(plan({ walls, rooms: [room('hall', box(0, 0, 400, 120), { use: 'entrance' })] }));
  buildRoom([0, 135, 120, 400]);
  assert.equal(now().rooms.length, 2);
  const [offer] = offers(now(), desk.getState());
  assert.deepEqual([offer.room, offer.how], ['hall', 'add']);
  takeOffer(offer);
  assert.deepEqual(now().rooms.map(r => r.corners), [[[0, 0], [400, 0], [400, 120], [120, 120], [120, 400], [0, 400]]], 'the wall between went with it');
  assert.equal(selectedId(), 'hall'); assert.equal(said(), undefined, 'the drawn room was never one that somebody misses');
  undo(); assert.equal(now().rooms.length, 2); undo(); assert.equal(now().rooms.length, 1);
});

test('of several rooms beside it, those that often have a corner are named first', () => {
  const home = plan({ walls, rooms: [room('bed', box(0, 405, 380, 745), { use: 'bedroom' }), room('kitchen', box(535, 0, 805, 390), { use: 'kitchen' }), room('living', box(0, 0, 520, 390), { use: 'living' })] });
  open(home); buildRoom([395, 405, 610, 645]);
  assert.deepEqual(offers(now(), desk.getState()).map(o => o.room), ['living', 'bed', 'kitchen'], 'after them the ones with the longer wall');
  // on top of a room it is clear which one is meant
  open(home); desk.setState({ drawn: { rect: [300, 300, 420, 700], corner: [420, 700], free: false, small: false, touch: false, held: false } });
  assert.equal(offers(now(), desk.getState())[0].room, 'bed');
});

test('this is offered only as long as nothing else has happened', () => {
  open(plan({ walls, rooms: [room('hall', box(0, 0, 400, 120))] }));
  buildRoom([0, 135, 120, 400]); const drawn = selectedId()!;
  assert.equal(offers(now(), desk.getState()).length, 1);
  nudge(0, 10); assert.equal(offers(now(), desk.getState()).length, 0);
  undo(); assert.equal(now().rooms.some(r => r.id === drawn), true); assert.equal(offers(now(), desk.getState()).length, 1, 'taken back, it is as it was');
});

test('a rectangle that lies on a room waits, and can be added to it or cut out of it', () => {
  open(plan({ walls, rooms: [room('big', box(0, 0, 500, 400))] }));
  desk.setState({ drawn: { rect: [300, 250, 700, 500], corner: [700, 500], free: false, small: false, touch: false, held: true } });
  assert.equal(offers(now(), desk.getState()).length, 0, 'not while it is pulled');
  desk.setState(d => ({ drawn: { ...d.drawn!, held: false } }));
  const both = offers(now(), desk.getState());
  assert.deepEqual(both.map(o => [o.room, o.how]), [['big', 'add'], ['big', 'cut']]);
  takeOffer(both[1]);
  assert.equal(now().rooms[0].corners.length, 6); assert.equal(desk.getState().drawn, null); assert.equal(past(), 1);
});

test('an opening goes where the click was made, and where there is no place this is said, with what to do', () => {
  open(twoRooms());
  putOpening('window', [500, 4], 30); assert.equal(desk.getState().tool, 'window'); assert.equal(selectedId(), now().windows.at(-1)!.id);
  assert.deepEqual([now().windows.at(-1)!.sill, now().windows.at(-1)!.top], [90, 210]);
  putOpening('opening', [100, 250], 30); assert.deepEqual([now().doors.at(-1)!.kind, now().doors.at(-1)!.height], ['open', 210]);
  const before = now();
  putOpening('door', [150, 125], 30); assert.equal(said(), 'draw.nowall');
  putOpening('window', [305, 220], 20); assert.equal(said(), 'draw.inner');
  assert.equal(now(), before);
});

test('without pointing, a door goes to a room that has none yet, and a window into an outer wall', () => {
  open(plan({ walls, rooms: [room('a', box(0, 0, 400, 300)), room('b', box(415, 0, 800, 300)), room('c', box(0, 315, 400, 600))], doors: [door('ab', [415, 100], [415, 190])] }));
  addOpeningTo('a', 'door');
  const { rooms } = home.getState().home.doorsById.get(selectedId()!)!;
  assert.deepEqual([...rooms].sort(), ['a', 'c']); assert.equal(desk.getState().wanted, 0, 'the cursor goes into its width');
  // on a phone the keyboard would cover the plan, and nobody would see where the window is
  clearDesk(); page.setState({ touch: true }); addOpeningTo('a', 'window'); assert.equal(desk.getState().wanted, null); page.setState({ touch: false });
  addOpeningTo('a', 'window');
  const [first, second] = now().windows.map(w => home.getState().home.windowsById.get(w.id)!);
  assert.ok(first.rooms.includes(null) && second.rooms.includes(null)); assert.notEqual(first.axis, second.axis, 'the second one into another wall');
});

test('arrow keys move a room, and one press after the other is one step for undo', () => {
  open(plan({ walls, rooms: [room('a', box(0, 0, 400, 300)), room('b', box(500, 0, 800, 300))] }));
  pickUp('b');
  nudge(-10, 0); nudge(-10, 0); nudge(0, 1);
  assert.deepEqual(now().rooms[1].corners[0], [480, 1]); assert.equal(past(), 1);
  for (let i = 0; i < 12; i++) nudge(-10, 0);
  assert.deepEqual(now().rooms[1].corners[0], [415, 1], 'it stops one wall away from the other room');
  nudge(10, 0); assert.deepEqual(now().rooms[1].corners[0], [425, 1]);
  undo(); assert.deepEqual(now().rooms[1].corners[0], [500, 0]);
  nudge(10, 0); assert.equal(past(), 1, 'a new step after that');
});

test('arrow keys move a door along its wall, as far as the wall goes', () => {
  open(twoRooms()); pickUp('between');
  nudge(0, -10); nudge(10, 0); assert.deepEqual(now().doors[0].from, [310, 70]);
  for (let i = 0; i < 9; i++) nudge(0, -10);
  assert.deepEqual([now().doors[0].from, now().doors[0].to], [[310, 0], [310, 90]]); assert.equal(said(), undefined);
  nudge(0, 10); assert.deepEqual(now().doors[0].from, [310, 10], 'and back again at once'); assert.equal(past(), 1);
  pickUp('view'); nudge(1, 0); assert.deepEqual(now().windows[0].from, [61, 0]);
});

test('removing never asks, and says by name what is gone', () => {
  open(twoRooms());
  pickUp('view'); removeSelected();
  assert.equal(now().windows.length, 0); assert.equal(page.getState().message?.key, 'draw.gone'); assert.equal(page.getState().message?.values?.name, 'Kitchen window');
  pickUp('left'); removeSelected();
  assert.equal(page.getState().message?.key, 'draw.removed'); assert.equal(page.getState().message?.values?.name, 'Kitchen'); assert.equal(page.getState().message?.button?.key, 'bar.undo');
  assert.equal(page.getState().message?.lines?.length, 1, 'and that the door between the rooms went, too');
  assert.equal(selectedId(), null);
  chooseTool('room'); removeSelected(); assert.equal(now().rooms.length, 1, 'nothing is selected, so nothing goes');
});
