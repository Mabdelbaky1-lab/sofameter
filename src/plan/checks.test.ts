import { test } from 'node:test';
import assert from 'node:assert/strict';
import newHomeFile from '../../tests/homes/my-new-home.home.json' with { type: 'json' };
import { createHomeStore } from '../core/store.ts';
import { checkPlan, hasErrors } from './check.ts';
import { addCheck, checkResult, giveRest, setCheck, snapCheck, typeWall, type CheckPart } from './checks.ts';
import { addRoom, moveRoom, moveWall, remove, reshapeRoom, setHome, setRoom, type Edit } from './edit.ts';
import { explain } from './messages.ts';
import { edgesOf, insideOutline, outlineBounds } from './outline.ts';
import { readPlan } from './read.ts';
import { box, dice, drawnHome, gapBetween, plan, realHomes, room, someHomes } from './testing.ts';
import { freeSize, sideOf, typeSize, typedSizes } from './typed.ts';
import type { Plan, PlanCheck, PlanRoom, Point } from './types.ts';

const roomOf = (p: Plan, id: string): PlanRoom => p.rooms.find(r => r.id === id)!;
const lengths = (r: PlanRoom): number[] => edgesOf(r.corners).map(e => e.length);
const errorsOf = (p: Plan): string[] => checkPlan(p).filter(i => i.level === 'error').map(i => i.code);
const distance = ({ from, to }: { from: Point; to: Point }): number => Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]);
/** The way in short: "living 520 typed", "living|kitchen 15 guess". */
const inShort = (p: CheckPart): string => `${p.kind === 'room' ? p.room : p.between.join('|')} ${p.cm} ${p.mark}`;
const wayOf = (p: Plan, id: string, typedWalls?: number[]): string[] => checkResult(p, id, typedWalls)!.parts.map(inShort);

/** The home of picture 07: the width of the living room is typed, everything else is only drawn. */
const newHome = (): Plan => readPlan(newHomeFile).plan!;
/** Three rooms in a row, 300, 400 and 200 cm wide, with walls of 10 between them and 20 around them. */
const inRow = (typed: string[] = []): Plan => plan({
  walls: { outer: 20, inner: 10 },
  rooms: [room('a', box(0, 0, 300, 300)), room('b', box(310, 0, 710, 300)), room('c', box(720, 0, 920, 300))].map(r => (typed.includes(r.id) ? { ...r, typed: [0] } : r)),
});
const measured = (home: Plan, a: Point, b: Point, cm: number): { plan: Plan; id: string } => {
  const { plan: next, id } = addCheck(home, snapCheck(home, a, b)!, cm);
  return { plan: next, id: id! };
};
/** A line somewhere in or beside the home, as a finger might draw it. */
function randomLine(home: Plan, roll: (min: number, max: number) => number): [Point, Point] {
  const [x0, y0, x1, y1] = outlineBounds(home.rooms.flatMap(r => r.corners)), at = (): Point => [roll(x0 - 40, x1 + 40), roll(y0 - 40, y1 + 40)];
  return [at(), at()];
}

test('picture 07: 5.20 typed, a wall of 15 and 2.70 only drawn make 8.05, but the tape says 8.17', () => {
  const home = newHome(), ends = snapCheck(home, [30, 200], [790, 230])!;
  assert.deepEqual(ends, { from: [0, 200], to: [805, 200] });
  const { plan: with817, id } = addCheck(home, ends, 817);
  assert.deepEqual(with817.checks, [{ id: 'check-1', from: [0, 200], to: [805, 200], cm: 817 }]);
  assert.deepEqual(checkResult(with817, id!), {
    parts: [
      { kind: 'room', room: 'living', size: 'width', cm: 520, mark: 'typed' },
      { kind: 'wall', between: ['living', 'kitchen'], cm: 15, mark: 'guess' },
      { kind: 'room', room: 'kitchen', size: 'width', cm: 270, mark: 'drawn' },
    ],
    plan: 805, tape: 817, off: 12, normal: 2, state: 'short', order: [2, 0, 1], why: 'drawn', give: { part: 2, by: 12 },
  });

  // "Give the 12 cm to the kitchen": it is 2.82 wide, still only drawn, and plan and tape agree
  const given = giveRest(with817, id!);
  assert.deepEqual([lengths(roomOf(given.plan, 'kitchen')), 'typed' in roomOf(given.plan, 'kitchen'), given.moved], [[282, 390, 282, 390], false, []]);
  assert.deepEqual([checkResult(given.plan, id!)!.state, checkResult(given.plan, id!)!.off, given.plan.checks![0].to], ['same', 0, [817, 200]]);
  assert.deepEqual([errorsOf(given.plan), given.dropped], [[], []]);
});

test('a drawn line takes its longer direction, and both ends jump onto the nearest wall faces, inside or outside', () => {
  const home = newHome(), at = (a: Point, b: Point) => { const ends = snapCheck(home, a, b); return ends && [ends.from, ends.to]; };
  assert.deepEqual(at([100, 100], [500, 120]), [[0, 100], [520, 100]], 'one room');
  assert.deepEqual(at([790, 200], [20, 190]), [[805, 200], [0, 200]], 'from the right to the left');
  assert.deepEqual(at([200, 10], [220, 700]), [[200, 0], [200, 745]], 'downwards');
  assert.deepEqual(at([-60, 100], [900, 110]), [[-15, 100], [820, 100]], 'around the whole home');
  assert.deepEqual(at([-9, 100], [811, 100]), [[-15, 100], [805, 100]], 'in the thickness of a wall the nearer face counts');
  assert.deepEqual(at([530, 200], [700, 200]), [[535, 200], [805, 200]], 'only the second room');
  // nothing to measure
  for (const [a, b] of [[[515, 200], [540, 200]], [[0, 900], [800, 900]], [[100, 100], [100, 100]], [[20, 100], [60, 100]]] as [Point, Point][]) assert.equal(at(a, b), null, `${a} to ${b}`);
  assert.equal(snapCheck(plan({}), [0, 0], [500, 0]), null);
});

