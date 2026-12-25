import '../testing.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clashes, placeItem } from '../../design/place.ts';
import type { FurnitureItem } from '../../design/types.ts';
import { roomAt } from '../../plan/derive.ts';
import { answer, go, home, openSampleHome, page, tell, undo } from '../state.ts';
import { chosenFixture, chosenPiece, copyChosen, moveChosen, removeChosen, resizeChosen, turnChosen } from './act.ts';
import { newPiece } from './add.ts';
import { clearDesk, desk } from './desk.ts';

const now = () => home.getState(), piece = (id: string): FurnitureItem => now().design.furniture.find(f => f.id === id)!, steps = (): number => now().past.length;
const start = (sample = 'courtyard'): void => { openSampleHome(sample); go('furnish'); clearDesk(); tell(null); };
const first = (catalogId: string): FurnitureItem => now().design.furniture.find(f => f.catalogId === catalogId)!;
let clock = 0;
/** The time some milliseconds later. */
const later = (ms: number): number => (clock += ms);
const choose = (id: string): void => { now().select({ kind: 'furniture', id }); };
/** The only piece of its room, at a point in metres. */
function alone(catalogId: string, x: number, y: number): string {
  now().removeFurniture(now().design.furniture.map(f => f.id));
  const { id: _, ...item } = placeItem(newPiece(catalogId)!, x, y, now().home, { snap: false });
  return now().addFurniture(item);
}

test('arrow keys: ten centimetres, one with Shift, and what follows quickly is one step', () => {
  start(); const id = alone('armchair', 3, 2), before = steps(), [x, , y] = piece(id).position;
  moveChosen('ArrowRight', false, 0, later(5000)); moveChosen('ArrowRight', false, 0, later(200)); moveChosen('ArrowDown', true, 0, later(100));
  assert.ok(Math.abs(piece(id).position[0] - x - 0.2) < 1e-9 && Math.abs(piece(id).position[2] - y - 0.01) < 1e-9); assert.equal(steps(), before + 1); assert.equal(desk.getState().moved, 'y');
  moveChosen('ArrowLeft', false, 0, later(5000)); assert.equal(steps(), before + 2, 'later it is another step');
  undo(); assert.ok(Math.abs(piece(id).position[0] - x - 0.2) < 1e-9);
});

test('a key that is held stops at the wall; a new press after a pause goes on into the next room', () => {
  start(); const { bounds } = now().home.roomsById.get('living')!, bed = now().home.roomsById.get('bedroom')!, id = alone('stool', (bed.bounds[0] + bed.bounds[2]) / 2, bounds[3] - 0.6);
  const room = (): string | undefined => { const [x, , y] = piece(id).position; return roomAt(now().home, x, y)?.id; };
  for (let i = 0; i < 30; i++) moveChosen('ArrowDown', false, 0, later(i ? 40 : 5000));
  assert.equal(room(), 'living', 'held'); for (let i = 0; i < 6; i++) moveChosen('ArrowDown', false, 0, later(300));
  assert.equal(room(), 'living', 'pressed quickly to be sure'); moveChosen('ArrowDown', false, 0, later(1500)); assert.equal(room(), 'bedroom');
});

test('kept in place it does not move, and the page says so', () => {
  start(); const chair = first('armchair'); now().changeFurniture(chair.id, { locked: true }); choose(chair.id);
  const before = steps();
  moveChosen('ArrowLeft', false, 0, later(5000)); assert.equal(page.getState().message?.key, 'item.locked'); turnChosen(90); assert.equal(steps(), before);
  answer(); moveChosen('ArrowLeft', false, 0, later(5000)); assert.ok(piece(chair.id).position[0] < chair.position[0]);
});

test('turning keeps a piece inside of the room, and after four turns it stands as before', () => {
  start(); const { bounds: [x0, y0] } = now().home.roomsById.get('living')!, id = alone('sofa-3', x0 + 3, y0 + 0.5), before = piece(id);
  assert.deepEqual(clashes(before, [before], now().home).filter(c => c.kind === 'wall'), []);
  turnChosen(90); assert.equal(piece(id).rotationY, (before.rotationY + 90) % 360); assert.deepEqual(clashes(piece(id), [piece(id)], now().home).filter(c => c.kind === 'wall'), [], 'not into the wall');
  turnChosen(90); turnChosen(90); turnChosen(90); assert.deepEqual(piece(id), before);
  turnChosen(15); assert.equal(piece(id).rotationY, (before.rotationY + 15) % 360);
});

test('what hangs on a wall does not turn', () => {
  start(); const { bounds: [x0, y0] } = now().home.roomsById.get('living')!, id = alone('art-frame', x0 + 3, y0 + 0.1), before = steps();
  turnChosen(90); assert.equal(steps(), before); assert.equal(piece(id).rotationY, 0);
});

test('a copy stands beside the first one, not in it, and is chosen', () => {
  start(); const id = alone('armchair', 3, 2); now().changeFurniture(id, { price: 700, locked: true });
  const before = steps(); copyChosen();
  const copy = chosenPiece()!; assert.notEqual(copy.id, id); assert.equal(copy.price, 700); assert.equal(copy.locked, undefined, 'the copy can be moved');
  assert.deepEqual(clashes(copy, now().design.furniture, now().home), []); assert.equal(steps(), before + 1); assert.equal(roomAt(now().home, copy.position[0], copy.position[2])?.id, 'living');
  copyChosen(); copyChosen(); assert.deepEqual(clashes(chosenPiece()!, now().design.furniture, now().home), []);
});

