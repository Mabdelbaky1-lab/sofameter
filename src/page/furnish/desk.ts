// What exists only while somebody furnishes: what the list shows, and a new thing that hangs on the pointer. The home itself is in the
// store. This is forgotten when another place is opened.
import { useEffect, useRef, type RefObject } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { FurnitureItem } from '../../design/types.ts';
import type { FixtureKind } from '../../plan/types.ts';
import { home } from '../state.ts';
import type { Scope } from './paint.ts';

/** A new piece on the pointer, and where it would stand now. `turned`: by hand, so it does not turn to the walls by itself. */
interface HeldPiece { item: FurnitureItem; at: FurnitureItem | null; turned?: boolean }
/** A new toilet or basin on the pointer. Over the home it is a part of the plan already: `at` is its id there, and all of it is one step. */
export interface HeldFixture { kind: FixtureKind; gesture: string; at: string | null }

export interface Desk {
  /** The list is open where it has no room of its own: on a phone. */
  adding: boolean;
  /** The part of the list that somebody chose: a room, a kind of room, or the favourites. null: the room that was used last. */
  shelf: string | null;
  held: HeldPiece | HeldFixture | null;
  /** Along which side of the plan the chosen piece was moved last. */
  moved: 'x' | 'y' | null;
  /** How much of the home gets the paint. null: nobody has chosen yet. */
  scope: Scope | null;
  /** The list of all materials is open: for this part of the chosen piece, or for the chosen surface when there is no part. */
  materials: { part?: string } | null;
}

export const FAVOURITES = 'favourites';
const ABOUT_ONE = { moved: null, materials: null } satisfies Partial<Desk>;
const EMPTY: Desk = { ...ABOUT_ONE, adding: false, shelf: null, held: null, scope: null };

export const desk = createStore<Desk>(() => EMPTY);
export const useDesk = <T,>(pick: (d: Desk) => T): T => useStore(desk, pick);
export const clearDesk = (): void => { desk.setState(EMPTY, true); };

/** For the heading of a card. It gets the focus when somebody without a mouse has opened the card, and the browser knows that: then one
 *  can see where the focus is. `about` is what the card shows. */
export function useArrival(about: string): RefObject<HTMLHeadingElement> {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const { activeElement } = document, title = heading.current!;
    if (activeElement?.matches(':focus-visible') && !title.closest('.sheet')!.contains(activeElement)) title.focus({ preventScroll: true });
  }, [about]);
  return heading;
}

// whoever chooses something in the home is done with the room that was chosen in the list
home.subscribe(({ selection }, before) => {
  if (selection?.id !== before.selection?.id) desk.setState({ ...ABOUT_ONE, ...(selection && { shelf: null }) });
});
