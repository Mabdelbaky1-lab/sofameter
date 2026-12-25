import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeOf, roomAt } from '../plan/derive.ts';
import type { Home, Room } from '../plan/home.ts';
import { footprint, roomOf, spaceOf } from '../plan/settle.ts';
import { box, dice, door, drawnHome, fixture, plan, randomHome, realHomes, room, twoRooms, window } from '../plan/testing.ts';
import type { Plan, Point } from '../plan/types.ts';
import { CATALOG, catalogById, standOf } from '../furniture/catalog.ts';
import { SAMPLES, openSample } from '../samples/index.ts';
import { boxOf, clashes, placeItem, placeNew, strays, upright } from './place.ts';
import { rectsOverlap } from '../geometry/collision.ts';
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
  const homes = [...realHomes(), ...Array.from({ length: 60 }, (_, i): [string, Plan] => [`home ${i + 1}`, randomHome(i + 1)])];
  for (const [i, [name, p]] of homes.entries()) {
    const h = homeOf(p), roll = dice(i + 1), [x0, y0, x1, y1] = h.bounds.map(v => Math.round(v * 100));
    for (let i = 0; i < 60; i++) {
      const def = CATALOG[roll(0, CATALOG.length - 1)], stand = def.stand;
      const at: [number, number] = [roll(x0, x1) / 100, roll(y0, y1) / 100];
      const placed: FurnitureItem = placeItem(piece(def.id, { rotationY: roll(0, 3) * 90 }), ...at, h, { autoTurn: i % 2 === 0 });
      const found = clashes(placed, [], h).map(c => c.kind), inside = roomAt(h, ...at), taken = footprint(placed, stand);
      if (stand === 'wall') { assert.ok(!found.includes('outside'), `${name}: ${def.id} hangs in the air at ${placed.position}`); continue; }
      // pointing at a wall itself is the only way to leave the rooms
      if (!inside) { assert.ok(found.includes('outside') || stand === 'ceiling'); continue; }
      const large = !spaceOf(h, inside).some(r => r[2] - r[0] >= taken[2] - taken[0] - 1e-6 && r[3] - r[1] >= taken[3] - taken[1] - 1e-6);
      if (large) tooLarge++; else { fitted++; assert.deepEqual(found.filter(k => k === 'wall' || k === 'outside'), [], `${name}: ${def.id} at ${at} ends at ${placed.position}`); }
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

test('where a room opens into the next one there is no wall: a picture hangs on the part of the wall that is nearer', () => {
  // the wall below the living room is there from 0 to 150 and from 300 to 500; between them the passage goes on
  const open = homeOf(plan({ rooms: [room('living', box(0, 0, 500, 300), { use: 'living' }), room('hall', box(150, 300, 300, 600), { use: 'hall' })] }));
  const hung = (x: number) => { const { position: [at, , y], size: [wide] } = placeItem(piece('art-frame', { size: [0.6, 0.8, 0.03] }), x, 2.95, open); return [Math.round((at - wide / 2) * 100), Math.round((at + wide / 2) * 100), y]; };
  assert.deepEqual([0.8, 2.1, 2.4, 4].map(hung), [[50, 110, 3], [90, 150, 3], [300, 360, 3], [370, 430, 3]]);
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

test('the half of a sliding door that opens stays free, and a narrow one opens as a whole', () => {
  const chair = (x: number) => piece('dining-chair', { position: [x, 0, 2.55], size: [0.45, 0.8, 0.4], rotationY: 180 });
  /** What is said to a chair 25 to 65 cm in front of the door, on its left side and on its right side. */
  const said = (width: number, hinge: 'from' | 'to') => {
    const garden = homeOf(plan({ rooms: [room('living', box(0, 0, 500, 300), { use: 'living' })], doors: [door('d', [250 - width / 2, 300], [250 + width / 2, 300], { kind: 'slide', hinge })] }));
    return [2.5 - width / 400, 2.5 + width / 400].map(x => clashes(chair(x), [], garden).map(c => c.kind).join());
  };
  assert.deepEqual([said(200, 'from'), said(200, 'to')], [['', 'door'], ['door', '']]);
  assert.deepEqual([said(90, 'from'), said(90, 'to')], [['door', 'door'], ['door', 'door']]);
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

// ---------- a tap on the list: a new piece looks for a free place itself ----------

/** A room of 500 x 400 with the door in the middle of the east wall. */
const bare = (more: Partial<Plan> = {}): Home => homeOf(plan({ rooms: [room('living', box(0, 0, 500, 400), { use: 'living' })], doors: [door('front', [500, 155], [500, 245], { opens: 'east' })], ...more }));
/** Adds one piece after the other to a room, as somebody does who taps through the list. */
function addAll(h: Home, id: string, ...catalogIds: string[]): FurnitureItem[] {
  const items: FurnitureItem[] = [];
  for (const catalogId of catalogIds) items.push({ ...placeNew(piece(catalogId), id, h, items), id: `${catalogId}-${items.length}` });
  return items;
}
/** Where it stands and where it looks: x, y and turn. */
const spot = (f: FurnitureItem): number[] => [...[f.position[0], f.position[2]].map(v => Math.round(v * 100)), f.rotationY];

test('five taps make a living room: sofa and television face each other, the table stands on the rug between them', () => {
  const items = addAll(bare(), 'living', 'sofa-3', 'tv-unit', 'coffee-table', 'rug', 'pendant'), [sofa, tv, table, rug, lamp] = items;
  assert.deepEqual([spot(sofa), spot(tv)], [[250, 48, 0], [250, 380, 180]]);
  assert.deepEqual([spot(table), spot(rug), spot(lamp), lamp.position[1]], [[250, 200, 0], [250, 200, 0], [250, 200, 0], 2.7]);
  for (const f of items) assert.deepEqual(clashes(f, items, bare()), [], f.id);
});

test('a new piece stands with its back in the middle of the longest free stretch of wall', () => {
  // the door is at the end of the west wall, the window in the middle of the north wall, 90 cm above the floor
  const h = bare({ doors: [door('front', [0, 300], [0, 390])], windows: [window('view', [150, 0], [350, 0])] }), first = (id: string) => spot(placeNew(piece(id), 'living', h, []));
  assert.deepEqual(first('sofa-3'), [250, 48, 0], 'below the window, because it is lower');
  assert.deepEqual(first('wardrobe-2'), [280, 370, 180], 'not before the window, and the door stays free');
  assert.deepEqual(spot(placeNew(piece('wardrobe-2'), 'living', h, [piece('majlis', { id: 'majlis', position: [2.8, 0, 3.575], rotationY: 180, size: [4.4, 0.62, 0.85] })])), [470, 160, 270], 'the south wall is taken, and of the east wall the first 315 cm are left');
  // in an L-shaped room the wall behind the corner is a wall like the others
  const corner = homeOf(plan({ rooms: [room('hall', [[0, 0], [300, 0], [300, 200], [900, 200], [900, 330], [0, 330]])], doors: [door('front', [100, 0], [190, 0])] }));
  assert.deepEqual(spot(placeNew(piece('sideboard'), 'hall', corner, [])), [450, 309, 180]);
});

test('things for the wall hang where there is nothing yet: no picture over a door, a window, another picture or behind a wardrobe', () => {
  const h = bare({ windows: [window('view', [150, 0], [350, 0])] }), taken: FurnitureItem[] = [piece('wardrobe-3', { id: 'wardrobe', position: [2.5, 0, 3.7], rotationY: 180 })];
  for (let i = 0; i < 8; i++) {
    const next = { ...placeNew(piece('art-frame'), 'living', h, taken), id: `picture-${i}` }, face = nearFace(next, h), s = (next.position[0] - face.a[0]) * (face.b[0] - face.a[0]) / face.length + (next.position[2] - face.a[1]) * (face.b[1] - face.a[1]) / face.length;
    assert.deepEqual(clashes(next, taken, h), []);
    assert.ok(face.openings.every(o => s + 0.35 <= o.s0 || s - 0.35 >= o.s1), `picture ${i} hangs at ${spot(next)}`);
    for (const o of taken) assert.ok(!rectsOverlap(boxOf(next), boxOf(o)), `picture ${i} hangs in ${o.id} at ${spot(next)}`);
    taken.push(next);
  }
});
/** The wall that a hanging piece touches with its back. */
const nearFace = (f: FurnitureItem, h: Home) => h.rooms.flatMap(r => r.walls).find(w => Math.abs((f.position[0] - w.a[0]) * w.inward[0] + (f.position[2] - w.a[1]) * w.inward[1]) < 1e-6 && Math.round(Math.sin(f.rotationY * Math.PI / 180)) === w.inward[0])!;

test('curtains come to the windows, one after the other; a lamp for the table comes to a table', () => {
  const h = bare({ windows: [window('one', [150, 0], [350, 0]), window('two', [0, 100], [0, 220])] });
  assert.deepEqual(addAll(h, 'living', 'curtain', 'curtain', 'curtain').map(spot).slice(0, 2), [[250, 0, 0], [0, 160, 90]]);
  const [bed, stand, lamp, second, plant] = addAll(bare(), 'living', 'bed-double', 'nightstand', 'table-lamp', 'table-lamp', 'plant-small');
  assert.deepEqual([spot(lamp).slice(0, 2), lamp.position[1]], [spot(stand).slice(0, 2), stand.size[1]]);
  assert.ok(second.position[1] === 0 && plant.position[1] === 0, 'there is no room for a second lamp and a plant on it');
  assert.equal(clashes(bed, [stand, lamp, second, plant], bare()).length, 0);
  const two = homeOf(twoRooms()), table = placeNew(piece('side-table', { id: 'table' }), 'left', two, []);
  assert.equal(roomOf(placeNew(piece('table-lamp'), 'right', two, [table]), 'floor', two)?.id, 'right', 'a table in another room does not count');
});

test('what is not in anybody\'s way still gets a place of its own: rugs, lamps, small plants on a balcony', () => {
  const h = bare(), rugs = addAll(h, 'living', 'rug', 'rug', 'rug'), lamps = addAll(h, 'living', 'pendant', 'pendant');
  for (const [a, b] of [[rugs[0], rugs[1]], [rugs[0], rugs[2]], [rugs[1], rugs[2]], lamps]) assert.ok(!rectsOverlap(boxOf(a), boxOf(b)), `${spot(a)} and ${spot(b)}`);
  const balcony = homeOf(plan({ rooms: [room('living', box(0, 0, 400, 300), { use: 'living' }), room('balcony', box(0, 320, 400, 480), { use: 'balcony' })], doors: [door('out', [150, 300], [250, 300])] }));
  const [one, two] = addAll(balcony, 'balcony', 'plant-small', 'plant-small');
  assert.ok(!rectsOverlap(boxOf(one), boxOf(two)), `${spot(one)} and ${spot(two)}`);
});

test('a balcony has a railing and no wall: what hangs on a wall goes to the nearest one of the home', () => {
  const p = plan({ rooms: [room('living', box(0, 0, 400, 300), { use: 'living' }), room('balcony', box(0, 320, 400, 480), { use: 'balcony' })], doors: [door('out', [150, 300], [250, 300])] }), h = homeOf(p);
  assert.deepEqual(spot(placeItem(piece('wall-light'), 3.2, 3.5, h)), [320, 300, 180]);
  const [one, two] = addAll(h, 'balcony', 'art-frame', 'art-frame');
  assert.deepEqual([roomOf(one, 'wall', h)?.id, clashes(one, [], h), clashes(two, [one], h)], ['living', [], []]);
  assert.ok(!rectsOverlap(boxOf(one), boxOf(two)), `${spot(one)} and ${spot(two)}`);
  // the same for a room that is open to its neighbours on all sides
  const open = homeOf(plan({ rooms: [room('west', box(0, 0, 200, 300)), room('middle', box(200, 0, 400, 300)), room('east', box(400, 0, 600, 300)), room('north', box(200, -200, 400, 0)), room('south', box(200, 300, 400, 500))] }));
  assert.deepEqual([clashes(placeItem(piece('art-frame'), 3, 1.5, open), [], open), clashes(placeNew(piece('art-frame'), 'middle', open, []), [], open)], [[], []]);
});

test('a room with nothing but windows: the wardrobe rather stands before one of them than in the middle', () => {
  const h = bare({ windows: [window('n', [20, 0], [480, 0]), window('s', [20, 400], [480, 400]), window('w', [0, 20], [0, 380])] });
  assert.deepEqual(spot(placeNew(piece('wardrobe-3'), 'living', h, [])), [250, 30, 0]);
});

test('when nothing is free the piece comes to the middle, and the page can say what is in the way', () => {
  const bath = homeOf(plan({ rooms: [room('bathroom', box(0, 0, 150, 160), { use: 'bathroom' })] })), sofa = placeNew(piece('sofa-3'), 'bathroom', bath, []);
  assert.deepEqual([spot(sofa).slice(0, 2), clashes(sofa, [], bath).map(c => c.kind)], [[75, 80], ['wall']]);
  assert.deepEqual(spot(placeNew(piece('sofa-3'), 'a room that is gone', bare(), [])).slice(0, 2), [250, 200]);
  assert.doesNotThrow(() => placeNew(piece('art-frame'), 'none', homeOf(plan({})), []));
  // in a corridor with a door every few steps the sofa at least lies lengthways: only the doors are in its way, not the walls
  const doors = [30, 160, 290, 420].flatMap((y, i) => [door(`left-${i}`, [0, y], [0, y + 90], { opens: 'west' }), door(`right-${i}`, [120, y], [120, y + 90], { opens: 'east' })]);
  const corridor = homeOf(plan({ rooms: [room('corridor', box(0, 0, 120, 540), { use: 'hall' })], doors })), long = placeNew(piece('sofa-3'), 'corridor', corridor, []);
  assert.deepEqual([spot(long)[2] % 180, [...new Set(clashes(long, [], corridor).map(c => c.kind))]], [90, ['door']]);
});

test('chairs fill a room one by one; not one of them stands in another', () => {
  const h = bare(), chairs: FurnitureItem[] = [], add = () => ({ ...placeNew(piece('armchair'), 'living', h, chairs), id: `chair-${chairs.length}` });
  for (let next = add(); !clashes(next, chairs, h).length; next = add()) chairs.push(next);
  assert.ok(chairs.length >= 12, `only ${chairs.length} armchairs found a place`);
  assert.equal(anyPlace(piece('armchair'), h.rooms[0], h, chairs), null, 'the one that found no place really had none');
});

/** The slow way: looks at every fifth centimetre of a room, lengthways and across, for a place where the piece really fits. clashes()
 *  forgives three centimetres on every side, so the piece is made that much larger here. */
function anyPlace(item: FurnitureItem, r: Room, h: Home, others: FurnitureItem[]): FurnitureItem | null {
  const near = others.filter(o => rectsOverlap(boxOf(o), upright('room', 'wall', r.bounds, 3), 1.5)), space = spaceOf(h, r), [width, height, depth] = item.size;
  const end = (k: number) => (k < 2 ? Math.min : Math.max)(...space.map(s => s[k]));
  for (const [rotationY, w, d] of [[0, width, depth], [90, depth, width]]) for (let x = end(0) + w / 2; x <= end(2) - w / 2 + 1e-6; x += 0.05) for (let y = end(1) + d / 2; y <= end(3) - d / 2 + 1e-6; y += 0.05) {
    if (roomAt(h, x, y) !== r) continue;
    const there: FurnitureItem = { ...item, size: [width + 0.06, height, depth + 0.06], rotationY, position: [x, r.floorLevel, y] };
    if (!clashes(there, near, h).length) return there;
  }
  return null;
}

test('in every room of every home a new piece stands free, as long as there is a free place at all', () => {
  const homes: { name: string; plan: Plan; furniture: FurnitureItem[] }[] = [
    ...SAMPLES.map(s => { const { plan: p, designs: [{ furniture }] } = openSample(s.id); return { name: s.id, plan: p, furniture }; }),
    ...realHomes().map(([name, p]) => ({ name, plan: p, furniture: [] })),
    ...Array.from({ length: 25 }, (_, i) => ({ name: `random home ${i + 1}`, plan: drawnHome(i + 1), furniture: [] })),
  ];
  const kinds = ['sofa-3', 'sofa-l', 'armchair', 'dining-table', 'bed-king', 'wardrobe-3', 'fridge', 'plant', 'stool', 'wall-shelf', 'rug', 'pendant', 'planter'];
  let placed = 0, full = 0;
  for (const { name, plan: p, furniture } of homes) for (const r of homeOf(p).rooms) for (const id of kinds) {
    const h = homeOf(p), item = placeNew(piece(id, { id: 'new' }), r.id, h, furniture), found = clashes(item, furniture, h), where = `${name}, ${r.id}: ${id} at ${spot(item)}`;
    const onWall = standOf(item) === 'wall';
    // too large for this room, it may lie in the next one when the two are open to each other. Where there is only a railing, a wall of another room has to do
    if (!found.length) { if (!onWall || r.walls.length) assert.equal(spaceOf(h, roomOf(item, standOf(item), h)!), spaceOf(h, r), where); placed++; continue; }
    assert.ok(!onWall, `${where} is in the way of ${found.map(c => c.id)}`);
    const there = anyPlace(item, r, h, furniture);
    assert.equal(there && spot(there), null, `${where} is in the way of ${found.map(c => c.id)}`);
    full++;
  }
  assert.ok(placed > 1000 && full > 30, `${placed} placed, ${full} without a place`);
});