test('a tape cannot run inside a wall: the line goes to the nearest place beside it', () => {
  const home = newHome();                                                               // the wall below the living room and the kitchen: 390 to 405
  assert.deepEqual(snapCheck(home, [30, 395], [790, 395]), { from: [0, 389], to: [805, 389] });
  assert.deepEqual(snapCheck(home, [30, 401], [370, 401]), { from: [0, 405], to: [380, 405] });
  assert.deepEqual(snapCheck(home, [30, -12], [790, -12]), { from: [0, 0], to: [805, 0] }, 'just outside');
  assert.equal(snapCheck(home, [30, -60], [790, -60]), null, 'too far away');
  // the room in the middle ends earlier: a line through the wall below it goes up
  const low = plan({ walls: { outer: 15, inner: 15 }, rooms: [room('a', box(0, 0, 300, 400)), room('b', box(315, 0, 615, 200)), room('c', box(630, 0, 930, 400))] });
  const { plan: next, id } = measured(low, [10, 206], [900, 206], 930);
  assert.deepEqual([next.checks![0].from, wayOf(next, id)], [[0, 199], ['a 300 drawn', 'a|b 15 guess', 'b 300 drawn', 'b|c 15 guess', 'c 300 drawn']]);
  // the wall around a yard goes along with this line, and no room is near enough beside it, whichever of the two comes first
  for (const [a, y, top] of [[0, 440, 0], [500, 0, -40]]) {
    const yard = plan({ walls: { outer: 40, inner: 15 }, rooms: [room('a', box(0, a, 300, a + 400)), room('yard', box(40, y, 300, y + 460), { use: 'courtyard' })] });
    assert.deepEqual([snapCheck(yard, [5, 10], [5, 890]), snapCheck(yard, [20, 10], [20, 890])], [null, { from: [40, 0], to: [40, 900] }]);
    const isOff = (at: number) => checkPlan({ ...yard, checks: [{ id: 'c', from: [at, top], to: [at, top + 940], cm: 940 }] }).some(i => i.code === 'check-off');
    assert.deepEqual([isOff(5), isOff(40)], [true, false]);
  }
});

test('at an end of the home a tape goes through one outer wall, not along the corner of another one', () => {
  // the room above reaches 25 cm further out, and its wall 10 cm down beside the lower room
  for (const [x, line, ends] of [[-25, [[-44, 95], [290, 95]], [-20, 300]], [200, [[10, 95], [344, 95]], [0, 320]]] as const) {
    const home = plan({ walls: { outer: 20, inner: 10 }, rooms: [room('a', box(0, 90, 300, 400)), room('b', box(x, 0, x + 125, 80))] });
    assert.deepEqual(snapCheck(home, [...line[0]], [...line[1]]), { from: [ends[0], 100], to: [ends[1], 100] });
  }
});

test('behind both ends of a tape lies a room, so that a change elsewhere cannot take the long size away', () => {
  // the wall of the lower room goes 20 cm further to the right than the room itself, and a line through this corner meets no room there
  const home = plan({ walls: { outer: 20, inner: 10 }, rooms: [room('a', box(0, 0, 300, 300)), room('b', box(0, 600, 250, 900))] });
  for (const x of [250, 255, 259]) assert.deepEqual(snapCheck(home, [x, -50], [x, 590]), { from: [249, -20], to: [249, 580] }, `at ${x}`);
  const { plan: next, id } = measured(home, [255, -50], [255, 590], 600);
  assert.deepEqual(addRoom(next, { use: 'other', corners: box(-400, 0, -100, 300) }).plan.checks, [{ id, from: [249, -20], to: [249, 580], cm: 600 }]);
});

test('the narrowest part of a room that a long size can cross is as narrow as the shortest long size', () => {
  for (const [wide, found] of [[29, null], [30, { from: [200, 350], to: [230, 350] }]] as const) {
    const home = plan({ rooms: [room('a', [[0, 0], [400, 0], [400, 300], [200 + wide, 300], [200 + wide, 400], [200, 400], [200, 300], [0, 300]])] });
    assert.deepEqual([snapCheck(home, [201, 350], [200 + wide, 350]), hasErrors(checkPlan(home))], [found, false]);
  }
});

