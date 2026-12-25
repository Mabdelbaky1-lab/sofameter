import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readHome } from '../design/file.ts';
import type { Design, FurnitureItem, Vec3 } from '../design/types.ts';
import { fromPlan, type Carry } from '../fit/from-plan.ts';
import { solve } from '../fit/solve.ts';
import type { Position } from '../fit/types.ts';
import { standOf } from '../furniture/catalog.ts';
import { door, twoRooms } from '../plan/testing.ts';
import type { Stand } from '../plan/settle.ts';
import type { FilmStage, Outline } from '../scene/page.ts';
import visitorsHome from '../../tests/homes/my-new-home.home.json' with { type: 'json' };
import { beside, outlinesOf, showAnswer, showCounted, showWay, type Made } from './film.ts';
import type { GetInQuestion } from './types.ts';
import { inSteps, wayOf } from './way.ts';

const { plan, designs: [design] } = readHome(JSON.stringify(visitorsHome)).file!;
const sofa = design.furniture.find(({ catalogId }) => catalogId === 'sofa-3')!;
const made = (length: number, depth: number, height: number, more: Partial<Carry> = {}): Made => {
  const asked = fromPlan(plan, { frontDoor: 'd5', room: 'living', piece: { length, depth, height }, doors: { d5: { clearWidth: 91 } }, ...more });
  assert.ok('problem' in asked);
  return { ...asked, answer: solve(asked.problem) };
};
const question = (width: number, depth: number, height: number, item: string | null = sofa.id): GetInQuestion => ({ item, name: null, size: { width, depth, height }, room: 'living' });
const near = (found: number[], right: number[]) => found.forEach((v, i) => assert.ok(Math.abs(v - right[i]) < 0.02, `${found.map(x => x.toFixed(2))} is not ${right}`));

/** A picture that only remembers what it was asked for. A piece in it is a box, and its origin is where the real one has it: below it, at its back or on top. */
function fakeStage() {
  const now: Record<string, unknown> = {}, things = new Set<THREE.Object3D>(), steps = new Set<(seconds: number) => void>();
  const during = (name: string, value: unknown) => { now[name] = value; return () => { delete now[name]; }; };
  let outlines: readonly Outline[] = [];
  const stage: FilmStage = {
    camera: () => ({ at: [0, 0], azimuth: 0, elevation: 45, distance: 1000 }), cameraFor: () => stage.camera(), moveCamera: async () => true,
    setOutlines: list => { outlines = list; }, setTapes: () => {}, screenOf: () => null, onDrawn: () => () => {},
    piece(item) {
      const [w, h, d] = item.size, middle: Record<Stand, Vec3> = { floor: [0, h / 2, 0], wall: [0, 0, d / 2], ceiling: [0, -h / 2, 0] };
      return new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(...middle[standOf(item)])));
    },
    add: thing => { things.add(thing); return () => { things.delete(thing); }; },
    pale: items => during('pale', items), hide: items => during('hidden', items), open: (doors, off) => during('doors', { open: doors, off }), cut: (height, behind = false) => during('cut', behind ? { all: height } : height),
    each(step) {
      assert.equal(this, stage, 'the real stage is an object that knows itself');
      steps.add(step);
      return () => { steps.delete(step); };
    },
  };
  /** Draws pictures, ten in a second. */
  const draw = (seconds: number) => { for (let k = 0; k < Math.round(seconds * 10); k++) for (const step of [...steps]) step(0.1); };
  const shape = () => { const group = [...things].find(thing => thing.name === 'carried')!; group.updateMatrixWorld(true); return group; };
  /** The space that the real piece takes, or another part of what is carried: from and to, along x, up and along z. */
  const box = (part = 'shape') => { const { min, max } = new THREE.Box3().setFromObject(shape().getObjectByName(part)!, true); return [min.x, max.x, min.y, max.y, min.z, max.z]; };
  const edges = () => `#${((shape().getObjectByName('edges') as THREE.InstancedMesh).material as THREE.MeshBasicMaterial).color.getHexString()}`;
  return { stage, now, things, steps, draw, shape, box, edges, outlines: () => outlines };
}
const start = (about: GetInQuestion, by: Made, furnished: Design = design) => {
  const fake = fakeStage(), said: (number | 'end')[] = [], way = wayOf(by.answer, by.problem.piece)!;
  const film = showWay(fake.stage, furnished, about, by, way, { second: now => said.push(now), end: () => said.push('end') });
  return { ...fake, film, said, last: way.seconds };
};

