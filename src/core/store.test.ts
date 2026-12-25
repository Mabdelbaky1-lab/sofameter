import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addRoom, moveWall, remove, rectCorners, resizeRoom, setRoom } from '../plan/edit.ts';
import { roomOf, wallOf } from '../plan/settle.ts';
import { someHomes, twoRooms } from '../plan/testing.ts';
import { typeSize } from '../plan/typed.ts';
import { emptyDesign, type FurnitureItem } from '../design/types.ts';
import { readHome, writeHome } from '../design/file.ts';
import { CATALOG, standOf } from '../furniture/catalog.ts';
import { placeItem } from '../design/place.ts';
import { createHomeStore, freshItem, newGesture } from './store.ts';

const open = () => createHomeStore({ plan: twoRooms(), designs: [emptyDesign('one', ''), emptyDesign('two', 'B')], pictures: {} });
const put = (catalogId: string, x: number, y: number, turn = 0): Omit<FurnitureItem, 'id'> => ({ ...freshItem(catalogId)!, position: [x, 0, y], rotationY: turn });
/** What can be seen and saved. */
const look = (store: ReturnType<typeof open>) => writeHome(store.getState().homeFile());

test('undo and redo go through plan, furniture and paint in order', () => {
  const store = open(), s = store.getState, views = [look(store)];
  const step = (run: () => unknown) => { run(); views.push(look(store)); };
  step(() => s().addFurniture(put('armchair', 5, 1)));
  step(() => s().paintSurfaces(['right.floor', 'left.floor'], { materialId: 'terrazzo' }));
  step(() => assert.ok(s().editPlan(resizeRoom(s().plan, 'right', { width: 450 })).ok));
  step(() => s().applyStyle('warm'));
  step(() => s().addDesign('C', true));
  step(() => s().removeFurniture([s().design.furniture[0].id]));
  step(() => s().switchDesign('one'));
  for (let i = views.length - 2; i >= 0; i--) { assert.ok(s().undo()); assert.equal(look(store), views[i], `after undo to ${i}`); }
  assert.equal(s().undo(), null);
  for (let i = 1; i < views.length; i++) { assert.ok(s().redo()); assert.equal(look(store), views[i], `after redo to ${i}`); }
  assert.equal(s().redo(), null);
  s().undo(); s().setLight('night');
  assert.equal(s().redo(), null, 'a new step ends the way forward');
});

test('dragging a wall is one step, and furniture that was pushed aside comes back', () => {
  const store = open(), s = store.getState;
  const id = s().addFurniture(put('bookshelf', 6.82, 1, 270)), at = () => s().design.furniture[0].position[0];
  const edge = s().home.facesById.get('right.wall.east')!.edge, start = s().plan, gesture = newGesture(), steps = s().past.length;
  for (const by of [-20, -60, -120, -60, 40]) {
    const result = s().editPlan(moveWall(start, 'right', edge, by), { gesture });
    assert.ok(result.ok); assert.deepEqual(result.moved, [id]);
    assert.equal(Math.round(at() * 100), 682 + by, `the bookcase stays at its wall (${by})`);
  }
  assert.equal(s().past.length, steps + 1);
  s().editPlan(moveWall(start, 'right', edge, 0), { gesture });
  assert.equal(Math.round(at() * 100), 682);
  s().undo();
  assert.equal(s().plan, start);

  // a chair in the middle of the room is pushed by the wall, and is back in its old place when the wall goes back
  const chair = s().addFurniture(put('armchair', 5.5, 1.2)), x = () => s().design.furniture.find(f => f.id === chair)!.position[0], second = newGesture();
  s().editPlan(moveWall(start, 'right', edge, -180), { gesture: second });
  assert.ok(x() < 4.9, `the chair was pushed to ${x()}`);
  s().editPlan(moveWall(start, 'right', edge, -20), { gesture: second });
  assert.equal(x(), 5.5);
});

