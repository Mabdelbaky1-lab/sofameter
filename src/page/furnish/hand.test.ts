import '../testing.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FurnitureItem } from '../../design/types.ts';
import type { Studio } from '../../scene/studio.ts';
import type { Grip, Press } from '../pointer.ts';
import { answer, go, home, openSampleHome, page, setSettings, tell, view } from '../state.ts';
import { newPiece } from './add.ts';
import { clearDesk, desk } from './desk.ts';
import { chooseHand, holdHand, letGo, pickUp, turnHeld } from './hand.ts';

const start = (sample = 'courtyard'): void => { view.studio = null; openSampleHome(sample); go('furnish'); clearDesk(); tell(null); setSettings({ step: 0 }); };
const now = () => home.getState(), piece = (id: string): FurnitureItem => now().design.furniture.find(f => f.id === id)!;
const first = (catalogId: string): FurnitureItem => now().design.furniture.find(f => f.catalogId === catalogId)!;
const hitOf = (id: string): Press['hit'] => ({ target: piece(id) ? { kind: 'furniture', id } : { kind: 'surface', id }, point: [0, 0, 0], distance: 1 });
interface How { touch?: boolean; shift?: boolean; hit?: string }
/** At a point of the plan, in centimetres. */
const at = (x: number, y: number, { touch = false, shift = false, hit }: How = {}): Press => ({ x, y, point: [x, y], hit: hit ? hitOf(hit) : null, touch, shift });
/** Where the new piece on the pointer would stand now. */
const held = (): FurnitureItem | null => { const thing = desk.getState().held; return thing && 'item' in thing ? thing.at : null; };
const middleOf = ({ position: [x, , y] }: FurnitureItem): [number, number] => [Math.round(x * 100), Math.round(y * 100)];
function grab(id: string): { grip: Grip; from: [number, number] } {
  const from = middleOf(piece(id)), grip = chooseHand.press!(at(from[0] + 20, from[1] - 10, { hit: id }));
  return { grip: grip!, from };
}

test('a piece follows the pointer from the point where it was caught, and the whole way is one step', () => {
  start(); setSettings({ step: 1 });
  const chair = first('armchair'), { past } = now(), { grip, from: [x, y] } = grab(chair.id);
  for (const by of [10, 25, 40]) grip.move(at(x + 20 - by, y - 10 + 60));
  assert.deepEqual(middleOf(piece(chair.id)), [x - 40, y + 60]); grip.end(at(x - 20, y + 50));
  assert.equal(now().past.length, past.length + 1); assert.deepEqual(now().selection, { kind: 'furniture', id: chair.id }, 'what is moved is chosen');
  assert.equal(desk.getState().moved, 'y', 'it went further to the south than to the west');
});

/** Seen from the south, at an angle of 45 degrees: what stands higher seems to be farther to the north. */
const slanted = { mode: 'orbit', floorPoint: (x: number, y: number, height = 0) => [x / 100, y / 100 + height], wallPoint: () => null } as unknown as Studio;
test('a chosen piece that is stuck in another one can always be pulled out again, whichever of the two the eye meets first', () => {
  for (const studio of [null, slanted]) {
    start(); view.studio = studio;
    const chair = first('armchair'), shelf = piece(now().addFurniture({ ...newPiece('bookshelf')!, position: chair.position })); now().select({ kind: 'furniture', id: chair.id });
    const [x, y] = middleOf(chair), grip = chooseHand.press!(at(x, y, { hit: shelf.id, touch: true }))!;
    assert.equal(grip.moves, chair.id, 'a finger may move it: it is the chosen one'); grip.move(at(x + 100, y, { touch: true })); grip.end(at(x + 100, y, { touch: true }));
    assert.deepEqual(piece(shelf.id).position, shelf.position); assert.notEqual(piece(chair.id).position.join(), chair.position.join());
    // it is only stuck in one of them
    now().changeFurniture(chair.id, { position: chair.position });
    const rug = first('rug'); chooseHand.press!(at(x, y, { hit: rug.id }))!.move(at(x + 50, y)); assert.notEqual(piece(rug.id).position.join(), rug.position.join(), 'everything else is taken as always');
    // beside the chosen one the other one is meant
    now().select({ kind: 'furniture', id: chair.id });
    const beside = chooseHand.press!(at(x + 400, y, { hit: shelf.id }))!; beside.move(at(x + 450, y)); assert.notEqual(piece(shelf.id).position.join(), shelf.position.join());
  }
  view.studio = null;
});

