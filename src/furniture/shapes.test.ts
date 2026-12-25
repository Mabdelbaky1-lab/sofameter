import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Vector3, type BufferGeometry } from 'three';
import type { Vec3 } from '../design/types.ts';
import { materialsById } from '../materials/library.ts';
import { openSample, SAMPLES } from '../samples/index.ts';
import { CATALOG, catalogById, partsOf } from './catalog.ts';
import { SOFT, softShape } from './shapes.ts';

const PIECES = ['sofa-3', 'sofa-2', 'armchair', 'majlis', 'dining-chair', 'coffee-table-round', 'dining-table', 'dining-table-round', 'desk', 'side-table', 'bed-single', 'bed-double', 'bed-king', 'nightstand', 'wardrobe-2', 'wardrobe-3', 'chest', 'bookshelf', 'tv-unit', 'base-cabinet', 'base-cabinet-wide', 'fridge', 'cooker', 'washing-machine', 'vanity', 'mirror', 'floor-lamp', 'pendant', 'table-lamp', 'rug', 'art-frame', 'plant', 'plant-small', 'planter'];
const FIXTURES: Record<string, Vec3> = { toilet: [0.38, 0.8, 0.66], shower: [1.62, 2, 0.9] };
/** The usual size, a small and a large one. The film shows a piece pass through a door with a few centimetres to spare, so the size must be true. */
const sizes = (id: string): Vec3[] => { const usual = catalogById.get(id)?.size ?? FIXTURES[id]!; return [1, 0.8, 1.3].map(k => usual.map(v => v * k) as Vec3); };
const boxOf = (list: readonly BufferGeometry[]): Box3 => list.reduce((all, g) => { g.computeBoundingBox(); return all.union(g.boundingBox!); }, new Box3());

test('34 pieces, the toilet and the shower have a soft shape, the others have none', () => {
  assert.equal(PIECES.length, 34);
  assert.deepEqual([...SOFT].sort(), [...PIECES, ...Object.keys(FIXTURES)].sort());
  for (const { id, size } of CATALOG) assert.equal(softShape(id, size) !== null, PIECES.includes(id), id);
  assert.equal(softShape('constructor', [1, 1, 1]), null);
});

test('every soft shape has exactly the size of its piece, within half a centimetre', () => {
  for (const id of SOFT) for (const size of sizes(id)) {
    const [w, h, d] = size, stand = catalogById.get(id)?.stand ?? 'floor', where = `${id} ${size.map(v => Math.round(v * 100)).join(' × ')}`, parts = softShape(id, size)!;
    const { min, max } = boxOf(parts.filter(p => !p.above).map(p => p.geometry));
    const [y0, y1] = stand === 'ceiling' ? [-h, 0] : [0, h], [z0, z1] = stand === 'wall' ? [0, d] : [-d / 2, d / 2];
    for (const [what, is, should] of [['left', min.x, -w / 2], ['right', max.x, w / 2], ['bottom', min.y, y0], ['top', max.y, y1], ['back', min.z, z0], ['front', max.z, z1]] as const) assert.ok(Math.abs(is - should) <= 0.005, `${where}: ${what} is at ${is.toFixed(3)}, not at ${should.toFixed(3)}`);
    // what stands on a piece may reach above it, but not beside it
    const loose = boxOf(parts.filter(p => p.above).map(p => p.geometry));
    if (!loose.isEmpty()) assert.ok(loose.min.x >= -w / 2 - 0.005 && loose.max.x <= w / 2 + 0.005 && loose.min.z >= z0 - 0.005 && loose.max.z <= z1 + 0.005 && loose.min.y > y0, `${where}: something on it reaches beside it`);
  }
});

test('a soft shape has all parts of the catalogue, made of the same usual materials', () => {
  for (const id of PIECES) for (const size of sizes(id)) {
    const def = catalogById.get(id)!, parts = softShape(id, size)!, plain = def.build(size);
    assert.deepEqual([...new Set(parts.map(p => p.part))].sort(), partsOf(def).sort(), id);
    for (const { part, mat } of plain) assert.ok(parts.some(p => p.part === part && p.mat === mat), `${id}: ${part} is no longer made of ${mat}`);
    for (const p of parts) assert.ok(materialsById.has(p.mat), `${id}: unknown material ${p.mat}`);
    for (const p of parts) if (!p.own) assert.ok(plain.some(q => q.part === p.part && q.mat === p.mat), `${id}: ${p.part} is made of ${p.mat}, the catalogue does not know that`);
    assert.equal(parts.some(p => p.glow), Boolean(def.light), `${id}: a lamp glows, other things do not`);
  }
});

test('the shapes are sound: no gaps in the numbers, the same ones every time, and light enough for a phone', () => {
  let home = 0;
  for (const id of SOFT) {
    const size = sizes(id)[0]!, parts = softShape(id, size)!, again = softShape(id, size)!;
    const corners = parts.reduce((sum, { geometry: g }) => sum + (g.index ? g.index.count : g.attributes.position!.count), 0);
    parts.forEach(({ part, geometry: g }, i) => {
      for (const name of ['position', 'normal', 'uv']) {
        const list = g.attributes[name]?.array;
        assert.ok(list?.length && list.every(Number.isFinite), `${id}, ${part}: ${name}`);
        assert.deepEqual(list, again[i]!.geometry.attributes[name]!.array, `${id}, ${part}: another ${name} the second time`);
      }
    });
    assert.ok(corners / 3 < 12000, `${id}: ${Math.round(corners / 3)} triangles`);
    home += corners / 3;
  }
  assert.ok(home < 130000, `all pieces together: ${Math.round(home)} triangles`);
});

test('no leaf grows through its pot: it goes over the rim or stays inside', () => {
  const there = SAMPLES.flatMap(({ id }) => openSample(id).designs.flatMap(d => d.furniture));
  for (const id of ['plant', 'plant-small']) for (const size of [...sizes(id), ...there.filter(f => f.catalogId === id).map(f => f.size)]) {
    const parts = softShape(id, size)!, pot = parts.find(p => p.part === 'pot')!.geometry, middle = boxOf([pot]).getCenter(new Vector3()), rim = pot.boundingBox!.max.y;
    const corners = (g: BufferGeometry): Vector3[] => { const at = g.getAttribute('position'); return Array.from({ length: at.count }, (_, i) => new Vector3().fromBufferAttribute(at, i)); };
    const away = ({ x, z }: Vector3): number => Math.hypot(x - middle.x, z - middle.z), ring = corners(pot).filter(c => c.y > rim - 1e-6).map(away), opening = Math.min(...ring), outside = Math.max(...ring);
    for (const { geometry } of parts.filter(p => p.part === 'leaves')) {
      const leaf = corners(geometry.toNonIndexed());
      leaf.forEach((from, i) => {
        const to = leaf[i % 3 === 2 ? i - 2 : i + 1]!;
        for (let step = 0; step < 20; step++) {
          const at = from.clone().lerp(to, step / 20);
          assert.ok(at.y > rim - 0.001 || away(at) < opening + 0.001 || away(at) > outside - 0.001, `${id} ${size.map(v => Math.round(v * 100)).join(' × ')}: a leaf in the wall of the pot, ${((rim - at.y) * 100).toFixed(1)} cm below the rim`);
        }
      });
    }
  }
});

test('two pictures side by side do not show the same', () => {
  const [a, b] = [0, 1].map(variant => softShape('art-frame', [0.75, 0.95, 0.03], variant)!.filter(p => p.part === 'picture').map(p => `${p.color} ${p.geometry.attributes.position!.count}`).join());
  assert.notEqual(a, b);
});
