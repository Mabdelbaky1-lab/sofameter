import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { FurnitureItem } from '../design/types.ts';
import { openSample, SAMPLES } from '../samples/index.ts';
import { motifOf } from './build.ts';
import { OWN_PICTURE } from './shapes.ts';

const frame = (id: string): FurnitureItem => ({ id, catalogId: 'art-frame', position: [0, 1.35, 0], rotationY: 0, size: [0.75, 0.95, 0.03] });
const motifs = (furniture: readonly FurnitureItem[]): number[] => furniture.filter(f => f.catalogId === 'art-frame').map(f => motifOf(f, furniture));

test('a home shows the same pictures on its walls every time it is opened', () => {
  for (const { id } of SAMPLES) {
    const first = motifs(openSample(id).designs[0]!.furniture);
    for (let time = 2; time <= 6; time++) assert.deepEqual(motifs(openSample(id).designs[0]!.furniture), first, `${id}, opened ${time} times`);
  }
});

test('two pictures that are hung one after the other are not the same, also the one that is still on the pointer', () => {
  const [one, two] = [frame('f7'), frame('f9')], lamp: FurnitureItem = { ...frame('f8'), catalogId: 'floor-lamp' };
  assert.deepEqual(motifs([one, lamp, two]), [0, 1]);
  assert.equal(motifOf(two, [one, lamp]), 1);
  assert.equal(motifOf(one, []), 0, 'the first one looks like the one in the list of furniture');
  assert.equal(motifOf(lamp, [one, lamp, two]), 0);
});

test('nothing is painted over a picture of one\'s own', () => {
  const own: FurnitureItem = { ...frame('f1'), materials: { border: { materialId: 'paint-white', textureAssetId: 'p1' } } };
  assert.equal(motifOf(own, [own]), OWN_PICTURE);
});
