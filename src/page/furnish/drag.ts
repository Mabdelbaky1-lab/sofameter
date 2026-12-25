// A piece is pulled out of the list with the mouse, straight to its place. While it is over the picture, the hand of the place carries it.
import type { PointerEvent } from 'react';
import { newPiece, putDown } from './add.ts';
import { isFixture } from './builtIn.ts';
import { desk } from './desk.ts';
import { letGo, pickUp } from './hand.ts';

/** Pixels until a press on a picture is no click any more. */
const STILL = 6;

export function pullOut(id: string, { button, pointerType, clientX, clientY }: PointerEvent): void {
  // a finger that moves over the list scrolls it
  if (button !== 0 || pointerType !== 'mouse') return;
  let pulled = false;
  const move = (e: globalThis.PointerEvent): void => {
    if (pulled || Math.hypot(e.clientX - clientX, e.clientY - clientY) <= STILL) return;
    const thing = isFixture(id) ? id : newPiece(id);
    if (!thing) return;
    pulled = true;
    pickUp(thing);
  };
  const end = ({ shiftKey }: globalThis.PointerEvent): void => {
    stop();
    if (!pulled) return;
    // the browser takes this for a click on the picture where it began
    window.addEventListener('click', swallow, { capture: true });
    window.setTimeout(() => { window.removeEventListener('click', swallow, { capture: true }); });
    if (desk.getState().held?.at) putDown(shiftKey); else letGo();
  };
  const cancel = (): void => { stop(); if (pulled) letGo(); };
  const stop = (): void => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', cancel); };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', cancel);
}

const swallow = (e: MouseEvent): void => { e.stopPropagation(); };
