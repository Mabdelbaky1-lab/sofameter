import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeOf, roomAt, type Home, type Plan } from '../plan/index.ts';
import { box, dice, door, plan, randomHome, room, window } from '../plan/testing.ts';
import { blocked, doorColliders, furnitureCollider, homeColliders, rectsOverlap, type Collider } from '../geometry/collision.ts';
import { Doorbell, Player } from './player.ts';

const world = (home: Home, open: number): Collider[] => [...homeColliders(home), ...home.doors.flatMap(d => doorColliders(d, open))];

/** Is this point in a room, in a doorway or in front of an outside door? */
function allowed(home: Home, x: number, z: number): boolean {
  const e = 0.01, inside = (r: number[]) => x > r[0] - e && x < r[2] + e && z > r[1] - e && z < r[3] + e;
  if (home.rooms.some(r => r.rects.some(inside))) return true;
  if (home.landings.some(l => inside(l.rect))) return true;
  return home.doors.some(d => inside(d.axis === 'x' ? [d.s0, d.faceA, d.s1, d.faceB] : [d.faceA, d.s0, d.faceB, d.s1]));
}

function walk(home: Home, colliders: Collider[], seed: number, seconds: number, speed: number, dt: number) {
  const roll = dice(seed), random = () => roll(0, 1_000_000) / 1_000_000, player = new Player(), seen = new Set<string>();
  player.enabled = true; player.settings.walkSpeed = speed;
  player.toStart(home, colliders);
  for (let t = 0; t < seconds; t += dt) {
    if (random() < dt * 1.5) player.yaw = random() * Math.PI * 2;
    player.push(random() < 0.1 ? random() * 2 - 1 : 0, 1);
    player.update(dt, colliders);
    assert.ok(allowed(home, player.x, player.z), `seed ${seed}: left the home at ${player.x.toFixed(2)}, ${player.z.toFixed(2)}`);
    assert.ok(!blocked(player.x, player.z, player.settings.radius - 0.021, colliders.filter(c => c.kind !== 'door')), `seed ${seed}: stuck in ${player.touched}`);
    const at = roomAt(home, player.x, player.z);
    if (at) seen.add(at.id);
  }
  return { player, seen };
}

test('nobody leaves the home: 250 random homes, walking and running, slow and fast computers', () => {
  let visited = 0, rooms = 0;
  for (let seed = 1; seed <= 250; seed++) {
    const home = homeOf(randomHome(seed));
    // running at 6 m/s with only 12 pictures per second is the worst case the app allows
    const { seen } = walk(home, world(home, 1), seed, 60, seed % 2 ? 1.6 : 6, seed % 3 ? 1 / 60 : 1 / 12);
    visited += seen.size; rooms += home.rooms.length;
  }
  assert.ok(visited / rooms > 0.3, `the walkers saw ${visited} of ${rooms} rooms`);
});

test('nobody passes a closed door: 250 random homes with furniture in the way', () => {
  for (let seed = 1; seed <= 250; seed++) {
    const home = homeOf(randomHome(seed)), roll = dice(seed + 5000);
    // cupboards close to the doors, so that people get squeezed between them and a door
    const things = home.doors.flatMap((d, i) => {
      const s = (d.s0 + d.s1) / 2 + roll(-60, 60) / 100, v = (roll(0, 1) ? d.faceA - 0.45 : d.faceB + 0.45) + roll(-10, 10) / 100;
      return [furnitureCollider({ id: `cupboard-${i}`, position: d.axis === 'x' ? [s, 0, v] : [v, 0, s], rotationY: roll(0, 180), size: [0.4, 1.8, 0.4] })];
    });
    const { seen } = walk(home, [...world(home, 0), ...things], seed, 40, seed % 2 ? 1.6 : 3.2, seed % 3 ? 1 / 60 : 1 / 12);
    assert.ok(seen.size <= 1 || joined(home, [...seen]), `seed ${seed}: went from ${[...seen].join(' to ')} through closed doors`);
  }
});

