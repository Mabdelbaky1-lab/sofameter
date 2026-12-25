import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matches } from './testing.ts';
import { bringNear, placeOf } from './camera.ts';
import { home } from './state.ts';
import { freshItem } from '../core/store.ts';
import { emptyDesign } from '../design/types.ts';
import { twoRooms } from '../plan/testing.ts';
import type { CameraState, XY } from '../scene/page.ts';

test('the view keeps its direction and shows at least 3 by 3 metres', () => {
  const asked: XY[][] = [], moves: number[] = [], now: CameraState = { at: [0, 0], azimuth: 77, elevation: 33, distance: 900 };
  const studio = {
    camera: () => now,
    cameraFor: (points: readonly XY[], look: { azimuth: number; elevation: number }) => {
      asked.push([...points]);
      assert.deepEqual(look, { azimuth: 77, elevation: 33 });
      return now;
    },
    moveCamera: async (_: Partial<CameraState>, seconds: number) => { moves.push(seconds); return true; },
  };
  bringNear(studio, [100, 100, 100, 100]); assert.deepEqual(asked[0], [[-50, -50], [250, -50], [250, 250], [-50, 250]]);
  bringNear(studio, [0, 0, 700, 250]); assert.deepEqual(asked[1], [[0, -25], [700, -25], [700, 275], [0, 275]]);
  assert.ok(moves.every(seconds => seconds > 0));
  matches('(prefers-reduced-motion: reduce)', true); bringNear(studio, [0, 0, 1, 1]); assert.equal(moves.at(-1), 0, 'a cut for people who asked for less movement'); matches('(prefers-reduced-motion: reduce)', false);
});

test('every thing that can be selected has a place', () => {
  home.getState().openHome({ plan: twoRooms(), designs: [emptyDesign('d', '')], pictures: {} });
  const id = home.getState().addFurniture({ ...freshItem('sofa-3')!, position: [5, 0, 1] }), s = home.getState(), half = Math.max(s.design.furniture[0].size[0], s.design.furniture[0].size[2]) * 50;
  assert.deepEqual(placeOf({ kind: 'furniture', id }, s)?.map(Math.round), [500 - half, 100 - half, 500 + half, 100 + half].map(Math.round));
  assert.deepEqual(placeOf({ kind: 'surface', id: 'left.floor' }, s), [0, 0, 300, 250]);
  assert.deepEqual(placeOf({ kind: 'surface', id: 'between.leaf' }, s), [300, 80, 310, 170]);
  assert.deepEqual(placeOf({ kind: 'surface', id: 'view.glass' }, s), [60, -25, 180, 0]);
  assert.equal(placeOf({ kind: 'surface', id: 'nowhere.floor' }, s), null); assert.equal(placeOf({ kind: 'furniture', id: 'nothing' }, s), null);
});