test('a plan with errors is refused and changes nothing', () => {
  const store = open(), s = store.getState, before = s();
  const result = s().editPlan(addRoom(s().plan, { use: 'study', corners: rectCorners([200, 0, 500, 200]) }));
  assert.equal(result.ok, false); assert.ok(result.issues.some(i => i.code === 'rooms-overlap'));
  assert.equal(s().plan, before.plan); assert.equal(s().past.length, 0); assert.equal(s().revision, 0);
});

test('furniture of a removed room is kept, reported and can be brought inside', () => {
  const store = open(), s = store.getState;
  const chair = s().addFurniture(put('armchair', 1.5, 1.2)), sofa = s().addFurniture(put('sofa-2', 5, 1.5));
  s().paintSurfaces(['left.floor', 'right.floor'], { materialId: 'concrete' });
  s().toggleDoor('between'); s().toggleDoor('front');
  s().select({ kind: 'surface', id: 'left.floor' });
  const result = s().editPlan(remove(s().plan, ['left']));
  assert.ok(result.ok); assert.deepEqual(result.misfits, [chair]); assert.deepEqual(s().misfits, [chair]);
  assert.equal(s().design.furniture.length, 2);
  assert.deepEqual(Object.keys(s().design.surfaces), ['right.floor']);
  assert.deepEqual(s().design.openDoors, s().home.doors.map(d => d.id).filter(id => id !== 'between' || s().home.doorsById.has(id)));
  assert.equal(s().selection, null, 'what is gone cannot be selected');
  assert.deepEqual(s().bringInside(), []);
  const moved = s().design.furniture.find(f => f.id === chair)!;
  assert.equal(roomOf(moved, standOf(moved), s().home)?.id, 'right');
  assert.equal(s().design.furniture.find(f => f.id === sofa)!.position[0], 5);
  s().undo(); assert.deepEqual(s().misfits, [chair], 'the report comes back with undo');
  s().undo(); assert.deepEqual(s().misfits, []); assert.ok(s().design.surfaces['left.floor']);
});

test('a picture whose wall is gone is reported, too, and comes back to the nearest wall', () => {
  const store = open(), s = store.getState, { home } = s(), [, , , y1] = home.rooms[1].rects[0];
  const [picture, other] = [5, 6].map(x => s().addFurniture(placeItem({ ...freshItem('art-frame')!, id: '' }, x, y1, home))), at = (id = picture) => s().design.furniture.find(f => f.id === id)!;
  const before = at();
  assert.deepEqual([before.position[2], before.rotationY, s().misfits], [y1, 180, []]);
  // a new room joins on without a wall between
  const y = Math.round(y1 * 100), result = s().editPlan(addRoom(s().plan, { use: 'dining', corners: rectCorners([310, y, 710, y + 300]) }));
  assert.deepEqual([result.ok, result.misfits, s().misfits, at().position], [true, [picture, other], [picture, other], before.position]);
  const there = at(other);
  assert.deepEqual([s().bringInside([picture]), at(other)], [[other], there], 'only what was asked for');
  assert.ok(wallOf(at(), roomOf(at(), 'wall', s().home)!), `it hangs in the air at ${at().position}`);
  assert.equal(at().position[1], before.position[1], 'at the same height');
  const steps = s().past.length;
  assert.deepEqual([s().bringInside([picture]), s().past.length], [[other], steps], 'nothing to bring inside is no step');
  assert.deepEqual(s().bringInside(), []);
  s().undo(); s().undo(); assert.deepEqual(at(), before);
});

test('all designs follow the plan, not only the one that is shown', () => {
  const store = open(), s = store.getState;
  s().addFurniture(put('bookshelf', 6.82, 1, 270)); s().switchDesign('two'); s().addFurniture(put('bookshelf', 6.82, 1.8, 270));
  s().editPlan(resizeRoom(s().plan, 'right', { width: 300 }));
  for (const d of s().designs) assert.equal(Math.round(d.furniture[0].position[0] * 100), 592, d.id);
});

