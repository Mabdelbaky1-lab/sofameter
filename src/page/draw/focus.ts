// Which field of the sheet has the cursor, where the focus goes when it would get lost, and when the tape under a field is there.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { isLost } from '../hooks.ts';
import { page } from '../state.ts';
import { desk, selectedId, useDesk, useSelectedId } from './desk.ts';

/** Brings the cursor into the field that somebody has asked for: with a click on a tape, or with a button that adds something. */
export function useWanted(card: RefObject<HTMLElement>): void {
  const wanted = useDesk(d => d.wanted);
  useEffect(() => {
    if (wanted === null) return;
    card.current?.querySelectorAll<HTMLInputElement>('.size input')[wanted === 'tape' ? 0 : wanted]?.focus();
    desk.setState({ wanted: null });
  }, [card, wanted]);
}

/**
 * The focus never gets lost in the sheet. A button that has done its work goes away, and the focus with it. "Done" on the keyboard of a
 * phone takes the focus out of a field and leaves it nowhere: the next message would give it to "Undo", the same press of the key would
 * press that button, and in the end the picture would have it, with a frame around the whole window. So the name of the card gets it,
 * before anything is said. A number that was refused only stays in its field as long as nothing else has the focus.
 */
export function useFocusInSheet(): void {
  const last = useRef<Element | null>(null), goOn = (): void => { (document.querySelector<HTMLElement>('.sheet h2') ?? document.querySelector<HTMLElement>('.tools [aria-pressed="true"]'))?.focus({ preventScroll: true }); };
  // while something is pulled the card is away, too, and comes back with the next one
  useLayoutEffect(() => { if (last.current && !last.current.isConnected && isLost() && !page.getState().held) goOn(); });
  useEffect(() => {
    const came = ({ target }: FocusEvent): void => { last.current = (target as Element).closest('.sheet') && (target as Element); };
    const left = ({ target, relatedTarget }: FocusEvent): void => {
      if (!relatedTarget && page.getState().touch && (target as Element).matches('.sheet .size input:not([aria-invalid="true"])')) goOn();
    };
    window.addEventListener('focusin', came, true);
    window.addEventListener('focusout', left, true);
    return () => { window.removeEventListener('focusin', came, true); window.removeEventListener('focusout', left, true); };
  }, []);
}

/**
 * On a low phone the tape under a field takes a place that the plan needs more, so it is only there while a size is in use. page.css goes by
 * the focus for that. But a finger brings the focus to a button before its click: the sheet would grow, and the click would miss the button
 * that has moved away. So here the tape comes and goes after the click. It stays after "Done" on the keyboard, because now it can be pulled.
 */
export function useSizeInUse(): boolean {
  const id = useSelectedId(), [usedIn, setUsedIn] = useState<string | null>(null);
  useEffect(() => {
    let isPressed = false, wait = 0;
    const look = (at: Element): void => { if (!at.matches('h2')) setUsedIn(at.closest('.size, .pull') ? selectedId() : null); };
    const press = ({ type }: Event): void => { isPressed = type === 'pointerdown'; }, click = ({ target }: Event): void => { look(target as Element); };
    const focus = ({ target }: Event): void => { if (!isPressed) { clearTimeout(wait); wait = window.setTimeout(look, 0, target); } };
    const heard = [['pointerdown', press], ['pointerup', press], ['pointercancel', press], ['click', click], ['focusin', focus]] as const;
    for (const [type, hear] of heard) window.addEventListener(type, hear, true);
    return () => { clearTimeout(wait); for (const [type, hear] of heard) window.removeEventListener(type, hear, true); };
  }, []);
  return usedIn !== null && usedIn === id;
}
