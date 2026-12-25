import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { homeOf } from '../plan/derive.ts';
import { box, door, plan, randomHome, room } from '../plan/testing.ts';
import { SAMPLES, openSample } from '../samples/index.ts';
import { blocked, doorColliders } from './collision.ts';
import { GROUND, WAYS, type WallPart } from './parts.ts';
import { Shell, type SurfaceMeta } from './shell.ts';
import { surfacesOf } from './surfaces.ts';

const samples = SAMPLES.map(s => [s.id, homeOf(openSample(s.id).plan)] as const);
const homes = [
  ...samples, ...Array.from({ length: 12 }, (_, i) => [`random ${i}`, homeOf(randomHome(i))] as const),
  // a room can be lower than the one next to it, and so narrow that the room behind it is not far away
  ['two low rooms and a high one', homeOf(plan({ rooms: [room('a', box(0, 0, 300, 400), { ceiling: 240 }), room('b', box(315, 0, 600, 400), { ceiling: 240 }), room('c', box(615, 0, 900, 400), { ceiling: 300 })] }))] as const,
  ['a narrow room between two others', homeOf(plan({ rooms: [room('c', box(360, 0, 700, 400), { ceiling: 300 }), room('a', box(0, 0, 300, 400), { ceiling: 240 }), room('b', box(310, 0, 350, 400), { ceiling: 240 })] }))] as const,
];
const whole = (p: WallPart) => p.height, low = (p: WallPart) => Math.min(0.34, p.height), cut = (p: WallPart) => Math.min(1.1, p.height);
const at = (shell: Shell, height: (p: WallPart) => number) => { shell.prepare(p => [height(p)]); shell.stand(height); shell.group.updateMatrixWorld(true); return shell; };
const seen = (shell: Shell) => [...shell.meshes].filter(m => { for (let o: THREE.Object3D | null = m; o; o = o.parent) if (!o.visible) return false; return true; });
const topOf = (meshes: THREE.Mesh[]) => meshes.reduce((box, m) => box.expandByObject(m, true), new THREE.Box3()).max.y;
const idOf = (m: THREE.Mesh) => (m.userData as SurfaceMeta).id;

test('every surface of a whole home has its meshes', () => {
  for (const [name, home] of homes) {
    const shell = at(new Shell(home), whole), missing = [...surfacesOf(home).keys()].filter(id => !shell.surfaces.has(id));
    // a home without outside doors has no step, and one without openings in the outer walls shows no inner sides
    assert.deepEqual(missing.filter(id => id !== 'building.step'), [], name);
    shell.dispose();
  }
});

test('nothing of the walls stands higher than the cut, apart from the 3 mm of the door frames', () => {
  for (const [name, home] of homes) for (const height of [low, cut]) {
    const shell = at(new Shell(home), height), hung = new Set([...home.doors, ...home.windows].map(o => o.id)), own = new Set(home.rooms.flatMap(r => r.walls.map(w => w.id)));
    const walls = seen(shell).filter(m => { const id = idOf(m); return id === 'building.outside' || id === 'building.top' || own.has(id) || hung.has(id.split('.')[0]); });
    assert.ok(topOf(walls) <= height({ height: 9 } as WallPart) + 0.0031, `${name}: ${topOf(walls)}`);
    shell.dispose();
  }
});