test('doors move without a step, and undo leaves them as they are', () => {
  const store = open(), s = store.getState;
  s().addFurniture(put('armchair', 5, 1)); s().toggleDoor('between');
  assert.equal(s().past.length, 1); assert.deepEqual(s().design.openDoors, ['between']);
  s().undo(); assert.deepEqual(s().design.openDoors, ['between']); assert.equal(s().design.furniture.length, 0);
  s().setDoors(true); assert.equal(s().design.openDoors.length, 2); s().setDoors(false); assert.equal(s().design.openDoors.length, 0);
});

test('a door that was removed comes back as it was, open or closed', () => {
  const store = open(), s = store.getState;
  s().toggleDoor('between'); s().toggleDoor('front');
  s().editPlan(remove(s().plan, ['between'])); assert.deepEqual(s().design.openDoors, ['front']);
  s().undo(); assert.deepEqual(s().design.openDoors, ['between', 'front']);
  s().toggleDoor('between'); s().redo(); s().toggleDoor('front'); s().undo();
  assert.deepEqual(s().design.openDoors, [], 'and the other one stays as it is now');
});

test('a lamp is switched without a step; the first switch turns the light on for all', () => {
  const store = open(), s = store.getState, lamp = s().addFurniture(put('floor-lamp', 5, 1)), chair = s().addFurniture(put('armchair', 4, 2)), steps = s().past.length;
  assert.equal(s().design.lighting.lamps, false);
  s().toggleLamp(lamp); assert.equal(s().design.lighting.lamps, true); assert.equal(s().design.furniture[0].light, undefined, 'it was not switched off itself');
  s().toggleLamp(lamp); assert.equal(s().design.furniture[0].light?.on, false);
  s().toggleLamp(lamp); assert.equal(s().design.furniture[0].light?.on, true);
  s().toggleLamp(chair); assert.equal(s().design.furniture[1].light, undefined, 'a chair has no light');
  assert.equal(s().past.length, steps);
});

test('names, ceilings and locked furniture', () => {
  const store = open(), s = store.getState;
  const lamp = s().addFurniture({ ...put('pendant', 5, 1), position: [5, 9, 1] });
  assert.equal(s().design.furniture[0].position[1], 9, 'the store keeps heights as they are given');
  s().changeFurniture(lamp, { position: [5, 2.7, 1], locked: true });
  s().changeFurniture(lamp, { position: [4, 2.7, 1] });
  assert.equal(s().design.furniture[0].position[0], 5, 'a locked lamp does not move');
  s().editPlan(setRoom(s().plan, 'right', { ceiling: 320, name: 'Salon' }));
  assert.equal(s().design.furniture[0].position[1], 3.2); assert.equal(s().home.roomsById.get('right')!.names.ar, 'Salon');
  s().changeFurniture(lamp, { locked: undefined }); assert.ok(!('locked' in s().design.furniture[0]));
});

