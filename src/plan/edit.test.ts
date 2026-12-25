import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDoor, addFixture, addRoom, addWindow, checkPlan, hasErrors, homeOf, moveFixture, moveOpening, moveRoom, moveWall, newHomePlan, pickPlan,
  rectCorners, remove, reshapeRoom, roomAt, resizeRoom, setDoor, setHome, setRoom, setStart, snapMove, snapRect, snapWall, turnFixture, wallSpot,
  type Plan, type Point,
} from './index.ts';
import { box, dice, door, fixture, plan, randomHome, realHomes, room, twoRooms, window } from './testing.ts';

const corners = (p: Plan, id: string) => p.rooms.find(r => r.id === id)!.corners;
const sizeOf = (p: Plan, id: string): Point => { const xs = corners(p, id).map(c => c[0]), ys = corners(p, id).map(c => c[1]); return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; };
const clean = (p: Plan) => assert.deepEqual(checkPlan(p).filter(i => i.level === 'error'), []);
/** A hallway with three rooms above it: the usual flat. */
const flat = (): Plan => plan({
  rooms: [room('a', box(0, 0, 300, 300)), room('b', box(310, 0, 600, 300)), room('c', box(610, 0, 900, 300)), room('hall', box(0, 310, 900, 440), { use: 'hall' })],
  doors: [door('da', [200, 310], [290, 310]), door('db', [500, 310], [590, 310]), door('dc', [650, 310], [740, 310]), door('front', [900, 330], [900, 420])],
  windows: [window('wa', [100, 0], [200, 0]), window('wc', [700, 0], [800, 0])],
});

test('editing never changes the plan it was given', () => {
  const before = flat(), copy = structuredClone(before);
  moveWall(before, 'a', 1, 40); moveRoom(before, 'a', 5, 5); resizeRoom(before, 'a', { width: 200 }); remove(before, ['a']);
  reshapeRoom(before, 'a', [0, 0, 50, 50], 'cut'); setRoom(before, 'a', { name: 'x' }); setHome(before, { outer: 30 });
  assert.deepEqual(before, copy);
});

test('a wall between two rooms moves with both rooms and keeps its thickness', () => {
  const { plan: p, dropped } = moveWall(twoRooms(), 'left', 1, 50);
  assert.deepEqual(sizeOf(p, 'left'), [350, 250]);
  assert.deepEqual(corners(p, 'right')[0], [360, 0]);
  assert.deepEqual(dropped, []);
  // the door came along
  assert.deepEqual([p.doors[0].from, p.doors[0].to], [[360, 80], [360, 170]]);
  assert.equal(homeOf(p).doors[0].rooms.join(), 'left,right');
  clean(p);
});

test('the wall of a hallway moves as one wall, or only for one room', () => {
  const together = moveWall(flat(), 'b', 2, 40).plan;
  for (const id of ['a', 'b', 'c']) assert.equal(sizeOf(together, id)[1], 340);
  assert.equal(sizeOf(together, 'hall')[1], 90);
  assert.deepEqual(together.doors.slice(0, 3).map(d => d.from[1]), [350, 350, 350]);
  clean(together);
  const alone = moveWall(flat(), 'b', 2, -40, true).plan;
  assert.deepEqual([sizeOf(alone, 'a')[1], sizeOf(alone, 'b')[1], sizeOf(alone, 'hall')[1]], [300, 260, 130]);
  assert.equal(homeOf(alone).doorsById.get('db')!.faceB - homeOf(alone).doorsById.get('db')!.faceA > 0.49, true, 'the wall is thicker there');
  clean(alone);
});

test('a wall stops where it would break something', () => {
  const p = moveWall(flat(), 'hall', 0, 500).plan;            // push the upper wall of the hallway down
  assert.equal(sizeOf(p, 'hall')[1], 60);                      // the smallest room
  clean(p);
  const q = moveWall(flat(), 'a', 1, -2000).plan;
  assert.equal(sizeOf(q, 'a')[0], 60);
  clean(q);
  // alone: stops at the thinnest wall, or goes all the way until the rooms touch
  assert.equal(corners(moveWall(twoRooms(), 'left', 1, 8, true).plan, 'left')[1][0], 305);
  const touching = moveWall(twoRooms(), 'left', 1, 10, true);
  assert.equal(corners(touching.plan, 'left')[1][0], 310);
  assert.deepEqual(touching.dropped, ['between'], 'no wall, no door');
  clean(touching.plan);
});

