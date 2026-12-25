// What a mouse, a finger or a pen does to the picture. The open place hands over its "hand" and is asked first. What it does not
// take belongs to the camera.
import { useEffect, useRef } from 'react';
import type { PageStudio, XY } from '../scene/page.ts';
import type { Hit, Studio } from '../scene/studio.ts';
import { bringNear, operate } from './camera.ts';
import { isField, setKeys } from './keys.ts';
import { layers, useLayer } from './layers.ts';
import { home, ownerOf, page } from './state.ts';

export interface Press {
  /** In the window, in pixels. */
  x: number;
  y: number;
  /** On the floor, in plan centimetres; null above the horizon. */
  point: XY | null;
  /** The thing under the pointer. It is only looked for when somebody asks. */
  readonly hit: Hit | null;
  touch: boolean;
  shift: boolean;
}

/** Something that is held. Without a movement it ends with cancel(), and then the press counts as a click. */
export interface Grip {
  move(p: Press): void;
  end(p: Press): void;
  /** The change is taken back: a second finger came, the pointer was lost, or Esc was pressed. */
  cancel(): void;
  /** What moves, when it is not the thing under the pointer: its id, or null for something new. A finger moves only what is selected already. */
  moves?: string | null;
}

/** true means: done, nobody else has to do anything. */
export interface Hand {
  hover?(p: Press | null): void;
  press?(p: Press): Grip | null;
  click?(p: Press): boolean;
  double?(p: Press): boolean;
}

/** What has to be known of a picture: the class Studio has it, and the flat drawing, too. */
export type Picture = { canvas: HTMLElement } & Pick<Studio, 'mode' | 'pick' | 'floorPoint' | 'holdCamera' | 'setHover'> & Pick<PageStudio, 'camera' | 'cameraFor' | 'moveCamera'>;

/** Pixels that a pointer may move and still counts as a click. */
const STILL = 6;
/** Two clicks within this time and distance are a double click. */
const DOUBLE = { milliseconds: 350, pixels: 24 };

const hands = layers<{ hand: Hand | null }>();
/** The hand that has the picture. */
const topHand = (): Hand | null | undefined => hands.fromTop()[0]?.hand;
/** What has to happen in every picture when the hand changes. */
const pictures = new Set<() => void>();
const letGoOfAll = (): void => { pictures.forEach(letGo => { letGo(); }); };

/** Hands the picture to a place, or to a card in it. The answer takes the hand away again, and then the one before has the picture. */
export function setHand(hand: Hand | null, layer?: number): () => void {
  const mine = { hand }, remove = hands.add(mine, layer);
  letGoOfAll();
  return () => {
    if (hands.fromTop()[0] === mine) letGoOfAll();
    remove();
  };
}

/** The hand of a place, for as long as the place is open. It stays the same one while the part is drawn anew, so that nothing is dropped in the middle of a drag. */
export function useHand(hand: Hand): void {
  const latest = useRef(hand), layer = useLayer();
  latest.current = hand;
  useEffect(() => setHand({
    get hover() { return latest.current.hover; }, get press() { return latest.current.press; }, get click() { return latest.current.click; }, get double() { return latest.current.double; },
  }, layer), [layer]);
}

interface Finger { from: XY; at: PointerEvent; grip: Grip | null; moved: boolean; /** The rest of this press is not heard. */ over: boolean }

