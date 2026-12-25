import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromPlan, type Carry } from '../fit/from-plan.ts';
import { filmOf } from '../fit/film.ts';
import { held } from '../fit/layers.ts';
import { solve } from '../fit/solve.ts';
import type { Piece, Position } from '../fit/types.ts';
import { readHome } from '../design/file.ts';
import { homeOf } from '../plan/derive.ts';
import type { Plan } from '../plan/types.ts';
import { openSample } from '../samples/index.ts';
import visitorsHome from '../../tests/homes/my-new-home.home.json' with { type: 'json' };
import { bend } from './testing.ts';
import { coverOf, inSteps, signAt, taken, wayOf } from './way.ts';

const { plan } = readHome(JSON.stringify(visitorsHome)).file!, home = homeOf(plan);
const answerTo = (where: Plan, carry: Carry) => {
  const made = fromPlan(where, carry);
  assert.ok('problem' in made);
  return solve(made.problem);
};
const carried = (piece: Piece, room = 'living') => answerTo(plan, { frontDoor: 'd5', room, piece, doors: { d5: { clearWidth: 91 } } });
const SOFA = { length: 228, depth: 95, height: 83 }, LONG = { length: 280, depth: 100, height: 80 };
const gets = carried(SOFA), stuck = carried(LONG), blocked = carried(SOFA, 'bed');
const near = (a: number, b: number, much = 1) => assert.ok(Math.abs(a - b) <= much, `${a} is not ${b}`);

test('the film runs at half its speed where it is tight, and evenly on the first visit', () => {
  const film = filmOf(gets.route, SOFA)!, way = wayOf(gets, SOFA)!, even = wayOf(gets, SOFA, true)!, { x, y } = gets.narrow[0];
  assert.equal(even.seconds, film.seconds);
  assert.deepEqual([0, 1.3, even.seconds].map(even.at), [0, 1.3, film.seconds].map(film.at));
  assert.deepEqual(way.at(0), film.at(0));
  assert.deepEqual(way.at(way.seconds), film.at(film.seconds));
  // on the straight way in through the front door: 90 centimetres in a second, and 45 beside the narrow place
  const speeds = Array.from({ length: 24 }, (_, k) => k / 10).map(second => {
    const from = way.at(second), to = way.at(second + 0.1), far = Math.min(...[from, to].map(at => Math.hypot(at.x - x, at.y - y)));
    return { far, speed: Math.hypot(to.x - from.x, to.y - from.y) / 0.1 };
  });
  assert.ok(speeds.some(({ far }) => far > 45) && speeds.some(({ far }) => far < 25));
  for (const { far, speed } of speeds) if (far > 45) near(speed, 90); else if (far < 25) near(speed, 45);
  // 80 centimetres at half the speed take 0.9 seconds longer
  near(way.seconds - film.seconds, 80 / 90, 0.1);
});

test('a mark stands at the second at which the piece is at its tight place, and a stop where it stands still', () => {
  const way = wayOf(gets, SOFA)!;
  assert.deepEqual(way.marks.map(({ place }) => place.name), ['door:d5']);
  for (const { at, place } of way.marks) { near(way.at(at).x, place.x); near(way.at(at).y, place.y); }
  assert.equal(way.stops.length, gets.route.length);
  way.stops.forEach((at, i) => { near(way.at(at).x, gets.route[i].x); near(way.at(at).y, gets.route[i].y); });
  assert.deepEqual([way.stops[0], way.stops.at(-1)], [0, way.seconds]);
});

test('the marks stand in the order of the way, also where the piece is tipped over and where nothing is left', () => {
  for (const [where, frontDoor, piece, places] of [
    // it is set up on its end in the hall: more room is left there than in both doors, but it happens between them
    [bend(), 'front', LONG, [['door:front', 8], ['room:hall', 23], ['door:in', 8]]],
    [openSample('courtyard').plan, 'd-front', SOFA, [['door:d-front', 0], ['room:living', 20]]],
  ] as const) {
    const way = wayOf(answerTo(where, { frontDoor, room: 'living', piece }), piece)!;
    assert.deepEqual(way.marks.map(({ place }) => [place.name, place.spare]), places);
    way.marks.forEach(({ at, place }, i) => {
      const seen = way.at(at), right = filmOf([place], piece)!.at(0).turned;
      assert.ok(at > (way.marks[i - 1]?.at ?? 0));
      near(seen.x, place.x); near(seen.y, place.y);
      // 1: it is held and turned exactly like that. While it is tipped over by 90 degrees it is half way there
      near(Math.abs(seen.turned.reduce((sum, v, k) => sum + v * right[k], 0)), place.tipping ? Math.cos(Math.PI / 8) : 1, 0.01);
    });
  }
});

