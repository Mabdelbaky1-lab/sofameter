import { test } from 'node:test';
import assert from 'node:assert/strict';
import newHomeFile from '../../tests/homes/my-new-home.home.json' with { type: 'json' };
import { createHomeStore } from '../core/store.ts';
import { checkPlan } from './check.ts';
import { addDoor, addRoom, moveRoom, moveWall, remove, reshapeRoom, setRoom } from './edit.ts';
import { edgesOf, runsAlongX } from './outline.ts';
import { readPlan } from './read.ts';
import { snapWall, wallSpot } from './snap.ts';
import { box, dice, door, drawnHome, gapBetween, plan, realHomes, room, someHomes, window } from './testing.ts';
import { freeSize, heldBy, readSize, sideOf, typeSize, typedSizes, type TypedEdit, type TypedSize } from './typed.ts';
import type { Plan, PlanRoom, Point } from './types.ts';
import { LIMITS, hasWalls } from './types.ts';

const roomOf = (p: Plan, id: string): PlanRoom => p.rooms.find(r => r.id === id)!;
const lengths = (r: PlanRoom): number[] => edgesOf(r.corners).map(e => e.length);
const errorsOf = (p: Plan): string[] => checkPlan(p).filter(i => i.level === 'error').map(i => i.code);
/** Typed sizes as words, whatever number their side has: "hall across 450". Opposite sides of a rectangle are one size. */
const words = (p: Plan, list: TypedSize[]): string[] =>
  Array.from(new Set(list.map(t => `${t.room} ${runsAlongX(edgesOf(roomOf(p, t.room).corners)[t.side].side) ? 'across' : 'down'} ${t.cm}`))).sort();
const sizes = (p: Plan): string[] => words(p, typedSizes(p));

/** Picture 06: a new home, the width of the living room typed, everything else only drawn. */
const newHome = (): Plan => readPlan(newHomeFile).plan!;
/** A hall with a corner. The bedroom stands in the corner. Sides of the hall: 600, 150, 450, 350, 150, 500. */
const cornerHall = (typed: number[] = []): Plan => plan({
  walls: { outer: 15, inner: 15 },
  rooms: [room('hall', [[0, 0], [600, 0], [600, 150], [150, 150], [150, 500], [0, 500]], { typed }), room('bed', box(165, 165, 600, 500))],
  doors: [door('d', [150, 300], [150, 390], { opens: 'east' })],
});
/** A corridor that goes around a bathroom on three sides. The wall on the left of the bathroom is 15 cm, the one on its right as given. */
const aroundBath = (right: number): Plan => plan({
  walls: { outer: 15, inner: 15 },
  rooms: [room('corridor', [[0, 0], [150, 0], [150, 300], [385 + right, 300], [385 + right, 0], [550, 0], [550, 450], [0, 450]]), room('bath', box(165, 0, 385, 285))],
});

test('picture 06: the wall of a typed size stays, from both of its sides, until somebody lets it change', () => {
  const home = newHome(), held = [{ room: 'living', side: 0, cm: 520 }];
  assert.deepEqual([heldBy(home, 'living', 1), heldBy(home, 'kitchen', 3)], [held, held], 'the kitchen stands behind the same wall');
  assert.equal(moveWall(home, 'living', 1, 30).plan, home);
  assert.equal(moveWall(home, 'kitchen', 3, -30).plan, home);
  assert.deepEqual([snapWall(home, 'living', 1, 33), snapWall(home, 'kitchen', 3, -33)], [0, 0]);
  // the length was never typed: its wall can be dragged
  assert.deepEqual(heldBy(home, 'living', 2), []);
  assert.deepEqual(lengths(roomOf(moveWall(home, 'living', 2, 20).plan, 'living')), [520, 410, 520, 410]);
  // only the side of the kitchen: the living room keeps its width
  assert.deepEqual(heldBy(home, 'kitchen', 3, true), []);
  assert.deepEqual(lengths(roomOf(moveWall(home, 'kitchen', 3, 20, true).plan, 'kitchen')), [250, 390, 250, 390]);

  const free = freeSize(home, 'living', 0).plan;
  assert.ok(!('typed' in roomOf(free, 'living')), 'without a mark the field is left out');
  const wide = moveWall(free, 'living', 1, 30).plan;
  assert.deepEqual([lengths(roomOf(wide, 'living'))[0], lengths(roomOf(wide, 'kitchen'))[0]], [550, 240]);
});

