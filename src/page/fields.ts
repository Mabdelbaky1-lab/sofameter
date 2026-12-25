// Size fields under a finger, in every sheet and dialog: where the focus goes when the keyboard of a phone is put away, how a tap still
// finds its button, and when the tape under a field is there.
import { useEffect, useState } from 'react';
import { page } from './state.ts';

const PANEL = '.sheet, .dialog';

/** Listens on the way down, before anything on the page has heard of it. */
function hear(heard: Record<string, (e: Event) => void>): () => void {
  for (const [type, one] of Object.entries(heard)) window.addEventListener(type, one, true);
  return () => { for (const [type, one] of Object.entries(heard)) window.removeEventListener(type, one, true); };
}

/**
 * "Done" on the keyboard of a phone takes the focus out of a field and leaves it nowhere: the next message would give it to "Undo", and
 * the same press of the key would press that button. So the name of the sheet gets it, before anything is said. A number that was refused
 * only stays in its field as long as nothing else has the focus.
 */
export function useKeyboardAway(): void {
  useEffect(() => hear({
    focusout: e => {
      const { target, relatedTarget } = e as FocusEvent, field = target as Element, panel = field.closest<HTMLElement>(PANEL);
      if (relatedTarget || !panel || !page.getState().touch || !field.matches('.val input:not([aria-invalid="true"])')) return;
      (panel.querySelector('h2') ?? panel).focus({ preventScroll: true });
    },
  }), []);
}

/**
 * A finger that taps a button takes the focus out of the field before the click comes. What was typed counts then, the card may say
 * something about it and grow, and the click misses the button that has moved away. So the field keeps the focus until the click.
 */
export function useSteadyTaps(): void {
  useEffect(() => {
    const inUse = (e: Event): HTMLElement | null => (page.getState().touch && (e.target as Element).closest?.('button') ? document.querySelector<HTMLElement>(`:is(${PANEL}) :is(.val input, .pull):focus`) : null);
    return hear({ mousedown: e => { if (inUse(e)) e.preventDefault(); }, click: e => { inUse(e)?.blur(); } });
  }, []);
}

/**
 * On a low phone the tape under a field takes a place that the home needs more, so it is only there while a size is in use. It comes and
 * goes after the click: if it went by the focus, a sheet would grow or shrink between the finger and the click. It stays after "Done" on
 * the keyboard, because now it can be pulled, and goes at once when somebody goes on in the picture, from which no click comes.
 */
export function useSizeInUse(): boolean {
  const [inUse, setInUse] = useState(false);
  useEffect(() => {
    let isPressed = false, wait = 0;
    const look = (at: Element): void => { if (!at.matches('h2')) setInUse(!!at.closest('.size, .pull')); };
    const press = ({ type, target }: Event): void => {
      isPressed = type === 'pointerdown';
      if (isPressed && !(target as Element).closest(PANEL)) setInUse(false);
    };
    const stop = hear({
      pointerdown: press, pointerup: press, pointercancel: press,
      click: ({ target }) => { look(target as Element); },
      focusin: ({ target }) => { if (!isPressed) { window.clearTimeout(wait); wait = window.setTimeout(look, 0, target); } },
    });
    return () => { window.clearTimeout(wait); stop(); };
  }, []);
  return inUse;
}