/** Can one get from room to room without a door that closes? Only where rooms are open to each other or have a passage. */
function joined(home: Home, ids: string[]): boolean {
  const near = (a: string, b: string) => home.roomsById.get(a)!.rects.some(r => home.roomsById.get(b)!.rects.some(q => {
    const w = Math.min(r[2], q[2]) - Math.max(r[0], q[0]), h = Math.min(r[3], q[3]) - Math.max(r[1], q[1]);
    return (Math.abs(w) < 1e-6 && h > 0.4) || (Math.abs(h) < 1e-6 && w > 0.4);
  }));
  const reached = new Set([ids[0]]);
  const passage = (a: string, b: string) => home.doors.some(d => d.kind === 'open' && d.rooms.includes(a) && d.rooms.includes(b));
  for (let grown = true; grown;) { grown = false; for (const r of home.rooms) if (!reached.has(r.id) && [...reached].some(k => near(k, r.id) || passage(k, r.id))) { reached.add(r.id); grown = true; } }
  return ids.every(id => reached.has(id));
}

const two: Plan = plan({
  walls: { outer: 20, inner: 10 },
  rooms: [room('a', box(0, 0, 300, 300)), room('b', box(310, 0, 600, 300))],
  doors: [door('d', [300, 100], [300, 190], { opens: 'east' })],
  windows: [window('w', [100, 0], [200, 0], { sill: 0, top: 220 })],
});
const go = (colliders: readonly Collider[], from: [number, number], look: number, seconds: number) => {
  const player = new Player();
  player.enabled = true; [player.x, player.z] = from; player.yaw = (-look * Math.PI) / 180; player.push(0, 1);
  for (let t = 0; t < seconds; t += 1 / 60) player.update(1 / 60, colliders);
  return player;
};

test('a closed door stops, an open one lets through, a window always stops', () => {
  const home = homeOf(two);
  const closed = go(world(home, 0), [1.5, 1.45], 90, 4);
  assert.ok(closed.x < 3.1 && closed.touched.includes('d'));
  assert.ok(go(world(home, 1), [1.5, 1.45], 90, 4).x > 5, 'through the open door and across the other room');
  const window = go(world(home, 1), [1.5, 1.5], 0, 4);
  assert.ok(Math.abs(window.z - 0.23) < 1e-6, 'stops with the body at the glass');
});

test('a door that swings onto somebody lets go, and its open leaf cannot be passed', () => {
  const home = homeOf(two), bare = homeColliders(home), d = home.doors[0], p = new Player();
  p.enabled = true; p.x = 3.55; p.z = 1.55; p.push(0, 1);
  // the leaf comes from the wall and sweeps over the walker, who walks against it
  p.yaw = Math.PI / 2;
  for (let open = 0; open <= 1; open += 1 / 30) { const x = p.x, z = p.z; p.update(1 / 60, [...bare, ...doorColliders(d, open)]); assert.ok(Math.hypot(p.x - x, p.z - z) < 0.03, 'thrown away by the door'); }
  // squeezed between the open leaf and a cupboard: no way through the leaf
  const leaf = doorColliders(d, 1)[0], cupboard = furnitureCollider({ id: 'c', position: [leaf.cx, 0, leaf.cz + 0.55], rotationY: 0, size: [1, 1.8, 0.2] });
  for (const look of [0, 20, -20, 60, -60]) {
    const q = new Player(); q.enabled = true; q.x = leaf.cx + 0.1; q.z = leaf.cz + 0.24; q.push(0, 1); q.yaw = (look * Math.PI) / 180;
    for (let t = 0; t < 3; t += 1 / 60) { const before = q.z > leaf.cz; q.update(1 / 60, [...bare, leaf, cupboard]); assert.ok(!(before && q.z < leaf.cz && Math.abs(q.x - leaf.cx) < leaf.hx), `through the open leaf, looking ${look}`); }
  }
});

test('walking speed is the same at 30 and at 144 pictures per second', () => {
  const home = homeOf(plan({ rooms: [room('a', box(0, 0, 2000, 300))] })), colliders = world(home, 0);
  const distance = (fps: number) => {
    const p = new Player(); p.enabled = true; p.x = 1; p.z = 1.5; p.yaw = -Math.PI / 2; p.key('KeyW', true);
    for (let i = 0; i < fps * 5; i++) p.update(1 / fps, colliders);
    return p.x - 1;
  };
  assert.ok(Math.abs(distance(30) - 8) < 1e-6 && Math.abs(distance(144) - 8) < 1e-6);
});

