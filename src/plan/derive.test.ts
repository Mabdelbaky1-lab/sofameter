import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeOf, roomAt, type Home, type Plan, type PlanRoom, type Point, type Rect, type RoomUse, type Vec2 } from './index.ts';
import { layoutOf, seatOpening } from './layout.ts';
import { box, dice, door, drawnHome, plan, randomHome, realHomes, room, twoRooms, window } from './testing.ts';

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
  // above and below the openings, up to the ceiling of 270 and down to the floor
  assert.deepEqual(home.structure.blocks.map(b => [b.id, b.z0, b.z1]), [
    ['between.lintel', 2.1, 2.7], ['between.threshold', -0.03, 0], ['front.lintel', 2.1, 2.7], ['front.threshold', -0.03, 0], ['view.lintel', 2.1, 2.7], ['view.sill', 0, 0.9],
  ]);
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
  const leaves = (cm: number, more: object = {}) => homeOf({ ...base, doors: [door('d', [450, 250], [450 + cm, 250], more)] }).doorsById.get('d')!.leaves;
  for (const kind of ['swing', 'slide']) assert.deepEqual([50, 119, 120, 150].map(cm => leaves(cm, { kind })), [1, 1, 2, 2], kind);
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
  // the same limit for a shaft between four rooms
  for (const [free, holes] of [[60, 4], [61, 5]]) {
    const around = [box(100, 0, 500, 290), box(100, 310 + free, 500, 700), box(0, 300, 290, 300 + free), box(310 + free, 300, 700, 300 + free)];
    const { rings } = homeOf(plan({ walls: { outer: 10, inner: 10 }, rooms: around.map((corners, i) => room(`r${i}`, corners)) })).structure;
    assert.deepEqual(rings.map(r => r.holes.length), [holes], `${free} cm`);
  }
});