test('the chosen piece can be caught anywhere inside its outline: between the legs of a table, and behind a wall', () => {
  for (const hit of ['living.floor', 'living.wall.north', undefined]) {
    start(); const table = first('coffee-table-round'), [x, y] = middleOf(table), press = () => chooseHand.press!(at(x + 20, y, { hit, touch: true }));
    assert.equal(press(), null, 'it is not chosen yet'); now().select({ kind: 'furniture', id: table.id });
    const grip = press()!; assert.equal(grip.moves, table.id); grip.move(at(x + 20, y - 100, { touch: true })); assert.ok(middleOf(piece(table.id))[1] < y - 50, `${hit}`);
    assert.equal(chooseHand.press!(at(x + 20, y + 300, { hit, touch: true })), null, 'beside it the picture turns');
  }
  // a click there does not mean "beside it" either
  start(); const table = first('coffee-table-round'), [x, y] = middleOf(table); now().select({ kind: 'furniture', id: table.id });
  assert.equal(chooseHand.click!(at(x + 20, y, { hit: 'living.floor' })), true); assert.equal(now().selection?.id, table.id);
});

test('given up in the middle it stands where it stood, and nothing is left to undo', () => {
  start(); const chair = first('armchair'), { past } = now(), { grip } = grab(chair.id);
  grip.move(at(200, 200)); grip.move(at(300, 250)); grip.cancel();
  assert.deepEqual(piece(chair.id).position, chair.position); assert.equal(now().past.length, past.length); assert.equal(now().future.length, 0);
});

test('a piece that is kept in place stays there, and the page says why and how to change it', () => {
  start(); const chair = first('armchair'); now().changeFurniture(chair.id, { locked: true });
  assert.equal(chooseHand.press!(at(...middleOf(chair), { hit: chair.id })), null, 'beside it the camera turns as always');
  now().select({ kind: 'furniture', id: chair.id });
  const { grip } = grab(chair.id); grip.move(at(200, 200)); grip.move(at(220, 200)); grip.end(at(220, 200));
  assert.deepEqual(piece(chair.id).position, chair.position); assert.equal(page.getState().message?.key, 'item.locked');
  answer(); assert.ok(!piece(chair.id).locked);
});

test('the toilet can be moved, too: it is part of the plan, and it is one step', () => {
  start(); const { home: built, past } = now(), toilet = built.fixtures.find(f => f.kind === 'toilet')!, room = built.roomsById.get(toilet.room!)!, [x0, y0, x1, y1] = room.bounds.map(v => v * 100);
  now().select({ kind: 'surface', id: `${toilet.id}.body` });
  const [fx, fy] = [(toilet.rect[0] + toilet.rect[2]) * 50, (toilet.rect[1] + toilet.rect[3]) * 50], grip = chooseHand.press!(at(fx, fy, { hit: `${toilet.id}.body` }))!;
  grip.move(at((x0 + x1) / 2, (y0 + y1) / 2)); grip.move(at(x1 - 30, (y0 + y1) / 2)); grip.end(at(x1 - 30, (y0 + y1) / 2));
  const moved = now().home.fixtures.find(f => f.id === toilet.id)!;
  assert.notEqual(moved.rect.join(), toilet.rect.join()); assert.equal(moved.room, toilet.room); assert.equal(now().past.length, past.length + 1);
});

test('walls and floors do not move, so the camera gets the press', () => {
  start(); assert.equal(chooseHand.press!(at(300, 300, { hit: 'living.floor' })), null); assert.equal(chooseHand.press!(at(300, 300)), null);
});

test('a click beside the chosen piece only lets go of it; only the next one opens the floor', () => {
  start(); now().select({ kind: 'furniture', id: first('armchair').id });
  assert.equal(chooseHand.click!(at(300, 300, { hit: 'living.floor' })), true); assert.equal(now().selection, null);
  assert.ok(!chooseHand.click!(at(300, 300, { hit: 'living.floor' })), 'now the usual thing happens: the floor is chosen');
  now().select({ kind: 'surface', id: 'living.floor' }); assert.ok(!chooseHand.click!(at(300, 300, { hit: 'living.wall.north' })), 'from the floor to a wall without a second click');
  now().select({ kind: 'furniture', id: first('armchair').id }); assert.ok(!chooseHand.click!(at(300, 300, { hit: first('rug').id })));
});

test('a tap chooses a piece, and with a mouse the page does that by itself', () => {
  start(); const chair = first('armchair');
  assert.equal(chooseHand.click!(at(...middleOf(chair), { touch: true, hit: chair.id })), true); assert.equal(now().selection!.id, chair.id);
  now().select(null); assert.ok(!chooseHand.click!(at(...middleOf(chair), { hit: chair.id }))); assert.equal(now().selection, null);
  assert.ok(!chooseHand.click!(at(300, 300, { touch: true, hit: 'living.floor' })));
});