export function listenToPointer(studio: Picture): () => void {
  const { canvas } = studio, fingers = new Map<number, Finger>(), never = { time: -Infinity, x: 0, y: 0 };
  let lastClick = never, copying = false, freeKey: (() => void) | null = null;

  const pressOf = ({ clientX: x, clientY: y, pointerType, shiftKey: shift }: PointerEvent): Press => {
    const floor = studio.floorPoint(x, y);
    let hit: Hit | null | undefined;
    return {
      x, y, shift, touch: pointerType !== 'mouse', point: floor && [Math.round(floor[0] * 100), Math.round(floor[1] * 100)],
      get hit() { return hit === undefined ? (hit = studio.pick(x, y)) : hit; },
    };
  };

  /** By touch nothing moves that was not selected before, so that looking around never changes the home. */
  const mayMove = (grip: Grip, press: Press): boolean => {
    if (!press.touch || grip.moves === null) return true;
    const { selection } = home.getState(), moved = grip.moves ?? (press.hit && ownerOf(press.hit.target));
    return !!selection && moved === ownerOf(selection);
  };

  const hold = (held: boolean): void => { studio.holdCamera(held); if (page.getState().held !== held) page.setState({ held }); };
  const release = (): void => { hold(false); freeKey?.(); freeKey = null; };
  const breakOff = (finger: Finger): void => { const { grip } = finger; finger.grip = null; finger.over = true; grip?.cancel(); };
  const breakOffAll = (): void => { fingers.forEach(breakOff); release(); };

  /** Two fingers always move the camera. It has not heard of a finger that held something, so it is told now. */
  const shareWithCamera = (): void => {
    const unknown = [...fingers.values()].filter(f => f.grip);
    breakOffAll();
    copying = true;
    for (const { at: { pointerId, pointerType, clientX, clientY } } of unknown) canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId, pointerType, clientX, clientY, button: 0, buttons: 1 }));
    copying = false;
    fingers.forEach(f => { f.over = true; });
  };

  const down = (e: PointerEvent): void => {
    if (copying) return;
    // a size that is being typed counts first. The focus itself comes from the browser, so that a mouse leaves no frame around the picture
    if (isField(document.activeElement)) (document.activeElement as HTMLElement).blur();
    // a mouse button that was let go outside the browser was never heard
    fingers.delete(e.pointerId);
    if (e.button !== 0) return;
    const finger: Finger = { from: [e.clientX, e.clientY], at: e, grip: null, moved: false, over: false };
    if (fingers.size && studio.mode !== 'walk') { shareWithCamera(); finger.over = true; } else {
      const press = pressOf(e), grip = topHand()?.press?.(press) ?? null;
      if (grip && mayMove(grip, press)) {
        finger.grip = grip;
        hold(true);
        freeKey ??= setKeys({ Escape: breakOffAll });
        canvas.setPointerCapture(e.pointerId);
      } else grip?.cancel();
    }
    fingers.set(e.pointerId, finger);
  };

  const move = (e: PointerEvent): void => {
    const finger = fingers.get(e.pointerId);
    if (!finger) { if (e.pointerType === 'mouse') hover(pressOf(e)); return; }
    finger.at = e;
    finger.moved ||= Math.hypot(e.clientX - finger.from[0], e.clientY - finger.from[1]) > STILL;
    if (finger.moved) finger.grip?.move(pressOf(e));
  };

  const up = (e: PointerEvent): void => {
    const finger = fingers.get(e.pointerId);
    fingers.delete(e.pointerId);
    if (!finger) return;
    if (!fingers.size) release();
    if (finger.over) return;
    if (finger.moved) { finger.grip?.end(pressOf(e)); return; }
    finger.grip?.cancel();
    click(pressOf(e));
  };

  const lost = (e: PointerEvent): void => {
    const finger = fingers.get(e.pointerId);
    fingers.delete(e.pointerId);
    if (finger) breakOff(finger);
    if (!fingers.size) release();
  };

  const click = (press: Press): void => {
    const walking = studio.mode === 'walk', time = performance.now();
    const again = !walking && time - lastClick.time < DOUBLE.milliseconds && Math.hypot(press.x - lastClick.x, press.y - lastClick.y) < DOUBLE.pixels;
    lastClick = again ? never : { time, x: press.x, y: press.y };
    const hand = topHand();
    if (!again) { if (!hand?.click?.(press) && !walking) home.getState().select(press.hit?.target ?? null); return; }
    if (hand?.double?.(press) || operate(press.hit?.target, home.getState()) || !press.point) return;
    const [x, y] = press.point;
    bringNear(studio, [x, y, x, y]);
  };

  const hover = (press: Press | null): void => {
    const hand = topHand();
    if (hand?.hover) { hand.hover(press); return; }
    if (studio.mode === 'walk') return;
    const target = press?.hit?.target ?? null;
    studio.setHover(target);
    canvas.style.cursor = target ? 'pointer' : '';
  };
  const leave = (): void => { if (!fingers.size) hover(null); };

  const letGo = (): void => { breakOffAll(); studio.setHover(null); canvas.style.cursor = ''; };
  pictures.add(letGo);
  // ours come first (capture), because the controls of the camera listen on the same canvas
  const listeners: [string, (e: PointerEvent) => void][] = [
    ['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', lost], ['lostpointercapture', lost], ['pointerleave', leave],
  ];
  for (const [type, run] of listeners) canvas.addEventListener(type, run as EventListener, { capture: true });
  // After a tap the browser still sends a click, to whatever lies under the finger by then. That can be a button of a sheet that has just come up.
  const noClick = (e: TouchEvent): void => { if (e.cancelable) e.preventDefault(); };
  canvas.addEventListener('touchend', noClick, { passive: false });
  const away = (): void => { breakOffAll(); fingers.clear(); };
  window.addEventListener('blur', away);
  return () => {
    away();
    pictures.delete(letGo);
    for (const [type, run] of listeners) canvas.removeEventListener(type, run as EventListener, { capture: true });
    canvas.removeEventListener('touchend', noClick);
    window.removeEventListener('blur', away);
  };
}
