import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeOf, roomAt, type Home, type Plan, type Point, type Rect, type Vec2 } from './index.ts';
import { box, door, plan, randomHome, room, twoRooms, window } from './testing.ts';

const area = (loop: Vec2[]) => Math.abs(loop.reduce((s, [x, y], i) => { const [nx, ny] = loop[(i + 1) % loop.length]; return s + x * ny - nx * y; }, 0)) / 2;
const ringArea = (home: Home) => home.structure.rings.reduce((s, r) => s + area(r.exterior) - r.holes.reduce((h, hole) => h + area(hole), 0), 0);
const rectArea = (rects: Rect[]) => rects.reduce((s, r) => s + (r[2] - r[0]) * (r[3] - r[1]), 0);
const inRect = (x: number, y: number, r: Rect) => x > r[0] + 1e-9 && x < r[2] - 1e-9 && y > r[1] + 1e-9 && y < r[3] - 1e-9;
const near = (a: number, b: number, text = '') => assert.ok(Math.abs(a - b) < 1e-6, `${text} ${a} is not ${b}`);
const lshape: Point[] = [[0, 0], [600, 0], [600, 250], [300, 250], [300, 500], [0, 500]];

test('two rooms: sizes, walls and openings', () => {
  const home = homeOf(twoRooms());
  near(home.area.indoor, 3 * 2.5 + 3.9 * 2.5);
  assert.deepEqual(home.bounds, [-0.25, -0.25, 7.25, 2.75]);
  const right = home.roomsById.get('right')!;
  assert.deepEqual(right.walls.map(w => w.id), ['right.wall.north', 'right.wall.east', 'right.wall.south', 'right.wall.west']);
  assert.deepEqual(right.labelPos, [5.05, 1.25]);
  // the same door seen from both rooms; faces are measured from their first corner, clockwise
  const fromLeft = home.facesById.get('left.wall.east')!.openings[0], fromRight = home.facesById.get('right.wall.west')!.openings[0];
  assert.deepEqual([fromLeft.id, fromLeft.s0, fromLeft.s1, fromLeft.z1], ['between', 0.8, 1.7, 2.1]);
  assert.deepEqual([fromRight.id, fromRight.s0, fromRight.s1], ['between', 0.8, 1.7]);
  const between = home.doorsById.get('between')!;
  assert.deepEqual([between.axis, between.faceA, between.faceB, between.s0, between.s1], ['y', 3, 3.1, 0.8, 1.7]);
  assert.deepEqual([between.exterior, between.hinge, between.swingTo, between.leaves], [false, 's0', 1, 1]);
  assert.deepEqual(between.rooms, ['left', 'right']);
  assert.deepEqual(home.structure.blocks.map(b => b.id).sort(), ['between.lintel', 'between.threshold', 'front.lintel', 'front.threshold', 'view.lintel', 'view.sill']);
});

test('door directions: hinge and swing are read from the drawing', () => {
  const base = twoRooms();
  const of = (more: object, from: Point = [310, 80], to: Point = [310, 170]) => homeOf({ ...base, doors: [door('d', from, to, more)] }).doorsById.get('d')!;
  assert.deepEqual([of({ opens: 'west' }).swingTo, of({ opens: 'east' }).swingTo], [-1, 1]);
  assert.deepEqual([of({ hinge: 'from' }).hinge, of({ hinge: 'to' }).hinge], ['s0', 's1']);
  // the same opening written from the other end
  assert.deepEqual([of({ hinge: 'from' }, [310, 170], [310, 80]).hinge, of({ hinge: 'to' }, [310, 170], [310, 80]).hinge], ['s1', 's0']);
  // a side that does not fit the wall: outside doors open inwards
  const wrong = homeOf({ ...base, doors: [door('d', [500, 250], [600, 250], { opens: 'east' })] }).doorsById.get('d')!;
  assert.deepEqual([wrong.axis, wrong.swingTo, wrong.exterior], ['x', -1, true]);
  assert.equal(homeOf({ ...base, doors: [door('d', [450, 250], [600, 250])] }).doorsById.get('d')!.leaves, 2);
});

test('an L-shaped room', () => {
  const home = homeOf(plan({ rooms: [room('l', lshape)] })), l = home.rooms[0];
  near(l.area, 6 * 2.5 + 3 * 2.5);
  assert.deepEqual(l.walls.map(w => w.id), ['l.wall.north', 'l.wall.east', 'l.wall.south', 'l.wall.east-2', 'l.wall.south-2', 'l.wall.west']);
  assert.equal(l.rects.length, 2);
  // the label sits in the largest rectangle, not in the notch
  assert.equal(roomAt(home, l.labelPos[0], l.labelPos[1])?.id, 'l');
  assert.equal(roomAt(home, 5, 4), null);
  // one wall body around it, following the notch
  assert.equal(home.structure.rings.length, 1);
  assert.equal(home.structure.rings[0].holes.length, 1);
  assert.equal(home.structure.rings[0].exterior.length, 6);
});

