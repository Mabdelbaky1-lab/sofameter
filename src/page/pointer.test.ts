import assert from 'node:assert/strict';
import { test } from 'node:test';
import './testing.ts';
import { listenToPointer, setHand, type Grip, type Hand, type Press } from './pointer.ts';
import { listenToKeys } from './keys.ts';
import { nextLayer } from './layers.ts';
import { home, page } from './state.ts';
import { freshItem } from '../core/store.ts';
import type { CameraState } from '../scene/page.ts';
import type { Hit } from '../scene/studio.ts';

class Pointer extends Event {
  declare readonly pointerId: number; declare readonly pointerType: string; declare readonly clientX: number; declare readonly clientY: number; declare readonly button: number; declare readonly shiftKey: boolean;
  constructor(type: string, more: object) { super(type, { cancelable: true }); Object.assign(this, { pointerId: 1, pointerType: 'mouse', clientX: 0, clientY: 0, button: 0, shiftKey: false }, more); }
}
Object.defineProperty(globalThis, 'PointerEvent', { value: Pointer, configurable: true });

/** A picture where one pixel is one centimetre of the plan. What lies where is said by `things`. */
function picture(things: (x: number, y: number) => Hit['target'] | null = () => null) {
  const camera: string[] = [];
  const canvas = Object.assign(new EventTarget(), { style: { cursor: '' }, setPointerCapture: () => undefined, releasePointerCapture: () => undefined });
  const at: CameraState = { at: [0, 0], azimuth: 30, elevation: 45, distance: 900 };
  let held = false, moved: Partial<CameraState> | null = null, hovered: Hit['target'] | null = null;
  const studio = {
    canvas: canvas as unknown as HTMLCanvasElement, mode: 'orbit' as 'orbit' | 'plan' | 'walk',
    pick: (x: number, y: number): Hit | null => { const target = things(x, y); return target && { target, point: [x / 100, 0, y / 100], distance: 3 }; },
    floorPoint: (x: number, y: number): [number, number] => [x / 100, y / 100],
    holdCamera: (hold: boolean) => { held = hold; }, setHover: (target: Hit['target'] | null) => { hovered = target; },
    camera: () => at, cameraFor: (points: readonly (readonly [number, number])[]) => ({ ...at, at: [points[0][0], points[0][1]] as [number, number], distance: points.length }),
    moveCamera: async (to: Partial<CameraState>) => { moved = to; return true; },
  };
  const stop = listenToPointer(studio);
  // what the controls of the camera hear. In a browser our listeners are asked first because of "capture"; Node only knows the order
  const known = new Set<number>(), idOf = (e: Event): number => (e as unknown as Pointer).pointerId;
  canvas.addEventListener('pointerdown', e => { if (!held) { known.add(idOf(e)); camera.push(`down ${idOf(e)}`); } });
  canvas.addEventListener('pointerup', e => { if (known.delete(idOf(e))) camera.push(`up ${idOf(e)}`); });
  const send = (type: string, x: number, y: number, more: object = {}): void => { canvas.dispatchEvent(new Pointer(type, { clientX: x, clientY: y, ...more })); };
  const click = (x: number, y: number, more: object = {}): void => { send('pointerdown', x, y, more); send('pointerup', x, y, more); };
  return { studio, send, click, stop, camera, held: () => held, moved: () => moved, hovered: () => hovered };
}

/** A hand that writes down what it is asked to do. */
function hand(more: Partial<Hand> = {}, grip: Partial<Grip> | null = {}) {
  const log: string[] = [], where = (p: Press): string => `${p.point?.join()}`;
  const held: Grip | null = grip && { move: p => { log.push(`move ${where(p)}`); }, end: p => { log.push(`end ${where(p)}`); }, cancel: () => { log.push('cancel'); }, ...grip };
  const all: Hand = { press: p => { log.push(`press ${where(p)}`); return held; }, click: p => { log.push(`click ${where(p)}`); return true; }, ...more };
  return { all, log };
}
const finger = (pointerId: number) => ({ pointerId, pointerType: 'touch' });

