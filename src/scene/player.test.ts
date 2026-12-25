import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeOf, roomAt, type Home, type Plan } from '../plan/index.ts';
import { box, dice, door, plan, randomHome, room, window } from '../plan/testing.ts';
import { blocked, doorColliders, furnitureCollider, homeColliders, rectsOverlap, type Collider } from '../geometry/collision.ts';
import { Player } from './player.ts';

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