test('how far apart is normal, what to measure first, and who gets the rest', () => {
  const inside = 920, all = ['a', 'b', 'c'];
  const look = (typed: string[], tape: number, walls: number[] = []) => {
    const { plan: next, id } = measured(inRow(typed), [10, 100], [910, 100], tape), r = checkResult(next, id, walls)!;
    return [r.state, r.off, r.order.map(i => inShort(r.parts[i]).split(' ')[0]).join(' '), r.why, r.give && [inShort(r.parts[r.give.part]).split(' ')[0], r.give.by]];
  };
  assert.equal(checkResult(measured(inRow(), [10, 100], [910, 100], inside).plan, 'check-1')!.normal, 3, 'five parts and the tape itself: three centimetres');
  assert.deepEqual(look([], inside), ['same', 0, '', undefined, undefined]);
  assert.deepEqual([look([], inside + 3), look([], inside - 3)], [['near', 3, '', undefined, undefined], ['near', -3, '', undefined, undefined]]);

  // sizes that were only drawn come first, the longest in front. With more than one of them nobody gets the rest.
  assert.deepEqual(look([], inside + 4), ['short', 4, 'b a c a|b b|c', 'drawn', undefined]);
  assert.deepEqual(look(['b'], inside - 30), ['long', -30, 'a c b a|b b|c', 'drawn', undefined]);
  assert.deepEqual(look(['a', 'b'], inside + 30), ['short', 30, 'c b a a|b b|c', 'drawn', ['c', 30]]);
  assert.deepEqual(look(['b', 'c'], inside - 30), ['long', -30, 'a b c a|b b|c', 'drawn', ['a', -30]]);
  // all typed: two walls can hide 20 cm, more than that is in a size
  assert.deepEqual(look(all, inside + 20), ['short', 20, 'a|b b|c b a c', 'wall', undefined]);
  assert.deepEqual(look(all, inside + 21), ['short', 21, 'b a c a|b b|c', 'longest', undefined]);
  // one wall was typed, too: only the other one is left, as long as a wall can be so thick
  assert.deepEqual(look(all, inside + 9, [1]), ['short', 9, 'b|c b a c a|b', 'wall', ['b|c', 9]]);
  assert.deepEqual(look(all, inside + 50, [1]), ['short', 50, 'b a c b|c a|b', 'longest', ['b|c', 50]]);
  assert.deepEqual([look(all, inside + 51, [1]), look(all, inside - 5, [1]), look(all, inside - 6, [1])].map(r => r[4]), [undefined, ['b|c', -5], undefined]);
  // everything typed: nobody is left to blame
  assert.deepEqual(look(all, inside + 9, [1, 3]), ['short', 9, 'b a c a|b b|c', 'longest', undefined]);
  // a room would be too small
  assert.deepEqual([look(['a', 'b'], inside - 140), look(['a', 'b'], inside - 141)].map(r => r[4]), [['c', -140], undefined]);
});

test('the rest goes to one place only: a wall, or a room of any shape, and everything behind it moves along', () => {
  const { plan: rows, id } = measured(inRow(['a', 'c']), [10, 100], [910, 100], 950), wide = giveRest(rows, id);
  assert.deepEqual([wide.moved, wide.plan.rooms.map(r => r.corners)], [[{ room: 'c', by: 30 }], [box(0, 0, 300, 300), box(310, 0, 740, 300), box(750, 0, 950, 300)]]);
  assert.deepEqual([typedSizes(wide.plan), checkResult(wide.plan, id)!.off], [[{ room: 'a', side: 0, cm: 300 }, { room: 'c', side: 0, cm: 200 }], 0]);
  const typed = measured(inRow(['a', 'b', 'c']), [10, 100], [910, 100], 928), thick = giveRest(typed.plan, typed.id, [3]);
  assert.deepEqual([thick.moved, wayOf(thick.plan, typed.id)], [[{ room: 'b', by: 8 }, { room: 'c', by: 8 }], ['a 300 typed', 'a|b 18 guess', 'b 400 typed', 'b|c 10 guess', 'c 200 typed']]);
  // nothing to give, or no such long size
  assert.equal(giveRest(typed.plan, typed.id).plan, typed.plan);
  assert.equal(giveRest(rows, 'nobody').plan, rows);

  // a hall with a corner, its upper part 500 wide, its lower part 700: the way across the upper part is a size of its own
  const hall = (sides: number[]) => plan({ rooms: [room('hall', [[0, 0], [500, 0], [500, 200], [700, 200], [700, 400], [0, 400]], { typed: sides })] });
  const upper = (sides: number[]) => measured(hall(sides), [10, 100], [490, 100], 520);
  assert.deepEqual([[0], [2, 4], [4], [1, 3]].map(sides => wayOf(upper(sides).plan, 'check-1')), [['hall 500 typed'], ['hall 500 typed'], ['hall 500 drawn'], ['hall 500 drawn']], 'two typed sides can make a third size known');
  assert.deepEqual(lengths(roomOf(giveRest(upper([4]).plan, 'check-1').plan, 'hall')), [520, 200, 180, 200, 700, 400]);
  assert.deepEqual(lengths(roomOf(giveRest(upper([2]).plan, 'check-1').plan, 'hall')), [520, 200, 200, 200, 720, 400], 'the 200 beside it were typed: the left wall goes out');
});

test('a corridor on three sides: the rest cannot be given away when nothing can move, and the page does not offer it', () => {
  const around = plan({
    walls: { outer: 15, inner: 15 },
    rooms: [room('corridor', [[0, 0], [150, 0], [150, 300], [400, 300], [400, 0], [550, 0], [550, 450], [0, 450]], { typed: [0, 1, 2, 3, 4, 5, 6, 7] }), room('bath', box(165, 0, 385, 285))],
  });
  const { plan: next, id } = measured(around, [10, 100], [540, 100], 560), result = checkResult(next, id)!;
  assert.deepEqual([result.parts.map(inShort), result.order, result.why, result.give], [['corridor 150 typed', 'corridor|bath 15 guess', 'bath 220 drawn', 'bath|corridor 15 guess', 'corridor 150 typed'], [2, 1, 3, 0, 4], 'drawn', undefined]);
  assert.equal(giveRest(next, id).plan, next);
  assert.deepEqual(typeWall(next, id, 1, 30).hits, { room: 'corridor', by: 15 });
  assert.deepEqual(typeWall(next, id, 1, 30).plan, next);
});