test('rooms that touch are open to each other', () => {
  const home = homeOf(plan({ rooms: [room('a', box(0, 0, 400, 300), { use: 'kitchen' }), room('b', box(400, 0, 900, 450), { use: 'living' })] }));
  assert.equal(home.facesById.has('a.wall.east'), false);
  const west = home.facesById.get('b.wall.west')!;
  // the west side of b runs upwards: first the part with a wall, then the open part
  assert.deepEqual(west.spans, [[0, 1.5]]);
  assert.equal(home.structure.solids.some(r => inRect(4, 1.5, [r[0] - 0.01, r[1], r[2] + 0.01, r[3]])), false);
});

test('walls between rooms are as thick as the gap', () => {
  const home = homeOf(plan({ walls: { outer: 30, inner: 10 }, rooms: [room('a', box(0, 0, 300, 300)), room('b', box(345, 0, 600, 300))], doors: [door('d', [300, 100], [300, 190])] }));
  const d = home.doors[0];
  near(d.faceB - d.faceA, 0.45);
  assert.ok(home.structure.solids.some(r => r[0] <= 3 && r[2] >= 3.45), 'solid through the whole thickness');
});

test('a wide gap between rooms is one thick wall, also where four rooms meet', () => {
  const home = homeOf(plan({ walls: { outer: 10, inner: 10 }, rooms: [room('a', box(0, 0, 300, 300)), room('b', box(355, 0, 600, 300)), room('c', box(0, 355, 300, 600)), room('d', box(355, 355, 600, 600))] }));
  assert.equal(home.structure.rings.length, 1);
  assert.equal(home.structure.rings[0].holes.length, 4, 'four rooms and no hollow space');
  // further apart than the thickest wall: two buildings
  const two = homeOf(plan({ walls: { outer: 10, inner: 10 }, rooms: [room('a', box(0, 0, 300, 300)), room('b', box(365, 0, 600, 300))] }));
  assert.equal(two.structure.rings.length, 2);
});

test('a balcony has railings where it is open, and no ceiling', () => {
  const base = twoRooms();
  const home = homeOf({ ...base, rooms: [...base.rooms, room('out', box(100, 275, 300, 400), { use: 'balcony' })], doors: [...base.doors, door('b', [150, 250], [250, 250], { kind: 'slide' })] });
  const out = home.roomsById.get('out')!;
  assert.equal(out.ceiling, null);
  assert.ok(out.floorLevel < 0);
  assert.deepEqual(out.walls, []);
  assert.deepEqual(out.rails.map(r => r.id), ['out.rail.east', 'out.rail.south', 'out.rail.west']);
  assert.deepEqual(out.rails.find(r => r.id === 'out.rail.south')!.rect, [0.92, 4, 3.08, 4.08]);
  assert.equal(home.doorsById.get('b')!.exterior, false);
  near(home.area.outdoor, 2 * 1.25);
  const terrace = homeOf({ ...base, rooms: [...base.rooms, room('out', box(100, 275, 300, 400), { use: 'terrace' })] });
  assert.ok(terrace.roomsById.get('out')!.rails.every(r => !r.visible), 'a terrace has an invisible edge that keeps the walker in');
});

test('outside doors get a small floor to stand on, which never reaches into another part of the home', () => {
  const home = homeOf(twoRooms());
  assert.deepEqual(home.landings[0].rect, [4.65, 2.75, 6.35, 4.05]);
  // a U-shaped home: the door in the notch faces another wing 100 cm away
  const u = homeOf(plan({ walls: { outer: 20, inner: 10 }, rooms: [room('a', box(0, 0, 300, 200)), room('b', box(0, 340, 300, 540))], doors: [door('d', [100, 200], [190, 200])] }));
  near(u.landings[0].rect[3] - u.landings[0].rect[1], 1);
});

test('the walk starts where the plan says, or inside the front door, or in the largest room', () => {
  const base = twoRooms();
  assert.deepEqual(homeOf({ ...base, start: { at: [50, 60], look: 90 } }).start, { position: [0.5, 0.6], yaw: -90 });
  // front door in the south wall: 60 cm inside, looking north
  assert.deepEqual(homeOf(base).start, { position: [5.5, 1.9], yaw: 0 });
  assert.deepEqual(homeOf({ ...base, start: { at: [305, 60], look: 90 } }).start.position, [5.5, 1.9]);
  assert.deepEqual(homeOf({ ...base, doors: [] }).start.position, [5.05, 1.25]);
  assert.ok(homeOf(plan({})).start.position.every(Number.isFinite));
});

