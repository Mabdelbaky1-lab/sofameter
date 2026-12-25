import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../testing.ts';
import { emptyDesign } from '../../design/types.ts';
import { checkResult } from '../../plan/checks.ts';
import { box, plan, room } from '../../plan/testing.ts';
import type { Plan } from '../../plan/types.ts';
import { say } from '../texts.ts';
import { home, page, tell, undo } from '../state.ts';
import { clearDesk, desk, followHome, selectedId } from './desk.ts';
import { giveTheRest, inSentence, isOpenAir, measureAll, tapeBetween, thickenWall, typeTape, whatFirst } from './longs.ts';

const walls = { outer: 15, inner: 15 }, now = (): Plan => home.getState().plan, past = (): number => home.getState().past.length;
followHome();
function open(of: Plan): void {
  home.getState().openHome({ plan: of, designs: [emptyDesign('d', '')], pictures: {} });
  clearDesk(); tell(null);
}
/** The home of the pictures: 5.20 m typed, a wall that is a guess, 2.70 m only drawn. */
const flat = (typed?: number[]): Plan => plan({
  walls,
  rooms: [room('living', box(0, 0, 520, 390), { use: 'living', typed: [0] }), room('kitchen', box(535, 0, 805, 390), { use: 'kitchen', typed }), room('bed', box(0, 405, 380, 745), { use: 'bedroom' })],
});

test('the whole width of the home is one button: the tape goes where the way is longest', () => {
  open(flat()); measureAll(0);
  const { tape, wanted } = desk.getState();
  assert.deepEqual([tape?.from, tape?.to, tape?.fits, wanted], [[0, 195], [805, 195], true, 'tape']); assert.equal(now().checks, undefined);
  measureAll(1); assert.deepEqual([desk.getState().tape?.from[1], desk.getState().tape?.to[1]], [0, 745]);
});

test('a tape touches the two walls that look at each other, and the far side of a wall only when it was pulled well past it', () => {
  const pulled = (from: number, to: number): string => { const tape = tapeBetween(flat(), [from, 200], [to, 200], 10); return `${tape?.from[0]} to ${tape?.to[0]}`; };
  assert.equal(pulled(4, 813), '0 to 805', 'the pointer is in the outer wall already');
  assert.equal(pulled(813, 4), '805 to 0');
  assert.equal(pulled(4, 533), '0 to 520', 'the wall between two rooms, seen from the left');
  assert.equal(pulled(800, 522), '805 to 535', 'and from the right');
  assert.equal(pulled(-30, 835), '-15 to 820', 'around the outer walls');
  assert.equal(pulled(4, 550), '0 to 535', 'a room and its wall');
  assert.equal(tapeBetween(flat(), [520, 200], [536, 200], 10), null, 'a wall alone is no way: how thick it is can be typed in the list of a longer one');
  assert.equal(tapeBetween(flat(), [0, 2000], [300, 2000], 10), null, 'there is no room');
});

test('a tape does not begin at the wall of another room, on the far side of the open air', () => {
  const apart = plan({ walls, rooms: [room('living', box(0, 0, 520, 390)), room('kitchen', box(590, 0, 860, 390))] });
  // its wall ends at 535, and that of the kitchen begins at 575
  for (const from of [529, 550, 576]) assert.deepEqual(tapeBetween(apart, [from, 200], [858, 200], 4), { from: [590, 200], to: [860, 200] }, `${from}`);
  assert.deepEqual(tapeBetween(apart, [2, 200], [581, 200], 4), { from: [0, 200], to: [520, 200] });
});

test('what the tape says makes it a long size, which is selected, and typing again changes it', () => {
  open(flat()); measureAll(0);
  assert.equal(typeTape(817), true);
  const [check] = now().checks!; assert.equal(check.cm, 817); assert.equal(selectedId(), check.id); assert.equal(desk.getState().tape, null); assert.equal(past(), 1);
  typeTape(815); assert.equal(now().checks!.length, 1); assert.equal(now().checks![0].cm, 815); assert.equal(past(), 2);
});

