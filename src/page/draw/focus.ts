// Which field of the sheet has the cursor, and where the focus goes when it would get lost.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { isLost } from '../hooks.ts';
import { page } from '../state.ts';
import { desk, useDesk } from './desk.ts';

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
 * A button that has done its work goes away, and the focus with it. The next message would give it to "Undo", and in the end the picture
 * would have it, with a frame around the whole window. So the name of the card gets it, or the tool in use.
 */
export function useFocusInSheet(): void {
  const last = useRef<Element | null>(null), goOn = (): void => { (document.querySelector<HTMLElement>('.sheet h2') ?? document.querySelector<HTMLElement>('.tools [aria-pressed="true"]'))?.focus({ preventScroll: true }); };
  // while something is pulled the card is away, too, and comes back with the next one
  useLayoutEffect(() => { if (last.current && !last.current.isConnected && isLost() && !page.getState().held) goOn(); });
  useEffect(() => {
    const came = ({ target }: FocusEvent): void => { last.current = (target as Element).closest('.sheet') && (target as Element); };
    window.addEventListener('focusin', came, true);
    return () => { window.removeEventListener('focusin', came, true); };
  }, []);
}