test('the start is moved out of furniture to the nearest free place', () => {
  const home = homeOf(plan({ rooms: [room('a', box(0, 0, 500, 400))], start: { at: [250, 200], look: 0 } }));
  const sofa = furnitureCollider({ id: 'sofa', position: [2.5, 0, 2], rotationY: 0, size: [2, 0.8, 1] });
  const colliders = [...world(home, 0), sofa], p = new Player();
  p.toStart(home, colliders);
  assert.ok(!blocked(p.x, p.z, 0.23, colliders));
  assert.ok(Math.hypot(p.x - 2.5, p.z - 2) < 0.95, `${p.x}, ${p.z}`);
});

test('low and high things do not stop the walker', () => {
  const home = homeOf(plan({ rooms: [room('a', box(0, 0, 900, 300))] }));
  const thing = (y: number, h: number) => furnitureCollider({ id: 't', position: [4, y, 1.5], rotationY: 0, size: [0.5, h, 3] });
  const end = (c: Collider) => go([...world(home, 0), c], [1, 1.5], 90, 5).x;
  assert.ok(end(thing(0, 0.02)) > 6, 'a rug');
  assert.ok(end(thing(1.9, 0.6)) > 6, 'a shelf above the head');
  assert.ok(end(thing(1.2, 0.6)) < 4, 'a cabinet at chest height');
  assert.ok(end(thing(0, 0.8)) < 4, 'a table');
});

test('rectangles that only touch do not overlap', () => {
  const at = (x: number, turn = 0) => furnitureCollider({ id: `${x}`, position: [x, 0, 0], rotationY: turn, size: [1, 1, 1] });
  assert.equal(rectsOverlap(at(0), at(1)), false);
  assert.equal(rectsOverlap(at(0), at(0.99)), true);
  assert.equal(rectsOverlap(at(0), at(1.1, 45)), true);
  assert.equal(rectsOverlap(at(0), at(1.25, 45)), false);
  assert.equal(rectsOverlap(at(0), at(0.95), -0.05), false);
});

test('a two-leaf door opens to both sides', () => {
  const home = homeOf(plan({ ...two, doors: [door('d', [300, 80], [300, 220], { opens: 'west' })] }));
  const [a, b] = doorColliders(home.doors[0], 1);
  assert.ok(a.cx < 3 && b.cx < 3, 'both swing west');
  assert.ok(a.cz < 0.95 && b.cz > 2.05, 'one to each side of the opening');
});

test('the arrows left and right turn, A and D step aside, and holding W walks where the walker looks', () => {
  const home = homeOf(plan({ rooms: [room('a', box(0, 0, 1000, 1000))] })), colliders = world(home, 0);
  const press = (key: string, seconds: number, look = 0) => {
    const p = new Player(); p.enabled = true; p.x = 5; p.z = 5; p.yaw = (-look * Math.PI) / 180; p.key(key, true);
    for (let t = 0; t < seconds - 1e-9; t += 1 / 60) p.update(1 / 60, colliders);
    return { east: p.x - 5, south: p.z - 5, look: (-p.yaw * 180) / Math.PI };
  };
  const right = press('ArrowRight', 0.5), left = press('ArrowLeft', 0.5);
  assert.ok(right.look > 30 && right.look < 60 && Math.abs(right.look + left.look) < 1e-9, `${right.look} degrees in half a second`);
  assert.deepEqual([right.east, right.south], [0, 0]);
  const aside = press('KeyD', 0.5); assert.ok(aside.east > 0.7 && Math.abs(aside.south) < 1e-9 && aside.look === 0);
  const ahead = press('KeyW', 0.5, 90); assert.ok(ahead.east > 0.7 && Math.abs(ahead.south) < 1e-9);
});