test('a copy of a lamp and of a picture has a place of its own, too', () => {
  start(); const { bounds: [x0, y0] } = now().home.roomsById.get('living')!;
  for (const [what, x, y] of [['art-frame', x0 + 3, y0 + 0.1], ['pendant', x0 + 3, y0 + 2]] as const) {
    const id = alone(what, x, y); copyChosen(); const copy = chosenPiece()!;
    assert.notEqual(copy.id, id); assert.ok(Math.hypot(copy.position[0] - piece(id).position[0], copy.position[2] - piece(id).position[2]) >= Math.min(...copy.size.slice(0, 1)) - 0.001, `${what}: ${copy.position}`);
  }
});

test('removed is not lost: the page says the name and offers "Undo"', () => {
  start(); const chair = first('armchair'), before = steps(); choose(chair.id); removeChosen();
  assert.equal(piece(chair.id), undefined); assert.equal(page.getState().message?.key, 'furnish.removed'); assert.equal(page.getState().message?.button?.key, 'bar.undo');
  answer(); assert.ok(piece(chair.id)); assert.equal(steps(), before);
});

test('the toilet: arrows move it, it turns by quarters, and removing it can be undone', () => {
  start(); const { fixtures } = now().home, toilet = fixtures.find(f => f.kind === 'toilet')!, rect = (): string => now().home.fixtures.find(f => f.id === toilet.id)!.rect.join();
  now().select({ kind: 'surface', id: `${toilet.id}.body` }); assert.equal(chosenFixture()!.id, toilet.id); assert.equal(chosenPiece(), undefined);
  const before = steps(), [x0, y0] = toilet.rect;
  for (const arrow of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'] as const) for (let i = 0; i < 4; i++) moveChosen(arrow, false, 0, later(i || arrow !== 'ArrowLeft' ? 100 : 5000));
  assert.equal(steps(), before + 1, 'one step for the whole way');
  const [x1, y1] = now().home.fixtures.find(f => f.id === toilet.id)!.rect, away = Math.hypot(x1 - x0, y1 - y0); assert.ok(away > 0.05 || rect() === toilet.rect.join());
  for (const [arrow, k, way] of [['ArrowLeft', 0, -1], ['ArrowRight', 0, 1], ['ArrowUp', 1, -1], ['ArrowDown', 1, 1]] as const) {
    const from = now().home.fixtures.find(f => f.id === toilet.id)!.rect, room = now().home.roomsById.get(toilet.room!)!.bounds; moveChosen(arrow, false, 0, later(5000));
    const to = now().home.fixtures.find(f => f.id === toilet.id)!.rect, went = ((to[k] + to[k + 2]) - (from[k] + from[k + 2])) / 2 * way, space = way > 0 ? room[k + 2] - from[k + 2] : from[k] - room[k];
    assert.ok(space < 0.01 ? Math.abs(went) < 0.5 : went > 0.005, `${arrow}: ${went} m, ${space} m were free`);
  }
  turnChosen(90); assert.notEqual(rect(), toilet.rect.join()); removeChosen(); assert.equal(now().home.fixtures.length, fixtures.length - 1); answer(); assert.equal(now().home.fixtures.length, fixtures.length);
});

/** Centimetres between the piece and the west wall, and between its back and the north wall, of the living room. */
const toWalls = (): [number, number] => { const { position: [x, , y], size: [w, , d] } = chosenPiece()!, [x0, y0] = now().home.roomsById.get('living')!.bounds; return [Math.round((x - w / 2 - x0) * 1e4) / 100, Math.round((y - d / 2 - y0) * 1e4) / 100]; };
/** The middle of a piece is kept in whole centimetres, so an odd size can miss the wall by half a one, and by no more. */
const touches = (gap: number): boolean => Math.abs(gap) <= 0.5;

test('a piece with its back to a wall stays there when it gets another size, and a pull is one step', () => {
  start(); alone('sofa-2', 3.5, 0.2); const [x] = chosenPiece()!.position, before = steps(); assert.equal(toWalls()[1], 0);
  resizeChosen('depth', 121); assert.equal(chosenPiece()!.size[2], 1.21); assert.ok(touches(toWalls()[1]), `${toWalls()}`);
  resizeChosen('depth', 70); assert.equal(toWalls()[1], 0, 'shorter again: no gap behind it'); assert.equal(steps(), before + 2);
  resizeChosen('width', 190); assert.equal(chosenPiece()!.position[0], x, 'with room on both sides it grows to both sides');
  for (const cm of [210, 260, 300, 180]) resizeChosen('width', cm, 'pull');
  assert.equal(chosenPiece()!.size[0], 1.8); assert.equal(chosenPiece()!.position[0], x); assert.equal(steps(), before + 4);
  resizeChosen('height', 95); assert.equal(chosenPiece()!.size[1], 0.95);
});

test('in a corner it grows and shrinks away from both walls, and a wide pull and back leaves it where it was', () => {
  start(); alone('chest', 0.2, 0.2); assert.deepEqual(toWalls(), [0, 0]);
  for (const cm of [141, 60]) { resizeChosen('width', cm); assert.ok(toWalls().every(touches), `${cm}: ${toWalls()}`); }
  alone('chest', 1, 0.2); const { position, size } = chosenPiece()!;
  for (const cm of [400, 700, size[0] * 100]) resizeChosen('width', Math.round(cm), 'there and back'); assert.deepEqual(chosenPiece()!.position, position);
});

test('what hangs on a wall keeps its height above the floor', () => {
  start(); alone('mirror', 3, 0); const { position } = chosenPiece()!;
  resizeChosen('width', 90); assert.deepEqual(chosenPiece()!.position, position); assert.equal(chosenPiece()!.size[0], 0.9);
});