test('a piece that gets stuck: the last mark is the end, and tight places that it never reaches have none', () => {
  const way = wayOf(stuck, LONG)!;
  assert.deepEqual(way.marks.map(({ at, place }) => [at, place.name, place.spare]), [[way.seconds, 'door:d5', -2]]);
  // it comes through the front door with 2 cm to spare and then does not get round into the bedroom, whose door is tighter still
  assert.deepEqual(blocked.narrow.map(place => [place.name, place.spare]), [['door:d3', -9], ['room:hall', -1], ['door:d5', 2]]);
  const far = wayOf(blocked, SOFA)!;
  assert.deepEqual(far.marks.map(({ place }) => [place.name, place.spare]), [['door:d5', 2], ['room:hall', -1]]);
  assert.ok(far.marks[0].at > 0 && far.marks[0].at < far.marks[1].at && far.marks[1].at === far.seconds);
});

test('it is told where the piece is held in another way, but not that it is put down at the end', () => {
  const way = wayOf(gets, SOFA)!, last = gets.route.length - 1;
  assert.deepEqual([gets.route[0].pose, gets.route[last - 1].pose, gets.route[last].pose], ['back', 'back', 'flat']);
  assert.deepEqual(way.moves.map(({ from, pose }) => [from, pose]), [[0, 'back']]);
  near(way.moves[0].to, 1.5, 0.5);
  // set up on its end in the middle of the way, put down again, and carried on like that
  const along = (...stops: [y: number, pose: Position['pose']][]) => wayOf({ ...gets, route: stops.map(([y, pose]) => ({ x: 0, y, angle: 0, pose })), narrow: [] }, SOFA)!;
  const up = along([0, 'flat'], [0, 'end'], [90, 'end'], [90, 'flat'], [180, 'flat']);
  assert.deepEqual(up.moves, [{ from: 0, to: up.stops[1], at: [0, 0], pose: 'end' }, { from: up.stops[2], to: up.stops[3], at: [0, 90], pose: 'flat' }]);
  // after a short first step the next one is told, and not both at once
  const soon = along([0, 'back'], [20, 'back'], [20, 'flat'], [200, 'flat']);
  assert.deepEqual(soon.moves.map(({ from, to, pose }) => [from, to, pose]), [[0, soon.stops[1], 'back'], [soon.stops[1], soon.stops[2], 'flat']]);
});

test('round a corner it is told once to turn it, however many small steps the calculation makes of it, but not where this fails', () => {
  for (const [where, piece, steps] of [[bend(), { length: 100, depth: 80, height: 80 }, 1], [openSample('house').plan, SOFA, 6]] as const) {
    const answer = answerTo(where, { frontDoor: 'front', room: 'living', piece }), way = wayOf(answer, piece)!;
    const from = answer.route.findIndex(({ angle }) => angle > 91) - 1, to = answer.route.findIndex(({ angle }) => angle > 179);
    assert.equal(to - from, steps);
    assert.deepEqual(way.moves.filter(({ pose }) => !pose), [{ from: way.stops[from], to: way.stops[to], at: [answer.route[from].x, answer.route[from].y] }]);
  }
  // also at its place in the room
  const placed = wayOf({ ...gets, route: [[0, 0], [180, 0], [180, 90]].map(([y, angle]) => ({ x: 0, y, angle, pose: 'flat' })), narrow: [] }, SOFA)!;
  assert.deepEqual(placed.moves, [{ from: placed.stops[1], to: placed.seconds, at: [0, 180] }]);
  // in the hall it gets stuck while it is being turned: nobody should do that
  const turned = blocked.route.at(-1)!.angle - blocked.route.at(-2)!.angle;
  assert.ok(Math.abs(turned) > 30, `${turned} degrees`);
  assert.deepEqual(wayOf(blocked, SOFA)!.moves.map(({ pose }) => pose), ['back']);
});

