import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../testing.ts';
import { emptyDesign } from '../../design/types.ts';
import { box, plan, room, twoRooms } from '../../plan/testing.ts';
import type { Plan, Point } from '../../plan/types.ts';
import type { Press } from '../pointer.ts';
import { answer, home, openEmpty, page, tell, undo } from '../state.ts';
import { chooseTool, clearDesk, desk, followHome, pickUp, selectedId } from './desk.ts';
import { drawHand } from './hand.ts';

const walls = { outer: 15, inner: 15 }, now = (): Plan => home.getState().plan, said = (): string | undefined => page.getState().message?.key;
const corners = (id: string): Point[] => now().rooms.find(r => r.id === id)!.corners, past = (): number => home.getState().past.length;
followHome();
/** One pixel is one centimetre, so that points of the plan can be written as points of the window. */
function open(of: Plan | null): void {
  if (of) home.getState().openHome({ plan: of, designs: [emptyDesign('d', '')], pictures: {} }); else openEmpty();
  clearDesk(); tell(null); desk.setState({ view: { left: 0, top: 0, scale: 1 } });
}
interface How { touch?: boolean; shift?: boolean }
const at = ([x, y]: Point, { touch = false, shift = false }: How = {}): Press => ({ x, y, point: [x, y], hit: null, touch, shift });
const click = (point: Point, how?: How): void => { drawHand.press!(at(point, how))?.cancel(); drawHand.click!(at(point, how)); };
/** Pulls from the first point over the others to the last one, and lets go there. */
function drag(points: Point[], how?: How): boolean {
  const [from, ...on] = points, grip = drawHand.press!(at(from, how));
  if (!grip) return false;
  for (const point of on) grip.move(at(point, how));
  grip.end(at(on.at(-1)!, how));
  return true;
}

test('a rectangle becomes a room as soon as it is let go, and it is one step', () => {
  open(null);
  drag([[2, 3], [150, 100], [517, 388]]);
  assert.deepEqual(now().rooms.map(r => [r.use, r.corners[0], r.corners[2]]), [['living', [0, 0], [520, 390]]]);
  assert.equal(past(), 1); assert.equal(selectedId(), now().rooms[0].id); assert.equal(desk.getState().drawn, null);
});

test('while it is pulled nothing is built yet, and nothing is left of it when it is given up', () => {
  open(null);
  const grip = drawHand.press!(at([0, 0], { touch: true }))!;
  assert.equal(grip.moves, null, 'a finger may draw something new');
  grip.move(at([300, 200], { touch: true }));
  assert.deepEqual(desk.getState().drawn, { rect: [0, 0, 300, 200], corner: [300, 200], free: true, small: false, touch: true, held: true });
  assert.equal(now().rooms.length, 0);
  grip.cancel(); assert.equal(desk.getState().drawn, null); assert.equal(past(), 0);
});

test('a rectangle that is too small becomes nothing, and what to do is said', () => {
  open(null); drag([[0, 0], [30, 40]]);
  assert.equal(now().rooms.length, 0); assert.equal(said(), 'draw.further'); assert.equal(desk.getState().drawn, null);
});

test('a room can be drawn from inside of another one, and then it waits for an answer', () => {
  open(plan({ walls, rooms: [room('a', box(0, 0, 400, 300)), room('b', box(415, 0, 800, 300))] }));
  drag([[300, 200], [600, 500]]);
  assert.equal(now().rooms.length, 2); assert.deepEqual(desk.getState().drawn?.rect, [300, 200, 600, 500]); assert.equal(desk.getState().drawn?.held, false);
  click([200, 100]); assert.equal(desk.getState().drawn, null); assert.equal(selectedId(), 'a');
});

test('inside the selected room the same movement carries the room', () => {
  open(plan({ walls, rooms: [room('a', box(0, 0, 400, 300)), room('b', box(600, 0, 800, 300))] }));
  pickUp('b');
  assert.equal(drawHand.press!(at([700, 60], { touch: true }))!.moves, 'b');
  drag([[700, 60], [640, 90], [520, 64]]);
  assert.deepEqual(corners('b')[0], [415, 0], 'it joins the other one'); assert.equal(past(), 1); assert.equal(selectedId(), 'b');
  undo(); assert.deepEqual(corners('b')[0], [600, 0]);
});

