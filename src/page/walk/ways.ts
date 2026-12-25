// How somebody steers who walks through the home: with keys that are held down, and with a mouse that belongs to the picture.
import { useEffect, useRef, useState } from 'react';
import type { Studio } from '../../scene/studio.ts';
import { isField } from '../keys.ts';
import { page } from '../state.ts';

const KEYS = /^(Arrow(Up|Down|Left|Right)|Key[WASD]|Shift(Left|Right))$/;

/** Walks for as long as a key is down. A table of setKeys() does not hear when it is let go. */
export function useWalkingKeys(studio: Studio, onStep: () => void): void {
  const latest = useRef(onStep);
  latest.current = onStep;
  useEffect(() => {
    const steer = (code: string, down: boolean): void => { studio.player.key(code, down); studio.wake(); };
    const press = (e: KeyboardEvent): void => {
      // with Ctrl or Cmd they mean something else, and behind an open window nobody walks
      if (!KEYS.test(e.code) || e.ctrlKey || e.metaKey || e.altKey || isField(e.target) || page.getState().open) return;
      e.preventDefault();
      steer(e.code, true);
      if (!e.code.startsWith('Shift')) latest.current();
    };
    const release = (e: KeyboardEvent): void => { steer(e.code, false); };
    // nobody tells the page about a key that is let go in another window
    const stop = (): void => { studio.player.stop(); };
    const forget = page.subscribe((now, old) => { if (now.open && !old.open) stop(); });
    window.addEventListener('keydown', press);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', stop);
    return () => {
      stop();
      forget();
      window.removeEventListener('keydown', press);
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', stop);
    };
  }, [studio]);
}

/** Only for somebody who has chosen it: after a click the mouse turns the head, until Esc lets it go. */
export function useCapturedMouse(studio: Studio, wanted: boolean): { captured: boolean; capture(): void } {
  const [captured, setCaptured] = useState(false), { canvas } = studio;
  useEffect(() => {
    if (!wanted) return undefined;
    const isOurs = (): boolean => document.pointerLockElement === canvas;
    const changed = (): void => { setCaptured(isOurs()); };
    const look = ({ movementX, movementY }: MouseEvent): void => { if (isOurs()) { studio.player.look(movementX, movementY); studio.wake(); } };
    document.addEventListener('pointerlockchange', changed);
    document.addEventListener('mousemove', look);
    return () => {
      document.removeEventListener('pointerlockchange', changed);
      document.removeEventListener('mousemove', look);
      if (isOurs()) document.exitPointerLock();
      setCaptured(false);
    };
  }, [studio, canvas, wanted]);
  // right after Esc a browser refuses, and then the next click does it
  return { captured, capture: () => { void Promise.resolve(canvas.requestPointerLock()).catch(() => undefined); } };
}