test('the piece goes from in front of the door to the room, as it was calculated', () => {
  const { film, draw, box, last } = start(question(228, 95, 83), made(228, 95, 83));
  film.to(0); draw(0.1);
  // on its back in front of the door: 83 wide, 95 high, its length away from the wall
  near(box(), [4.955 - 0.415, 4.955 + 0.415, 0, 0.95, 7.925 - 1.14, 7.925 + 1.14]);
  film.to(last); draw(0.1);
  const [x0, x1, low, high, z0, z1] = box();
  near([x1 - x0, low, high, z1 - z0], [0.95, 0, 0.83, 2.28]);
  assert.ok(x0 > 0 && x1 < 5.2 && z0 > 0 && z1 < 3.9, 'it stands inside the living room');
});

test('a bed is deeper than wide, and still goes with its long side first', () => {
  const bed: FurnitureItem = { ...sofa, id: 'bed', catalogId: 'bed-king', size: [1.85, 0.6, 2.15] }, by = made(215, 185, 60);
  const route: Position[] = [0, 90].map(angle => ({ x: 300, y: 200, angle, pose: 'flat' }));
  const { film, draw, box, last } = start(question(185, 215, 60, 'bed'), { ...by, answer: { ...by.answer, route } }, { ...design, furniture: [bed] });
  film.to(0); draw(0.1);
  near(box(), [3 - 1.075, 3 + 1.075, 0, 0.6, 2 - 0.925, 2 + 0.925]);
  film.to(last); draw(0.1);
  near(box(), [3 - 0.925, 3 + 0.925, 0, 0.6, 2 - 1.075, 2 + 1.075]);
});

test('what hangs on a wall or from the ceiling is carried by its middle, too', () => {
  for (const catalogId of ['mirror', 'pendant']) {
    const thing: FurnitureItem = { ...sofa, id: catalogId, catalogId, size: [0.7, 0.9, 0.3] }, by = made(90, 70, 90);
    const route: Position[] = [200, 300].map(y => ({ x: 300, y, angle: 0, pose: 'flat' })), problem = { ...by.problem, piece: { length: 70, depth: 30, height: 90 } };
    const { film, draw, box } = start(question(70, 30, 90, catalogId), { ...by, problem, answer: { ...by.answer, route } }, { ...design, furniture: [thing] });
    film.to(0); draw(0.1);
    near(box(), [2.65, 3.35, 0, 0.9, 1.85, 2.15]);
  }
});

test('twelve yellow edges lie around the piece, and it is red inside of them where it gets stuck', () => {
  // deeper than wide, so the piece itself is turned inside of its box
  const { film, draw, shape, box, last } = start(question(100, 280, 80, null), made(280, 100, 80)), sides = [2.8, 0.8, 1];
  film.to(last); draw(0.1);
  for (const part of ['edges', 'stuck']) near(box(part), box());
  const edges = shape().getObjectByName('edges') as THREE.InstancedMesh, matrix = new THREE.Matrix4();
  assert.equal(edges.count, 12);
  const bars = Array.from({ length: 12 }, (_, k) => {
    edges.getMatrixAt(k, matrix);
    return new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5)).applyMatrix4(matrix);
  });
  for (const bar of bars) assert.equal(bar.getSize(new THREE.Vector3()).toArray().filter(side => Math.abs(side - 0.03) < 0.001).length, 2, 'as thin as a finger');
  // in every corner three of them meet
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) {
    const corner = new THREE.Vector3(...[a, b, c].map((way, axis) => (way * sides[axis]) / 2) as Vec3);
    assert.equal(bars.filter(bar => bar.clone().expandByScalar(0.001).containsPoint(corner)).length, 3, `at ${corner.toArray()}`);
  }
});