test('sizes that were only rounded are never called wrong', () => {
  const roll = dice(7);
  for (let i = 0; i < 2000; i++) {
    // the true sizes in tenths of a millimetre, every one of them read to the nearest centimetre
    const near = (v: number): number => Math.floor(v / 100 + 0.5), rooms: PlanRoom[] = [], count = roll(1, 9);
    let x = 0, truth = 0;
    for (let n = 0; n < count; n++) {
      const width = roll(10_000, 60_000), wall = roll(1_000, 3_000);
      rooms.push(room(`r${n}`, box(x, 0, x + near(width), 300), { typed: [0] }));
      x += near(width) + near(wall); truth += width + (n < count - 1 ? wall : 0);
    }
    const home = plan({ rooms }), { plan: next, id } = measured(home, [5, 100], [rooms[count - 1].corners[1][0] - 5, 100], near(truth)), { state, off, normal, parts } = checkResult(next, id)!;
    assert.equal(parts.length, count * 2 - 1);
    assert.ok(state === 'same' || state === 'near', `row ${i}: ${off} of ${normal}`);
  }
});

/** The same way, found slowly: which room is there, one centimetre after the other, from just before the first end to just behind the last. */
function walk(home: Plan, { from, to }: { from: Point; to: Point }): { way: [string, number][]; before: string; behind: string } {
  const axis = from[1] === to[1] ? 0 : 1, step = Math.sign(to[axis] - from[axis]), way: [string, number][] = [];
  const roomAt = (s: number): string => { const p: Point = [from[0] + 0.5, from[1] + 0.5]; p[axis] = s; return home.rooms.find(r => insideOutline(p[0], p[1], r.corners))?.id ?? ''; };
  for (let s = from[axis]; s !== to[axis]; s += step) {
    const here = roomAt(s + step / 2), last = way[way.length - 1];
    if (last?.[0] === here) last[1]++; else way.push([here, 1]);
  }
  return { way, before: roomAt(from[axis] - step / 2), behind: roomAt(to[axis] + step / 2) };
}

test('1,500 lines in random homes and 600 in the real ones against a slow walk, centimetre by centimetre', () => {
  const seen = { lines: 0, outside: 0, open: 0 };
  for (const [name, home, roll] of someHomes(300)) {
    const outer = home.walls.outer;
    for (let n = 0; n < 5; n++) {
      const [a, b] = randomLine(home, roll), ends = snapCheck(home, a, b), where = `${name}, ${a} to ${b}`, axis = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 0 : 1;
      // it is the nearest line on which a tape can run: no line in between stays where it was drawn
      const wish = a[1 - axis], away = ends ? Math.abs(ends.from[1 - axis] - wish) : 31;
      const stays = (at: number): boolean => { const [p, q] = [a, b].map((c): Point => (axis === 0 ? [c[0], at] : [at, c[1]])); return snapCheck(home, p, q)?.from[1 - axis] === at; };
      assert.ok(away <= 31 && Array.from({ length: away }, (_, d) => d).every(d => !stays(wish - d) && !stays(wish + d)), where);
      if (!ends) continue;
      const { from, to } = ends;
      assert.equal(from[1 - axis], to[1 - axis], where);
      assert.ok(away <= 30, where);

      // each end lies on the side of exactly one room, or on the outer face of a wall
      const inThere = (s: number): boolean => { const p: Point = [0, 0]; p[axis] = s; p[1 - axis] = from[1 - axis] + 0.5; return home.rooms.some(r => insideOutline(p[0], p[1], r.corners)); };
      for (const [end, inwards] of [[from[axis], Math.sign(to[axis] - from[axis])], [to[axis], Math.sign(from[axis] - to[axis])]]) {
        const beside = [end - 0.5, end + 0.5].filter(inThere).length;
        if (beside === 0) { seen.outside++; assert.ok(Array.from({ length: outer }, (_, i) => end + inwards * (i + 0.5)).every(s => !inThere(s)), where); }
        assert.ok(beside < 2, `${where}: no wall at ${end}`);
      }
      // no side of a room is nearer to the place where the line was begun
      for (let s = 0; s < Math.abs(from[axis] - a[axis]); s++) for (const v of [a[axis] - s, a[axis] + s]) assert.equal(inThere(v - 0.5), inThere(v + 0.5), `${where}: ${v} is nearer than ${from}`);

      const { plan: next, id } = addCheck(home, ends, 100), { parts, plan: length } = checkResult(next, id!)!, { way, before, behind } = walk(home, ends);
      assert.deepEqual(parts.map(p => [p.kind === 'room' ? p.room : '', p.cm]), way, where);
      assert.equal(length, distance(ends), where);
      parts.forEach((p, i) => { if (p.kind === 'wall') assert.deepEqual(p.between, [i ? way[i - 1][0] : before, i + 1 < way.length ? way[i + 1][0] : behind], where); else assert.equal(p.size, axis === 0 ? 'width' : 'length', where); });
      if (parts.some((p, i) => i > 0 && p.kind === 'room' && parts[i - 1].kind === 'room')) seen.open++;
      seen.lines++;
    }
  }
  assert.ok(seen.lines > 1600 && seen.outside > 300 && seen.open > 110, JSON.stringify(seen));
});