test('typing a size: exactly this size, marked, and the rooms behind move along as a whole', () => {
  const home = newHome(), edit = typeSize(home, 'living', 0, 540);
  assert.deepEqual(edit.moved, [{ room: 'kitchen', by: 20 }]);
  assert.deepEqual([roomOf(edit.plan, 'living').corners, roomOf(edit.plan, 'living').typed], [box(0, 0, 540, 390), [0]]);
  assert.deepEqual(roomOf(edit.plan, 'kitchen').corners, box(555, 0, 825, 390));
  for (const id of ['bath', 'bed', 'hall']) assert.equal(roomOf(edit.plan, id), roomOf(home, id));
  // what belongs to the kitchen comes along: the passage in its wall, its window and its sink
  assert.deepEqual([edit.plan.doors[0].from, edit.plan.windows[1].from, edit.plan.fixtures[0].corner], [[540, 113], [613, 0], [639, 0]]);
  assert.deepEqual([edit.dropped, errorsOf(edit.plan)], [[], []]);

  // inwards the same, and the lower wall for the length
  assert.deepEqual(typeSize(home, 'living', 0, 505).moved, [{ room: 'kitchen', by: 15 }]);
  const deep = typeSize(home, 'living', 1, 400);
  assert.deepEqual([deep.moved, roomOf(deep.plan, 'living').typed], [[{ room: 'bed', by: 10 }, { room: 'hall', by: 10 }], [0, 1]]);
  // the size it has already: only the mark is new, and typing it twice changes nothing
  const marked = typeSize(home, 'kitchen', 0, 270);
  assert.deepEqual([marked.plan.rooms.map(r => r.corners), roomOf(marked.plan, 'kitchen').typed, marked.moved], [home.rooms.map(r => r.corners), [0], []]);
  assert.equal(typeSize(marked.plan, 'kitchen', 2, 270).plan, marked.plan, 'opposite sides of a rectangle are one size');
  assert.deepEqual([typeSize(home, 'nobody', 0, 100).plan, typeSize(home, 'living', 9, 100).plan], [home, home]);
  assert.deepEqual([sideOf(roomOf(home, 'living'), 'width'), sideOf(roomOf(home, 'living'), 'length')], [0, 1]);
});

test('when the right or the lower wall is held, the wall at the other end moves; when both are held, nothing does', () => {
  const free = typeSize(cornerHall(), 'hall', 4, 170);                          // how wide the lower arm is
  assert.deepEqual([lengths(roomOf(free.plan, 'hall')), roomOf(free.plan, 'hall').typed, free.moved], [[600, 150, 430, 350, 170, 500], [4], [{ room: 'bed', by: 20 }]]);
  const left = typeSize(cornerHall([2]), 'hall', 4, 170);                       // the 450 beside the bedroom were typed: the left wall goes out
  assert.deepEqual([lengths(roomOf(left.plan, 'hall')), roomOf(left.plan, 'hall').typed, left.moved], [[620, 150, 450, 350, 170, 500], [2, 4], []]);
  const both = cornerHall([0, 2]), none = typeSize(both, 'hall', 4, 170);
  assert.equal(none.plan, both);
  assert.deepEqual(none.held, [{ room: 'hall', side: 2, cm: 450 }, { room: 'hall', side: 0, cm: 600 }]);
  assert.deepEqual([none.moved, none.dropped], [[], []]);
  // letting one of them change is enough
  assert.equal(typeSize(freeSize(both, 'hall', 0).plan, 'hall', 4, 170).held, undefined);
  // the size that is typed anew never holds itself
  assert.equal(typeSize(cornerHall([4]), 'hall', 4, 160).held, undefined);
});