test('a thing is dragged: the camera stands still, and nothing moves before the pointer has really moved', () => {
  const p = picture(), { all, log } = hand(), free = setHand(all);
  p.send('pointerdown', 100, 50); assert.ok(p.held()); assert.ok(page.getState().held, 'the panels wait');
  p.send('pointermove', 103, 52); p.send('pointermove', 110, 50); p.send('pointermove', 102, 50); p.send('pointerup', 120, 50);
  assert.deepEqual(log, ['press 100,50', 'move 110,50', 'move 102,50', 'end 120,50']); assert.ok(!p.held()); assert.ok(!page.getState().held); assert.deepEqual(p.camera, []);
  free(); p.stop();
});

test('a click is a press that did not move', () => {
  const p = picture(), { all, log } = hand(), free = setHand(all);
  p.click(100, 50);
  assert.deepEqual(log, ['press 100,50', 'cancel', 'click 100,50']);
  free(); p.click(1, 1); assert.equal(log.length, 3, 'a hand that was taken away hears nothing');
  p.stop();
});

test('a press that takes hold of nothing turns the home', () => {
  const p = picture(), { all, log } = hand({}, null), free = setHand(all);
  p.send('pointerdown', 100, 50); assert.ok(!p.held()); p.send('pointermove', 160, 50); p.send('pointerup', 160, 50);
  assert.deepEqual(log, ['press 100,50']); assert.deepEqual(p.camera, ['down 1', 'up 1']);
  p.send('pointerdown', 100, 50, { button: 2 }); p.send('pointerup', 100, 50, { button: 2 }); assert.deepEqual(log, ['press 100,50'], 'only the first button is ours');
  free(); p.stop();
});

test('a click that nobody wants selects what lies there, or nothing', () => {
  const p = picture(x => (x < 100 ? { kind: 'furniture', id: 'chair' } : null)), free = setHand(hand({ click: () => false }, null).all);
  p.click(50, 50); assert.deepEqual(home.getState().selection, { kind: 'furniture', id: 'chair' });
  p.click(150, 50); assert.equal(home.getState().selection, null);
  free(); p.click(50, 50); assert.deepEqual(home.getState().selection, { kind: 'furniture', id: 'chair' });
  p.stop();
});

test('a finger moves only what was selected before', () => {
  const p = picture(() => ({ kind: 'surface', id: 'living.wall.north' }));
  const drag = (grip: Partial<Grip>): boolean => {
    const { all, log } = hand({}, grip), free = setHand(all);
    p.send('pointerdown', 100, 50, finger(1)); p.send('pointermove', 150, 50, finger(1)); p.send('pointerup', 150, 50, finger(1));
    free();
    return log.some(l => l.startsWith('move'));
  };
  home.getState().select(null); assert.ok(!drag({})); assert.deepEqual(p.camera, ['down 1', 'up 1'], 'the finger turned the home instead');
  home.getState().select({ kind: 'surface', id: 'living.floor' }); assert.ok(drag({}), 'every part of a room is this room');
  assert.ok(!drag({ moves: 'kitchen' }), 'the handle belongs to another room'); home.getState().select(null);
  assert.ok(drag({ moves: null }), 'a new room is not selected yet');
  p.stop();
});

test('a second finger gives the first one to the camera and takes the change back', () => {
  const p = picture(), { all, log } = hand({}, { moves: null }), free = setHand(all);
  p.send('pointerdown', 100, 50, finger(1)); p.send('pointermove', 150, 50, finger(1)); p.send('pointerdown', 300, 50, finger(2));
  assert.deepEqual(log, ['press 100,50', 'move 150,50', 'cancel']); assert.ok(!p.held()); assert.deepEqual(p.camera, ['down 1', 'down 2'], 'the camera knows both fingers');
  p.send('pointermove', 180, 50, finger(1)); p.send('pointerup', 180, 50, finger(1)); p.send('pointerup', 300, 50, finger(2));
  assert.equal(log.length, 3, 'neither a move nor a click comes after it');
  p.click(100, 50, finger(3)); assert.equal(log.at(-1), 'click 100,50', 'the next finger begins anew');
  free(); p.stop();
});