test('a new piece hangs on the mouse, turns its back to the wall, and a click puts it down', () => {
  start(); const { past, home: built } = now(), [x0, y0, , y1] = built.roomsById.get('living')!.bounds.map(v => v * 100);
  pickUp(newPiece('chest')!); holdHand.hover!(at(x0 + 40, (y0 + y1) / 2));
  assert.equal(held()!.rotationY, 90, 'its back is at the west wall');
  assert.equal(now().past.length, past.length, 'nothing is added yet');
  turnHeld(90); assert.equal(held()!.rotationY, 180); holdHand.hover!(at(x0 + 42, (y0 + y1) / 2)); assert.equal(held()!.rotationY, 180, 'turned by hand it stays like that');
  holdHand.hover!(null); assert.equal(held(), null, 'outside of the picture it is not shown');
  assert.equal(holdHand.click!(at(300, 200)), true); assert.equal(now().past.length, past.length + 1); assert.equal(desk.getState().held, null);
});

test('three clicks with Shift are three pieces and three steps', () => {
  start(); const { past, design } = now();
  pickUp(newPiece('dining-chair')!);
  for (const x of [200, 300, 400]) holdHand.click!(at(x, 200, { shift: true }));
  assert.equal(now().past.length, past.length + 3); assert.equal(now().design.furniture.length, design.furniture.length + 3); assert.ok(desk.getState().held, 'it still hangs there');
});

test('a finger carries a new piece to its place', () => {
  start(); const { past } = now(); pickUp(newPiece('stool')!);
  const grip = holdHand.press!(at(200, 200, { touch: true }))!; assert.equal(grip.moves, null, 'something new may be moved by a finger');
  grip.move(at(260, 200, { touch: true })); grip.end(at(310, 220, { touch: true }));
  assert.equal(now().past.length, past.length + 1); assert.deepEqual(middleOf(now().design.furniture.at(-1)!), [310, 220]);
});

test('a picture hangs where the pointer is on the wall, and is moved from where it was caught', () => {
  start(); const { bounds: [x0, y0] } = now().home.roomsById.get('living')!, on = (x: number, height: number) => ({ wall: 'living.wall.north', point: [x0 + x, height, y0] as [number, number, number] });
  let spot: ReturnType<typeof on> | null = on(1.5, 1.6);
  view.studio = { wallPoint: () => spot, floorPoint: () => null } as unknown as Studio;
  pickUp(newPiece('art-frame')!); holdHand.hover!(at(0, 0));
  const { position, size } = held()!;
  assert.ok(Math.abs(position[0] - x0 - 1.5) < 0.006 && Math.abs(position[1] + size[1] / 2 - 1.6) < 0.006, `its middle is at the pointer: ${position}`);
  holdHand.click!(at(0, 0)); const { id } = now().selection!, hung = piece(id);
  spot = on(1.3, 1.8); const grip = chooseHand.press!(at(0, 0, { hit: id }))!; spot = on(1.6, 1.7); grip.move(at(5, 5)); grip.end(at(5, 5));
  const { position: [x, height] } = piece(id); assert.ok(Math.abs(x - hung.position[0] - 0.3) < 0.006 && Math.abs(height - hung.position[1] + 0.1) < 0.006, `${piece(id).position} from ${hung.position}`);
  view.studio = null;
});

test('a new basin follows the mouse as a part of the plan, and is one step', () => {
  start(); const { plan, past, home: built } = now(), [x0, y0, x1, y1] = built.roomsById.get('bathroom')!.bounds.map(v => v * 100), [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2];
  pickUp('basin'); holdHand.hover!(at(x, y0 + 30)); holdHand.hover!(at(x + 10, y0 + 30));
  assert.equal(now().plan.fixtures.length, plan.fixtures.length + 1); assert.equal(now().home.fixtures.at(-1)!.room, 'bathroom'); assert.equal(now().past.length, past.length + 1);
  holdHand.hover!(null); assert.equal(now().plan.fixtures.length, plan.fixtures.length, 'outside of the picture it is gone'); assert.equal(now().past.length, past.length);
  holdHand.click!(at(x, y)); assert.equal(now().past.length, past.length + 1); assert.equal(desk.getState().held, null);
  assert.equal(now().selection?.id, `${now().plan.fixtures.at(-1)!.id}.body`, 'and then it is chosen');
});

test('what hangs on the pointer can be let go, and nothing is left of it', () => {
  start(); const { plan, design, past } = now();
  pickUp(newPiece('stool')!); holdHand.hover!(at(300, 200)); letGo(); assert.equal(desk.getState().held, null); assert.equal(now().design, design);
  pickUp('toilet'); holdHand.hover!(at(300, 200)); letGo(); assert.equal(desk.getState().held, null); assert.equal(now().plan.fixtures.length, plan.fixtures.length); assert.equal(now().past.length, past.length);
});
