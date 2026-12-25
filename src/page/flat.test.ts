import assert from 'node:assert/strict';
import { test } from 'node:test';
import './testing.ts';
import { fitFlat, flatPicture, outlineOf, pickFlat } from './flat.ts';
import { home } from './state.ts';
import { freshItem } from '../core/store.ts';
import { emptyDesign } from '../design/types.ts';
import { homeOf } from '../plan/derive.ts';
import { twoRooms } from '../plan/testing.ts';
import { emptyPlan } from '../plan/types.ts';
import { openSample } from '../samples/index.ts';

const insets = { left: 360, top: 96, right: 24, bottom: 108 };

test('the drawing lies in the middle of the free part of the window, as large as it can be', () => {
  const built = homeOf(openSample('courtyard').plan), view = fitFlat(built, { width: 1440, height: 900, insets });
  const all = [built.bounds, ...built.landings.map(l => l.rect)], edge = (k: 0 | 1 | 2 | 3, of: (...values: number[]) => number): number => of(...all.map(r => r[k])) * 100 * view.scale;
  const left = view.left + edge(0, Math.min), top = view.top + edge(1, Math.min), right = view.left + edge(2, Math.max), bottom = view.top + edge(3, Math.max);
  assert.ok(Math.abs((left + right) / 2 - (360 + 1416) / 2) < 1e-6 && Math.abs((top + bottom) / 2 - (96 + 792) / 2) < 1e-6);
  assert.ok(left > 360 && right < 1416 && top > 96 && bottom < 792);
  assert.ok(right - left > 1056 * 0.9 || bottom - top > 696 * 0.9);
});

test('an empty mat shows the place for a first room, and around a home that was only just begun there is room to draw more', () => {
  const free = { width: 1000, height: 800, insets: { left: 200, top: 50, right: 0, bottom: 150 } }, view = fitFlat(homeOf(emptyPlan()), free);
  const [left, top, right, bottom] = [view.left, view.top, view.left + 400 * view.scale, view.top + 300 * view.scale];
  assert.ok(Math.abs((left + right) / 2 - 600) < 1e-6 && Math.abs((top + bottom) / 2 - 350) < 1e-6, 'a room of 4 by 3 m from the point 0, 0 lies in the middle');
  assert.ok(left >= 200 && right <= 1000 && top >= 50 && bottom <= 650, 'and the whole of it can be seen');
  const small = homeOf({ ...emptyPlan(), rooms: [{ id: 'first', use: 'living', corners: [[0, 0], [400, 0], [400, 300], [0, 300]] }] }), { scale } = fitFlat(small, free);
  assert.ok(800 / scale >= 800 && 600 / scale >= 600, 'at least 8 by 6 metres');
});

test('a click in the drawing finds the piece that lies on top, then doors, windows and fixtures, and at last the room', () => {
  home.getState().openHome({ plan: twoRooms(), designs: [emptyDesign('d', '')], pictures: {} });
  const add = (kind: string, more: object): string => home.getState().addFurniture({ ...freshItem(kind)!, ...more });
  const rug = add('rug', { position: [1.5, 0, 1.2], size: [2, 0.01, 1.6] }), table = add('coffee-table', { position: [1.5, 0, 1.2], size: [1, 0.4, 0.4], rotationY: 90 });
  const at = (x: number, y: number) => pickFlat(home.getState(), [x, y], 8), piece = (id: string) => ({ kind: 'furniture', id }), surface = (id: string) => ({ kind: 'surface', id });
  assert.deepEqual(at(150, 160), piece(table), 'the table is turned: long from north to south');
  assert.deepEqual(at(190, 120), piece(rug)); assert.deepEqual(at(280, 40), surface('left.floor'));
  assert.deepEqual(at(305, 120), surface('between.leaf')); assert.deepEqual(at(120, -10), surface('view.glass'));
  assert.deepEqual(at(296, 100), surface('between.leaf'), 'a door is thin, so a little beside it counts');
  assert.equal(at(-400, 0), null);
});