test('the free space in front of the door that was counted on lies outside, just above the ground', () => {
  const by = made(228, 95, 83), { things } = start(question(228, 95, 83), by), parts = by.problem.floor.filter(({ name }) => name === 'outside').map(({ rect }) => rect);
  const floor = [...things].find(thing => thing instanceof THREE.Mesh && thing.geometry instanceof THREE.ShapeGeometry)!;
  floor.updateMatrixWorld(true);
  const { min, max } = new THREE.Box3().setFromObject(floor, true);
  near([min.x, min.z, max.x, max.z], [0, 1, 2, 3].map(side => Math[side < 2 ? 'min' : 'max'](...parts.map(rect => rect[side])) / 100));
  assert.ok(max.y - min.y < 0.001 && max.y < 0, 'flat, and under the piece, which stands at 0');
});

test('playing, stopping, jumping: pictures are only asked for while something moves', () => {
  const { film, draw, steps, said, last } = start(question(228, 95, 83), made(228, 95, 83));
  draw(1);
  assert.equal(steps.size, 0);
  film.play(0); draw(1); film.pause(); draw(1);
  assert.equal(steps.size, 0);
  assert.ok(Math.abs((said.at(-1) as number) - 1) < 0.11, `it is at ${said.at(-1)}`);
  film.to(4); draw(0.5);
  assert.deepEqual([said.at(-1), steps.size], [4, 0]);
  film.play(4); draw(20);
  assert.deepEqual([said.at(-1), said.filter(word => word === 'end').length, said.at(-2), steps.size], ['end', 1, last, 0]);
});

test('the doors stand as they were counted, and the piece in the home is not seen twice', () => {
  const { now, outlines } = start(question(280, 100, 80), made(280, 100, 80, { doors: { d5: { clearWidth: 91, leafOff: true } } }));
  assert.deepEqual(now.doors, { open: ['d1', 'd3', 'd4'], off: ['d5'] });
  assert.deepEqual(now.hidden, [sofa.id]);
  assert.equal(now.cut, 34);
  assert.ok(outlines().length > 2);
  // what stands in the hall lets the film through
  const chest: FurnitureItem = { ...sofa, id: 'chest', catalogId: 'chest', position: [4.95, 0, 5], size: [0.6, 0.4, 0.3] };
  assert.deepEqual(start(question(228, 95, 83), made(228, 95, 83), { ...design, furniture: [...design.furniture, chest] }).now.pale, ['chest']);
});

test('the film ends where the calculation ends: the piece does not jump to its own place, because nobody knows whether it fits there', () => {
  const { film, draw, box, things, said, last } = start(question(228, 95, 83), made(228, 95, 83));
  film.to(last); draw(0.1);
  const [there, count] = [box(), things.size];
  film.play(last - 0.2); draw(3);
  assert.equal(said.at(-1), 'end');
  near(box(), there);
  assert.equal(things.size, count);
});

test('stuck: the box turns red where the way ends, and only there', () => {
  const { film, draw, edges, last } = start(question(280, 100, 80), made(280, 100, 80));
  film.to(0); draw(0.1);
  assert.equal(edges(), '#ffc629');
  film.to(last); draw(0.1);
  assert.equal(edges(), '#b23325');
  film.to(1); draw(0.1);
  assert.equal(edges(), '#ffc629');
  const fine = start(question(228, 95, 83), made(228, 95, 83));
  fine.film.to(fine.last); fine.draw(0.1);
  assert.equal(fine.edges(), '#ffc629');
});

test('without its legs the piece is shown as high as it was counted', () => {
  const { film, draw, box, last } = start(question(280, 100, 80), made(280, 100, 80, { heightWithoutLegs: 68 }));
  film.to(last); draw(0.1);
  near([box()[3]], [0.68]);
});

test('a piece from a shop is a plain box', () => {
  const { film, draw, box, now, last } = start(question(95, 228, 83, null), made(228, 95, 83));
  film.to(last); draw(0.1);
  near([box()[1] - box()[0], box()[3], box()[5] - box()[4]], [0.95, 0.83, 2.28]);
  assert.deepEqual(now.hidden, []);
});