test('something in the way: the room grows into the wall between, and if that is not enough, nothing changes', () => {
  const thick = aroundBath(25), some = typeSize(thick, 'bath', 0, 230);
  assert.deepEqual([roomOf(some.plan, 'bath').corners, some.moved, some.hits], [box(165, 0, 395, 285), [], undefined], 'the corridor cannot move along: it stands on both sides');
  assert.equal(roomOf(some.plan, 'corridor'), roomOf(thick, 'corridor'));
  const much = typeSize(thick, 'bath', 0, 240);
  assert.equal(much.plan, thick);
  assert.deepEqual([much.hits, much.held, much.moved, much.dropped], [{ room: 'corridor', by: 10 }, undefined, [], []], 'a wall never gets thinner than the inner walls of this plan');
  assert.deepEqual(typeSize(aroundBath(15), 'bath', 0, 240).hits, { room: 'corridor', by: 20 });
  // a room that stands further away than a wall is no neighbour, but nobody is pushed over it
  const far = plan({ walls: { outer: 10, inner: 10 }, rooms: [room('a', box(0, 0, 300, 300)), room('far', box(400, 0, 700, 300))] });
  assert.deepEqual([typeSize(far, 'a', 0, 390).moved, typeSize(far, 'a', 0, 900).hits], [[], { room: 'far', by: 510 }]);
  // two rooms that do not face each other yet may not run into each other either
  const beside = plan({ walls: { outer: 10, inner: 10 }, rooms: [room('a', box(0, 0, 300, 300)), room('b', box(310, 0, 500, 300)), room('c', box(550, 303, 800, 600))] });
  assert.deepEqual(typeSize(beside, 'a', 0, 400).hits, { room: 'c', by: 50 }, 'only 3 cm would be left between the two');
});

test('rooms that are open to each other stay together, in both directions', () => {
  const pair = plan({ rooms: [room('living', box(0, 0, 400, 300)), room('dining', box(400, 0, 700, 300))] });
  for (const [cm, by] of [[450, 50], [402, 2], [360, 40]]) {
    const edit = typeSize(pair, 'living', 0, cm);
    assert.deepEqual([edit.moved, roomOf(edit.plan, 'living').corners, roomOf(edit.plan, 'dining').corners], [[{ room: 'dining', by }], box(0, 0, cm, 300), box(cm, 0, cm + 300, 300)]);
  }
  // the kitchen stands above the dining room; the living room is on the right of both, and open to the dining room
  const open = plan({ walls: { outer: 15, inner: 15 }, rooms: [room('kitchen', box(0, 0, 300, 300)), room('dining', box(0, 315, 315, 600)), room('living', box(315, 0, 800, 600))] });
  const wide = typeSize(open, 'kitchen', 0, 320);
  assert.deepEqual(wide.moved, [{ room: 'dining', by: 20 }, { room: 'living', by: 20 }]);
  assert.deepEqual([roomOf(wide.plan, 'dining').corners, roomOf(wide.plan, 'living').corners], [box(20, 315, 335, 600), box(335, 0, 820, 600)], 'no wall appears between the two');
  assert.deepEqual(typeSize(wide.plan, 'kitchen', 0, 300).plan.rooms.map(r => r.corners), open.rooms.map(r => r.corners), 'typed back, everything is where it was');
  // a room that touches two sides of the typed room cannot leave one of them by less than a wall
  const both = plan({ walls: { outer: 15, inner: 15 }, rooms: [room('hall', [[0, 0], [300, 0], [300, 100], [200, 100], [200, 200], [300, 200], [300, 300], [0, 300]]), room('living', box(300, 0, 800, 300))] });
  assert.deepEqual([typeSize(both, 'hall', 0, 303).hits, typeSize(both, 'hall', 0, 303).plan], [{ room: 'living', by: 3 }, both]);
  const left = typeSize(both, 'hall', 0, 320);
  assert.deepEqual([errorsOf(left.plan), left.moved, roomOf(left.plan, 'living').corners], [[], [{ room: 'living', by: 20 }], box(320, 0, 820, 300)]);
});