test('a window stays where it is when another wall moves, and slides when its wall gets too short', () => {
  const wider = moveWall(flat(), 'a', 3, -100).plan;           // the left wall goes out
  assert.deepEqual(wider.windows[0].from, [100, 0]);
  const narrower = moveWall(flat(), 'a', 1, -120).plan;        // the right wall comes in, to x = 180
  assert.deepEqual([narrower.windows[0].from, narrower.windows[0].to], [[80, 0], [180, 0]]);
  clean(narrower);
  const gone = moveWall(flat(), 'a', 1, -220);                 // 80 cm are left, the window needs 100
  assert.ok(gone.dropped.includes('wa'));
  clean(gone.plan);
});

test('a notch that is pushed until it is gone leaves a plain rectangle', () => {
  const l: Point[] = [[0, 0], [600, 0], [600, 250], [300, 250], [300, 500], [0, 500]];
  const base = plan({ rooms: [room('l', l)], windows: [window('w', [600, 50], [600, 150])], fixtures: [fixture('s', 'basin', [0, 0], [60, 48], 'north')] });
  const p = moveWall(base, 'l', 1, -300).plan;                 // the right side of the wing goes back to the inner corner
  assert.deepEqual(corners(p, 'l'), box(0, 0, 300, 500));
  assert.deepEqual(p.windows[0].from, [300, 50], 'the window came along');
  assert.deepEqual(p.fixtures[0].corner, [0, 0]);
  clean(p);
});

test('moving a room takes its doors, windows, fixtures and the start point along', () => {
  const base = { ...flat(), fixtures: [fixture('wc', 'toilet', [0, 0], [40, 68], 'north')], start: { at: [100, 200] as Point, look: 0 } };
  const { plan: p } = moveRoom(base, 'a', -40, 0);
  assert.deepEqual(corners(p, 'a'), box(-40, 0, 260, 300));
  assert.deepEqual(p.windows[0].from, [60, 0]);
  assert.deepEqual(p.doors[0].from, [160, 310]);
  assert.deepEqual(p.fixtures[0].corner, [-40, 0]);
  assert.deepEqual(p.start!.at, [60, 200]);
  assert.deepEqual(p.windows[1], base.windows[1]);
});

test('typed sizes: the room gets exactly this size, the others keep theirs', () => {
  const { plan: p } = resizeRoom(flat(), 'a', { width: 342, depth: 317 });
  assert.deepEqual(sizeOf(p, 'a'), [342, 317]);
  assert.deepEqual(['b', 'c'].map(id => sizeOf(p, id)), [[290, 300], [290, 300]]);
  assert.equal(corners(p, 'b')[0][0] - corners(p, 'a')[1][0], 10, 'the wall keeps its thickness');
  assert.equal(sizeOf(p, 'hall')[1], 130);
  clean(p);
  const small = resizeRoom(flat(), 'a', { width: 250 }).plan;
  assert.deepEqual([sizeOf(small, 'a')[0], sizeOf(small, 'b')[0], corners(small, 'b')[0][0]], [250, 290, 260]);
  clean(small);
  // impossible sizes come back as they are, and the check says what is wrong
  assert.ok(hasErrors(checkPlan(resizeRoom(flat(), 'a', { width: 20 }).plan)));
});