test('after the number was typed the cursor stays with it, but not on a phone, whose keyboard would cover the answer', () => {
  const wantedWith = (touch: boolean): unknown => { page.setState({ touch }); open(flat()); measureAll(0); desk.setState({ wanted: null }); typeTape(817); return desk.getState().wanted; };
  assert.deepEqual([wantedWith(true), wantedWith(false)], [null, 'tape']);
});

test('the rest goes to the only size that nobody typed', () => {
  open(flat()); measureAll(0); typeTape(817);
  giveTheRest(selectedId()!);
  assert.deepEqual(now().rooms[1].corners[2], [817, 390]); assert.equal(checkResult(now(), selectedId()!, [])?.state, 'same'); assert.equal(past(), 2);
  undo(); assert.deepEqual(now().rooms[1].corners[2], [805, 390]);
});

test('a wall gets the thickness that somebody has measured, and from then on it is no guess any more', () => {
  open(flat()); measureAll(0); typeTape(805);
  const id = selectedId()!;
  assert.equal(thickenWall(id, 1, 15), true); assert.deepEqual(desk.getState().typedWalls, [1]); assert.equal(past(), 1, 'the same number changes no plan');
  assert.equal(thickenWall(id, 1, 20), true); assert.deepEqual([now().rooms[1].corners[0][0], now().rooms[1].corners[1][0]], [540, 810], 'the kitchen keeps its size'); assert.deepEqual(desk.getState().typedWalls, [1]);
  assert.equal(page.getState().message?.key, 'draw.along');
});

test('what to measure first is said in a sentence', () => {
  const words = (of: Plan, cm: number, lang: 'en' | 'ar'): string => { open(of); measureAll(0); typeTape(cm); return whatFirst(now(), checkResult(now(), selectedId()!, [])!, lang); };
  assert.equal(words(flat(), 817, 'en'), say('en', 'check.first', { what: say('en', 'check.width', { room: 'the kitchen' }), why: say('en', 'check.why.drawn') }));
  assert.equal(words(flat(), 817, 'ar'), say('ar', 'check.first', { what: say('ar', 'check.width', { room: 'المطبخ' }), why: say('ar', 'check.why.drawn') }));
  assert.equal(words(flat([0]), 810, 'en'), say('en', 'check.first', { what: say('en', 'check.wall', { a: 'the living room', b: 'the kitchen' }), why: say('en', 'check.why.wall') }));
  assert.equal(words(flat([0]), 850, 'en'), say('en', 'check.first', { what: say('en', 'check.width', { room: 'the living room' }), why: say('en', 'check.why.longest') }));
});

test('two walls with open air between them are a space and not a thick wall', () => {
  const shaft = plan({ walls, rooms: [room('living', box(0, 0, 520, 390), { use: 'living', typed: [0] }), room('kitchen', box(640, 0, 910, 390), { use: 'kitchen', typed: [0] })] });
  open(shaft); measureAll(0); typeTape(915);
  const result = checkResult(now(), selectedId()!, [])!;
  assert.deepEqual(result.parts.map(isOpenAir), [false, true, false]);
  assert.equal(whatFirst(now(), result, 'en'), say('en', 'check.first', { what: say('en', 'draw.space.n', { a: 'the living room', b: 'the kitchen' }), why: say('en', 'check.why.drawn') }));
  assert.equal(isOpenAir({ kind: 'wall', between: ['a', 'b'], cm: 60, mark: 'guess' }), false, 'as thick as a wall may be');
});

test('a room in a sentence: "the kitchen", but a name of its own stays as it is', () => {
  const home = plan({ rooms: [room('a', box(0, 0, 300, 300), { use: 'kitchen' }), room('b', box(400, 0, 700, 300), { use: 'bedroom' }), room('c', box(800, 0, 1100, 300), { use: 'bedroom' }), room('d', box(1200, 0, 1500, 300), { use: 'guest', name: 'Sara’s room' })] });
  assert.deepEqual(['a', 'b', 'c', 'd'].map(id => inSentence(home, id, 'en')), ['the kitchen', 'bedroom 1', 'bedroom 2', 'Sara’s room']);
  assert.equal(inSentence(home, 'a', 'ar'), 'المطبخ');
});
