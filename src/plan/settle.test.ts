import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bringInside, carryPaint, footprint, homeOf, moveRoom, moveWall, remove, reshapeRoom, resizeRoom, setHome, settle, setWindow, type Plan, type Stand, type Thing } from './index.ts';
import { box, plan, room, window } from './testing.ts';

const base = plan({
  ceiling: 260,
  rooms: [room('living', box(0, 0, 500, 400), { use: 'living' }), room('study', box(510, 0, 800, 400), { use: 'study' })],
  windows: [window('w', [100, 0], [220, 0])],
});
const thing = (id: string, x: number, z: number, w: number, d: number, more: Partial<Thing> = {}): Thing => ({ id, position: [x, 0, z], rotationY: 0, size: [w, 0.8, d], ...more });
const stand = (t: Thing): Stand => (t.id.startsWith('wall-') ? 'wall' : t.id.startsWith('ceiling-') ? 'ceiling' : 'floor');
const run = (items: Thing[], after: Plan) => { const r = settle(items, homeOf(base), homeOf(after), stand); return { ...r, at: (id: string) => r.items.find(i => i.id === id)!.position }; };

test('furniture at a wall moves with the wall, the rest stays', () => {
  const items = [thing('shelf', 4.8, 1, 0.4, 0.9), thing('sofa', 0.5, 2, 0.9, 2), thing('rug', 2.5, 2.5, 1.2, 1.2)];
  const { at, moved, misfits, items: next } = run(items, moveWall(base, 'living', 1, 60).plan);
  assert.deepEqual(at('shelf'), [5.4, 0, 1]);
  assert.deepEqual(moved, ['shelf']);
  assert.deepEqual(misfits, []);
  assert.equal(next[1], items[1], 'things that did not move are the same objects');
});

test('things that touch something at the wall come along: a chair stays at its desk', () => {
  const items = [thing('desk', 4.6, 2, 0.7, 1.4), thing('chair', 4.0, 2, 0.5, 0.5), thing('ceiling-lamp', 4.6, 2, 0.3, 0.3, { position: [4.6, 2.6, 2] }), thing('plant', 1.5, 3, 0.4, 0.4)];
  const { at } = run(items, moveWall(base, 'living', 1, -80).plan);
  assert.deepEqual([at('desk')[0], at('chair')[0], at('ceiling-lamp')[0], at('plant')[0]], [3.8, 3.2, 3.8, 1.5]);
});

test('a whole room takes everything along', () => {
  const items = [thing('a', 6, 1, 0.5, 0.5), thing('b', 6.5, 2.2, 0.5, 0.5), thing('c', 1, 1, 0.5, 0.5)];
  const { at, moved } = run(items, moveRoom(base, 'study', 30, -20).plan);
  assert.deepEqual([at('a'), at('b')], [[6.3, 0, 0.8], [6.8, 0, 2]]);
  assert.deepEqual(moved, ['a', 'b']);
});

test('furniture that would stand in the wall is moved to the nearest place inside', () => {
  const items = [thing('table', 3.6, 2, 1, 1)];
  const { at, misfits } = run(items, moveWall(base, 'living', 1, -150).plan);   // the room is 3.5 m wide now
  assert.deepEqual(at('table'), [3, 0, 2]);
  assert.deepEqual(misfits, []);
  // turned by 45 degrees it needs more space
  const turned = run([thing('table', 3.6, 2, 1, 1, { rotationY: 45 })], moveWall(base, 'living', 1, -150).plan);
  assert.ok(Math.abs(turned.at('table')[0] - (3.5 - Math.SQRT1_2)) < 1e-3);
});

test('furniture that no longer fits or has lost its room is kept and reported', () => {
  const wide = run([thing('sofa', 1.5, 0.5, 2.4, 0.9)], resizeRoom(base, 'living', { width: 200 }).plan);
  assert.deepEqual(wide.misfits, ['sofa']);
  assert.equal(wide.items.length, 1);
  const gone = run([thing('desk', 6, 1, 1, 0.6), thing('sofa', 1, 1, 1, 1)], remove(base, ['study']).plan);
  assert.deepEqual(gone.misfits, ['desk']);
  assert.deepEqual(gone.at('desk'), [6, 0, 1]);
  const back = bringInside(gone.items, homeOf(remove(base, ['study']).plan), stand, new Set(gone.misfits));
  assert.deepEqual(back[0].position, [4.5, 0, 1]);
  assert.equal(back[1], gone.items[1]);
});