test('an L-shaped room is made by adding or cutting a rectangle', () => {
  const base = plan({ rooms: [room('a', box(0, 0, 400, 300))], windows: [window('w', [350, 300], [250, 300])] });
  const more = reshapeRoom(base, 'a', [0, 300, 200, 500], 'add')!;
  assert.deepEqual(corners(more.plan, 'a'), [[0, 0], [400, 0], [400, 300], [200, 300], [200, 500], [0, 500]]);
  assert.deepEqual(more.dropped, []);
  clean(more.plan);
  const partly = reshapeRoom(base, 'a', [200, 300, 400, 500], 'add')!;
  assert.deepEqual([partly.plan.windows[0].from, partly.plan.windows[0].to], [[180, 300], [80, 300]], 'slides to what is left of its wall, clear of the wall that now meets it');
  assert.deepEqual(reshapeRoom(base, 'a', [50, 300, 400, 500], 'add')!.dropped, ['w'], 'too little is left of its wall');
  assert.deepEqual(reshapeRoom(base, 'a', [0, 300, 400, 500], 'add')!.plan.windows[0].from, [350, 500], 'the room only got deeper: the window came along');
  const less = reshapeRoom(base, 'a', [300, 0, 400, 100], 'cut')!;
  assert.equal(corners(less.plan, 'a').length, 6);
  clean(less.plan);
  assert.equal(reshapeRoom(base, 'a', [500, 500, 600, 600], 'add'), null, 'two separate pieces are not a room');
  assert.equal(reshapeRoom(base, 'a', [100, 100, 200, 200], 'cut'), null, 'neither is a ring');
  assert.equal(reshapeRoom(base, 'a', [-10, -10, 900, 900], 'cut'), null, 'nor nothing');
});

test('removing a room removes what belongs to it', () => {
  const base = { ...flat(), fixtures: [fixture('wc', 'toilet', [0, 0], [40, 68], 'north')] };
  const { plan: p, dropped } = remove(base, ['a']);
  assert.deepEqual(p.rooms.map(r => r.id), ['b', 'c', 'hall']);
  assert.deepEqual(dropped.sort(), ['da', 'wa']);
  assert.deepEqual(p.fixtures, []);
  clean(p);
  assert.deepEqual(remove(base, ['db', 'wc']).plan.doors.map(d => d.id), ['da', 'dc', 'front']);
});

test('adding a room gives it an id and leaves the rest alone', () => {
  const { plan: p, id } = addRoom(flat(), { use: 'bathroom', corners: box(0, 450, 300, 650), name: '  Bath\n' });
  assert.equal(id, 'room-1');
  assert.deepEqual(p.rooms.at(-1), { id: 'room-1', use: 'bathroom', name: 'Bath', corners: box(0, 450, 300, 650) });
  assert.deepEqual([p.doors, p.windows], [flat().doors, flat().windows]);
  assert.equal(setRoom(p, id!, { name: '' }).plan.rooms.at(-1)!.name, undefined);
  assert.equal(setRoom(p, id!, { ceiling: 240 }).plan.rooms.at(-1)!.ceiling, 240);
  assert.equal('ceiling' in setRoom(setRoom(p, id!, { ceiling: 240 }).plan, id!, { ceiling: null }).plan.rooms.at(-1)!, false);
});

test('the pointer finds a place for a door or window on the nearest wall', () => {
  const base = flat();
  const spot = wallSpot(base, [420, 306], 90)!;
  assert.deepEqual([spot.from, spot.to, spot.rooms], [[375, 310], [465, 310], ['b', 'hall']]);
  assert.deepEqual([wallSpot(base, [100, 306], 90)!.rooms, wallSpot(base, [-4, 200], 90)!.rooms], [['a', 'hall'], [null, 'a']]);
  const { plan: p, id } = addDoor(base, spot);
  const added = p.doors.find(d => d.id === id)!;
  assert.equal(added.opens, 'north', 'into the smaller room');
  clean(p);
  // next to another door: it slides beside it
  const beside = wallSpot(base, [540, 306], 90)!;
  assert.deepEqual([beside.from[0], beside.to[0]], [410, 500]);
  // windows only in outer walls
  assert.equal(wallSpot(base, [450, 306], 100, { outside: true, reach: 20 }), null);
  assert.deepEqual(wallSpot(base, [450, -15], 100, { outside: true })!.rooms, [null, 'b']);
  assert.equal(wallSpot(base, [450, 150], 100, { reach: 60 }), null, 'the middle of a room is no wall');
  clean(addWindow(base, wallSpot(base, [450, -15], 100, { outside: true })!).plan);
  // moving an opening may use its own place
  const moved = moveOpening(base, 'wa', wallSpot(base, [160, 0], 100, { outside: true, moving: 'wa' })!).plan;
  assert.deepEqual(moved.windows[0].from, [110, 0]);
  const turned = moveOpening(base, 'da', wallSpot(base, [305, 100], 90, { moving: 'da' })!).plan;
  assert.equal(homeOf(turned).doorsById.get('da')!.axis, 'y');
  clean(turned);
  assert.deepEqual(checkPlan(turned).filter(i => i.code === 'door-direction'), []);
});