test('a shorter room stays open to the next one, and a wall comes between them only when no other end is free', () => {
  // the kitchen is open to the living room below it, and that one cannot come along, because the bathroom is in its way
  const others = [room('living', box(0, 330, 600, 820)), room('bath', box(434, 184, 600, 316), { use: 'bathroom' })], walls = { outer: 36, inner: 14 };
  const home = plan({ walls, rooms: [room('kitchen', box(0, 0, 420, 330)), ...others] }), after = (p: Plan, side: number, cm: number) => { const edit = typeSize(p, 'kitchen', side, cm); return [edit.moved, roomOf(edit.plan, 'kitchen').corners, edit.plan.rooms.slice(1)]; };
  for (const cm of [329, 326, 325, 300]) assert.deepEqual(after(home, 1, cm), [[], box(0, 330 - cm, 420, 330), others], `${cm}`);
  // the upper end of this kitchen is held by the typed 200 cm on its left
  const held = plan({ walls, rooms: [room('kitchen', [[0, 0], [420, 0], [420, 330], [100, 330], [100, 200], [0, 200]], { typed: [5] }), ...others] });
  assert.deepEqual(after(held, 1, 320), [[], [[0, 0], [420, 0], [420, 320], [100, 320], [100, 200], [0, 200]], others]);
});

test('a yard on three sides of the house: no wall beside it gets thinner than the inner walls either', () => {
  /** The wall on the right of the living room is 20 cm thick, the one on its left as given. */
  const house = (left: number, inner: number) => plan({
    walls: { outer: 10, inner },
    rooms: [room('living', box(170, 0, 500, 300), { use: 'living' }), room('yard', [[0, 0], [170 - left, 0], [170 - left, 320], [520, 320], [520, 0], [700, 0], [700, 500], [0, 500]], { use: 'courtyard' })],
  });
  // either the yard goes along, or the room grows into the wall between
  for (const [left, moved] of [[20, [{ room: 'yard', by: 8 }]], [12, []]] as const) {
    const home = house(left, 12), wide = typeSize(home, 'living', 0, 338), more = typeSize(home, 'living', 0, 339);
    assert.deepEqual([roomOf(wide.plan, 'living').corners, wide.moved, errorsOf(wide.plan)], [box(170, 0, 508, 300), moved, []]);
    assert.deepEqual([more.plan, more.hits], [home, { room: 'yard', by: 1 }]);
  }
  assert.deepEqual(typeSize(house(20, 20), 'living', 0, 338).hits, { room: 'yard', by: 8 });
});

test('a terrace that moves along can pass a balcony: neither has a wall that needs a place', () => {
  const home = plan({ rooms: [room('living', box(0, 0, 400, 300)), room('deck', box(415, 0, 600, 300), { use: 'terrace' }), room('high', box(610, 300, 900, 500), { use: 'balcony' })] });
  assert.deepEqual([typeSize(home, 'living', 0, 500).moved, errorsOf(typeSize(home, 'living', 0, 500).plan)], [[{ room: 'deck', by: 100 }], []]);
  // a room there has walls
  const walled = { ...home, rooms: home.rooms.map(r => (r.id === 'high' ? { ...r, use: 'storage' as const } : r)) };
  assert.deepEqual(typeSize(walled, 'living', 0, 500).hits, { room: 'high', by: 90 });
});

test('up to 60 cm between two rooms are one wall, and what stands behind it moves along; behind a wider gap nothing moves', () => {
  for (const [gap, moved] of [[60, [{ room: 'b', by: 5 }]], [61, []]] as const) {
    const home = plan({ rooms: [room('a', box(0, 0, 300, 300)), room('b', box(300 + gap, 0, 700, 300))] });
    assert.deepEqual(typeSize(home, 'a', 0, 305).moved, moved);
    assert.deepEqual(moveWall(home, 'a', 1, 5).plan.rooms[1].corners[0][0], 300 + gap + (gap === 60 ? 5 : 0));
  }
});

test('a size that no room can have comes back as a plan that is refused, with a sentence', () => {
  assert.deepEqual(errorsOf(typeSize(newHome(), 'living', 0, 20).plan), ['room-small']);
  assert.deepEqual(errorsOf(typeSize(newHome(), 'living', 0, 6100).plan), ['home-large']);
});