test('300 plans with one wrong size, 200 of them random: the way contains it, the difference is exact, and giving the rest puts it right', () => {
  let done = 0;
  for (const [name, drawn, roll] of someHomes(2000)) {
    if (done === 300) break;
    const truth: Plan = { ...drawn, rooms: drawn.rooms.map(({ typed: _, ...r }) => r), checks: [] };
    const ends = snapCheck(truth, ...randomLine(truth, roll));
    if (!ends) continue;
    const { plan: right, id } = addCheck(truth, ends, distance(ends)), check = id!, before = checkResult(right, check)!;
    assert.deepEqual([before.state, before.off, before.order, before.give], ['same', 0, [], undefined], name);
    // one of the rooms on the way was measured wrong
    const parts = before.parts.filter((p, _, all) => p.kind === 'room' && roomOf(truth, p.room).corners.length === 4 && all.length > 2), part = parts[roll(0, Math.max(0, parts.length - 1))];
    if (part?.kind !== 'room') continue;
    const side = sideOf(roomOf(truth, part.room), part.size)!, by = roll(before.normal + 1, 60) * (roll(0, 1) ? 1 : -1);
    if (part.cm + by < 60) continue;
    const edit = typeSize(right, part.room, side, part.cm + by), where = `${name}, ${part.room} ${part.cm} by ${by}`;
    // a wall that got thinner instead hides the mistake from this line
    if (edit.plan === right || errorsOf(edit.plan).length || distance(edit.plan.checks![0]) === distance(ends)) continue;
    const wrong = freeSize(edit.plan, part.room, side).plan, others: Plan = { ...wrong, rooms: wrong.rooms.map(r => (r.id === part.room ? r : { ...r, typed: edgesOf(r.corners).map(e => e.index) })) };

    const result = checkResult(others, check)!, at = result.parts.findIndex(p => p.kind === 'room' && p.room === part.room);
    assert.deepEqual(result.parts[at], { ...part, cm: part.cm + by, mark: 'drawn' }, where);
    assert.deepEqual([result.off, result.state, result.order[0], result.why, result.give], [-by || 0, by < 0 ? 'short' : 'long', at, 'drawn', { part: at, by: -by }], where);
    const fixed = giveRest(others, check);
    assert.deepEqual([checkResult(fixed.plan, check)!.state, errorsOf(fixed.plan), fixed.dropped], ['same', [], []], where);
    assert.deepEqual(fixed.plan.rooms.map(lengths), truth.rooms.map(lengths), `${where}: every room has its true size again`);
    assert.ok(!('typed' in roomOf(fixed.plan, part.room)), where);
    done++;
  }
  assert.equal(done, 300);
});

test('how thick a wall is, typed in 200 random homes and the real ones: this wall has the number, and every room keeps every size', () => {
  const seen = { done: 0, outer: 0, moved: 0, hits: 0, refused: 0, dropped: 0 };
  for (const [name, home, roll] of someHomes(2000)) {
    if (seen.done + seen.outer === 300) break;
    const ends = snapCheck(home, ...randomLine(home, roll));
    if (!ends) continue;
    const { plan: before, id } = addCheck({ ...home, checks: [] }, ends, 500), { parts } = checkResult(before, id!)!, walls = parts.flatMap((p, i) => (p.kind === 'wall' && p.cm <= 60 ? [i] : []));
    if (!walls.length) continue;
    const at = walls[roll(0, walls.length - 1)], old = parts[at], cm = roll(5, 60), edit = typeWall(before, id!, at, cm), where = `${name}, ${inShort(old)} to ${cm}`;
    if (edit.hits) {
      seen.hits++;
      assert.equal(edit.plan, before, where);
      const { by, room: other } = edit.hits, back = cm > old.cm ? -1 : 1;
      assert.ok(roomOf(before, other) && by > 0 && by <= Math.abs(cm - old.cm), where);
      assert.equal(typeWall(before, id!, at, cm + by * back).hits, undefined, where);
      assert.ok(typeWall(before, id!, at, cm + (by - 1) * back).hits, where);
      continue;
    }
    const isOuter = old.kind === 'wall' && old.between.includes('');
    // a window close to a corner of the building may have no room beside a much thicker outer wall: the page says so and keeps the old plan
    if (isOuter && errorsOf(edit.plan).length) { seen.refused++; assert.ok(errorsOf(edit.plan).every(code => code === 'opening-past-end'), where); continue; }
    assert.deepEqual(errorsOf(edit.plan), [], where);
    // what is gone is named. That is rare: a door that led to two rooms at once, and only one of them stands behind the wall
    const left = new Set([...edit.plan.doors, ...edit.plan.windows].map(o => o.id));
    assert.deepEqual([...before.doors, ...before.windows].filter(o => !left.has(o.id)).map(o => o.id).sort(), [...edit.dropped].sort(), where);
    seen.dropped += edit.dropped.length;
    assert.equal(checkResult(edit.plan, id!)!.parts[at].cm, cm, where);
    assert.deepEqual([edit.plan.rooms.map(lengths), typedSizes(edit.plan)], [before.rooms.map(lengths), typedSizes(before)], where);
    if (isOuter) {
      seen.outer++;
      assert.deepEqual([edit.plan.walls, edit.plan.rooms], [{ ...before.walls, outer: cm }, before.rooms], `${where}: the walls around the home have one thickness`);
      continue;
    }
    seen.done++;
    if (edit.moved.length) seen.moved++;
    for (const r of before.rooms) {
      const next = roomOf(edit.plan, r.id), went = edit.moved.find(m => m.room === r.id)?.by ?? 0;
      assert.equal(Math.abs(next.corners[0][0] - r.corners[0][0]) + Math.abs(next.corners[0][1] - r.corners[0][1]), went, where);
    }
    // rooms that are open to each other stay so, and this wall does not make another one too thin
    before.rooms.forEach((a, i) => before.rooms.slice(i + 1).forEach(b => {
      const then = gapBetween(a, b), now = gapBetween(roomOf(edit.plan, a.id), roomOf(edit.plan, b.id));
      if (then === 0 && now !== null) assert.equal(now, 0, `${where}: ${a.id} and ${b.id} were open to each other`);
      if (now) assert.ok(now >= 5, `${where}: ${now} cm between ${a.id} and ${b.id}`);
    }));
    // seen from the first end: this end and the parts before the wall stay. Close to a corner of the building the tape may go beside that corner
    const next = checkResult(edit.plan, id!)!, axis = ends.from[1] === ends.to[1] ? 0 : 1, { from } = edit.plan.checks![0];
    assert.deepEqual([from[axis], next.parts.slice(0, at)], [ends.from[axis], parts.slice(0, at)], where);
    assert.ok(Math.abs(from[1 - axis] - ends.from[1 - axis]) <= before.walls.outer, where);
    assert.equal(next.plan, distance(ends) + cm - old.cm, where);
  }
  assert.ok(seen.done + seen.outer === 300 && seen.moved > 200 && seen.outer > 25 && seen.hits > 3 && seen.dropped * 50 < seen.done, JSON.stringify(seen));
});