test('two hundred random sessions and those in the real homes: undo to the start and redo to the end give the same homes', () => {
  for (const [name, home, roll] of someHomes(200)) {
    const store = createHomeStore({ plan: home, designs: [emptyDesign('d', '')], pictures: {} }), s = store.getState, views = [look(store)];
    for (let i = 0; i < 14; i++) {
      const before = s().past.length, rooms = s().plan.rooms, room = rooms[roll(0, rooms.length - 1)], items = s().design.furniture;
      const kind = roll(0, 7);
      if (kind <= 1) { const b = s().home.bounds, def = CATALOG[roll(0, CATALOG.length - 2)]; s().addFurniture(placeItem(freshItem(def.id)!, roll(b[0] * 100, b[2] * 100) / 100, roll(b[1] * 100, b[3] * 100) / 100, s().home, { others: items })); }
      if (kind === 2) s().editPlan(resizeRoom(s().plan, room.id, { width: roll(150, 700) }));
      if (kind === 3) s().editPlan(moveWall(s().plan, room.id, roll(0, 3), roll(-80, 80)));
      if (kind === 4 && rooms.length > 1) s().editPlan(remove(s().plan, [room.id]));
      if (kind === 5) s().paintSurfaces([`${room.id}.wall.north`, `${room.id}.floor`], { materialId: 'terrazzo' });
      if (kind === 6 && items.length) s().bringInside();
      if (kind === 7) s().editPlan(typeSize(s().plan, room.id, roll(0, 3), roll(150, 700)));
      if (s().past.length > before) views.push(look(store));
      // what is on the screen can always be saved and opened
      assert.ok(readHome(look(store)).file, `${name}: ${JSON.stringify(readHome(look(store)).issues[0])}`);
      assert.equal(writeHome(readHome(look(store)).file!), look(store), name);
    }
    for (let i = views.length - 2; i >= 0; i--) { s().undo(); assert.equal(look(store), views[i], `${name}, undo to ${i}`); }
    for (let i = 1; i < views.length; i++) { s().redo(); assert.equal(look(store), views[i], `${name}, redo to ${i}`); }
  }
});

test('a home from a link is only looked at: nothing changes it but doors, lamps and light, and a copy is free again', () => {
  const store = createHomeStore({ plan: twoRooms(), designs: [{ ...emptyDesign('one', ''), furniture: [{ ...freshItem('armchair')!, id: 'chair', position: [1, 0, 1] }] }], pictures: {} }, { link: true }), s = store.getState, before = look(store);
  const { plan } = s();
  assert.equal(s().editPlan(moveWall(plan, 'right', 1, 30)).ok, false);
  s().addFurniture(put('armchair', 5, 1)); s().changeFurniture('chair', { position: [2, 0, 1] }); s().removeFurniture(['chair']); s().paintSurfaces(['left.floor'], { materialId: 'terrazzo' }); s().paintPart('chair', 'frame', { materialId: 'wood-oak' });
  s().applyStyle('warm'); s().addDesign('B', true); s().nameDesign('one', 'C'); s().bringInside();
  assert.equal(look(store), before); assert.equal(s().past.length, 0);
  s().setLight('night'); s().toggleDoor('between');
  assert.equal(s().design.lighting.time, 'night'); assert.equal(s().past.length, 0);
  s().openHome(s().homeFile());
  assert.equal(s().open.link, undefined); assert.ok(s().editPlan(moveWall(plan, 'right', 1, 30)).ok); assert.equal(s().past.length, 1);
});

test('a sample that is only looked at stays the sample, also in the evening and with open doors; a real change makes it a home of one\'s own', () => {
  const store = createHomeStore({ plan: twoRooms(), designs: [emptyDesign('one', '')], pictures: {} }, { sample: 'courtyard' }), s = store.getState;
  s().setLight('evening'); s().toggleDoor('between'); s().setLight({ exposure: 1.1 });
  assert.equal(s().open.sample, 'courtyard'); assert.equal(s().design.lighting.time, 'evening'); assert.equal(s().past.length, 0);
  s().addFurniture(put('armchair', 1, 1));
  assert.equal(s().open.sample, undefined); assert.equal(s().past.length, 1);
  // now the light is a step like everything else, and undo leaves the evening that was chosen before
  s().setLight('night'); assert.equal(s().past.length, 2);
  s().undo(); assert.equal(s().design.lighting.time, 'evening'); s().undo(); assert.equal(s().design.lighting.time, 'evening'); assert.equal(s().design.furniture.length, 0);
});

test('several pieces that belong together are one step', () => {
  const store = open(), s = store.getState, before = s().design.furniture.length, gesture = newGesture();
  s().addFurniture(put('armchair', 5, 1), { gesture }); s().addFurniture(put('armchair', 5, 2), { gesture });
  assert.equal(s().design.furniture.length, before + 2);
  assert.equal(s().undo(), 'furniture-add');
  assert.equal(s().design.furniture.length, before);
});