test('a hall with a corner can get sizes in any order, also when the longer part becomes the shorter one', () => {
  const l = plan({ rooms: [room('hall', [[0, 0], [300, 0], [300, 200], [500, 200], [500, 400], [0, 400]])] });
  const first = typeSize(l, 'hall', 0, 600).plan;                                // drawn 300, and the lower part is 500 wide
  assert.deepEqual([roomOf(first, 'hall').corners, roomOf(first, 'hall').typed], [[[0, 0], [600, 0], [600, 200], [500, 200], [500, 400], [0, 400]], [0]]);
  const equal = typeSize(l, 'hall', 0, 500).plan;
  assert.deepEqual([roomOf(equal, 'hall').corners, roomOf(equal, 'hall').typed], [box(0, 0, 500, 400), [0]], 'no corner is left');
  // the lower wall of the short side cannot go through the floor: the upper wall goes out
  const high = typeSize(l, 'hall', 1, 450).plan;
  assert.deepEqual([lengths(roomOf(high, 'hall')), errorsOf(high)], [[300, 450, 200, 200, 500, 650], []]);
  // a typed side may not disappear in the wall that it meets
  const typed = { ...l, rooms: [{ ...l.rooms[0], typed: [1] }] };
  const wide = typeSize(typed, 'hall', 0, 500).plan;
  assert.deepEqual([lengths(roomOf(wide, 'hall')), roomOf(wide, 'hall').typed], [[500, 200, 200, 200, 700, 400], [0, 1]], 'the left wall goes out instead');
  const dragged = moveWall(typed, 'hall', 1, 200).plan;
  assert.deepEqual([sizes(dragged), lengths(roomOf(dragged, 'hall'))[2]], [['hall down 200'], 10], 'the step stays big enough to be seen');
});

test('the marks go with their sides when a room gets another shape', () => {
  const base = plan({ rooms: [room('a', box(0, 0, 400, 300), { typed: [0, 1] })] });
  const marks = (p: Plan | undefined) => p && typedSizes(p).map(t => [t.side, t.cm]);
  assert.deepEqual(marks(reshapeRoom(base, 'a', [0, 300, 200, 500], 'add')?.plan), [[0, 400], [1, 300]], 'the lower and the left side have new corners');
  assert.deepEqual(marks(reshapeRoom(base, 'a', [300, 0, 400, 100], 'cut')?.plan), [[4, 400], [5, 300]], 'the upper and the right side have new corners: their opposite sides carry the sizes');
  const back = reshapeRoom(base, 'a', [300, 0, 400, 100], 'cut')!.plan;
  assert.deepEqual(marks(reshapeRoom(back, 'a', [300, 0, 400, 100], 'add')?.plan), [[0, 400], [1, 300]], 'and a rectangle has one mark for two sides again');
  assert.deepEqual(marks(reshapeRoom(base, 'a', [0, 300, 400, 500], 'add')?.plan), [[0, 400]], 'the room got longer: only the width is still what somebody measured');
  // a notch that is dragged until it is gone
  const notch = plan({ rooms: [room('l', [[0, 0], [600, 0], [600, 250], [300, 250], [300, 500], [0, 500]], { typed: [4, 5] })] });
  assert.deepEqual([marks(moveWall(notch, 'l', 1, -300).plan), roomOf(moveWall(notch, 'l', 1, -300).plan, 'l').corners], [[[0, 300], [1, 500]], box(0, 0, 300, 500)]);
});