test('at the end everything in the picture is as it was', () => {
  for (const about of [question(228, 95, 83), question(228, 95, 83, null)]) {
    const { film, draw, now, things, steps, outlines } = start(about, made(228, 95, 83));
    film.play(0); draw(2);
    assert.ok(things.size > 0 && Object.keys(now).length === 4);
    film.end(); draw(1);
    assert.deepEqual([things.size, now, steps.size, outlines()], [0, {}, 0, []]);
  }
});

test('while the card is open the doors stand as they were counted, and no wall hides an outline in a doorway', () => {
  const { stage, now } = fakeStage(), back = showCounted(stage, made(228, 95, 83));
  assert.deepEqual(now, { cut: 34, doors: { open: ['d5', 'd1', 'd3', 'd4'], off: [] } });
  back();
  assert.deepEqual(now, {});
  showCounted(stage, made(280, 100, 80, { doors: { d5: { clearWidth: 91, leafOff: true } } }));
  assert.deepEqual(now.doors, { open: ['d1', 'd3', 'd4'], off: ['d5'] });
});

test('a way that begins behind the home is not hidden by the high walls there, on any other side they stay', () => {
  const home = twoRooms(), piece = { length: 200, depth: 90, height: 80 };
  const north = door('d', [500, 0], [600, 0], { opens: 'south' }), west = door('d', [0, 50], [0, 150], { opens: 'east' }), east = door('d', [700, 150], [700, 50], { opens: 'west' });
  for (const [side, front, cut] of [['north', north, { all: 34 }], ['west', west, { all: 34 }], ['south', home.doors[1], 34], ['east', east, 34]] as const) {
    const asked = fromPlan({ ...home, doors: [home.doors[0], front] }, { frontDoor: front.id, room: 'left', piece });
    assert.ok('problem' in asked, side);
    const { stage, now } = fakeStage(), by = { ...asked, answer: solve(asked.problem) }, back = showCounted(stage, by);
    assert.deepEqual(now.cut, cut, side);
    back();
    showWay(stage, design, question(200, 90, 80, null), by, wayOf(by.answer, by.problem.piece)!, { second: () => undefined, end: () => undefined });
    assert.deepEqual(now.cut, cut, `the film: ${side}`);
  }
});

test('the answer in the picture: where the piece goes and where it stands, but it is gone where it gets stuck', () => {
  const fits = fakeStage(), back = showAnswer(fits.stage, made(228, 95, 83), sofa);
  assert.deepEqual(fits.now, { hidden: [] });
  // the last outline lies around the sofa where it stands
  const { at, size, ...how } = fits.outlines().at(-1)!;
  assert.deepEqual([at.map(Math.round), size.map(Math.round), how], [[255, 49], [228, 95], { angle: 0, tone: 'measure' }]);
  back();
  assert.deepEqual([fits.now, fits.outlines()], [{}, []]);

  const stuck = fakeStage(), by = made(280, 100, 80), { x, y } = by.answer.route.at(-1)!;
  showAnswer(stuck.stage, by, sofa);
  assert.deepEqual(stuck.now.hidden, [sofa.id]);
  assert.deepEqual(stuck.outlines().map(({ tone, filled }) => [tone, filled]), [['measure', false], ['wrong', true]]);
  assert.deepEqual(stuck.outlines().at(-1)!.at, [x, y], 'red is the place where it cannot go on');
});

