import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../testing.ts';
import { emptyDesign } from '../../design/types.ts';
import { setRoom } from '../../plan/edit.ts';
import { edgesOf } from '../../plan/outline.ts';
import { box, door, plan, room, twoRooms } from '../../plan/testing.ts';
import type { Plan } from '../../plan/types.ts';
import { answer, home, page, take, tell } from '../state.ts';
import { clearDesk, desk, followHome, pickUp } from './desk.ts';
import { ceilingOver, liftWindow, moveFromCorner, pullSize, setClear, sizeHeight, sizeOpening, typeSide, usualClear } from './sizes.ts';

const walls = { outer: 15, inner: 15 }, now = (): Plan => home.getState().plan, past = (): number => home.getState().past.length;
const said = () => page.getState().message;
followHome();
function open(of: Plan, selected: string): void {
  home.getState().openHome({ plan: of, designs: [emptyDesign('d', '')], pictures: {} });
  clearDesk(); tell(null); pickUp(selected);
}
/** The arm of the hall is between its own width and the room in its corner, and both were typed. */
const heldHall = (): Plan => plan({ walls, rooms: [room('hall', [[0, 0], [600, 0], [600, 150], [150, 150], [150, 500], [0, 500]], { use: 'entrance', typed: [0, 2] }), room('bed', box(165, 165, 600, 500))] });
const row = (): Plan => plan({ walls, rooms: [room('a', box(0, 0, 400, 300)), room('b', box(415, 0, 700, 300)), room('c', box(715, 0, 900, 300))] });

test('a typed size moves the rooms behind it, and says so', () => {
  open(row(), 'a');
  assert.equal(typeSide('a', 0, 420), true);
  assert.deepEqual(now().rooms.map(r => r.corners[0][0]), [0, 435, 735]); assert.equal(past(), 1);
  assert.deepEqual([said()?.key, said()?.values], ['draw.along.all', { k: 2, n: 20 }]); assert.equal(said()?.button?.key, 'bar.undo'); assert.notEqual(said()?.focus, true, 'the cursor stays in the field');
  typeSide('b', 0, 265); assert.deepEqual([said()?.key, said()?.values], ['draw.along', { room: 'Room 3', n: 20 }]);
});

test('a size that does not fit changes nothing, and it is known how much is too much', () => {
  // the corridor goes around the bathroom on three sides, so it cannot move along
  const corridor = room('corridor', [[0, 0], [150, 0], [150, 300], [400, 300], [400, 0], [550, 0], [550, 450], [0, 450]]);
  open(plan({ walls, rooms: [corridor, room('bath', box(165, 0, 385, 285), { use: 'bathroom' })] }), 'bath');
  const before = now();
  assert.equal(typeSide('bath', 0, 240), false);
  assert.equal(now(), before); assert.deepEqual(desk.getState().tooLong, { room: 'bath', side: 0, cm: 240, by: 20, hits: 'corridor', plan: before });
  assert.equal(typeSide('bath', 0, 220), true, 'what is said to fit does fit'); assert.equal(desk.getState().tooLong, null);
});

test('the tape in the card is one step, and says what has moved at its end', () => {
  open(row(), 'a');
  for (const cm of [402, 405, 409, 410]) pullSize('a', 0, cm, 'pull');
  assert.equal(said(), null); assert.equal(now().rooms[1].corners[0][0], 425);
  typeSide('a', 0, 410, 'pull');
  assert.equal(past(), 1); assert.equal(said()?.key, 'draw.along.all');
});

test('when typed sizes hold both walls, the button lets one of them change and takes the number, in one step', () => {
  open(heldHall(), 'hall');
  assert.equal(typeSide('hall', 4, 170), false);
  assert.deepEqual([said()?.key, said()?.values, past()], ['draw.typed.why', { n: '4.50' }, 0]);
  answer();
  assert.equal(edgesOf(now().rooms[0].corners)[4].length, 170); assert.deepEqual([now().rooms[0].typed, past()], [[0, 4], 1]);
});

test('a door is measured from its nearer corner, and this stays the corner while one types', () => {
  open(plan({ walls, rooms: [room('a', box(0, 0, 400, 300))], doors: [door('d', [20, 300], [110, 300])] }), 'd');
  assert.equal(moveFromCorner('d', 250), true, 'far beyond the middle'); assert.deepEqual([now().doors[0].from[0], now().doors[0].to[0]], [250, 340]);
  assert.equal(moveFromCorner('d', 43), true); assert.deepEqual([now().doors[0].from[0], now().doors[0].to[0]], [43, 133]);
  assert.equal(sizeOpening('d', 87), true); assert.deepEqual([now().doors[0].from[0], now().doors[0].to[0]], [43, 130], 'the measured distance stays');
});

test('a window keeps its place when it becomes wider, and does not run into the next one', () => {
  open(twoRooms(), 'view');
  assert.equal(sizeOpening('view', 150), true); assert.deepEqual([now().windows[0].from, now().windows[0].to], [[60, 0], [210, 0]]);
});

test('a clear width that is wider than the opening is not taken, and never changes the plan', () => {
  open(twoRooms(), 'between');
  const before = now();
  assert.equal(setClear('between', 97), false); assert.equal(now(), before);
  assert.equal(setClear('between', 84), true); assert.equal(now().doors[0].clearWidth, 84);
});

test('as long as nobody has measured it, a usual clear width is counted on', () => {
  assert.deepEqual([usualClear('swing', 87), usualClear('swing', 90), usualClear('swing', 140), usualClear('open', 100)], [75, 78, 124, 100]);
  // a narrow sliding door goes aside as a whole. A wide one has two panels, and one of them stays
  assert.deepEqual([usualClear('slide', 80), usualClear('slide', 119), usualClear('slide', 160)], [60, 99, 60]);
});

test('a window that is moved up keeps the height that somebody has measured', () => {
  open(twoRooms(), 'view');
  const view = () => { const { sill, top } = now().windows.find(w => w.id === 'view')!; return [sill, top]; }, [sill, top] = view();
  liftWindow('view', sill - 10); assert.deepEqual(view(), [sill - 10, top - 10]);
  sizeHeight('view', 100); assert.deepEqual(view(), [sill - 10, sill + 90], 'its lower edge stays');
  sizeHeight('between', 200); assert.equal(now().doors.find(d => d.id === 'between')?.height, 200); assert.equal(past(), 3);
});

test('nothing gets higher than the lower ceiling of the two rooms', () => {
  const of = twoRooms(); of.ceiling = 300; of.rooms[1].ceiling = 270;
  open(of, 'between');
  assert.deepEqual([ceilingOver(now(), ['left', 'right']), ceilingOver(now(), ['left', null])], [270, 300]);
});

test('a wider opening takes the clear width that did not fit before, in the same step', () => {
  open(twoRooms(), 'between');
  assert.equal(setClear('between', 97), false);
  assert.equal(sizeOpening('between', 110, undefined, 97), true);
  const { from, to, clearWidth } = now().doors.find(d => d.id === 'between')!;
  assert.deepEqual([Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]), clearWidth], [110, 97]); assert.equal(past(), 1);
});

test('the button of an older message does not bring back an older plan', () => {
  open(heldHall(), 'hall'); typeSide('hall', 4, 170);
  const { button } = said()!;
  take(setRoom(now(), 'bed', { name: 'Guests' })); button!.run();
  assert.equal(edgesOf(now().rooms[0].corners)[4].length, 170); assert.equal(now().rooms[1].name, 'Guests');
});