/** What has to be true after every typed size that was taken over. */
function checkTyped(before: Plan, edit: TypedEdit, id: string, side: number, cm: number, where: string): void {
  const was = edgesOf(roomOf(before, id).corners)[side], more = cm - was.length, across = runsAlongX(was.side) ? 0 : 1;
  // this size is what was typed, and every other typed size is what it was
  const rectangle = roomOf(before, id).corners.length === 4, others = typedSizes(before).filter(t => t.room !== id || t.side !== (rectangle ? side % 2 : side));
  assert.deepEqual(sizes(edit.plan), Array.from(new Set([...words(before, others), `${id} ${across === 0 ? 'across' : 'down'} ${cm}`])).sort(), where);

  // rooms move as a whole, all by the same way; everybody else stays
  const names = edit.moved.map(m => m.room), ways = new Set<string>();
  for (const r of before.rooms) {
    const next = roomOf(edit.plan, r.id), shift: Point = [next.corners[0][0] - r.corners[0][0], next.corners[0][1] - r.corners[0][1]];
    if (r.id === id) continue;
    if (!names.includes(r.id)) { assert.deepEqual(next.corners, r.corners, `${where}: ${r.id} moved and nobody says so`); continue; }
    assert.deepEqual(next.corners, r.corners.map(([x, y]) => [x + shift[0], y + shift[1]]), `${where}: ${r.id} has other sizes`);
    assert.deepEqual([Math.abs(shift[across]), shift[1 - across]], [Math.abs(more), 0], where);
    ways.add(shift.join());
  }
  assert.ok(ways.size <= 1, where);
  for (const m of edit.moved) assert.equal(m.by, Math.abs(more), where);

  // the room itself: only sizes along this direction change, and at most one besides the typed one
  const old = roomOf(before, id), own = roomOf(edit.plan, id);
  if (own.corners.length === old.corners.length) {
    const changed = edgesOf(old.corners).filter((e, i) => e.length !== edgesOf(own.corners)[i].length);
    assert.ok(changed.length <= 2 && changed.every(e => runsAlongX(e.side) === runsAlongX(was.side)), where);
  }

  // no wall gets thinner than the inner walls, unless it was thinner before; and no wall disappears
  before.rooms.forEach((a, i) => before.rooms.slice(i + 1).forEach(b => {
    if (!hasWalls(a.use) && !hasWalls(b.use)) return;
    const then = gapBetween(a, b), next = gapBetween(roomOf(edit.plan, a.id), roomOf(edit.plan, b.id));
    if (then === 0 && next !== null && a.id !== id && b.id !== id) assert.equal(next, 0, `${where}: ${a.id} and ${b.id} were open to each other`);
    if (next !== null) assert.ok(next >= (then === null ? LIMITS.wall[0] : Math.min(then, before.walls.inner)), `${where}: ${a.id} and ${b.id} are ${next} cm apart, before ${then}`);
  }));

  const things = (p: Plan) => [...p.doors, ...p.windows, ...(p.checks ?? [])], left = new Set(things(edit.plan).map(o => o.id));
  assert.deepEqual(things(before).filter(o => !left.has(o.id)).map(o => o.id).sort(), [...edit.dropped].sort(), where);
}

test('500 random homes and the real ones: the size is exactly what was typed, and nothing else changes its size', () => {
  const seen = { done: 0, moved: 0, held: 0, hits: 0, refused: 0 };
  for (const [name, home, roll] of someHomes(500)) {
    assert.deepEqual(errorsOf(home), [], name);
    for (let n = 0; n < 10; n++) {
      const target = home.rooms[roll(0, home.rooms.length - 1)], side = roll(0, target.corners.length - 1), was = edgesOf(target.corners)[side].length;
      const cm = Math.max(1, was + (roll(0, 3) ? roll(-40, 40) : roll(-300, 300)));
      const edit = typeSize(home, target.id, side, cm), where = `${name}, ${target.id}, side ${side}: ${was} to ${cm}`;
      if (edit.held) {
        seen.held++;
        assert.equal(edit.plan, home, where);
        assert.ok(edit.held.length > 0 && edit.held.every(h => typedSizes(home).some(t => t.room === h.room && t.side === h.side && t.cm === h.cm)), where);
        const free = edit.held.reduce((p, h) => freeSize(p, h.room, h.side).plan, home);
        assert.equal(typeSize(free, target.id, side, cm).held, undefined, where);
      } else if (edit.hits) {
        seen.hits++;
        assert.equal(edit.plan, home, where);
        const { room: other, by } = edit.hits;
        assert.ok(by > 0 && by <= Math.abs(cm - was) && other !== target.id && roomOf(home, other), where);
        // so many centimetres nearer to the old size, and it works; one less, and it does not
        const back = cm > was ? -1 : 1;
        assert.equal(typeSize(home, target.id, side, cm + by * back).hits, undefined, where);
        assert.ok(typeSize(home, target.id, side, cm + (by - 1) * back).hits, where);
      } else if (errorsOf(edit.plan).length) {
        seen.refused++;
        for (const code of errorsOf(edit.plan)) assert.ok(['room-small', 'home-large', 'outline-crosses'].includes(code), `${where}: ${code}`);
      } else {
        if (cm !== was) seen.done++;
        if (edit.moved.length) seen.moved++;
        checkTyped(home, edit, target.id, side, cm, where);
      }
    }
  }
  assert.ok(seen.done > 3000 && seen.moved > 1000 && seen.held > 100 && seen.hits > 20 && seen.refused > 50, JSON.stringify(seen));
});