test('while walking every finger has a hold of its own', () => {
  const p = picture(), { all, log } = hand({}, { moves: null }), free = setHand(all);
  p.studio.mode = 'walk';
  p.send('pointerdown', 100, 50, finger(1)); p.send('pointerdown', 300, 50, finger(2)); p.send('pointermove', 330, 50, finger(2)); p.send('pointermove', 120, 50, finger(1));
  p.send('pointerup', 330, 50, finger(2)); p.send('pointerup', 120, 50, finger(1));
  assert.deepEqual(log, ['press 100,50', 'press 300,50', 'move 330,50', 'move 120,50', 'end 330,50', 'end 120,50']);
  free(); p.stop();
});

test('a pointer that is lost takes the change back, and so does the key Esc', () => {
  const p = picture(), { all, log } = hand(), free = setHand(all), start = (): void => { log.length = 0; p.send('pointerdown', 100, 50); p.send('pointermove', 150, 50); };
  for (const type of ['pointercancel', 'lostpointercapture']) { start(); p.send(type, 150, 50); assert.equal(log.at(-1), 'cancel', type); assert.ok(!p.held()); }
  start(); window.dispatchEvent(new Event('blur')); assert.equal(log.at(-1), 'cancel');
  const keys = new EventTarget(), stop = listenToKeys(keys);
  start(); keys.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape', code: 'Escape' })); assert.equal(log.at(-1), 'cancel');
  p.send('pointermove', 170, 50); p.send('pointerup', 170, 50); assert.equal(log.at(-1), 'cancel', 'the rest of this press is not heard');
  start(); p.send('pointermove', 180, 50); assert.equal(log.at(-1), 'move 180,50', 'the next press is');
  start(); free(); assert.equal(log.at(-1), 'cancel', 'another place was opened meanwhile');
  stop(); p.stop();
});

test('without a pointer that is down the hand hears where the mouse is', () => {
  const p = picture(() => ({ kind: 'furniture', id: 'chair' })), seen: (string | null)[] = [];
  p.send('pointermove', 10, 10); assert.deepEqual(p.hovered(), { kind: 'furniture', id: 'chair' }, 'without a hand the thing under the mouse is marked');
  const free = setHand({ hover: at => { seen.push(at && `${at.point}`); } });
  assert.equal(p.hovered(), null, 'a new hand begins without a mark');
  p.send('pointermove', 20, 10); p.send('pointermove', 30, 10, finger(1)); p.send('pointerleave', 0, 0); assert.deepEqual(seen, ['20,10', null]);
  free(); p.stop();
});

test('while walking the mouse is heard, too, but only a hand may show what it points at', () => {
  const p = picture(() => ({ kind: 'furniture', id: 'chair' })), seen: string[] = [];
  p.studio.mode = 'walk'; p.send('pointermove', 10, 10); assert.equal(p.hovered(), null, 'nothing can be selected here, so nothing is marked');
  const free = setHand({ hover: at => { seen.push(`${at?.point}`); } });
  p.send('pointermove', 20, 10); assert.deepEqual(seen, ['20,10']);
  free(); p.stop();
});