test('the way is a few outlines that do not lie over each other, but every stop has one where nothing moves', () => {
  const by = made(228, 95, 83), { route } = by.answer, middles = (every: boolean) => outlinesOf(by, sofa, every).map(({ at }) => at);
  const apart = ([x, y]: readonly number[], [x2, y2]: readonly number[]) => Math.hypot(x - x2, y - y2);
  // in front of the door, in the hall, in the living room, and where the sofa stands
  const few = middles(false), way = few.slice(0, -1);
  assert.equal(few.length, 4);
  assert.deepEqual([way[0], way.at(-1)], [route[0], route.at(-1)!].map(({ x, y }) => [x, y]));
  way.forEach((one, i) => way.slice(i + 1).forEach(other => assert.ok(apart(one, other) > 170, `${one} and ${other}`)));

  const all = middles(true);
  assert.ok(all.length > few.length);
  for (const { x, y } of route) assert.ok(all.some(at => apart(at, [x, y]) <= 50), `nothing at ${x}, ${y}`);
  for (const calm of [false, true]) {
    const { stage, outlines } = fakeStage();
    showAnswer(stage, by, sofa, calm);
    assert.equal(outlines().length, middles(calm).length);
    const way = wayOf(by.answer, by.problem.piece)!;
    showWay(stage, design, question(228, 95, 83), by, calm ? inSteps(way) : way, { second: () => undefined, end: () => undefined });
    assert.equal(outlines().length, middles(calm).length);
  }
});

test('loose furniture beside the way is pale, but nothing that lies flat, hangs above it or stands apart', () => {
  const { answer: { route }, problem: { piece } } = made(228, 95, 83);
  // the sofa comes up the hall from 455 to 536 and stands at the end from 398 to 493
  const thing = (id: string, x: number, z: number, up = 0, height = 0.4, turn = 0, catalogId = 'chest'): FurnitureItem => (
    { id, catalogId, position: [x / 100, up, z / 100], rotationY: turn, size: [0.6, height, 0.3] }
  );
  const things = [
    thing('in the way', 495, 500), thing('close', 572, 500), thing('apart', 580, 500), thing('turned away from it', 565, 500, 0, 0.4, 90), thing('where it ends', 440, 300),
    thing('rug', 495, 500, 0, 0.01), thing('low lamp', 495, 500, 1.2, 0.4, 0, 'pendant'), thing('high lamp', 495, 500, 2.8, 0.4, 0, 'pendant'), thing('in another room', 700, 500),
  ];
  assert.deepEqual(beside(route, piece, things), ['in the way', 'close', 'where it ends', 'low lamp']);
  // in the furnished home nothing stands in this way
  assert.deepEqual(beside(route, piece, design.furniture), []);
});

test('on the first visit the sofa changes over to its own place at the end, and nothing else in the home becomes thin', () => {
  const by = made(228, 95, 83), way = wayOf(by.answer, by.problem.piece, true)!, said: string[] = [], cloth = new THREE.MeshStandardMaterial({ name: 'cloth' });
  const { stage, things, draw, now, steps } = fakeStage(), plain = stage.piece;
  stage.piece = item => { const shape = plain(item); (shape.children[0] as THREE.Mesh).material = cloth; shape.name = item.position.join(); return shape; };
  const film = showWay(stage, design, question(228, 95, 83), by, way, { second: () => {}, end: () => said.push('end') }, true);
  /** How well a shape can be seen: 1 is as usual. */
  const seen = (name: string): number | undefined => {
    const shape = [...things].find(thing => thing.name === name)?.getObjectByProperty('type', 'Mesh') as THREE.Mesh | undefined, material = shape?.material as THREE.Material | undefined;
    return material && (material.transparent ? material.opacity : 1);
  };
  film.to(way.seconds - 0.05); film.play(way.seconds - 0.05); draw(0.1);
  assert.deepEqual([said, seen('carried')], [[], 1]);
  draw(0.1);
  assert.deepEqual([said, [seen('carried'), seen(sofa.position.join())].map(v => v!.toFixed(2))], [[], ['0.67', '0.33']]);
  assert.deepEqual([cloth.opacity, cloth.transparent, now.hidden], [1, false, [sofa.id]], 'the real one stays away until its picture is there');
  // as in the still picture: whole walls, the sofa without its box, and no free floor outside
  assert.deepEqual([now.cut, [...things].find(thing => thing.name === 'carried')!.getObjectByName('edges')!.visible, things.size], [undefined, false, 3]);
  draw(0.2);
  assert.deepEqual([said, seen('carried'), seen(sofa.position.join())], [['end'], 0, 1]);
  film.end();
  assert.deepEqual([things.size, now, steps.size], [0, {}, 0]);
});