test('1,000 random changes: no typed size ever changes by itself', () => {
  const roll = dice(2026), tried: Record<string, number> = {}, real = realHomes();
  let store = createHomeStore({ plan: drawnHome(1), designs: [], pictures: {} }), known = new Map<Plan, string[]>(), start = '';
  for (let i = 0; i < 1000; i++) {
    if (i % 25 === 0 || !store.getState().plan.rooms.length) {
      // every third home is a real one
      const seed = roll(1, 5000), [name, home] = roll(1, 3) === 3 ? real[seed % real.length] : [`home ${seed}`, drawnHome(seed)];
      start = name; store = createHomeStore({ plan: home, designs: [], pictures: {} }); known = new Map();
    }
    const { plan: before, editPlan } = store.getState(), target = before.rooms[roll(0, before.rooms.length - 1)], side = roll(0, target.corners.length - 1);
    const list = sizes(before), of = (id: string) => list.filter(s => s.startsWith(`${id} `)), without = (id: string) => list.filter(s => !s.startsWith(`${id} `));
    known.set(before, list);
    const was = edgesOf(target.corners)[side].length, kind = roll(0, 9), where = `${start}, change ${i}, kind ${kind}, ${target.id} ${side}`;
    const now = () => sizes(store.getState().plan);
    if (kind <= 2) {                                                                         // type
      const cm = Math.max(30, was + roll(-50, 50)), edit = typeSize(before, target.id, side, cm);
      if (editPlan(edit).ok && edit.plan !== before) checkTyped(before, edit, target.id, side, cm, where); else assert.deepEqual(now(), list, where);
    } else if (kind <= 5) {                                                                  // drag a wall, or a whole room
      const by = roll(-200, 200);
      editPlan(kind === 5 ? moveRoom(before, target.id, by, roll(-50, 50)) : moveWall(before, target.id, side, kind === 4 ? by : snapWall(before, target.id, side, by), kind === 4));
      assert.deepEqual(now(), list, where);
    } else if (kind === 6) {                                                                 // add a room, a door, or a part of this room
      const x = roll(-300, 1500), y = roll(-300, 1200), rect: [number, number, number, number] = [x, y, x + roll(60, 400), y + roll(60, 400)], spot = wallSpot(before, [x, y], 90);
      editPlan(addRoom(before, { use: 'other', corners: box(...rect) })); assert.deepEqual(now(), list, where);
      if (spot) editPlan(addDoor(store.getState().plan, spot));
      assert.deepEqual(now(), list, where);
      const ok = editPlan(reshapeRoom(store.getState().plan, target.id, rect, roll(0, 1) ? 'add' : 'cut')).ok, left = now().filter(s => s.startsWith(`${target.id} `)), numbers = of(target.id).map(s => s.split(' ')[2]);
      assert.deepEqual(now().filter(s => !s.startsWith(`${target.id} `)), without(target.id), where);
      if (ok) for (const s of left) assert.ok(numbers.includes(s.split(' ')[2]), `${where}: ${s} was never typed`);
    } else if (kind === 7) {                                                                 // remove
      const gone = roll(0, 2) ? before.doors[0]?.id ?? '' : target.id;
      editPlan(remove(before, [gone])); assert.deepEqual(now(), without(gone), where);
    } else if (kind === 8) {                                                                 // undo, and sometimes again
      store.getState().undo();
      const back = known.get(store.getState().plan);
      if (back) assert.deepEqual(now(), back, where);
      if (roll(0, 1)) { store.getState().redo(); assert.deepEqual(now(), list, where); }
    } else {                                                                                 // a name, another use
      editPlan(setRoom(before, target.id, { name: `room ${i}`, use: 'study' })); assert.deepEqual(now(), list, where);
    }
    tried[kind] = (tried[kind] ?? 0) + 1;
    assert.deepEqual(errorsOf(store.getState().plan), [], where);
  }
  assert.ok(Object.values(tried).every(n => n > 50), JSON.stringify(tried));
});

