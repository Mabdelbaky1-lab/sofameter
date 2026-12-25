import assert from 'node:assert/strict';
import { test } from 'node:test';
import type * as THREE from 'three';
import type { Vec2 } from '../plan/home.ts';
import { homeOf } from '../plan/derive.ts';
import { SAMPLES, openSample } from '../samples/index.ts';
import { arc, band, fan, outlineOf, sheet } from './lines.ts';

/** The area of a flat shape. Every triangle has to be seen from above. */
function areaOf(g: THREE.BufferGeometry): number {
  const at = g.getAttribute('position'), index = g.getIndex()!;
  let sum = 0;
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => index.getX(i + k)), up = (at.getZ(b) - at.getZ(a)) * (at.getX(c) - at.getX(a)) - (at.getX(b) - at.getX(a)) * (at.getZ(c) - at.getZ(a));
    assert.ok(up > 0, 'a triangle that is seen from below'); sum += up / 2;
  }
  for (let i = 0; i < at.count; i++) assert.equal(at.getY(i), 0);
  return sum;
}
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-4, `${what}: ${a} instead of ${b}`);

const square: Vec2[] = [[0, 0], [2, 0], [2, 1], [0, 1]], corner: Vec2[] = [[0, 0], [4, 0], [4, 3], [2, 3], [2, 1], [0, 1]];

test('a line along the inside of an edge is equally wide everywhere, whichever way around the edge is given', () => {
  for (const [points, whole, inner] of [[square, 2, 1.8 * 0.8], [corner, 8, 3.8 * 0.8 + 1.8 * 2]] as const) for (const list of [points, [...points].reverse()]) {
    near(areaOf(band(list, 0.1)), whole - inner, 'the line'); near(areaOf(sheet(list, 0.1)), inner, 'the sheet inside'); near(areaOf(sheet(list, 0)), whole, 'the whole sheet');
  }
});

test('the place that a door needs is a quarter of a circle between the closed and the open leaf', () => {
  for (const [from, to] of [[[1, 0], [0, 1]], [[0, 1], [1, 0]], [[-1, 0], [0, 1]], [[0, -1], [-1, 0]]] as [Vec2, Vec2][]) {
    const all = fan(0.95, from, to), edge = arc(0.95, from, to, 0.045), at = all.getAttribute('position');
    assert.ok(Math.abs(areaOf(all) - (Math.PI * 0.95 ** 2) / 4) < 0.002); assert.ok(Math.abs(areaOf(edge) - (Math.PI * (0.95 ** 2 - 0.905 ** 2)) / 4) < 0.001);
    for (let i = 0; i < at.count; i++) assert.ok(at.getX(i) * (from[0] + to[0]) >= -1e-6 && at.getZ(i) * (from[1] + to[1]) >= -1e-6, 'on the side where the door opens');
  }
});

test('the line on a chosen wall goes around what stands of it: around doors, and one line for each piece between them', () => {
  const face = { length: 4, spans: [[0, 4]], openings: [{ s0: 1, s1: 2, z0: 0, z1: 2.1 }, { s0: 2.5, s1: 3.5, z0: 0.9, z1: 2.1 }] } as unknown as Parameters<typeof outlineOf>[0];
  assert.deepEqual(outlineOf(face, () => 3), [[[0, 0], [1, 0], [1, 2.1], [2, 2.1], [2, 0], [4, 0], [4, 3], [0, 3]]], 'a high wall in one piece');
  assert.deepEqual(outlineOf(face, () => 1.1), [[[0, 0], [1, 0], [1, 1.1], [0, 1.1]], [[2, 0], [4, 0], [4, 1.1], [2, 1.1]]], 'a low wall ends at the door');
  assert.deepEqual(outlineOf(face, s => (s < 3 ? 1.1 : 3)).at(-1), [[2, 0], [4, 0], [4, 3], [3, 3], [3, 1.1], [2, 1.1]], 'two heights');
  assert.deepEqual(outlineOf({ ...face, spans: [[0.9, 4]] }, () => 3), [[[0.9, 2.1], [2, 2.1], [2, 0], [4, 0], [4, 3], [0.9, 3]]], 'a narrow strip beside a door has no line of its own');
  assert.deepEqual(outlineOf({ ...face, spans: [[0, 0.5], [3, 4]], openings: [] }, () => 3), [[[0, 0], [0.5, 0], [0.5, 3], [0, 3]], [[3, 0], [4, 0], [4, 3], [3, 3]]], 'nothing where the rooms are open to each other');
});

test('there is a line for every room and every wall of the four homes', () => {
  for (const { id } of SAMPLES) for (const room of homeOf(openSample(id).plan).rooms) {
    const whole = areaOf(sheet(room.polygon, 0)); assert.ok(Math.abs(whole - room.area) < 0.02 * room.area, `${id} ${room.id}: ${whole} instead of ${room.area}`);
    assert.ok(areaOf(band(room.polygon, 0.045)) > 0.045 * 2);
    for (const wall of room.walls) for (const outline of outlineOf(wall, () => 2.7)) assert.ok(areaOf(band(outline, 0.05)) > 0, `${id} ${wall.id} ${outline}`);
  }
});