test('what hangs on a wall begins at the wall, and what hangs from the ceiling is not in the drawing', () => {
  home.getState().openHome({ plan: twoRooms(), designs: [emptyDesign('d', '')], pictures: {} });
  const { addFurniture } = home.getState(), at = (x: number, y: number) => pickFlat(home.getState(), [x, y], 0)?.id;
  const picture = addFurniture({ ...freshItem('art-frame')!, position: [1.5, 1.4, 0], size: [1, 0.7, 0.2], rotationY: 0 });
  addFurniture({ ...freshItem('pendant')!, position: [2.2, 2.6, 2] });
  assert.equal(at(150, 15), picture); assert.equal(at(150, 25), 'left.floor'); assert.equal(at(220, 200), 'left.floor');
});

test('a piece that stands at an angle is found where it is drawn, and a shelf before what stands under it', () => {
  home.getState().openHome({ plan: twoRooms(), designs: [emptyDesign('d', '')], pictures: {} });
  const { addFurniture } = home.getState(), at = (x: number, y: number) => pickFlat(home.getState(), [x, y], 0)?.id;
  const bench = addFurniture({ ...freshItem('coffee-table')!, position: [1.5, 0, 1.2], size: [2, 0.4, 0.2], rotationY: 30 });
  // turned against the clock, like everything in the picture: its right end points to the north-east
  assert.equal(at(150 + 78, 120 - 45), bench); assert.equal(at(150 - 78, 120 + 45), bench); assert.equal(at(150 + 78, 120 + 45), 'left.floor');
  assert.equal(at(150 + 95, 120 - 55), 'left.floor', 'the bench is only two metres long');
  addFurniture({ ...freshItem('nightstand')!, position: [5, 0, 0.2], size: [0.4, 0.5, 0.4], rotationY: 0 });
  const shelf = addFurniture({ ...freshItem('wall-shelf')!, position: [5, 1.4, 0], size: [1.2, 0.04, 0.3], rotationY: 0 });
  assert.equal(at(500, 10), shelf);
});

test('the outline of what is selected lies around the piece as it stands, or along the walls of the room', () => {
  home.getState().openHome({ plan: twoRooms(), designs: [emptyDesign('d', '')], pictures: {} });
  const id = home.getState().addFurniture({ ...freshItem('coffee-table')!, position: [1.5, 0, 1.2], size: [1, 0.4, 0.4], rotationY: 90 }), s = home.getState();
  const around = (target: Parameters<typeof outlineOf>[0]): string[] => (outlineOf(target, s) ?? []).map(p => p.map(Math.round).join()).sort();
  assert.deepEqual(around({ kind: 'furniture', id }), ['130,70', '130,170', '170,170', '170,70'].sort());
  assert.deepEqual(around({ kind: 'surface', id: 'left.floor' }), ['0,0', '300,0', '300,250', '0,250'].sort());
  assert.deepEqual(around({ kind: 'surface', id: 'between.leaf' }), ['300,80', '310,80', '310,170', '300,170'].sort());
  assert.equal(outlineOf({ kind: 'furniture', id: 'nothing' }, s), null);
});

test('hands work in the drawing as in the picture: it says which point of the floor and which thing is under the pointer', () => {
  home.getState().openHome({ plan: twoRooms(), designs: [emptyDesign('d', '')], pictures: {} });
  const drawing = flatPicture({} as HTMLElement, () => ({ left: 100, top: 50, scale: 0.5 }));
  assert.deepEqual(drawing.floorPoint(200, 100), [2, 1]);
  assert.deepEqual(drawing.pick(200, 100), { target: { kind: 'surface', id: 'left.floor' }, point: [2, 0, 1], distance: 0 });
  assert.equal(drawing.pick(0, 0), null);
  assert.equal(flatPicture({} as HTMLElement, () => null).floorPoint(200, 100), null, 'before it lies anywhere');
});