test('the body of every part of the walls is closed, at any height, so that no light comes through', () => {
  for (const [name, home] of homes) for (const height of [whole, cut, low]) {
    const shell = at(new Shell(home), height), groups = new Set(seen(shell).filter(m => idOf(m) === 'building.outside' || idOf(m).endsWith('.rail')).map(m => m.parent!));
    assert.equal(groups.size, shell.parts.length, name);
    for (const group of groups) {
      // where a body is closed, every edge belongs to two pieces, or to four where the corners of two openings touch
      const edges = new Map<string, number>();
      for (const m of group.children as THREE.Mesh[]) {
        if (!m.isMesh || !(idOf(m).startsWith('building.') || idOf(m).endsWith('.rail'))) continue;
        const p = m.geometry.attributes.position;
        for (let i = 0; i < p.count; i += 6) {
          const corners = [0, 1, 2, 5].map(k => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)].map(v => Math.round(v * 1e4)).join());
          corners.forEach((a, k) => { const key = [a, corners[(k + 1) % 4]].sort().join(' '); edges.set(key, (edges.get(key) ?? 0) + 1); });
        }
      }
      const open = [...edges].filter(([key, n]) => n % 2 && key.split(' ').some(v => v.split(',')[1] !== '-1200'));
      assert.deepEqual(open.slice(0, 3), [], `${name} at ${height({ height: 9 } as WallPart)}`);
    }
    shell.dispose();
  }
});

test('walls move in 0.15 seconds, keep their foot on the ground, and turn back from where they are', () => {
  const shell = new Shell(homes[0][1]), south = shell.parts.find(p => p.id === 'outer south')!, heights = (p: WallPart) => (p === south ? [p.height, 0.34] : [p.height]);
  shell.prepare(heights); shell.stand(whole);
  const height = () => { shell.group.updateMatrixWorld(true); const box = seen(shell).filter(m => idOf(m) === 'bedroom.wall.south').reduce((b, m) => b.expandByObject(m, true), new THREE.Box3()); return box.max.y; };
  assert.equal(height(), 3);
  assert.equal(shell.stand(p => heights(p).at(-1)!, 0.15), true);
  assert.deepEqual(shell.move(0.075), { doors: false, walls: true });
  assert.ok(Math.abs(height() - 1.67) < 0.001, `${height()} m after half of the time`);
  shell.stand(whole, 0.15); shell.move(0.075);
  assert.ok(Math.abs(height() - 2.335) < 0.001, `${height()} m on the way back`);
  shell.move(1);
  assert.deepEqual([height(), shell.move(1).walls, shell.stand(whole, 0.15)], [3, false, false]);
});

test('the walls of a new room grow from the ground, those that stood there before stay as they are', () => {
  const home = homeOf(plan({ rooms: [room('old', box(0, 0, 400, 300)), room('new', box(410, 0, 700, 300))] })), shell = new Shell(home, ['new']);
  shell.prepare(p => [whole(p), cut(p)]); shell.stand(whole);
  // the body of a wall is found by its place, and whatever belongs to it hangs in the same group, whichever room the paint comes from
  const isOf = ({ blocks }: WallPart, { x, z }: THREE.Vector3) => blocks.some(({ rect: [x0, y0, x1, y1] }) => x > x0 && x < x1 && z > y0 && z < y1);
  const top = (part: WallPart) => {
    shell.group.updateMatrixWorld(true);
    const all = seen(shell), body = all.find(m => idOf(m) === 'building.outside' && isOf(part, new THREE.Box3().setFromObject(m, true).getCenter(new THREE.Vector3())))!;
    return topOf(all.filter(m => m.parent === body.parent));
  };
  const mine = shell.parts.filter(p => p.added), others = shell.parts.filter(p => !p.added);
  assert.deepEqual([mine.length, others.length], [3, 4]);
  shell.rise(0.5);
  for (const p of mine) assert.ok(Math.abs(top(p) - (p.height + GROUND) / 2) < 0.02, `${p.id}: ${top(p)}`);
  for (const p of others) assert.ok(top(p) > p.height - 0.01, `${p.id}: ${top(p)}`);
  // the small picture shows the same walls at another height in between
  shell.stand(cut);
  for (const p of mine) assert.ok(top(p) < cut(p) / 2 + 0.02, `${p.id}: ${top(p)}`);
  shell.stand(whole); shell.rise(1);
  for (const p of shell.parts) assert.ok(top(p) > p.height - 0.01, `${p.id}: ${top(p)}`);
  shell.dispose();
});