test('a tape can also begin or end at the far face of a wall: then the wall names the room behind it', () => {
  const { plan: home, id } = measured(inRow(), [302, 100], [719, 100], 430);
  assert.deepEqual([home.checks![0].from, home.checks![0].to], [[300, 100], [720, 100]]);
  assert.deepEqual(checkResult(home, id)!.parts.map(inShort), ['a|b 10 guess', 'b 400 drawn', 'b|c 10 guess']);
  const first = typeWall(home, id, 0, 25), last = typeWall(home, id, 2, 25);
  assert.deepEqual([first.moved, wayOf(first.plan, id)[0]], [[{ room: 'b', by: 15 }, { room: 'c', by: 15 }], 'a|b 25 guess']);
  assert.deepEqual([last.moved, wayOf(last.plan, id)[2], last.plan.walls], [[{ room: 'c', by: 15 }], 'b|c 25 guess', home.walls]);
});

test('rounding makes half a centimetre for every part and for the long size itself', () => {
  for (const [from, to, count, normal] of [[10, 290, 1, 1], [-30, 290, 2, 1], [10, 700, 3, 2], [-30, 700, 4, 2], [10, 910, 5, 3], [-30, 960, 7, 4]]) {
    const { plan: home, id } = measured(inRow(), [from, 100], [to, 100], 900), { parts, plan: length } = checkResult(home, id)!, state = (off: number) => checkResult(setCheck(home, id, length + off).plan, id)!.state;
    assert.deepEqual([parts.length, checkResult(home, id)!.normal], [count, normal]);
    assert.deepEqual([0, 1, -1, normal, -normal, normal + 1, -normal - 1].map(state), ['same', 'near', 'near', 'near', 'near', 'short', 'long'], `${count} parts`);
  }
});

test('a light shaft on the way: what stands behind it moves along, too, wherever it is in the list of rooms', () => {
  const row = [room('a', box(0, 0, 300, 300)), room('b', box(310, 0, 600, 300)), room('c', box(800, 0, 1100, 300), { typed: [0] })];
  for (const rooms of [row, [row[2], row[0], row[1]]]) {
    const shaft = plan({ walls: { outer: 20, inner: 10 }, rooms });
    const { plan: home, id } = measured(shaft, [10, 100], [1090, 100], 1130), moved = (e: Edit & { moved: { room: string; by: number }[] }) => [e.moved.sort((p, q) => p.room.localeCompare(q.room)), wayOf(e.plan, id)[3]];
    assert.deepEqual(checkResult(home, id)!.parts.map(inShort), ['a 300 drawn', 'a|b 10 guess', 'b 290 drawn', 'b|c 200 guess', 'c 300 typed']);
    assert.deepEqual(moved(typeWall(home, id, 1, 25)), [[{ room: 'b', by: 15 }, { room: 'c', by: 15 }], 'b|c 200 guess']);
    assert.deepEqual(moved(typeWall(home, id, 3, 30)), [[{ room: 'c', by: 170 }], 'b|c 30 guess'], 'no shaft at all, but a wall');
    const typed: Plan = { ...home, rooms: home.rooms.map(r => (r.id === 'a' ? { ...r, typed: [0] } : r)) }, given = giveRest(typed, id);
    assert.deepEqual([moved(given), lengths(roomOf(given.plan, 'b'))[0], checkResult(given.plan, id)!.off], [[[{ room: 'c', by: 30 }], 'b|c 200 guess'], 320, 0]);
  }
});

test('a wall can be typed as thin as 5 cm, but the other walls stay as thick as the inner walls of this plan', () => {
  const { plan: home, id } = measured(inRow(), [10, 100], [910, 100], 920), thin = typeWall(home, id, 1, 5);
  assert.deepEqual([wayOf(thin.plan, id, [1]), thin.moved], [['a 300 drawn', 'a|b 5 typed', 'b 400 drawn', 'b|c 10 guess', 'c 200 drawn'], [{ room: 'b', by: 5 }, { room: 'c', by: 5 }]]);
  // drawn from the other end, the rooms on the other side move
  const back = measured(inRow(), [910, 100], [10, 100], 920), left = typeWall(back.plan, back.id, 1, 25);
  assert.deepEqual([left.moved, roomOf(left.plan, 'a').corners, roomOf(left.plan, 'c').corners], [[{ room: 'a', by: 15 }, { room: 'b', by: 15 }], box(-15, 0, 285, 300), box(720, 0, 920, 300)]);
  // a room that is no wall, a thickness that no wall has, a long size that does not exist
  const nothing = (p: Plan, ...wall: [id: string, part: number, cm: number]) => assert.deepEqual(typeWall(p, ...wall), { plan: p, dropped: [], moved: [] }, wall.join());
  for (const [name, part, cm] of [[id, 0, 25], [id, -1, 25], [id, 5, 25], [id, 9, 25], [id, 1, 4], [id, 1, 61], ['nobody', 1, 20]] as const) nothing(home, name, part, cm);
  assert.equal(typeWall(home, id, 1, 10).plan, home, 'as thick as it is');
  // three rooms that are open to each other, and the one in the middle comes first in the list
  const open = measured(plan({ rooms: [room('b', box(300, 0, 600, 300)), room('a', box(0, 0, 300, 300)), room('c', box(600, 0, 900, 300))] }), [10, 100], [890, 100], 900);
  for (const part of [0, 1, 2]) nothing(open.plan, open.id, part, 20);
  // the walls around the home have one thickness, so both of them were typed when one was
  const whole = measured(inRow(['a', 'b', 'c']), [-30, 100], [960, 100], 966), outer = typeWall(whole.plan, whole.id, 0, 23);
  assert.deepEqual([outer.plan.walls.outer, outer.plan.checks![0].from, outer.plan.checks![0].to, outer.moved], [23, [-23, 100], [943, 100], []]);
  assert.deepEqual(wayOf(outer.plan, whole.id, [0]), ['|a 23 typed', 'a 300 typed', 'a|b 10 guess', 'b 400 typed', 'b|c 10 guess', 'c 200 typed', 'c| 23 typed']);
});