test('a door that is moved along its wall keeps its hinges on the same side, whichever way it was drawn', () => {
  const base = flat(), { from, to } = base.doors[0];
  for (const ends of [{ from, to }, { from: to, to: from }]) for (const hinge of ['from', 'to'] as const) {
    const drawn = setDoor(base, 'da', { ...ends, hinge }).plan, side = (p: Plan) => homeOf(p).doorsById.get('da')!.hinge;
    const moved = moveOpening(drawn, 'da', wallSpot(drawn, [from[0] - 40, from[1]], 90, { moving: 'da' })!).plan;
    assert.notEqual(moved.doors[0].from[0], drawn.doors[0].from[0]);
    assert.equal(side(moved), side(drawn), `drawn from ${ends.from}, hinges at ${hinge}`);
  }
});

test('a door keeps a direction that fits its wall', () => {
  const p = setDoor(flat(), 'da', { opens: 'east' }).plan;
  assert.ok(['north', 'south'].includes(p.doors[0].opens));
  assert.equal(setDoor(flat(), 'da', { opens: 'south', hinge: 'to' }).plan.doors[0].hinge, 'to');
});

test('fixtures turn their back to the nearest wall and stay inside', () => {
  const base = plan({ rooms: [room('bath', box(0, 0, 300, 250))] });
  const back = (at: Point) => { const f = addFixture(base, 'toilet', at).plan.fixtures[0]; return [f.back, ...f.corner]; };
  assert.deepEqual(back([150, 20]), ['north', 130, 0]);
  assert.deepEqual(back([150, 230]), ['south', 130, 182]);
  assert.deepEqual(back([10, 120]), ['west', 0, 100]);
  assert.deepEqual(back([290, 120]), ['east', 232, 100]);
  assert.deepEqual(back([1, 1]).slice(1), [0, 0]);
  const p = addFixture(base, 'bathtub', [150, 240]).plan, id = p.fixtures[0].id;
  assert.deepEqual(moveFixture(p, id, [20, 125]).plan.fixtures[0], { id, kind: 'bathtub', back: 'west', size: [75, 170], corner: [0, 40] });
  const turned = turnFixture(p, id).plan.fixtures[0];
  assert.deepEqual([turned.back, turned.size], ['west', [75, 170]]);
  clean(p);
});

test('thickness, ceiling and start', () => {
  // a window drawn in the middle of the outer wall must survive a thinner wall
  const base = { ...twoRooms(), windows: [window('w', [60, -12], [180, -12])] };
  const p = setHome(base, { outer: 8, ceiling: 300, name: ' New ' }).plan;
  assert.deepEqual([p.walls.outer, p.ceiling, p.name, p.windows[0].from], [8, 300, 'New', [60, 0]]);
  clean(p);
  assert.deepEqual(setStart(p, { at: [10, 10], look: -90 }).plan.start, { at: [10, 10], look: 270 });
  assert.equal('start' in setStart(setStart(p, { at: [10, 10], look: 0 }).plan, null).plan, false);
});

test('what is under the pointer', () => {
  const base = { ...flat(), fixtures: [fixture('wc', 'toilet', [0, 0], [40, 68], 'north')] };
  assert.deepEqual(pickPlan(base, [250, 305]), { kind: 'door', id: 'da' });
  assert.deepEqual(pickPlan(base, [150, -10]), { kind: 'window', id: 'wa' });
  assert.deepEqual(pickPlan(base, [20, 30]), { kind: 'fixture', id: 'wc' });
  assert.deepEqual(pickPlan(base, [298, 150]), { kind: 'wall', id: 'a', edge: 1 });
  assert.deepEqual(pickPlan(base, [313, 150]), { kind: 'wall', id: 'b', edge: 3 });
  assert.deepEqual(pickPlan(base, [150, 200]), { kind: 'room', id: 'a' });
  assert.equal(pickPlan(base, [2000, 2000]), null);
});