test('doors that are open stay open in every height, and a height that is no longer needed is given back', () => {
  const home = homes[0][1], shell = at(new Shell(home), whole), count = shell.meshes.size, rig = shell.doors.get('d-bed')!;
  rig.target = 1;
  while (shell.move(0.05).doors) { /* until it stands open */ }
  const turned = () => seen(shell).filter(m => idOf(m) === 'd-bed.leaf').map(m => Math.round(m.parent!.rotation.y * 100));
  const [open] = turned();
  at(shell, cut);
  assert.ok(turned().length > 0 && turned().every(v => v === open), `${turned()} instead of ${open}`);
  let freed = 0;
  shell.meshes.forEach(m => m.geometry.addEventListener('dispose', () => { freed++; }));
  const before = shell.meshes.size;
  at(shell, whole);
  assert.equal(shell.meshes.size, count);
  assert.ok(freed > 20 && freed < before, `${freed} of ${before}`);
  assert.deepEqual([...shell.surfaces.values()].flat().filter(m => !shell.meshes.has(m)), []);
  shell.dispose();
});

test('a narrow sliding door is pushed aside as a whole, stays between its walls, and lets people through', () => {
  for (const width of [60, 75, 90, 119]) for (const hinge of ['from', 'to'] as const) for (const height of [whole, cut]) {
    const home = homeOf(plan({ rooms: [room('a', box(0, 0, 400, 300)), room('b', box(0, 320, 400, 600))], doors: [door('d', [100, 310], [100 + width, 310], { kind: 'slide', hinge })] }));
    const shell = at(new Shell(home), height), opening = home.doors[0], rig = shell.doors.get('d')!, where = `${width} cm, hinge at ${hinge}`;
    const glass = (): number[] => { shell.group.updateMatrixWorld(true); const box = new THREE.Box3(); for (const m of seen(shell).filter(m => idOf(m) === 'd.glass')) box.expandByObject(m, true); return [box.min.x - 1, 1 + width / 100 - box.max.x]; };
    assert.ok(glass().every(gap => gap > 0.05 && gap < 0.11), `shut, ${where}: ${glass()}`);
    rig.target = 1;
    while (shell.move(0.05).doors) assert.ok(glass().every(gap => gap > 0.05), `on the way, ${where}: ${glass()}`);
    const [left, right] = glass(), away = hinge === 'from' ? right : left, near = hinge === 'from' ? left : right;
    assert.ok(near < 0.11 && away > width / 100 - 0.14, `open, ${where}: ${left}, ${right}`);
    // a walker is 46 cm wide
    const free = (open: number) => !blocked(hinge === 'from' ? 1 + width / 100 - 0.23 : 1.23, 3.1, 0.23, doorColliders(opening, open));
    assert.deepEqual([free(0), free(1)], [false, true], where);
    shell.dispose();
  }
});

test('a sliding door opens the half beyond its hinge, which is the half that the way for furniture is counted on', () => {
  for (const hinge of ['from', 'to'] as const) {
    const home = homeOf(plan({ rooms: [room('a', box(0, 0, 400, 300)), room('b', box(0, 320, 400, 600))], doors: [door('d', [100, 310], [300, 310], { kind: 'slide', hinge })] }));
    const shell = at(new Shell(home), whole), opening = home.doors[0], rig = shell.doors.get('d')!, free = hinge === 'from' ? 2.5 : 1.5;
    rig.target = 1;
    while (shell.move(0.05).doors) { /* until it stands open */ }
    shell.group.updateMatrixWorld(true);
    for (const m of seen(shell).filter(m => idOf(m) === 'd.glass')) {
      const { min, max } = new THREE.Box3().setFromObject(m, true);
      assert.ok(hinge === 'from' ? max.x < 2.05 : min.x > 1.95, `${hinge}: glass from ${min.x} to ${max.x}`);
    }
    const inTheWay = (x: number): boolean => doorColliders(opening, 1).some(c => Math.abs(x - c.cx) < c.hx + 0.25);
    assert.deepEqual([inTheWay(free), inTheWay(4 - free)], [false, true], hinge);
    shell.dispose();
  }
});