test('the ends go with their walls; a long size without its wall is gone, and the edit says so', () => {
  const home = newHome(), { plan: base, id } = measured(home, [30, 200], [790, 200], 817), ends = (e: Edit | null) => e?.plan.checks?.map(c => [c.from, c.to]);
  const wide = freeSize(base, 'living', 0).plan;
  assert.deepEqual(ends(moveWall(base, 'kitchen', 1, 30)), [[[0, 200], [835, 200]]]);
  assert.deepEqual(ends(moveWall(base, 'living', 3, -30)), [[[0, 200], [805, 200]]], 'held: 5.20 were typed');
  assert.deepEqual(ends(moveWall(wide, 'living', 3, -30)), [[[-30, 200], [805, 200]]]);
  assert.deepEqual(ends(moveWall(wide, 'living', 1, 30)), [[[0, 200], [805, 200]]], 'a wall on the way moved, not one at its ends');
  assert.deepEqual(ends(typeSize(base, 'living', 0, 540)), [[[0, 200], [825, 200]]]);
  assert.deepEqual(ends(setHome(base, { outer: 25 })), [[[0, 200], [805, 200]]]);
  // both rooms get shorter than the place of the line: it goes up with them
  assert.deepEqual(ends(typeSize(base, 'living', 1, 180)), [[[0, 179], [805, 179]]]);
  // the wall at one end is gone, or it is not on one line with the other any more
  for (const gone of [remove(base, ['kitchen']), remove(base, ['living']), moveRoom(base, 'kitchen', 0, 500)]) assert.deepEqual(['checks' in gone.plan, gone.dropped.includes(id)], [false, true]);
  assert.deepEqual(ends(reshapeRoom(base, 'kitchen', [605, 0, 805, 390], 'add')), [[[0, 200], [805, 200]]], 'this part was in the kitchen already');
  // a room added right behind the outer wall: open to the kitchen now, or behind a wall of its own
  assert.deepEqual(addRoom(base, { use: 'other', corners: box(805, 0, 1000, 390) }).dropped.includes(id), true);
  assert.deepEqual(ends(addRoom(base, { use: 'other', corners: box(820, 0, 1000, 390) })), [[[0, 200], [805, 200]]]);
  // taken away by itself, or typed again
  assert.deepEqual([remove(base, [id]).plan.checks, remove(base, [id]).dropped, setCheck(base, id, 805).plan.checks![0].cm], [undefined, [], 805]);
  assert.deepEqual([29, 30, 6000, 6001].map(cm => errorsOf(setCheck(base, id, cm).plan)), [['out-of-range'], [], [], ['out-of-range']]);
  assert.ok(explain(checkPlan(setCheck(base, id, 7).plan)[0], base, 'en').includes('between 30 and 6000'));
});

test('a long size on the outer faces goes with the outer walls, also when a room is added behind one of them', () => {
  const { plan: base, id } = measured(inRow(), [-40, 100], [960, 100], 960);
  assert.deepEqual(base.checks![0], { id, from: [-20, 100], to: [940, 100], cm: 960 });
  assert.deepEqual(setHome(base, { outer: 35 }).plan.checks![0], { id, from: [-35, 100], to: [955, 100], cm: 960 });
  assert.deepEqual(setHome(base, { inner: 35, name: 'x' }).plan.checks, base.checks);
  const more = addRoom(base, { use: 'other', corners: box(930, 0, 1200, 300) });
  assert.deepEqual([more.plan.checks![0].to, more.dropped], [[930, 100], []], 'the wall is only 10 cm thick there now');
  assert.deepEqual(moveWall(base, 'c', 1, 45).plan.checks![0].to, [985, 100]);
  // the room behind the face is gone, the wall of its neighbour is still there
  const inner = measured(inRow(), [10, 100], [717, 100], 720);
  assert.deepEqual([inner.plan.checks![0].to, remove(inner.plan, ['c']).plan.checks![0].to], [[720, 100], [730, 100]]);
  // a balcony has no walls, but a railing to hold the tape at
  const flat = plan({ walls: { outer: 15, inner: 10 }, rooms: [room('a', box(0, 0, 400, 300)), room('out', box(415, 0, 560, 300), { use: 'balcony' })] }), railing = measured(flat, [10, 100], [550, 100], 560);
  assert.deepEqual([wayOf(railing.plan, railing.id), moveWall(railing.plan, 'out', 1, 20).plan.checks![0].to], [['a 400 drawn', 'a|out 15 guess', 'out 145 drawn'], [580, 100]]);
  // the walls of a room around the corner get so thick that the outer face of this narrow one lies inside them
  const corner = plan({ walls: { outer: 10, inner: 10 }, rooms: [room('cupboard', box(0, 100, 300, 160)), room('b', box(-200, -200, -60, 100))] }), narrow = measured(corner, [-10, 130], [290, 130], 310);
  const thick = setHome(narrow.plan, { outer: 60 });
  assert.deepEqual([thick.dropped, 'checks' in thick.plan], [[narrow.id], false]);
});

