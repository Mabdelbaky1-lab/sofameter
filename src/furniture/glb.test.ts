import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bytesOf, checkGlb, GLB_LIMITS } from './glb.ts';

function glb(json: unknown, magic = 0x46546c67): ArrayBuffer {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const padded = Math.ceil(text.length / 4) * 4, buffer = new ArrayBuffer(20 + padded), view = new DataView(buffer);
  view.setUint32(0, magic, true); view.setUint32(4, 2, true); view.setUint32(8, buffer.byteLength, true);
  view.setUint32(12, padded, true); view.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(buffer, 20).fill(0x20).set(text);
  return buffer;
}
const chair = { asset: { version: '2.0' }, meshes: [{ primitives: [] }], accessors: [{ count: 300 }], buffers: [{ byteLength: 10 }] };

test('a model that carries everything inside is accepted', () => {
  assert.equal(checkGlb(glb(chair)), null);
  assert.equal(checkGlb(glb({ ...chair, images: [{ bufferView: 0 }, { uri: 'data:image/png;base64,AAAA' }] })), null);
});

test('a model that would fetch something from outside is refused', () => {
  for (const uri of ['https://example.org/a.png', '//example.org/a.png', 'texture.png', 'blob:x', 5]) {
    assert.equal(checkGlb(glb({ ...chair, images: [{ uri }] })), 'outside-files');
    assert.equal(checkGlb(glb({ ...chair, buffers: [{ uri }] })), 'outside-files');
  }
});

test('other files, compressed and huge models are named for what they are', () => {
  assert.equal(checkGlb(new ArrayBuffer(4)), 'not-a-model');
  assert.equal(checkGlb(new ArrayBuffer(400)), 'not-a-model');
  assert.equal(checkGlb(glb(chair, 1)), 'not-a-model');
  assert.equal(checkGlb(glb({ asset: {} })), 'not-a-model');
  assert.equal(checkGlb(glb(null)), 'not-a-model');
  assert.equal(checkGlb(glb({ ...chair, extensionsRequired: ['KHR_draco_mesh_compression'] })), 'compressed');
  assert.equal(checkGlb(glb({ ...chair, accessors: [{ count: GLB_LIMITS.points + 1 }] })), 'too-heavy');
  assert.equal(checkGlb(new ArrayBuffer(GLB_LIMITS.bytes + 1)), 'too-heavy');
});

test('data URLs turn back into bytes', () => {
  assert.deepEqual([...new Uint8Array(bytesOf('data:model/gltf-binary;base64,AQID/w=='))], [1, 2, 3, 255]);
});