test('drawing snaps to other rooms and to the grid', () => {
  const base = plan({ walls: { outer: 20, inner: 12 }, rooms: [room('a', box(0, 0, 305, 300))] });
  // left side: one wall away from room a; top: in line with it; the rest: on the grid
  assert.deepEqual(snapRect(base, [322, 6, 603, 214]), [317, 0, 600, 210]);
  assert.deepEqual(snapRect(base, [306, 6, 603, 214]), [305, 0, 600, 210], 'very close: the rooms touch');
  assert.deepEqual(snapRect(base, [40, 314, 200, 500], { outdoor: true }), [40, 320, 200, 500], 'a balcony stays outside the outer wall');
  const two = plan({ walls: { outer: 20, inner: 12 }, rooms: [room('a', box(0, 0, 305, 300)), room('b', box(400, 40, 600, 200))] });
  assert.deepEqual(snapMove(two, 'b', -80, -35), [-83, -40]);
  assert.deepEqual(snapMove(two, 'b', 203, 104), [200, 100]);
  // one wall away from a on every side, and in line with it at the same time
  assert.deepEqual([snapMove(two, 'b', -390, 270), snapMove(two, 'b', -615, -45), snapMove(two, 'b', -290, -210)], [[-400, 272], [-612, -40], [-295, -212]]);
  // a wall attracts what stands beside it, if only in part, and nothing else
  assert.deepEqual([-130, 160, 400].map(dy => snapMove(two, 'b', -80, dy)), [[-83, -130], [-83, 160], [-80, 400]]);
  assert.equal(snapWall(two, 'b', 3, -80), -83);
  assert.equal(snapWall(two, 'b', 1, 47), 50);
});

test('a new home is one room without any remark, and can be changed at once', () => {
  const p = newHomePlan();
  assert.deepEqual(checkPlan(p), []);
  const home = homeOf(p);
  assert.equal(home.rooms.length, 1); assert.equal(home.doors[0].exterior, true); assert.equal(home.windows.length, 1); assert.ok(roomAt(home, ...home.start.position));
  clean(addRoom(p, { use: 'bedroom', corners: rectCorners([462, 0, 800, 380]) }).plan);
});

test('3000 random edits: nothing throws, walls never break a plan, and every opening sits on a wall', () => {
  const roll = dice(7), real = realHomes();
  let p = randomHome(1), edits = 0;
  for (let i = 0; i < 3000; i++) {
    // every third home is a real one
    if (i % 40 === 0) p = i % 120 ? randomHome(roll(1, 5000)) : real[roll(0, real.length - 1)][1];
    const id = p.rooms[roll(0, p.rooms.length - 1)]?.id;
    if (!id) { p = randomHome(roll(1, 5000)); continue; }
    const n = corners(p, id).length, at: Point = [roll(-50, 1500), roll(-50, 1200)];
    const spot = wallSpot(p, at, roll(60, 120));
    const next = [
      () => moveWall(p, id, roll(0, n - 1), roll(-300, 300)),
      () => moveWall(p, id, roll(0, n - 1), roll(-150, 150), true),
      () => moveRoom(p, id, roll(-60, 60), roll(-60, 60)),
      () => resizeRoom(p, id, { width: roll(80, 500), depth: roll(80, 500) }),
      () => reshapeRoom(p, id, [at[0], at[1], at[0] + roll(40, 300), at[1] + roll(40, 300)], roll(0, 1) ? 'add' : 'cut') ?? { plan: p, dropped: [] },
      () => (spot ? addDoor(p, spot) : { plan: p, dropped: [] }),
      () => remove(p, roll(0, 9) === 0 ? [id] : [p.doors[0]?.id ?? '']),
    ];
    const kind = roll(0, next.length - 1), edit = next[kind]();
    const errors = checkPlan(edit.plan).filter(e => e.level === 'error');
    // moving a wall, removing things and doors from wallSpot() are always safe; the others may be refused by the store
    if ([0, 1, 5, 6].includes(kind)) assert.deepEqual(errors, [], `edit ${i}, kind ${kind}`);
    assert.doesNotThrow(() => homeOf(edit.plan));
    if (!errors.length) { p = edit.plan; edits++; }
  }
  assert.ok(edits > 1500, `${edits} edits were possible`);
});