test('a double click opens a door, switches a lamp, or brings the view there', () => {
  const door = home.getState().home.doors.find(d => d.kind !== 'open')!;
  const lamp = home.getState().addFurniture({ ...freshItem('floor-lamp')!, position: [1, 0, 1] }), on = (): boolean => home.getState().design.furniture.find(f => f.id === lamp)!.light?.on ?? true;
  home.getState().setLight('evening');
  const p = picture(x => (x < 100 ? { kind: 'surface', id: `${door.id}.leaf` } : x < 200 ? { kind: 'furniture', id: lamp } : null));
  p.click(50, 50); p.click(50, 50); assert.ok(home.getState().design.openDoors.includes(door.id) !== homeDoorsBefore(door.id));
  const lit = on(); p.click(150, 50); p.click(152, 50); assert.equal(on(), !lit); assert.equal(p.moved(), null);
  p.click(400, 300); p.click(401, 300); assert.deepEqual(p.moved()?.at, [251, 150], 'the corner of 3 by 3 metres around the point'); assert.equal(p.moved()?.distance, 4);
  const taken: string[] = [], free = setHand({ click: () => { taken.push('click'); return true; }, double: () => { taken.push('double'); return true; } });
  p.click(500, 300); p.click(500, 300); p.click(500, 300); assert.deepEqual(taken, ['click', 'double', 'click'], 'the third click begins anew');
  p.click(600, 300); p.click(700, 300); assert.deepEqual(taken.slice(3), ['click', 'click'], 'two places are two clicks');
  free(); p.stop();
});
const openAtFirst = new Set(home.getState().design.openDoors);
const homeDoorsBefore = (id: string): boolean => openAtFirst.has(id);

test('while walking a double click is two clicks', () => {
  const p = picture(), { all, log } = hand({}, null), free = setHand(all);
  p.studio.mode = 'walk'; p.click(50, 50); p.click(50, 50); assert.deepEqual(log.filter(l => l.startsWith('click')).length, 2);
  free(); p.stop();
  assert.equal(page.getState().place, 'first');
});

test('the flat drawing goes when the picture is there, and a new hand still lets go of what is held in the picture', () => {
  const flat = picture(), live = picture(), { all, log } = hand(), free = setHand(all);
  flat.stop();
  live.send('pointerdown', 10, 10); live.send('pointermove', 30, 10); assert.ok(live.held());
  free();
  assert.ok(!live.held()); assert.equal(log.at(-1), 'cancel');
  live.stop();
});

test('a card with a hand of its own has the picture until it goes, and then the place behind it has it again', () => {
  const p = picture(), place = hand(), card = hand(), leave = setHand(place.all), close = setHand(card.all);
  p.click(10, 10); assert.deepEqual([place.log.length, card.log.at(-1)], [0, 'click 10,10']);
  p.send('pointerdown', 20, 20); p.send('pointermove', 40, 20); close(); assert.equal(card.log.at(-1), 'cancel', 'what the card held is let go'); p.send('pointerup', 40, 20);
  p.click(30, 30); assert.deepEqual([place.log.at(-1), card.log.at(-1)], ['click 30,30', 'cancel']);

  // when both go, it does not matter who goes first
  const closeAgain = setHand(card.all);
  p.send('pointerdown', 50, 50); leave(); p.send('pointermove', 70, 50); p.send('pointerup', 70, 50); assert.equal(card.log.at(-1), 'end 70,50', 'the hand that has the picture notices nothing');
  closeAgain(); p.click(60, 60); assert.deepEqual([place.log.at(-1), card.log.at(-1)], ['click 30,30', 'end 70,50']);
  p.stop();
});

test('a card has the picture before its place, also when both appear in the same moment', () => {
  const p = picture(), first = nextLayer(), second = nextLayer(), place = hand(), card = hand(), close = setHand(card.all, second), leave = setHand(place.all, first);
  p.click(10, 10); assert.deepEqual([place.log.length, card.log.at(-1)], [0, 'click 10,10']);
  close(); p.click(80, 80); assert.equal(place.log.at(-1), 'click 80,80');
  leave(); p.stop();
});

test('a size that is being typed counts before anything happens in the picture', () => {
  const p = picture(), { all, log } = hand(), free = setHand(all), field = { tagName: 'INPUT', type: 'text', blur: () => { log.push('typed'); } };
  Object.assign(document, { activeElement: field }); p.send('pointerdown', 100, 50); assert.deepEqual(log, ['typed', 'press 100,50']);
  p.send('pointerup', 100, 50); Object.assign(document, { activeElement: { ...field, tagName: 'BUTTON' } }); log.length = 0; p.click(300, 50); assert.ok(!log.includes('typed'), 'a button keeps the focus');
  Object.assign(document, { activeElement: null }); free(); p.stop();
});