test('somebody who follows a way goes 3 metres in a second, turns where the way turns, and stops as soon as somebody takes over', () => {
  const home = homeOf(plan({ rooms: [room('a', box(0, 0, 1000, 1000))] })), colliders = world(home, 0), way: [number, number][] = [[1, 9], [1, 1], [9, 1]];
  const go = (each: (p: Player, seconds: number) => void = () => {}) => {
    const p = new Player(); p.enabled = true; p.x = 1; p.z = 9; p.follow(way, 3);
    let seconds = 0;
    for (; p.wantsToMove && seconds < 20; seconds += 1 / 60) { each(p, seconds); p.update(1 / 60, colliders); }
    return { p, seconds };
  };
  const { p, seconds } = go();
  assert.deepEqual([p.x, p.z], [9, 1]); assert.ok(seconds > 5.3 && seconds < 6.2, `16 metres in ${seconds} seconds`);
  assert.ok(Math.abs((-p.yaw * 180) / Math.PI - 90) < 25, `he looks ${(-p.yaw * 180) / Math.PI} degrees from the north instead of east`);
  // the way to the north does not turn a look that has it in the picture already
  const slanted = go((q, t) => { if (t === 0) q.yaw = 0.2; if (t < 2) assert.equal(q.yaw, 0.2); }); assert.ok(slanted.p.x === 9);
  // somebody looks around on the way: the look stays with him
  const around = go((q, t) => { if (t > 1 && t < 1.01) { q.look(400, 0); } }); assert.ok(Math.abs(around.p.yaw + 0.88) < 0.01 && around.p.x === 9);
  const taken = go((q, t) => { if (t > 1) q.key('KeyS', true); if (t > 1.2) q.stop(); }); assert.ok(taken.p.x < 1.01 && taken.p.z > 5, 'a key ends the way');
});

test('on his way he waits for a door that is not open yet, says which one it is, and gives up when nobody opens it', () => {
  const home = homeOf(two), d = home.doors[0], middle = (d.faceA + d.faceB) / 2, across = (d.s0 + d.s1) / 2, way: [number, number][] = [[middle - 2.6, across], [middle + 1.5, across]];
  const go = (openAfter: number) => {
    const p = new Player(); p.enabled = true; [p.x, p.z] = way[0]; p.follow(way, 3);
    let open = 0, waited: string | null = null, seconds = 0, nearest = 0;
    for (; p.wantsToMove && seconds < 9; seconds += 1 / 60) {
      if (p.ahead) waited ??= p.ahead;
      if (waited && seconds > openAfter) open = Math.min(1, open + 1 / 24);
      if (open === 0) nearest = Math.max(nearest, p.x);
      p.update(1 / 60, world(home, open));
    }
    return { p, waited, seconds, nearest };
  };
  const opened = go(1.5); assert.equal(opened.waited, 'd'); assert.ok(opened.p.x === way[1][0] && opened.seconds > 1.9, `${opened.p.x}`);
  assert.ok(opened.nearest < middle - 0.5, 'he does not walk into the leaf that swings towards him');
  const shut = go(Infinity); assert.ok(shut.p.x < middle - 0.5 && shut.seconds > 1.5 && shut.seconds < 5, `gives up after ${shut.seconds} seconds at ${shut.p.x}`);
});

test('the page is told once about a closed door that somebody comes near to, and again only after he has gone away', () => {
  const bell = new Doorbell(), rings = (far: number, closed = true) => bell.near([{ id: 'd', far, closed }]);
  // at the start the front door is behind him
  assert.deepEqual([0.6, 0.7, 0.8, 0.95, 1.5].map(far => rings(far)), [[], [], [], [], []]);
  assert.deepEqual([1.2, 0.95, 0.88, 0.8, 0.7].map(far => rings(far)), [[], [], ['d'], [], []], 'once');
  assert.deepEqual([0.9, 0.8, 1.2, 0.85].map(far => rings(far)), [[], [], [], []], 'a few steps back are not away');
  assert.deepEqual([1.6, 1, 0.8].map(far => rings(far)), [[], [], ['d']], 'again after he was away');
  assert.deepEqual([1.6, 0.8, 0.7].map(far => rings(far, false)), [[], [], []], 'an open door needs nobody');
  bell.forget(); assert.deepEqual([0.8, 0.8, 0.79].map(far => rings(far)), [[], [], ['d']], 'after a jump he has to move towards it');
});