test('a held wall names the sizes that hold it, wherever they stand on the wall', () => {
  // three rooms above a corridor: one long wall
  const flat = (typed: Record<string, number[]>) => plan({
    rooms: [room('a', box(0, 0, 300, 300)), room('b', box(310, 0, 600, 300)), room('c', box(610, 0, 900, 300)), room('corridor', box(0, 310, 900, 440))].map(r => (typed[r.id] ? { ...r, typed: typed[r.id] } : r)),
    windows: [window('w', [100, 0], [200, 0])],
  });
  assert.deepEqual(heldBy(flat({ c: [1] }), 'a', 2), [{ room: 'c', side: 1, cm: 300 }]);
  assert.deepEqual(heldBy(flat({ c: [1], corridor: [1] }), 'corridor', 0), [{ room: 'c', side: 1, cm: 300 }, { room: 'corridor', side: 1, cm: 130 }]);
  assert.deepEqual(heldBy(flat({ c: [1], corridor: [1] }), 'a', 2, true), []);
  assert.deepEqual(heldBy(flat({ c: [0], corridor: [0] }), 'a', 2), [], 'widths do not change when this wall moves');
  assert.deepEqual([heldBy(flat({}), 'nobody', 0), heldBy(flat({}), 'a', 7)], [[], []]);
});

test('what people type: units, both kinds of digits, and both signs for the decimal', () => {
  const read = (text: string, unit: 'm' | 'cm' | 'mm' = 'm') => { const r = readSize(text, unit); return r && (r.exact ? r.cm : `about ${r.cm}`); };
  const all: [string, 'm' | 'cm' | 'mm', number | string | null][] = [
    ['5.20', 'm', 520], ['5,2', 'm', 520], ['520', 'm', 520], ['5', 'm', 500], ['29', 'm', 2900], ['30', 'm', 30], ['5 m 20', 'm', 520], ['5m20', 'm', 520], ['5 m 5', 'cm', 505], ['5 m 20 cm', 'mm', 520],
    ['204.5 cm', 'm', 'about 205'], ['204.4', 'cm', 'about 204'], ['204.5', 'm', 'about 205'], ['2.045 m', 'cm', 'about 205'], ['1.005 m', 'm', 'about 101'], ['2045 mm', 'm', 'about 205'], ['5200', 'mm', 520], ['5204', 'mm', 'about 520'],
    ['٥٫٢٠ م', 'cm', 520], ['٥٢٠ سم', 'm', 520], ['٥،٢ متر', 'cm', 520], ['٥٢٠', 'm', 520], ['۵۲۰', 'cm', 520], ['٥ م ٢٠', 'm', 520], ['٥ متر و ٢٠ سم', 'mm', 520], ['٥٢٠٠ ملم', 'm', 520], ['٢٠٤٫٥ سم', 'm', 'about 205'],
    [' 5.2 M ', 'cm', 520], ['5.20 metres', 'cm', 520], ['520 centimetres', 'm', 520], ['1,250', 'cm', 1250], ['1,250', 'm', 125], ['1,250 mm', 'm', 125], ['\u200f٥٢٠\u200f سم', 'm', 520], ['520\u00a0cm', 'm', 520],
    ['.5', 'm', 50], ['5.', 'm', 500], ['0', 'cm', 0],
    ['60.00', 'm', 6000], ['60', 'm', 60], ['60.5', 'm', 'about 61'], ['204,5', 'm', 'about 205'],
    // copied from a calculator
    ['3.3333333333333335', 'm', 'about 333'], ['2.0449999999999999 m', 'cm', 'about 204'], ['520.0000000000001', 'cm', 520], ['1234567890123', 'm', null],
    ['', 'm', null], ['   ', 'm', null], ['abc', 'm', null], ['-5', 'm', null], ['5.2.1', 'm', null], ['5 20', 'm', null], ['5 ft', 'm', null], ['5.2 m 20', 'm', null], ['5 m 200', 'm', null], ['m', 'm', null], ['.', 'm', null], ['1e3', 'cm', null], ['٥ كيلو', 'm', null],
  ];
  for (const [text, unit, wanted] of all) assert.equal(read(text, unit), wanted, `"${text}" in a field in ${unit}`);
});