test('names come from the plan, or from the use, with numbers when there are several', () => {
  const home = homeOf(plan({ rooms: [room('a', box(0, 0, 300, 300), { use: 'bedroom' }), room('b', box(310, 0, 600, 300), { use: 'bedroom' }), room('c', box(610, 0, 900, 300), { use: 'bedroom', name: 'غرفة سارة' })], doors: [door('d', [310, 100], [310, 190])] }));
  assert.deepEqual(home.rooms.map(r => r.names.en), ['Bedroom 1', 'Bedroom 2', 'غرفة سارة']);
  assert.deepEqual(home.rooms.map(r => r.names.ar), ['غرفة النوم 1', 'غرفة النوم 2', 'غرفة سارة']);
  assert.match(home.doors[0].names.en, /^Bedroom \d door$/);
});

test('a plan gives the same home every time, and calculating it costs nothing the second time', () => {
  const p = twoRooms();
  assert.equal(homeOf(p), homeOf(p));
  assert.notEqual(homeOf(p), homeOf({ ...p }));
  assert.deepEqual(homeOf(p), homeOf({ ...p }));
});

test('300 random homes: the walls are complete, every door is open and nothing else is', () => {
  for (let seed = 1; seed <= 300; seed++) checkBody(randomHome(seed), `seed ${seed}`);
});

function checkBody(p: Plan, text: string): void {
  const home = homeOf(p), { solids, rings, blocks } = home.structure;
  // the drawn walls and the walls that stop the walker are the same, apart from the windows
  const windows = blocks.filter(b => b.kind === 'sill').map(b => b.rect), doors = blocks.filter(b => b.kind === 'threshold').map(b => b.rect);
  near(ringArea(home) + rectArea(windows), rectArea(solids), text);
  // walls and rooms together fill the home, apart from the doors
  const [x0, y0, x1, y1] = home.bounds;
  near(rectArea(solids) + rectArea(doors) + home.area.indoor, (x1 - x0) * (y1 - y0), text);
  const solid = (x: number, y: number) => solids.some(r => inRect(x, y, r));
  for (const d of home.doors) {
    const s = (d.s0 + d.s1) / 2 + 0.0013, a = (d.faceA + d.faceB) / 2 + 0.0013;
    const at = (across: number, along: number): Vec2 => (d.axis === 'x' ? [along, across] : [across, along]);
    assert.equal(solid(...at(a, s)), false, `${text}: ${d.id} is blocked`);
    assert.equal(solid(...at(a, d.s0 - 0.005)) && solid(...at(a, d.s1 + 0.005)), true, `${text}: ${d.id} has no frame`);
    assert.equal(roomAt(home, ...at(d.faceA - 0.05, s))?.id ?? null, d.rooms[0], text);
    assert.equal(roomAt(home, ...at(d.faceB + 0.05, s))?.id ?? null, d.rooms[1], text);
  }
  for (const r of home.rooms) for (const w of r.walls) {
    const ux = (w.b[0] - w.a[0]) / w.length, uy = (w.b[1] - w.a[1]) / w.length;
    for (let s = 0.0137; s < w.length; s += 0.071) { // odd steps, so that no point lies exactly on a border
      const x = w.a[0] + ux * s, y = w.a[1] + uy * s;
      const inDoor = w.openings.some(o => o.type === 'door' && s > o.s0 && s < o.s1), edge = w.openings.some(o => Math.abs(s - o.s0) < 1e-6 || Math.abs(s - o.s1) < 1e-6);
      if (edge) continue;
      assert.equal(solid(x - w.inward[0] * 0.0213, y - w.inward[1] * 0.0213), !inDoor, `${text}: behind ${w.id} at ${s}`);
      assert.equal(roomAt(home, x + w.inward[0] * 0.0213, y + w.inward[1] * 0.0213)?.id, r.id, `${text}: in front of ${w.id} at ${s}`);
    }
  }
}

test('the largest allowed plan is still quick', () => {
  const rooms = Array.from({ length: 60 }, (_, i) => { const x = (i % 10) * 590, y = Math.floor(i / 10) * 900 + (i % 10); return room(`r${i}`, i % 2 ? box(x, y, x + 500, y + 700) : [[x, y], [x + 500, y], [x + 500, y + 300], [x + 260, y + 300], [x + 260, y + 700], [x, y + 700]]); });
  const windows = rooms.flatMap((r, i) => [0, 1, 2].map(k => window(`w${i}-${k}`, [r.corners[0][0] + 20 + k * 150, r.corners[0][1]], [r.corners[0][0] + 120 + k * 150, r.corners[0][1]])));
  const started = performance.now();
  const home = homeOf(plan({ rooms, windows }));
  const took = performance.now() - started;
  assert.equal(home.rooms.length, 60);
  assert.equal(home.windows.length, 180);
  assert.ok(took < 1500, `${Math.round(took)} ms`);
});