test('the handle of a wall moves the wall and what is behind it, and that is one step', () => {
  open(twoRooms()); pickUp('left');
  drag([[300, 125], [280, 125], [245, 125], [261, 125]]);
  assert.deepEqual([corners('left')[1], corners('right')[0]], [[260, 0], [270, 0]]); assert.equal(past(), 1); assert.equal(desk.getState().pulledFrom, null);
  undo(); assert.deepEqual(corners('left')[1], [300, 0]);
});

test('a typed size holds its wall. This is said, with a button that lets it change', () => {
  open(plan({ walls, rooms: [room('a', box(0, 0, 400, 300), { typed: [0] }), room('b', box(415, 0, 800, 300))] })); pickUp('a');
  drag([[400, 150], [450, 150], [470, 150]]);
  assert.deepEqual(corners('a')[1], [400, 0]); assert.equal(past(), 0);
  assert.equal(said(), 'draw.typed.why'); assert.equal(page.getState().message?.values?.n, '4.00'); assert.equal(desk.getState().stays, 1);
  answer(); assert.equal(desk.getState().stays, null); assert.equal(now().rooms[0].typed, undefined);
  drag([[400, 150], [450, 150]]); assert.deepEqual(corners('a')[1], [450, 0]);
});

test('a click selects, and beside everything it lets go', () => {
  open(twoRooms());
  click([100, 200]); assert.equal(selectedId(), 'left'); assert.equal(desk.getState().tool, 'room');
  click([305, 120]); assert.equal(selectedId(), 'between'); assert.equal(desk.getState().tool, 'door');
  chooseTool('room'); click([100, 6]); assert.equal(selectedId(), 'view');
  click([1500, 900]); assert.equal(selectedId(), null); assert.equal(past(), 0);
});

test('a click on a tape brings the cursor into the field of this size, and does not select what lies below the tape', () => {
  open(plan({ walls, rooms: [room('a', box(0, 0, 400, 300)), room('above', box(0, -315, 400, -15))] })); pickUp('a');
  click([120, -38]); assert.equal(selectedId(), 'a'); assert.equal(desk.getState().wanted, 0);
  desk.setState({ wanted: null }); click([-38, 60]); assert.equal(desk.getState().wanted, 1);
  desk.setState({ wanted: null }); click([120, -80]); assert.equal(selectedId(), 'above'); assert.equal(desk.getState().wanted, null);
  open(plan({ walls, rooms: [room('hall', [[0, 0], [400, 0], [400, 200], [200, 200], [200, 400], [0, 400]])] })); pickUp('hall');
  click([438, 40], { touch: true }); assert.deepEqual([desk.getState().side, desk.getState().wanted], [1, 0]);
});

test('the dashed place on the empty mat is a button, too', () => {
  open(null); click([900, 900]); assert.equal(now().rooms.length, 0);
  click([200, 150]); assert.deepEqual(now().rooms[0].corners, box(0, 0, 400, 300));
});

test('with the tool Door a click puts one, a drag along the wall moves it, and beside it the picture moves', () => {
  open(plan({ walls, rooms: [room('a', box(0, 0, 400, 300)), room('b', box(415, 0, 800, 300))] }));
  chooseTool('door'); click([407, 150]);
  const { id, from, to } = now().doors[0];
  assert.deepEqual([from[1], to[1]], [105, 195]); assert.equal(selectedId(), id);
  drag([[407, 150], [402, 180], [410, 212]]);
  assert.deepEqual([now().doors[0].from[1], now().doors[0].to[1]], [165, 255], 'in steps of 5 cm from the corner'); assert.equal(past(), 2);
  drag([[407, 212], [404, 600]]); assert.equal(now().doors[0].to[1], 300, 'to the end of the wall and no further');
  assert.equal(drag([[200, 150], [300, 150]]), false);
});