test('a door in front of two rooms that are open to each other leads into the one that has more of it, also before it stands in the plan', () => {
  const layout = layoutOf(plan({ rooms: [room('a', box(0, 0, 300, 300)), room('b', box(300, 0, 600, 300)), room('c', box(0, 310, 300, 610)), room('d', box(300, 310, 600, 610))] }));
  const sides = (from: number, to: number) => { const seat = seatOpening(layout, [from, 300], [to, 300]); return typeof seat === 'string' ? seat : [seat.sideA, seat.sideB]; };
  assert.deepEqual([sides(240, 330), sides(270, 360)], [[0, 2], [1, 3]]);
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

test('a balcony that is longer than the house has railings on both sides of the wall, and belongs to the size of the home', () => {
  const walls = { outer: 20, inner: 10 }, seen = (a: Point[], b: Point[], side: string) => {
    const home = homeOf(plan({ walls, rooms: [room('a', a), room('b', b, { use: 'balcony' })] }));
    return [home.bounds, home.center, home.roomsById.get('b')!.rails.filter(r => r.id.includes(side)).map(r => r.rect)];
  };
  // the wall of the room reaches from -20 to 320, and a railing is 8 cm thick
  assert.deepEqual(seen(box(0, 0, 300, 300), box(310, -200, 500, 600), 'west'), [[-0.2, -2.08, 5.08, 6.08], [2.44, 2], [[3.02, 3.2, 3.1, 6.08], [3.02, -2.08, 3.1, -0.2]]]);
  assert.deepEqual(seen(box(200, 0, 500, 300), box(0, -200, 190, 600), 'east'), [[-0.08, -2.08, 5.2, 6.08], [2.56, 2], [[1.9, -2.08, 1.98, -0.2], [1.9, 3.2, 1.98, 6.08]]]);
});

test('outside doors get a small floor to stand on, which never reaches into another part of the home', () => {
  const home = homeOf(twoRooms());
  assert.deepEqual(home.landings[0].rect, [4.65, 2.75, 6.35, 4.05]);
  assert.deepEqual(home.landings[0].barriers, [[4.55, 4.05, 6.45, 4.15], [4.55, 2.75, 4.65, 4.05], [6.35, 2.75, 6.45, 4.05]], 'nobody falls off');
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

/** The house of twoRooms() with a yard below it, `gap` centimetres away. The yard may begin and end before or after the house. */
const withYard = (gap: number, from: number, to: number, more: Partial<PlanRoom> = {}): Plan => {
  const { rooms, doors: [between], ...rest } = twoRooms(), y = 250 + gap;
  return { ...rest, rooms: [...rooms, room('yard', box(from, y, to, y + 400), { use: 'courtyard', ...more })], doors: [between, door('garden', [450, y], [590, y], { kind: 'slide' }), door('gate', [450, y + 400], [560, y + 400])] };
};

test('the wall between a house and its yard is one wall of the house, however thick it is, and no corner stays open', () => {
  for (const gap of [5, 12, 25, 26, 32, 50, 51, 60]) for (const from of [-200, -25, -10, 0, 10, 40, 305, 310]) for (const to of [600, 690, 700, 710, 725, 900]) {
    const { solids, yard } = homeOf(withYard(gap, from, to)).structure, text = `gap ${gap}, yard from ${from} to ${to}`;
    const at = (rects: Rect[], x: number, y: number) => rects.some(r => inRect(x / 100, y / 100, r));
    // the first room that faces the yard begins here; where the yard begins further inside, its own wall goes up to the house
    const first = from < 300 ? 0 : 310, left = from < first + 25 ? first - 25 : from, right = to > 675 ? 725 : to;
    for (let y = 250.5; y < 250 + gap; y += 3) for (let x = Math.max(from, 0) - 24.5; x < Math.min(to, 700) + 25; x += 5) {
      if (x > 450 && x < 590) continue; // the door
      const own = y > 275 && (x < left || x > right);
      assert.ok(at(solids, x, y), `${text}: a gap at ${x}, ${y}`);
      assert.equal(at(yard, x, y), own, `${text}: ${own ? 'high' : 'low'} at ${x}, ${y}`);
    }
  }
});

test('a yard in the corner of an L-shaped house: the thick walls meet without a hole between them', () => {
  for (const outer of [10, 20, 30]) for (const gap of [15, 25, 40, 60]) {
    const { solids, yard } = homeOf(plan({ walls: { outer, inner: 10 }, rooms: [room('house', lshape, { use: 'living' }), room('yard', box(300 + gap, 250 + gap, 800, 700), { use: 'courtyard' })] })).structure;
    for (let x = 300.5; x < 300 + gap; x += 2) for (let y = 250.5; y < 250 + gap; y += 2) {
      assert.deepEqual([solids, yard].map(rects => rects.some(r => inRect(x / 100, y / 100, r))), [true, false], `outer ${outer}, gap ${gap}: at ${x}, ${y}`);
    }
  }
  // four yards that meet with thick walls between them: what closes the middle is no higher than these walls
  const four = homeOf(plan({ walls: { outer: 10, inner: 10 }, rooms: [box(0, 0, 300, 300), box(350, 0, 600, 300), box(0, 350, 300, 600), box(350, 350, 600, 600)].map((corners, i) => room(`y${i}`, corners, { use: 'courtyard' })) })).structure;
  assert.equal(four.rings.length, 0); assert.ok(four.yard.some(r => inRect(3.25, 3.25, r)));
});

test('a gap between two terraces is no wall, and between a terrace and a yard it is the wall of the yard', () => {
  const beside = (use: RoomUse) => homeOf(plan({ walls: { outer: 15, inner: 10 }, rooms: [room('house', box(0, 0, 600, 300), { use: 'living' }), room('out', box(0, 315, 280, 600), { use: 'terrace' }), room('next', box(320, 315, 600, 615), { use })] }));
  const middle = (home: Home) => [home.structure.solids, home.structure.yard].map(rects => rects.some(r => inRect(3, 4.5, r)));
  assert.deepEqual([middle(beside('terrace')), beside('terrace').roomsById.get('out')!.rails.map(r => r.id)], [[false, false], ['out.rail.east', 'out.rail.south', 'out.rail.west']]);
  assert.deepEqual([middle(beside('courtyard')), beside('courtyard').roomsById.get('out')!.rails.map(r => r.id)], [[true, true], ['out.rail.south', 'out.rail.west']]);
});

test('the wall above a door to the yard goes up to the top of the house, and above the gate to the top of the yard wall', () => {
  // on the other side of the house the yard is above it on the drawing
  const turned = (p: Plan): Plan => ({ ...p, rooms: p.rooms.map(r => ({ ...r, corners: r.corners.map(([x, y]) => [x, -y]) })), windows: [], doors: p.doors.map(d => ({ ...d, from: [d.from[0], -d.from[1]], to: [d.to[0], -d.to[1]] })) });
  for (const gap of [12, 25, 40, 60]) for (const p of [withYard(gap, 0, 700), turned(withYard(gap, 0, 700))]) {
    const { blocks, height, yardHeight } = homeOf(p).structure, tops = ['garden', 'gate'].map(id => blocks.find(b => b.id === `${id}.lintel`)?.z1);
    assert.deepEqual([tops, height, yardHeight], [[2.7, 2.4], 2.7, 2.4], `gap ${gap}`);
  }
});

test('every side of a yard is as high as the wall behind it', () => {
  const check = (p: Plan, text: string) => {
    const home = homeOf(p), { yard, solids, height, yardHeight } = home.structure;
    for (const face of home.roomsById.get('yard')!.walls) for (const [t0, t1] of face.spans) for (let t = t0 + 0.0037; t < t1; t += 0.0413) {
      const x = face.a[0] + ((face.b[0] - face.a[0]) * t) / face.length - face.inward[0] * 0.0213, y = face.a[1] + ((face.b[1] - face.a[1]) * t) / face.length - face.inward[1] * 0.0213;
      const behind = yard.some(r => inRect(x, y, r)) ? yardHeight : solids.some(r => inRect(x, y, r)) ? height : null;
      if (behind !== null) assert.equal(face.height, behind, `${text}: ${face.id} at ${t}`);
    }
  };
  for (const gap of [12, 25, 40, 60]) for (const [from, to] of [[0, 700], [-200, 900], [100, 900], [-200, 600], [310, 700]]) check(withYard(gap, from, to), `gap ${gap}, from ${from} to ${to}`);
  // a yard wall that is higher than a low house, and one with its own height
  check(withYard(25, -200, 900, { ceiling: 330 }), 'a high wall'); check(withYard(25, -200, 900, { ceiling: 180 }), 'a low wall');
  check({ ...withYard(25, -200, 900), rooms: withYard(25, -200, 900).rooms.map(r => (r.id === 'yard' ? r : { ...r, ceiling: 230 })) }, 'a low house');
  // homes as people draw them, with the yard further away or nearer
  let yards = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const home = drawnHome(seed), away = dice(seed)(0, 40);
    if (!home.rooms.some(r => r.id === 'yard')) continue;
    yards++; check({ ...home, rooms: home.rooms.map(r => (r.id === 'yard' ? { ...r, corners: r.corners.map(([x, y]) => [x, y + away]) } : r)), doors: [], windows: [] }, `seed ${seed}`);
  }
  assert.ok(yards > 60);
  // a yard in the corner of an L-shaped house, open to a second yard
  check(plan({ walls: { outer: 20, inner: 10 }, rooms: [room('house', lshape, { use: 'living' }), room('yard', box(320, 270, 900, 700), { use: 'courtyard' }), room('side', box(900, 300, 1200, 500), { use: 'courtyard' })] }), 'in the corner');
});

test('a side of a yard that is partly house and partly yard wall is several walls, and the longest one keeps the plain name', () => {
  const home = homeOf(withYard(25, -200, 900)), walls = home.roomsById.get('yard')!.walls;
  assert.deepEqual(walls.map(w => [w.id, w.height, w.a, w.b, w.length, w.spans]), [
    ['yard.wall.north-2', 2.4, [-2, 2.75], [-0.25, 2.75], 1.75, [[0, 1.75]]],
    ['yard.wall.north', 2.7, [-0.25, 2.75], [7.25, 2.75], 7.5, [[0, 7.5]]],
    ['yard.wall.north-3', 2.4, [7.25, 2.75], [9, 2.75], 1.75, [[0, 1.75]]],
    ['yard.wall.east', 2.4, [9, 2.75], [9, 6.75], 4, [[0, 4]]], ['yard.wall.south', 2.4, [9, 6.75], [-2, 6.75], 11, [[0, 11]]], ['yard.wall.west', 2.4, [-2, 6.75], [-2, 2.75], 4, [[0, 4]]],
  ]);
  // the door sits in its own part, measured from where that begins
  assert.deepEqual(walls.map(w => w.openings.map(o => [o.id, o.s0, o.s1])), [[], [['garden', 4.75, 6.15]], [], [], [['gate', 3.4, 4.5]], []]);
  // a yard with a second north side: that one keeps its number, whatever the first side is made of
  const around: Point[] = [[-200, 275], [900, 275], [900, 500], [1200, 500], [1200, 675], [-200, 675]], second = homeOf({ ...withYard(25, -200, 900), rooms: withYard(25, -200, 900).rooms.map(r => (r.id === 'yard' ? { ...r, corners: around } : r)) });
  assert.deepEqual(second.roomsById.get('yard')!.walls.filter(w => w.side === 'north').map(w => [w.id, w.edge]), [['yard.wall.north-3', 0], ['yard.wall.north', 0], ['yard.wall.north-4', 0], ['yard.wall.north-2', 2]]);
});

test('300 random homes: the walls are complete, every door is open and nothing else is', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const p = randomHome(seed), home = homeOf(p), [x0, y0, x1, y1] = home.bounds, doors = home.structure.blocks.filter(b => b.kind === 'threshold').map(b => b.rect);
    checkBody(p, `seed ${seed}`);
    // such a home is a full rectangle: walls and rooms together fill it, apart from the doors
    near(rectArea(home.structure.solids) + rectArea(doors) + home.area.indoor, (x1 - x0) * (y1 - y0), `seed ${seed}`);
  }
});

test('the real homes, with yards, terraces, thick walls and a light shaft: the walls are complete there, too', () => {
  for (const [name, home] of realHomes()) checkBody(home, name);
});

function checkBody(p: Plan, text: string): void {
  const home = homeOf(p), { solids, yard } = home.structure;
  // the drawn walls and the walls that stop the walker are the same, apart from the windows
  const windows = home.windows.reduce((sum, w) => sum + w.width * (w.faceB - w.faceA), 0);
  near(ringArea(home) + rectArea(yard) + windows, rectArea(solids), text);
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
