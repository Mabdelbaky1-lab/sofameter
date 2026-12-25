import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homeOf } from '../plan/derive.ts';
import type { Home } from '../plan/home.ts';
import { box, plan, randomHome, room, twoRooms } from '../plan/testing.ts';
import type { Rect } from '../plan/types.ts';
import { SAMPLES, openSample } from '../samples/index.ts';
import { wallsOf, type WallPart } from './parts.ts';

const area = ([a, b, c, d]: Rect) => (c - a) * (d - b), sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const samples = SAMPLES.map(s => [s.id, homeOf(openSample(s.id).plan)] as const);
const homes: (readonly [string, Home])[] = [...samples, ...Array.from({ length: 60 }, (_, i) => [`random ${i}`, homeOf(randomHome(i))] as const)];
const ids = (home: Home) => wallsOf(home).parts.map(p => p.id).sort();

test('every piece of wall, door, window and railing belongs to one part', () => {
  for (const [name, home] of homes) {
    const { parts } = wallsOf(home), blocks = parts.flatMap(p => p.blocks);
    const doors = home.doors.map(d => d.width * (d.faceB - d.faceA)), rails = home.rooms.flatMap(r => r.rails.filter(x => x.visible).map(x => area(x.rect)));
    // the railings of a balcony cross in its corners, so their areas are a little larger than the ground they stand on
    const ground = sum(home.structure.solids.map(area)) + sum(doors) + sum(rails), found = sum(blocks.map(b => area(b.rect)));
    assert.ok(found <= ground + 1e-6 && found > ground - 0.02 * rails.length - 1e-6, `${name}: ${found} of ${ground} square metres`);
    assert.equal(new Set(blocks).size, blocks.length, `${name}: no block twice`);
    for (const p of parts) for (const b of p.blocks) assert.equal(b.part, p);
    assert.equal(sum(parts.map(p => p.doors.length)), home.doors.length, name);
    assert.equal(sum(parts.map(p => p.windows.length)), home.windows.length, name);
  }
});

test('every painted face in a room is carried by a part, without a gap and without an overlap', () => {
  for (const [name, home] of homes) {
    const carried = wallsOf(home).parts.flatMap(p => p.faces);
    for (const face of home.rooms.flatMap(r => r.walls)) {
      const own = carried.filter(f => f.face === face).sort((a, b) => a.from - b.from);
      for (const [from, to] of face.spans) {
        let at = from;
        for (const o of own) if (o.from <= at + 1e-9 && o.to > at) at = o.to;
        assert.ok(at >= to - 1e-9, `${name} ${face.id}: nothing behind it at ${at} of ${to}`);
      }
      own.forEach((o, i) => assert.ok(!i || o.from >= own[i - 1].to - 1e-9, `${name} ${face.id}: two parts at ${o.from}`));
    }
  }
});

test('outer walls belong to the side they face, inner walls to their two rooms', () => {
  const home = homeOf(twoRooms()), { parts, blockAt } = wallsOf(home), id = (x: number, y: number) => blockAt(x, y)?.part.id;
  assert.deepEqual(ids(home), ['left right', 'outer east', 'outer north', 'outer south', 'outer west']);
  assert.deepEqual([id(1, -0.1), id(1, 2.6), id(-0.1, 1), id(7.1, 1), id(3.05, 0.4)], ['outer north', 'outer south', 'outer west', 'outer east', 'left right']);
  // the walls from west to east go through in the corners, also where an inner wall ends
  assert.deepEqual([id(-0.1, -0.1), id(7.1, -0.1), id(-0.1, 2.6), id(7.1, 2.6), id(3.05, -0.1)], ['outer north', 'outer north', 'outer south', 'outer south', 'outer north']);
  const find = (what: string) => parts.find(p => p.id === what)!;
  assert.deepEqual([find('left right').doors.map(d => d.id), find('outer south').doors.map(d => d.id), find('outer north').windows.map(w => w.id)], [['between'], ['front'], ['view']]);
  assert.deepEqual([find('outer north').out, find('outer east').out, find('left right').out], [[0, -1], [1, 0], null]);
  assert.equal(id(1, 1), undefined, 'the middle of a room is no wall');
});