test('the box as it is seen from above, also while it is tipped over', () => {
  const box: Piece = { length: 220, depth: 90, height: 80 };
  const far = (route: Position[], second: number) => {
    const corners = coverOf(filmOf(route, box)!.at(second), box), sides = [0, 1].map(k => corners.map(corner => corner[k]));
    return sides.map(all => [Math.min(...all), Math.max(...all)].map(Math.round));
  };
  const at = (pose: Position['pose'], angle = 0): Position => ({ x: 500, y: 300, angle, pose });
  assert.deepEqual(far([at('flat')], 0), [[390, 610], [255, 345]]);
  assert.deepEqual(far([at('flat', 90)], 0), [[455, 545], [190, 410]]);
  assert.deepEqual(far([at('back')], 0), [[390, 610], [260, 340]]);
  assert.deepEqual(far([at('end')], 0), [[460, 540], [255, 345]]);
  // half way over it stands on its edge and covers more than before and after: (90 + 80) / 1.41 = 120
  assert.deepEqual(far([at('flat'), at('back')], 0.75), [[390, 610], [240, 360]]);

  // askew: the same four corners as the rectangle on the floor. An angle turns the x of the plan towards its y, clockwise
  const sorted = (corners: readonly (readonly number[])[]) => [...new Set(corners.map(corner => corner.map(v => Math.round(v) + 0).join()))].sort();
  for (const pose of ['flat', 'back', 'end'] as const) for (const angle of [20, 110, -35]) {
    const { size: [length, width] } = held(box, pose), [c, s] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
    const right = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [(a * length) / 2, (b * width) / 2]).map(([u, v]) => [500 + u * c - v * s, 300 + u * s + v * c]);
    assert.deepEqual(sorted(coverOf(filmOf([at(pose, angle)], box)!.at(0), box)), sorted(right), `${pose}, ${angle} degrees`);
  }
});

test('where no way leads there is no film', () => assert.equal(wayOf({ verdict: 'stuck', code: 'no-way', spare: null, route: [], narrow: [], poses: [] }, SOFA), null));

test('the room that is taken on the way: every place, and more of it while the piece is tipped over', () => {
  const places = [...taken(gets.route, SOFA)], tipping = places.filter(({ size: [, width] }) => width > 95);
  assert.ok(places.length > 40);
  assert.deepEqual([places[0].size, places[0].tall, places.at(-1)!.size, places.at(-1)!.tall], [[228, 83], 95, [228, 95], 83]);
  assert.deepEqual(tipping.map(({ size, tall }) => [...size, tall].map(Math.round)), [[228, 126, 126]]);
  assert.deepEqual(places.filter(({ tips }) => tips), tipping);
  for (let i = 1; i < places.length; i++) assert.ok(Math.hypot(places[i].at.x - places[i - 1].at.x, places[i].at.y - places[i - 1].at.y) <= 10.001);
});

test('the sign stands in the doorway, or in a room where the middle of the piece is', () => {
  // the front door goes from 448 to 543, in a wall that goes from 645 to 660
  assert.deepEqual([gets.narrow[0], stuck.stuckAt!].map(place => signAt(place, home).map(Math.round)), [[496, 653], [496, 653]]);
  assert.deepEqual(signAt({ x: 300, y: 200, angle: 0, pose: 'flat', name: 'room:living', spare: 3 }, home), [300, 200]);
  assert.deepEqual(signAt({ x: 300, y: 200, angle: 0, pose: 'flat', spare: 3 }, home), [300, 200]);
});

test('with less movement the piece is only seen at its stops, at the same seconds', () => {
  const way = wayOf(gets, SOFA, true)!, steps = inSteps(way);
  assert.deepEqual([steps.seconds, steps.at(0), steps.at(steps.seconds)], [way.seconds, way.at(0), way.at(way.seconds)]);
  way.stops.slice(1).forEach((stop, i) => {
    assert.deepEqual(steps.at(stop), way.at(stop));
    assert.deepEqual(steps.at((way.stops[i] + stop) / 2), way.at(way.stops[i]));
  });
});
