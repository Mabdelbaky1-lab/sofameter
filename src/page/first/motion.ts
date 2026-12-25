// What moves on the first page, and what somebody does with it.
import { useEffect, useRef, useState } from 'react';
import type { Studio } from '../../scene/studio.ts';

/** The home turns a little by itself, so that everybody sees that it can be turned: after so many milliseconds, by so many degrees,
 *  and back, each in so many seconds. */
const TURN = { after: 2000, degrees: 8, seconds: 1.25 };

const TOUCHES = ['pointerdown', 'wheel', 'keydown'];

/** Presses the button for the film. Every other key does not, even while this button has the keyboard. */
const pressesButton = (e: Event): boolean => e.target instanceof Element && !!e.target.closest('.again') && !(e instanceof KeyboardEvent && e.key !== 'Enter' && e.key !== ' ');

/** Any touch and any key, except a press on the button for the film, which decides for itself. */
export function useAnyTouch(listens: boolean, run: () => void): void {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    if (!listens) return undefined;
    const touched = (e: Event): void => { if (!pressesButton(e)) latest.current(); };
    for (const touch of TOUCHES) window.addEventListener(touch, touched, { capture: true, passive: true });
    return () => { for (const touch of TOUCHES) window.removeEventListener(touch, touched, { capture: true }); };
  }, [listens]);
}

/** Once, as long as nobody has touched anything. null: not at all. */
export function useSmallTurn(studio: Studio | null): void {
  const [touched, setTouched] = useState(false);
  useAnyTouch(!touched, () => { setTouched(true); });
  useEffect(() => {
    if (!studio || touched) return undefined;
    const wait = window.setTimeout(async () => {
      const { azimuth } = studio.camera();
      if (await studio.moveCamera({ azimuth: azimuth + TURN.degrees }, TURN.seconds)) void studio.moveCamera({ azimuth }, TURN.seconds);
    }, TURN.after);
    return () => { window.clearTimeout(wait); };
  }, [studio, touched]);
}

/** Has somebody turned the home? By itself it does not turn so far. */
export function useTurned(studio: Studio | null): boolean {
  const [turned, setTurned] = useState(false);
  useEffect(() => {
    if (!studio || turned) return undefined;
    const before = studio.camera();
    return studio.onDrawn(() => {
      const { azimuth, elevation } = studio.camera();
      if (Math.abs(azimuth - before.azimuth) > TURN.degrees + 1 || Math.abs(elevation - before.elevation) > 1) setTurned(true);
    });
  }, [studio, turned]);
  return turned;
}