test('light that a wall lets through is not stopped by the doors and frames in it', () => {
  // the soft light lets some rays pass everything that prepare() gives back, or closed doors would leave dark clouds in a hall
  for (const [name, home] of homes) {
    const shell = new Shell(home), given = new Set(shell.prepare(p => [whole(p)]));
    shell.stand(whole);
    const doors = new Set([...home.doors, ...home.windows].map(o => o.id)), stops = seen(shell).filter(m => m.castShadow && (idOf(m) === 'building.outside' || doors.has(idOf(m).split('.')[0]!)));
    assert.ok(stops.length > shell.parts.length / 2, name);
    assert.deepEqual(stops.filter(m => !given.has(m)).map(idOf), [], name);
    shell.dispose();
  }
});

test('the pipe of a shower hangs on a wall and goes only with this one; the glass is as high as the lowest wall around the tray', () => {
  let showers = 0;
  for (const [name, home] of homes) for (const f of home.fixtures) if (f.kind === 'shower') {
    const shell = at(new Shell(home), whole), mine = (part: string, fixed?: string) => seen(shell).filter(m => idOf(m) === `${f.id}.${part}` && (m.userData as SurfaceMeta).fixed === fixed);
    const pipe = new THREE.Box3().setFromObject(mine('tray', 'metal-brass')[0], true), corner = new THREE.Vector3(), foot = new THREE.Box3(), points = mine('tray', 'metal-brass')[0];
    for (let i = 0, all = points.geometry.getAttribute('position'); i < all.count; i++) if (corner.fromBufferAttribute(all, i).applyMatrix4(points.matrixWorld).y < 1.01) foot.expandByPoint(corner);
    const [x, y] = [(foot.min.x + foot.max.x) / 2, (foot.min.z + foot.max.z) / 2], partAt = (px: number, py: number) => shell.parts.find(p => p.blocks.some(({ rect: [x0, y0, x1, y1] }) => px > x0 && px < x1 && py > y0 && py < y1)), holder = WAYS.map(([dx, dy]) => partAt(x + dx * 0.08, y + dy * 0.08)).find(part => part);
    assert.ok(holder, `${name}: the pipe of ${f.id} hangs in the air`);
    assert.ok(pipe.max.y > 2 && pipe.min.x > f.rect[0] && pipe.min.z > f.rect[1] && pipe.max.x < f.rect[2] && pipe.max.z < f.rect[3], `${name}: the pipe of ${f.id} is above its tray`);
    for (const part of shell.parts) {
      at(shell, p => (p === part ? 0.3 : p.height));
      const around = part.blocks.some(({ rect: [x0, y0, x1, y1] }) => x0 < f.rect[2] + 0.03 && x1 > f.rect[0] - 0.03 && y0 < f.rect[3] - 0.03 && y1 > f.rect[1] + 0.03 || x0 < f.rect[2] - 0.03 && x1 > f.rect[0] + 0.03 && y0 < f.rect[3] + 0.03 && y1 > f.rect[1] - 0.03);
      assert.equal(mine('tray', 'metal-brass').length > 0, part !== holder, `${name}: the pipe of ${f.id} when ${part.id} is low`);
      if (shell.surfaces.has(`${f.id}.glass`)) assert.ok(Math.abs(topOf(mine('glass')) - (around ? 0.3 : 2)) < 0.001, `${name}: the glass of ${f.id} when ${part.id} is low: ${topOf(mine('glass'))}`);
    }
    showers++;
    shell.dispose();
  }
  assert.ok(showers >= 4, `${showers} showers`);
});

