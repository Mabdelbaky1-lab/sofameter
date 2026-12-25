import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogById } from '../furniture/catalog.ts';
import { blocked, furnitureCollider, homeColliders, type Collider } from '../geometry/collision.ts';
import { homeOf, roomAt } from '../plan/derive.ts';
import type { Home, Vec2 } from '../plan/home.ts';
import { dice } from '../plan/testing.ts';
import { SAMPLES, openSample } from '../samples/index.ts';
import { Glide, Ground, openDoors } from './way.ts';

/** Half the width of the walker, and of a walker who goes sideways through a gap. */
const RADIUS = 0.23, SIDEWAYS = RADIUS * 0.65;
const homes = SAMPLES.map(({ id }) => {
  const { plan, designs } = openSample(id), home = homeOf(plan), pieces = designs[0].furniture.filter(f => catalogById.get(f.catalogId)?.solid);
  const solid = [...homeColliders(home), ...openDoors(home), ...pieces.map(f => furnitureCollider(f, catalogById.get(f.catalogId)!.stand === 'wall'))];
  return { id, home, solid, free: (x: number, z: number) => !blocked(x, z, RADIUS, solid) };
});
const lengthOf = (way: readonly Vec2[]) => way.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - way[i][0], z - way[i][1]), 0);
const places = (home: Home, free: (x: number, z: number) => boolean, count: number, next: (min: number, max: number) => number): Vec2[] => {
  const [x0, z0, x1, z1] = home.bounds, found: Vec2[] = [];
  while (found.length < count) { const x = next(x0, x1), z = next(z0, z1); if (roomAt(home, x, z) && free(x, z)) found.push([x, z]); }
  return found;
};

/** The slow search looks at every place in steps of 2 centimetres. A gap that is hardly wider than the walker can fall between the
 *  squares of a grid, so this search keeps 2 centimetres more air. */
const STEP = 0.02;
interface Floor { wide: number; open: Uint8Array; cell: (at: Vec2) => number }
function floorOf(home: Home, solid: readonly Collider[], radius: number): Floor {
  const [x0, z0, x1, z1] = home.bounds, wide = Math.ceil((x1 - x0) / STEP), deep = Math.ceil((z1 - z0) / STEP), open = new Uint8Array(wide * deep);
  for (let j = 0; j < deep; j++) for (let i = 0; i < wide; i++) open[j * wide + i] = blocked(x0 + (i + 0.5) * STEP, z0 + (j + 0.5) * STEP, radius + 0.02, solid) ? 0 : 1;
  return { wide, open, cell: ([x, z]) => Math.floor((z - z0) / STEP) * wide + Math.floor((x - x0) / STEP) };
}

/** The length of the way from one place to any other on such a floor; without end where there is none. */
function reachable({ wide, open, cell }: Floor, from: Vec2): (to: Vec2) => number {
  const far = new Float32Array(open.length).fill(Infinity), first = cell(from);
  // in rounds of the same length: a pile would take ten times as long
  const rounds: number[][] = [[first]]; far[first] = 0;
  for (let round = 0; round < rounds.length; round++) for (const at of rounds[round] ?? []) {
    if (Math.floor(far[at] / STEP) !== round) continue;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const next = at + dj * wide + di, length = far[at] + STEP * Math.hypot(di, dj);
      if (!open[next] || length >= far[next] - 1e-6) continue;
      far[next] = length; (rounds[Math.floor(length / STEP)] ??= []).push(next);
    }
  }
  return to => far[cell(to)];
}

test('1,000 ways in the four homes touch nothing and end where they should; where there is none, a slow search finds none either', () => {
  let ways = 0, none = 0, sideways = 0;
  for (const { id, home, solid, free } of homes) {
    const ground = new Ground(home, solid, RADIUS), thin = floorOf(home, solid, SIDEWAYS), wide = floorOf(home, solid, RADIUS), next = dice(7), starts = places(home, free, 10, next);
    for (const from of starts) {
      const far = reachable(thin, from), upright = reachable(wide, from);
      for (const to of places(home, free, 25, next)) {
        const way = ground.way(from, to), where = `${id}, from ${from.map(v => v.toFixed(2))} to ${to.map(v => v.toFixed(2))}`;
        if (!way) { none++; assert.equal(far(to), Infinity, `${where}: there is a way`); continue; }
        ways++;
        let narrow = false;
        assert.deepEqual(way[0], from); assert.ok(Math.hypot(way.at(-1)![0] - to[0], way.at(-1)![1] - to[1]) <= 0.05, `${where}: it ends too early`);
        way.slice(1).forEach((b, i) => {
          const a = way[i], steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.01);
          for (let k = 0; k <= steps; k++) {
            const x = a[0] + ((b[0] - a[0]) * k) / steps, z = a[1] + ((b[1] - a[1]) * k) / steps;
            assert.ok(!blocked(x, z, SIDEWAYS - 0.001, solid), `${where}: something is in the way at ${x.toFixed(2)}, ${z.toFixed(2)}`);
            narrow ||= blocked(x, z, RADIUS - 0.001, solid);
          }
        });
        if (narrow) { sideways++; assert.equal(upright(to), Infinity, `${where}: he goes sideways without need`); }
        assert.ok(lengthOf(way) <= far(to) * 1.1 + 0.3, `${where}: ${lengthOf(way).toFixed(2)} metres instead of ${far(to).toFixed(2)}`);
      }
    }
  }
  assert.equal(ways + none, 1000);
  assert.ok(ways > 500 && sideways > 0, `${ways} ways, ${sideways} of them sideways`);
});

