import '../testing.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freshItem } from '../../core/store.ts';
import { DESIGN_LIMITS, type Vec3 } from '../../design/types.ts';
import { LIMITS } from '../../plan/types.ts';
import { home, openEmpty } from '../state.ts';
import { Refused, checkWeight, framed, isFramed, keepFile, modelProblem, resized, shrunk } from './own.ts';

const refused = (run: () => unknown): string => { try { run(); } catch (e) { if (e instanceof Refused) return e.words.key; throw e; } return ''; };
const png = (n: number): string => `data:image/png;base64,iVBORw0KGgo${'A'.repeat(n)}`;

/** A GLB file with this content and nothing else. */
function glb(content: object): ArrayBuffer {
  const text = new TextEncoder().encode(JSON.stringify(content)), padded = text.length + ((4 - (text.length % 4)) % 4), bytes = new Uint8Array(20 + padded).fill(32), head = new DataView(bytes.buffer);
  [0x46546c67, 2, bytes.length, padded, 0x4e4f534a].forEach((value, i) => { head.setUint32(i * 4, value, true); });
  bytes.set(text, 20);
  return bytes.buffer;
}

test('a file that is too large is refused before anything reads it', () => {
  assert.equal(refused(() => { checkWeight({ size: 24_000_001 }); }), 'own.large'); assert.equal(refused(() => { checkWeight({ size: 24_000_000 }); }), '');
});

test('what is wrong with a 3D model is said in words that help', () => {
  assert.equal(modelProblem(glb({ meshes: [{}] })), null);
  assert.equal(modelProblem(new TextEncoder().encode('<html>this is a web page with another name</html>').buffer), 'own.model.wrong');
  assert.equal(modelProblem(new ArrayBuffer(0)), 'own.model.wrong'); assert.equal(modelProblem(glb({})), 'own.model.wrong', 'nothing to see in it');
  assert.equal(modelProblem(glb({ meshes: [{}], images: [{ uri: 'https://example.org/wood.png' }] })), 'own.model.parts');
  assert.equal(modelProblem(glb({ meshes: [{}], extensionsRequired: ['KHR_draco_mesh_compression'] })), 'own.model.packed');
  assert.equal(modelProblem(glb({ meshes: [{}], accessors: [{ count: 3_000_000 }] })), 'own.model.heavy');
});

test('a plan takes as many pictures as its file can hold', () => {
  openEmpty();
  const use = (id: string): void => { home.getState().addFurniture(framed(freshItem('art-frame')!, { id, ratio: 1 }, 0.5)); };
  for (let i = 0; i < DESIGN_LIMITS.pictures; i++) use(keepFile(png(10 + i)));
  assert.equal(refused(() => keepFile(png(500))), 'own.full'); assert.doesNotThrow(() => keepFile(png(10)), 'one that is in the plan already takes no place');
  openEmpty();
  const half = Math.floor(LIMITS.fileChars / 2);
  use(keepFile(png(half - 10))); assert.equal(refused(() => keepFile(png(half + 10))), 'own.full');
  assert.equal(refused(() => keepFile('data:image/png;base64,R0lGODlh')), 'own.picture.wrong', 'another content than its name says');
});

test('a photo becomes small enough for a wall, and a small one stays as it is', () => {
  assert.deepEqual(shrunk(4032, 3024), [2048, 1536]); assert.deepEqual(shrunk(3024, 4032), [1536, 2048]); assert.deepEqual(shrunk(800, 600), [800, 600]); assert.deepEqual(shrunk(20000, 10), [2048, 1]);
});

test('the frame has the proportions of the picture, also after another size was typed', () => {
  const wide = framed(freshItem('art-frame')!, { id: 'p-1', ratio: 1.5 }, 0.94), inside = ([w, h]: readonly number[]): number => (w - 0.04) / (h - 0.04), about = (a: number, b: number): void => { assert.ok(Math.abs(a - b) < 1e-9, `${a} and ${b}`); };
  assert.ok(isFramed(wide)); assert.ok(!isFramed(freshItem('art-frame')!)); about(wide.size[0], 0.94); about(inside(wide.size), 1.5); about(wide.materials!.border.textureSize!, 0.9);
  const wider = { ...wide, ...resized(wide, [1.24, wide.size[1], 0.03]) }; about(wider.size[0], 1.24); about(inside(wider.size), 1.5); about(wider.materials!.border.textureSize!, 1.2);
  const higher = { ...wide, ...resized(wide, [wide.size[0], 1.04, 0.05]) }; about(higher.size[1], 1.04); about(higher.size[0], 1.54); about(higher.size[2], 0.05);
  const chair = freshItem('armchair')!; assert.deepEqual(resized(chair, [1, 2, 3]), { size: [1, 2, 3] });
});

test('a small frame in whole centimetres does not bend its picture', () => {
  openEmpty();
  // the beginning of a JPEG file: what program wrote it, and then its height and its width
  const [height, width] = [900, 1200].map(n => [n >> 8, n & 255]), file = [0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 17, 8, ...height, ...width, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  const id = keepFile(`data:image/jpeg;base64,${btoa(String.fromCharCode(...file))}`), whole = (sizes: readonly number[]): Vec3 => sizes.map(v => Math.round(v * 100) / 100) as Vec3;
  let item = framed(freshItem('art-frame')!, { id, ratio: 4 / 3 }, 0.7);
  for (const cm of [9, 124]) { const next = resized(item, [cm / 100, item.size[1], item.size[2]]); item = { ...item, ...next, size: whole(next.size) }; }
  assert.deepEqual(item.size.slice(0, 2), [1.24, 0.94]);
});