test('things on walls and ceilings', () => {
  const items = [
    thing('wall-picture', 4.995, 3, 0.6, 0.03, { rotationY: -90, position: [4.995, 1.4, 3] }),
    thing('wall-curtain', 1.6, 0.005, 1.4, 0.12, { position: [1.6, 0.1, 0.005], size: [1.4, 2.4, 0.12] }),
    thing('ceiling-light', 2.5, 2, 0.4, 0.4, { position: [2.5, 2.6, 2] }),
  ];
  const wider = run(items, moveWall(base, 'living', 1, 25).plan);
  assert.deepEqual(wider.at('wall-picture'), [5.245, 1.4, 3]);
  assert.deepEqual(wider.at('wall-curtain'), items[1].position);
  // the curtain follows its window, and the wall behind it
  const window = run(items, setWindow(base, 'w', { from: [180, 0], to: [300, 0] }).plan);
  assert.deepEqual(window.at('wall-curtain'), [2.4, 0.1, 0.005]);
  const deeper = run(items, moveWall(base, 'living', 0, -30).plan);
  assert.deepEqual(deeper.at('wall-curtain'), [1.6, 0.1, -0.295]);
  const lower = run(items, setHome(base, { ceiling: 220 }).plan);
  assert.equal(lower.at('ceiling-light')[1], 2.2);
  assert.ok(Math.abs(lower.at('wall-curtain')[1] + 2.4 - 2.2) > 0.19, 'it cannot shrink, so it hangs from the floor up');
  const higher = run(items, setHome(base, { ceiling: 300 }).plan);
  assert.equal(higher.at('ceiling-light')[1], 3);
});

test('dragging a wall there and back leaves everything where it was', () => {
  const items = [thing('shelf', 4.8, 1, 0.4, 0.9), thing('table', 3.6, 2, 1, 1), thing('rug', 2.5, 2.5, 1.2, 1.2)];
  // every step of a gesture is calculated from its beginning, so this is all it takes
  assert.deepEqual(settle(items, homeOf(base), homeOf(moveWall(base, 'living', 1, 0).plan), stand).items, items);
});

test('the footprint of a thing on a wall lies in front of the wall', () => {
  assert.deepEqual(footprint(thing('wall-shelf', 1, 0, 0.8, 0.2), 'wall').map(v => Math.round(v * 100) / 100), [0.6, 0, 1.4, 0.2]);
  assert.deepEqual(footprint(thing('sofa', 1, 1, 2, 1, { rotationY: 90 }), 'floor').map(v => Math.round(v * 100) / 100), [0.5, 0, 1.5, 2]);
});

test('paint stays on its wall when the room gets another shape', () => {
  const paint = { 'living.wall.north': 'blue', 'living.wall.east': 'green', 'living.floor': 'oak', 'study.floor': 'cork', 'w.frame': 'black', 'structure.walls': 'white' };
  // a corner is cut out at the top right: the north wall is now two walls
  const after = reshapeRoom(base, 'living', [300, 0, 500, 150], 'cut')!.plan;
  const next = carryPaint(paint, homeOf(base), homeOf(after));
  const north = homeOf(after).roomsById.get('living')!.walls.filter(w => w.side === 'north').map(w => [w.id, w.a[1]]);
  assert.equal(north.length, 2);
  for (const [id] of north) assert.equal(next[id], 'blue');
  assert.equal(next['living.floor'], 'oak');
  const removed = carryPaint(paint, homeOf(base), homeOf(remove(base, ['study', 'w']).plan));
  assert.deepEqual(Object.keys(removed).sort(), ['living.floor', 'living.wall.east', 'living.wall.north', 'structure.walls']);
});