test('with a mouse a door can be put on a wall and moved along it in one go, and that is one step', () => {
  open(plan({ walls, rooms: [room('a', box(0, 0, 400, 300)), room('b', box(415, 0, 800, 300))] })); chooseTool('door');
  drawHand.press!(at([407, 100]))!.cancel(); assert.equal(now().doors.length, 0, 'a press alone does nothing');
  drag([[407, 100], [404, 130], [409, 161]]);
  const [door] = now().doors; assert.deepEqual([door.from[1], door.to[1]], [115, 205]); assert.equal(selectedId(), door.id); assert.equal(past(), 1);
  undo(); assert.equal(now().doors.length, 0);
  assert.equal(drawHand.press!(at([407, 100], { touch: true })), null, 'a finger may want to move the picture');
});

test('a door that is pulled to another wall goes there', () => {
  open(twoRooms()); pickUp('between');
  drag([[305, 125], [200, 200], [150, 248]]);
  const [door] = now().doors; assert.deepEqual([door.from[1], door.to[1]], [250, 250]); assert.equal(past(), 1);
});

test('the ends of a window can be pulled, and so it becomes wider', () => {
  open(twoRooms()); pickUp('view');
  drag([[180, 0], [200, 4], [222, 9]]); assert.deepEqual([now().windows[0].from, now().windows[0].to], [[60, 0], [220, 0]]);
  drag([[60, 0], [31, 0]]); assert.deepEqual([now().windows[0].from, now().windows[0].to], [[30, 0], [220, 0]]);
  drag([[30, 0], [500, 0]]); assert.equal(now().windows[0].to[0] - now().windows[0].from[0], 20, 'but not turned round');
});

test('a finger only moves what is selected, a mouse takes the door that it points at', () => {
  open(twoRooms()); chooseTool('door');
  assert.equal(drawHand.press!(at([305, 125], { touch: true })), null);
  assert.equal(drawHand.press!(at([305, 125]))?.moves, 'between');
});

test('a long size goes from wall to wall, and waits for what the tape says', () => {
  open(twoRooms()); chooseTool('check');
  drag([[8, 70], [400, 90], [690, 74]]);
  const { tape, wanted } = desk.getState();
  assert.deepEqual([tape?.from[0], tape?.to[0], tape?.fits], [0, 700, true]); assert.equal(tape?.from[1], tape?.to[1]);
  assert.equal(wanted, 'tape'); assert.equal(now().checks, undefined, 'without a number it is not in the plan');
  drag([[900, 300], [1200, 310]]); assert.equal(desk.getState().tape, null); assert.equal(said(), 'draw.check.across');
});

test('where a click would put a door or a window is shown before', () => {
  open(twoRooms()); chooseTool('window');
  drawHand.hover!(at([500, 6])); assert.deepEqual(desk.getState().spot, { from: [425, 0], to: [575, 0], rooms: [null, 'right'] }); assert.equal(desk.getState().cursor, 'copy');
  drawHand.hover!(at([500, 120])); assert.equal(desk.getState().spot, null);
  drawHand.hover!(at([500, 6])); drawHand.hover!(null); assert.equal(desk.getState().spot, null);
});

test('the pointer shows what a press would do', () => {
  open(twoRooms()); pickUp('left');
  const over = (...points: Point[]): string[] => points.map(point => { drawHand.hover!(at(point)); return desk.getState().cursor; });
  assert.deepEqual(over([300, 130], [150, 251], [150, 60], [500, 60]), ['ew-resize', 'ns-resize', 'move', 'crosshair']);
  pickUp('view'); assert.deepEqual(over([120, 0], [61, 0], [305, 125], [150, 125]), ['grab', 'ew-resize', 'grab', 'default']);
});

test('what did not work is forgotten with the next press', () => {
  open(null); drag([[0, 0], [30, 40]]); assert.equal(said(), 'draw.further');
  drawHand.press!(at([0, 0])); assert.equal(said(), undefined);
});

test('the button that lets a typed size change knows the plan as it is when it is pressed', () => {
  open(plan({ walls, rooms: [{ ...room('a', box(0, 0, 400, 300)), typed: [0] }] })); pickUp('a');
  drag([[400, 150], [430, 150]]); assert.equal(said(), 'draw.typed.why');
  const { button } = page.getState().message!;
  drag([[500, 0], [800, 300]]); assert.equal(now().rooms.length, 2); assert.equal(said(), undefined);
  button!.run(); assert.equal(now().rooms.length, 2, 'the room that was drawn in the meantime is still there'); assert.deepEqual(now().rooms[0].typed ?? [], []);
});
