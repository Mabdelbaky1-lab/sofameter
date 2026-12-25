import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeOf, roomAt } from '../plan/derive.ts';
import { footprint, spaceOf } from '../plan/settle.ts';
import { box, dice, fixture, plan, randomHome, room, twoRooms } from '../plan/testing.ts';
import { CATALOG, catalogById, standOf } from '../furniture/catalog.ts';
import { clashes, placeItem, strays } from './place.ts';
import type { FurnitureItem } from './types.ts';

const home = homeOf({ ...twoRooms(), fixtures: [fixture('sink', 'kitchen-sink', [0, 0], [120, 60], 'north')] });
const piece = (catalogId: string, more: Partial<FurnitureItem> = {}): FurnitureItem => ({ id: 'me', catalogId, position: [0, catalogById.get(catalogId)!.mount ?? 0, 0], rotationY: 0, size: [...catalogById.get(catalogId)!.size], ...more });

test('a sofa that is dropped near a wall stands with its back against it', () => {
  const sofa = placeItem(piece('sofa-2'), 5, 0.3, home, { autoTurn: true });
  assert.deepEqual([sofa.rotationY, sofa.position], [0, [5, 0, 0.46]]);
  const east = placeItem(piece('sofa-2'), 6.8, 1.2, home, { autoTurn: true });
  assert.deepEqual([east.rotationY, east.position[0]], [270, 6.54]);
  assert.deepEqual(clashes(sofa, [], home), []);
});

test('pieces never end up in a wall, wherever a person points', () => {
  let fitted = 0, tooLarge = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const h = homeOf(randomHome(seed)), roll = dice(seed), [x0, y0, x1, y1] = h.bounds;
    for (let i = 0; i < 60; i++) {
      const def = CATALOG[roll(0, CATALOG.length - 1)], stand = def.stand;
      const at: [number, number] = [roll(x0 * 100, x1 * 100) / 100, roll(y0 * 100, y1 * 100) / 100];
      const placed: FurnitureItem = placeItem(piece(def.id, { rotationY: roll(0, 3) * 90 }), ...at, h, { autoTurn: i % 2 === 0 });
      const found = clashes(placed, [], h).map(c => c.kind), inside = roomAt(h, ...at), taken = footprint(placed, stand);
      if (stand === 'wall') { assert.ok(!found.includes('outside'), `home ${seed}: ${def.id} hangs in the air at ${placed.position}`); continue; }
      // pointing at a wall itself is the only way to leave the rooms
      if (!inside) { assert.ok(found.includes('outside') || stand === 'ceiling'); continue; }
      const large = !spaceOf(h, inside).some(r => r[2] - r[0] >= taken[2] - taken[0] - 1e-6 && r[3] - r[1] >= taken[3] - taken[1] - 1e-6);
      if (large) tooLarge++; else { fitted++; assert.deepEqual(found.filter(k => k === 'wall' || k === 'outside'), [], `home ${seed}: ${def.id} at ${at} ends at ${placed.position}`); }
      assert.ok(placed.position.every(v => Math.abs(v * 1e4 - Math.round(v * 1e4)) < 1e-6));
    }
  }
  assert.ok(fitted > 1500 && tooLarge < 200, `${fitted} fitted, ${tooLarge} were too large for the room`);
});

test('in rooms that are open to each other a table may stand across the border', () => {
  const open = homeOf(plan({ rooms: [room('kitchen', box(0, 0, 300, 300), { use: 'kitchen' }), room('living', box(300, 0, 800, 300), { use: 'living' })] }));
  const table = placeItem(piece('dining-table'), 3, 1.5, open);
  assert.deepEqual(table.position, [3, 0, 1.5]);
  assert.deepEqual(clashes(table, [], open), []);
});

test('cabinets line up side by side', () => {
  const first = piece('base-cabinet', { id: 'a', position: [4, 0, 0.31] });
  const second = placeItem(piece('base-cabinet'), 4.64, 0.35, home, { others: [first] });
  assert.deepEqual(second.position, [4.6, 0, 0.31]);
});

test('a picture hangs on the nearest wall and looks into the room; a table lamp stands on the table', () => {
  const picture = placeItem(piece('art-frame'), 3.3, 2, home);
  assert.deepEqual([picture.rotationY, picture.position], [90, [3.1, 1.2, 2]]);
  const desk = piece('desk', { id: 'desk', position: [5, 0, 1] });
  assert.equal(placeItem(piece('table-lamp'), 5.2, 1, home, { others: [desk] }).position[1], 0.74);
  assert.equal(placeItem(piece('table-lamp'), 6.4, 2, home, { others: [desk] }).position[1], 0);
});

test('what is in the way is named', () => {
  const kinds = (item: FurnitureItem, items: FurnitureItem[] = []) => clashes(item, items, home).map(c => `${c.kind}:${c.id}`);
  assert.deepEqual(kinds(piece('armchair', { position: [5, 0, 1.2] })), []);
  assert.deepEqual(kinds(piece('armchair', { position: [0.6, 0, 0.5] })), ['fixture:sink']);
  assert.deepEqual(kinds(piece('armchair', { position: [5, 0, 1.2] }), [piece('desk', { id: 'desk', position: [5.5, 0, 1.2] })]), ['furniture:desk']);
  assert.deepEqual(kinds(piece('dining-chair', { position: [5, 0, 1.5], rotationY: 180 }), [piece('desk', { id: 'desk', position: [5, 0, 1.2] })]), [], 'a chair goes under a table');
  assert.deepEqual(kinds(piece('armchair', { position: [3.6, 0, 1.2] })), ['door:between']);
  assert.deepEqual(kinds(piece('rug', { position: [3.9, 0, 1.2], size: [1, 0.01, 1] })), []);
  assert.deepEqual(kinds(piece('sofa-3', { position: [4, 0, 1.2] })).includes('wall:wall-1') || kinds(piece('sofa-3', { position: [4, 0, 1.2] })).some(k => k.startsWith('wall')), true);
  assert.deepEqual(kinds(piece('sofa-3', { position: [40, 0, 1.2] })), ['outside:']);
  assert.deepEqual(kinds(piece('wall-shelf', { position: [5, 1.4, 1.2] })), ['outside:'], 'a shelf cannot hang in the air');
});

test('strays are the pieces in no room or in a wall', () => {
  const items = [piece('desk', { id: 'ok', position: [5, 0, 1] }), piece('desk', { id: 'gone', position: [20, 0, 1] }), piece('desk', { id: 'stuck', position: [3.2, 0, 2] }), piece('pendant', { id: 'lamp', position: [5, 2.7, 1] })];
  assert.deepEqual(strays(items, home), ['gone', 'stuck']);
  assert.equal(standOf(items[3]), 'ceiling');
});

test('with a step a piece only stands on every fifth centimetre, unless a wall pulls it', () => {
  const home = homeOf(twoRooms()), item: FurnitureItem = { id: 'a', catalogId: 'coffee-table', position: [0, 0, 0], rotationY: 0, size: [0.8, 0.4, 0.5] };
  for (const [x, y] of [[2.013, 2.021], [2.031, 1.988], [1.977, 2.049]]) {
    const { position } = placeItem(item, x, y, home, { step: 5 });
    for (const v of [position[0], position[2]]) assert.ok(Math.abs(v * 20 - Math.round(v * 20)) < 1e-6, String(v));
  }
  assert.deepEqual(placeItem(item, 2.013, 2.021, home).position, [2.01, 0, 2.02]);
});