test('walls that only a new room needs are parts of their own, what it shares stays with the walls that stood there before', () => {
  const home = homeOf(twoRooms()), { parts, blockAt } = wallsOf(home, ['right']), id = (x: number, y: number) => blockAt(x, y)?.part.id;
  assert.deepEqual(parts.map(p => p.id).sort(), ['added outer east', 'added outer north', 'added outer south', 'left right', 'outer north', 'outer south', 'outer west']);
  assert.deepEqual([id(1, -0.1), id(3.05, -0.1), id(5, -0.1), id(7.1, -0.1), id(3.05, 0.4)], ['outer north', 'outer north', 'added outer north', 'added outer north', 'left right']);
  for (const [name, some] of homes) {
    const last = some.rooms.at(-1)?.id ?? '', all = wallsOf(some, [last]).parts, ground = (list: WallPart[]) => sum(list.flatMap(p => p.blocks).map(b => area(b.rect)));
    assert.ok(Math.abs(ground(all) - ground(wallsOf(some).parts)) < 1e-9, name);
    for (const p of all) assert.ok(!p.added || p.faces.every(f => f.face.room === last), `${name}: ${p.id} carries another room`);
    if (some.rooms.length === 1) assert.ok(all.every(p => p.added), `${name}: the first room stands alone`);
  }
});

test('a corner that points into the home belongs to the wall that runs from west to east', () => {
  const home = homeOf(plan({ rooms: [room('a', [[0, 0], [300, 0], [300, 300], [600, 300], [600, 600], [0, 600]])] })), { blockAt } = wallsOf(home), id = (x: number, y: number) => blockAt(x, y)?.part.id;
  assert.deepEqual([id(3.05, 1), id(5, 2.95), id(3.05, 2.95)], ['outer east', 'outer north', 'outer north']);
  assert.deepEqual(ids(home), ['outer east', 'outer north', 'outer south', 'outer west']);
});

test('a corner goes with a wall that runs on beside it, so that nothing is left standing alone like a post when the walls are cut', () => {
  // at the end of the balcony no wall to the north goes on, only the one to the east. In the other home the shaft between four rooms is open
  const balcony = homeOf(plan({ rooms: [room('a', box(0, 0, 400, 300)), room('b', box(100, -160, 400, -24), { use: 'balcony' })], walls: { outer: 24, inner: 10 } }));
  assert.deepEqual([[4.2, -0.1], [4.2, 1], [-0.1, -0.1]].map(([x, y]) => wallsOf(balcony).blockAt(x, y)?.part.id), ['outer east', 'outer east', 'outer north']);
  for (const [name, home] of [...homes, ...[113, 283, 316, 346].map(i => [`random ${i}`, homeOf(randomHome(i))] as const)]) {
    const left = new Set(wallsOf(home).parts.flatMap(p => (p.out ? p.blocks : [])));
    for (const block of left) {
      const group = [block], { id, out } = block.part;
      left.delete(block);
      for (const b of group) for (const n of b.near) if (n && left.has(n) && n.part.out === out) { left.delete(n); group.push(n); }
      const along = out![0] ? 1 : 0, long = Math.max(...group.map(b => b.rect[along + 2])) - Math.min(...group.map(b => b.rect[along]));
      assert.ok(long > 0.6, `${name}: a piece of "${id}", ${Math.round(long * 100)} cm long, stands alone at ${block.rect}`);
    }
  }
});

test('a courtyard counts as a room, and its walls to the street are parts of their own', () => {
  const home = samples.find(([id]) => id === 'courtyard')![1], { parts } = wallsOf(home), by = new Map<string, WallPart>(parts.map(p => [p.id, p]));
  assert.deepEqual([...by.keys()].sort(), ['bathroom bedroom', 'bathroom courtyard', 'bathroom living', 'bedroom courtyard', 'bedroom living', 'courtyard living', 'outer east', 'outer north', 'outer south', 'outer west', 'yard east', 'yard south']);
  assert.deepEqual([by.get('yard south')!.height, by.get('yard south')!.doors.map(d => d.id), by.get('outer south')!.height], [2.4, ['d-gate'], 3]);
  assert.ok(parts.filter(p => p.kind === 'inner').every(p => p.out === null));
});

test('a railing is a low wall that faces outwards', () => {
  const home = homeOf(plan({ rooms: [room('a', box(0, 0, 400, 300)), room('b', box(0, -160, 400, -15), { use: 'balcony' })], walls: { outer: 15, inner: 10 } })), rails = wallsOf(home).parts.filter(p => p.kind === 'yard');
  assert.deepEqual(rails.map(p => p.id).sort(), ['yard east', 'yard north', 'yard west']);
  assert.ok(rails.every(p => p.blocks.every(b => b.rail === 'b') && p.height > 0.9 && p.height < 1.2));
});