test('1,000 random changes: every long size still runs between the same walls, or the edit says that it is gone', () => {
  const roll = dice(817), seen = { kept: 0, moved: 0, gone: 0 }, real = realHomes();
  let store = createHomeStore({ plan: drawnHome(1), designs: [], pictures: {} }), start = '';
  for (let i = 0; i < 1000; i++) {
    if (i % 20 === 0 || (store.getState().plan.checks?.length ?? 0) < 2) {
      // every third home is a real one, which has long sizes of its own
      const seed = roll(1, 5000), [name, home] = roll(1, 3) === 3 ? real[seed % real.length] : [`home ${seed}`, drawnHome(seed)];
      let next = home;
      start = name;
      for (let n = 0; n < 8; n++) { const ends = snapCheck(next, ...randomLine(next, roll)); if (ends) next = addCheck(next, ends, roll(100, 900)).plan; }
      store = createHomeStore({ plan: next, designs: [], pictures: {} });
    }
    const { plan: before, editPlan } = store.getState(), target = before.rooms[roll(0, before.rooms.length - 1)], side = roll(0, target.corners.length - 1), by = roll(-120, 120), kind = roll(0, 7);
    const x = roll(-200, 1200), y = roll(-200, 1000), rect: [number, number, number, number] = [x, y, x + roll(60, 300), y + roll(60, 300)];
    const edit = kind === 0 ? typeSize(before, target.id, side, Math.max(60, edgesOf(target.corners)[side].length + by)) : kind <= 2 ? moveWall(before, target.id, side, by, kind === 2) : kind === 3 ? moveRoom(before, target.id, by, roll(-30, 30))
      : kind === 4 ? addRoom(before, { use: 'other', corners: box(...rect) }) : kind === 5 ? reshapeRoom(before, target.id, rect, roll(0, 1) ? 'add' : 'cut') : kind === 6 ? remove(before, [target.id]) : setHome(before, { outer: roll(10, 40) });
    if (!edit || !editPlan(edit).ok || edit.plan === before) continue;
    const { plan: after } = store.getState(), where = `${start}, change ${i}, kind ${kind}, ${target.id} ${side} by ${by}`;
    assert.deepEqual(checkPlan(after).filter(p => p.code === 'check-off'), [], where);
    /** The rooms on whose sides the two ends lie; '' for the outer face of a wall. */
    const endRooms = (p: Plan, { from, to }: PlanCheck): string[] => {
      const axis = from[1] === to[1] ? 0 : 1, at = from[1 - axis];
      return [from, to].map(end => p.rooms.find(r => edgesOf(r.corners).some(e => (e.dx === 0) === (axis === 0) && e.line === end[axis] && e.lo <= at && at < e.hi))?.id ?? '');
    };
    for (const c of before.checks ?? []) {
      const next = after.checks?.find(n => n.id === c.id);
      assert.equal(edit.dropped.filter(d => d === c.id).length, next ? 0 : 1, `${where}: ${c.id}`);
      if (!next) { seen.gone++; continue; }
      assert.equal(next.cm, c.cm, where);
      if (JSON.stringify(next) === JSON.stringify(c)) seen.kept++; else seen.moved++;
      // an end on the side of a room stays on the side of this room
      if (kind < 4) endRooms(before, c).forEach((r, end) => { if (r) assert.equal(endRooms(after, next)[end], r, `${where}: ${c.id}`); });
    }
    if (roll(0, 3) === 0) { store.getState().undo(); assert.deepEqual(store.getState().plan.checks, before.checks, where); }
  }
  assert.ok(seen.kept > 1000 && seen.moved > 300 && seen.gone > 50, JSON.stringify(seen));
});

test('a long size in a file whose ends do not lie on walls stays in the file, with a sentence', () => {
  const file = (from: Point, to: Point) => readPlan({ format: 'home-plan', version: 1, rooms: [{ id: 'a', use: 'living', corners: box(0, 0, 500, 400) }], checks: [{ id: 'long', from, to, cm: 500 }] }).plan!;
  const good = file([0, 200], [500, 200]);
  assert.deepEqual([checkPlan(good), checkResult(good, 'long')!.state], [[], 'same']);
  for (const [from, to] of [[[0, 200], [480, 200]], [[0, 200], [500, 210]], [[0, 700], [500, 700]], [[0, 200], [0, 200]], [[-20, 200], [0, 200]]] as [Point, Point][]) {
    const off = file(from, to), issues = checkPlan(off);
    assert.deepEqual(issues.map(i => [i.code, i.level, i.ids]), [['check-off', 'warning', ['long']]], `${from} to ${to}`);
    for (const lang of ['en', 'ar'] as const) assert.ok(explain(issues[0], off, lang).length > 20);
    assert.equal(checkResult(off, 'long'), null, 'there is nothing to compare');
    // it is not lost when something else changes
    assert.deepEqual(setRoom(moveWall(off, 'a', 2, 30).plan, 'a', { name: 'x' }).plan.checks, off.checks);
  }
  // the same limit as in a file
  const many = { ...good, checks: Array.from({ length: 41 }, (_, i) => ({ ...good.checks![0], id: `c${i}` })) };
  assert.deepEqual(errorsOf(many), ['too-many']);
});
