import assert from 'node:assert/strict';
import { test } from 'node:test';
import './testing.ts';
import { listenToKeys, setKeys } from './keys.ts';
import { shortcuts } from './shortcuts.ts';
import { go, home, openSampleHome, page, tell, view } from './state.ts';
import { freshItem } from '../core/store.ts';
import { emptyDesign } from '../design/types.ts';
import { twoRooms } from '../plan/testing.ts';
import type { CameraState, XY } from '../scene/page.ts';
import type { Studio } from '../scene/studio.ts';

const target = new EventTarget();
listenToKeys(target);
setKeys(shortcuts);
const press = (key: string, code: string, held: object = {}): boolean => {
  const event = Object.assign(new Event('keydown', { cancelable: true }), { key, code, ...held });
  target.dispatchEvent(event);
  return event.defaultPrevented;
};

/** A 3D picture that only writes down what is asked of it. */
function picture(mode: Studio['mode'] = 'orbit') {
  const canvas = {}, asked: { points: XY[][]; moved: Partial<CameraState>[]; framed: number } = { points: [], moved: [], framed: 0 };
  let at: CameraState = { at: [400, 300], azimuth: 30, elevation: 45, distance: 1000 };
  view.studio = {
    canvas, mode, planScale: 80, camera: () => at, cameraFor: (points: readonly XY[]) => { asked.points.push([...points]); return at; },
    moveCamera: async (to: Partial<CameraState>) => { asked.moved.push(to); at = { ...at, ...to }; return true; }, frame: () => { asked.framed++; },
  } as unknown as Studio;
  Object.defineProperty(globalThis, 'document', { value: { activeElement: canvas }, configurable: true, writable: true });
  return { asked, now: () => at, away: () => { document = { activeElement: null } as unknown as Document; } };
}
function open(more: { link?: boolean } = {}): void {
  tell(null);
  home.getState().openHome({ plan: twoRooms(), designs: [emptyDesign('d', '')], pictures: {} }, more);
  go('furnish');
}

test('a change is taken back and made again, with either way of asking for it', () => {
  picture(); open();
  const { addFurniture } = home.getState();
  addFurniture({ ...freshItem('sofa-3')!, position: [1, 0, 1] });
  const count = (): number => home.getState().design.furniture.length;
  assert.equal(press('z', 'KeyZ', { ctrlKey: true }), true); assert.equal(count(), 0);
  assert.equal(press('Z', 'KeyZ', { metaKey: true, shiftKey: true }), true); assert.equal(count(), 1);
  press('z', 'KeyZ', { metaKey: true }); press('y', 'KeyY', { ctrlKey: true }); assert.equal(count(), 1);
});

test('the window to save a file opens instead of the one of the browser', () => {
  picture(); open();
  assert.equal(press('s', 'KeyS', { ctrlKey: true }), true); assert.equal(page.getState().open, 'save');
  open({ link: true });
  assert.equal(press('s', 'KeyS', { ctrlKey: true }), true); assert.equal(page.getState().open, null, 'somebody else\'s home is copied, not saved');
  openSampleHome('courtyard'); go('first');
  assert.equal(press('s', 'KeyS', { metaKey: true }), true); assert.equal(page.getState().open, null);
});

test('Escape lets go of what is selected, and otherwise belongs to the browser', () => {
  picture(); open();
  home.getState().select({ kind: 'surface', id: 'left.floor' });
  assert.equal(press('Escape', 'Escape'), true); assert.equal(home.getState().selection, null);
  assert.equal(press('Escape', 'Escape'), false);
});

test('F brings what is selected into the picture, or the whole home', () => {
  const { asked } = picture(); open();
  press('f', 'KeyF'); assert.equal(asked.framed, 1); assert.equal(asked.points.length, 0);
  home.getState().select({ kind: 'surface', id: 'left.floor' });
  press('f', 'KeyF'); assert.equal(asked.framed, 1); assert.deepEqual(asked.points[0], [[0, -25], [300, -25], [300, 275], [0, 275]]); assert.equal(asked.moved.length, 1);
  picture('walk'); assert.equal(press('f', 'KeyF'), false, 'whoever walks sees with their own eyes');
  view.studio = null; assert.equal(press('f', 'KeyF'), false);
  const first = picture(); openSampleHome('courtyard'); go('first');
  assert.equal(press('f', 'KeyF'), false, 'the first picture stays where it was put'); assert.equal(first.asked.framed, 0);
});

test('L switches all lamps', () => {
  picture(); open();
  const lit = (): boolean => home.getState().design.lighting.lamps, before = lit();
  press('l', 'KeyL'); assert.equal(lit(), !before); press('L', 'KeyL'); assert.equal(lit(), before);
});

test('the arrows walk around the home while the picture has the keyboard', () => {
  const { asked, now, away } = picture(); open();
  press('ArrowRight', 'ArrowRight'); assert.equal(now().azimuth, 35); press('ArrowLeft', 'ArrowLeft'); press('ArrowLeft', 'ArrowLeft'); assert.equal(now().azimuth, 25);
  press('ArrowUp', 'ArrowUp'); assert.equal(now().elevation, 50);
  for (let i = 0; i < 20; i++) press('ArrowUp', 'ArrowUp'); assert.equal(now().elevation, 90, 'never over the top');
  for (let i = 0; i < 20; i++) press('ArrowDown', 'ArrowDown'); assert.equal(now().elevation, 20, 'never into the floor');
  press('+', 'Equal'); assert.ok(now().distance < 1000); press('-', 'Minus'); assert.ok(Math.abs(now().distance - 1000) < 1e-6);
  press('0', 'Digit0'); assert.equal(asked.framed, 1);
  away(); const before = now();
  for (const key of ['ArrowRight', 'ArrowUp', 'Digit0']) assert.equal(press(key, key), false, `${key} scrolls a panel or does nothing`);
  assert.equal(now(), before);
});

test('over the plan the arrows move along, because a drawing is not turned', () => {
  const { now } = picture('plan'); open();
  press('ArrowRight', 'ArrowRight'); press('ArrowDown', 'ArrowDown');
  assert.deepEqual([now().at, now().azimuth, now().elevation], [[450, 350], 30, 45]);
  picture('walk'); assert.equal(press('ArrowRight', 'ArrowRight'), false, 'whoever walks turns around with it');
});