test('with the arrow keys alone, and never sideways, everybody gets from the front door into every room, onto the balcony and into the yard', () => {
  for (const { id, home, solid } of homes) {
    const floor = floorOf(home, solid, RADIUS - 0.02), far = reachable(floor, home.start.position);
    for (const room of home.rooms) {
      let all = 0, reached = 0;
      for (const [x0, z0, x1, z1] of room.rects) for (let x = x0 + STEP / 2; x < x1; x += STEP) for (let z = z0 + STEP / 2; z < z1; z += STEP) if (floor.open[floor.cell([x, z])]) { all++; if (far([x, z]) < Infinity) reached++; }
      // a corner behind a desk or a bed may stay out of reach
      assert.ok(reached > all * 0.85, `${id}: he gets to ${Math.round((reached / all) * 100)} % of the free floor of ${room.id}`);
    }
  }
});

test('whoever points at a wall or at a piece is brought to the nearest place that he can reach, in the same room', () => {
  for (const { id, home, solid, free } of homes) {
    const ground = new Ground(home, solid, RADIUS), from = places(home, free, 1, dice(3))[0];
    for (const room of home.rooms) for (const [x, z] of [...room.polygon, room.labelPos]) {
      const at = ground.nearest(from, [x, z]), inside = roomAt(home, x, z);
      if (!at) continue;
      assert.equal(roomAt(home, ...at), inside, `${id}: another room`); assert.ok(Math.hypot(at[0] - x, at[1] - z) <= 1);
      const way = ground.lead(from, [x, z]);
      assert.ok(way && Math.hypot(way.at(-1)![0] - x, way.at(-1)![1] - z) <= 1, `${id}: no way to the place beside ${x}, ${z}`);
    }
    assert.equal(ground.nearest(from, [home.bounds[0] - 5, home.bounds[1] - 5]), null, 'outside there is nothing to walk on');
  }
  const { home, solid } = homes.find(h => h.id === 'family')!, sofa = openSample('family').designs[0].furniture.find(f => f.catalogId.startsWith('sofa'))!;
  const at = new Ground(home, solid, RADIUS).nearest(home.start.position, [sofa.position[0], sofa.position[2]])!;
  assert.ok(Math.hypot(at[0] - sofa.position[0], at[1] - sofa.position[2]) > 0.4, 'the sofa itself is not a place to stand');
});

test('a glide starts and ends softly, goes 3 metres in a second, and waits for a door', () => {
  const way: Vec2[] = [[0, 0], [4, 0], [4, 5]], glide = new Glide(way, 3), gone: number[] = [];
  let time = 0;
  for (let on = true; on && time < 20; time += 0.01) { on = glide.step(0.01, time < 5 ? 3 : Infinity); gone.push(glide.gone); if (time < 5) assert.ok(lengthOf([[0, 0], glide.at]) <= 3.0001, 'it goes through the closed door'); }
  assert.deepEqual(glide.at, [4, 5]);
  const steps = gone.slice(1).map((metres, i) => (metres - gone[i]) / 0.01);
  assert.ok(Math.max(...steps) <= 3.01 && Math.max(...steps) > 2.9, `${Math.max(...steps)} metres per second`);
  steps.forEach((speed, i) => assert.ok(i === 0 || Math.abs(speed - steps[i - 1]) < 0.35, `a jolt at ${i}: ${steps[i - 1]} to ${speed}`));
  const straight = new Glide([[0, 0], [9, 0]], 3); let taken = 0; for (; straight.step(0.01, Infinity); taken += 0.01);
  assert.ok(taken > 3 && taken < 3.6, `9 metres in ${taken} seconds`);
});