test('above a low wall the outer wall is painted like the room beside it, not like the outside, up to the corner of the home', () => {
  const lower: [string, (p: WallPart) => boolean][] = [
    ['between rooms', p => p.kind === 'inner'], ['in the south and east', p => p.kind === 'outer' && /south|east/.test(p.id)], ['in the north and west', p => p.kind === 'outer' && /north|west/.test(p.id)],
  ];
  for (const [which, isLow] of lower) {
    let joints = 0;
    for (const [name, home] of homes) {
      const shell = at(new Shell(home), p => (isLow(p) ? cut(p) : p.height)), walls = new Set(home.rooms.flatMap(r => r.walls.map(w => w.id))), ray = new THREE.Raycaster();
      for (const part of shell.parts) if (isLow(part)) for (const b of part.blocks) b.near.forEach((next, way) => {
        const [x0, y0, x1, y1] = b.rect, to = WAYS[way];
        // a wall that goes on in the same line has no face here, only its end
        if (next?.part.kind !== 'outer' || isLow(next.part) || !(next.part.out![0] * to[0] || next.part.out![1] * to[1])) return;
        for (const z of [1.6, next.solid[next.solid.length - 1][1] - 0.05]) {
          // from 5 cm before the other wall
          ray.set(new THREE.Vector3((x0 + x1) / 2 + to[0] * ((x1 - x0) / 2 - 0.05), z, (y0 + y1) / 2 + to[1] * ((y1 - y0) / 2 - 0.05)), new THREE.Vector3(to[0], 0, to[1]));
          // above a door in the outer wall there may be nothing at this height
          const hit = ray.intersectObjects(seen(shell), false)[0];
          if (!hit || hit.distance > 0.1) continue;
          // how far the walls of rooms in the same plane are to both sides of this point
          const plane = home.rooms.flatMap(r => r.walls).flatMap(({ id, a, b: end, length, height, inward }) => {
            const [dx, dy] = [hit.point.x - a[0], hit.point.z - a[1]], s = (dx * (end[0] - a[0]) + dy * (end[1] - a[1])) / length;
            return inward[0] === -to[0] && inward[1] === -to[1] && Math.abs(dx * to[0] + dy * to[1]) < 0.01 ? [{ id, height, before: s - length, after: -s }] : [];
          });
          const nearest = (side: 'before' | 'after') => plane.filter(w => w[side] > 0 && w[side] < 0.4).sort((v, w) => v[side] - w[side])[0];
          const beside = [nearest('before'), nearest('after'), plane.find(w => w.before <= 0 && w.after <= 0)].filter(w => w !== undefined), top = Math.max(0, ...beside.map(w => w.height));
          const id = idOf(hit.object as THREE.Mesh), where = `${name}, low walls ${which}: ${id} at ${hit.point.toArray().map(v => v.toFixed(2))}`;
          // the higher one goes on, and above it there is no paint of a room
          if (z < top) { joints++; assert.ok(beside.some(w => w.id === id && w.height === top), where); } else assert.ok(!walls.has(id), where);
        }
      });
      shell.dispose();
    }
    assert.ok(joints > 12, `${joints} joints with low walls ${which}`);
  }
});

test('the paint of a wall ends where the wall ends, also in the corner with a higher one', () => {
  for (const [name, home] of homes) {
    const shell = at(new Shell(home), p => p.height), tops = new Map<string, number>();
    for (const mesh of seen(shell)) { mesh.geometry.computeBoundingBox(); tops.set(idOf(mesh), Math.max(tops.get(idOf(mesh)) ?? 0, mesh.geometry.boundingBox!.max.y)); }
    for (const { id, height } of home.rooms.flatMap(r => r.walls)) assert.ok(Math.abs((tops.get(id) ?? 0) - height) < 1e-6, `${name}, ${id}: ${tops.get(id)} instead of ${height}`);
    shell.dispose();
  }
});
