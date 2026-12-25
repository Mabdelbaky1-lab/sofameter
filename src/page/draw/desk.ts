// What exists only while somebody draws: the chosen tool, what is being pulled, and numbers that wait for an answer. The home itself
// is in the store. This is forgotten when another place is opened.
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { Spot } from '../../plan/edit.ts';
import type { Plan, Point, Rect } from '../../plan/types.ts';
import type { FlatView } from '../flat.ts';
import { home, ownerOf, page, tell, useHome, usePage, type Message } from '../state.ts';
import { kindOf, targetOf, type Kind } from './kinds.ts';
import type { Corner } from './places.ts';
import { LARGE, type Look, type TooLong } from './shapes.ts';

/** A rectangle that is to become a room. When it lies on another room it stays, let go, until somebody says what to do with it. */
export interface Drawn {
  rect: Rect;
  /** The corner at the pointer. */
  corner: Point;
  /** It lies on no other room. */
  free: boolean;
  /** Too small for a room, for now. */
  small: boolean;
  touch: boolean;
  held: boolean;
}
/** A long size without a number. `fits`: it runs from wall to wall. */
export interface Tape { from: Point; to: Point; fits: boolean; touch: boolean }

interface AboutOne {
  /** The chosen side of a room with more than four corners. */
  side: number | null;
  /** The corner from which an opening is measured. null: the nearer one. */
  corner: Corner | null;
  /** On a phone: everything is shown and not only the sizes. */
  more: boolean;
  /** Walls on the way of a long size whose thickness was typed, as places in the list. */
  typedWalls: readonly number[];
  /** A typed size that does not fit into this plan, and the room that it runs into. */
  tooLong: (TooLong & { hits: string; plan: Plan }) | null;
  /** The side that somebody pulled and that a typed size holds. */
  stays: number | null;
}

export interface Desk extends AboutOne {
  tool: Kind;
  /** Where the plan lies in the window. null as long as the camera is on its way to the view from above. */
  view: FlatView | null;
  /** How large the signs are that lie on it. */
  look: Look;
  /** The small window with the other view, in pixels. Nothing is drawn there. */
  hole: Rect | null;
  /** The room that was selected last. It gets the next door from whoever does not point at a wall. */
  lastRoom: string | null;
  drawn: Drawn | null;
  /** The room that was drawn last, with the plan before and after it. As long as nothing else happened it can still become part of another room. */
  fresh: { room: string; rect: Rect; before: Plan; plan: Plan } | null;
  /** The plan before the wall that is being pulled: every room with another size than there shows its tapes. */
  pulledFrom: Plan | null;
  tape: Tape | null;
  /** Where a click would put a door, a window or an opening. */
  spot: Spot | null;
  /** The mouse pointer over the plan, as in CSS. */
  cursor: string;
  /** The 3D picture is the big one, and the plan is in the small window. */
  swapped: boolean;
  /** The size field that gets the cursor as soon as it is there: the number of a side, or the field for what the tape says. */
  wanted: number | 'tape' | null;
  /** The plan was let go, and the picture is on its way to the whole home. */
  goesBack: boolean;
}

const ABOUT_ONE: AboutOne = { side: null, corner: null, more: false, typedWalls: [], tooLong: null, stays: null };
const EMPTY: Desk = { ...ABOUT_ONE, tool: 'room', view: null, look: LARGE, hole: null, lastRoom: null, drawn: null, fresh: null, pulledFrom: null, tape: null, spot: null, cursor: 'crosshair', swapped: false, wanted: null, goesBack: false };

export const desk = createStore<Desk>(() => EMPTY);
export const useDesk = <T,>(pick: (d: Desk) => T): T => useStore(desk, pick);
export const clearDesk = (): void => { desk.setState(EMPTY, true); };

/** Something is in the hand. The page also holds the picture while the plan goes back to its place, but then nobody pulls any more. */
export function useIsPulled(): boolean {
  const held = usePage(s => s.held), goesBack = useDesk(d => d.goesBack);
  return held && !goesBack;
}

/** On a phone a card covers nearly the whole plan as long as its arrow is open. */
export function useIsOver(): boolean {
  const small = usePage(s => s.small), more = useDesk(d => d.more);
  return small && more;
}

/** The room, opening or long size that is selected. */
export const selectedId = (): string | null => { const { selection } = home.getState(); return selection && ownerOf(selection); };
export const useSelectedId = (): string | null => useHome(selectedId);
export const pickUp = (id: string): void => { const { plan, select } = home.getState(); select(targetOf(plan, id)); };
export function letGo(): void {
  home.getState().select(null);
  desk.setState({ drawn: null, tape: null, spot: null });
}

let complaint: Message | null = null;
/** Says what did not work, and what to do. It was about this try and this plan, so it goes with the next one. */
export function complain(message: Message): void {
  complaint = message;
  tell(message);
}
export function tryAgain(): void {
  if (complaint && page.getState().message === complaint) tell(null);
  complaint = null;
}

export function chooseTool(tool: Kind): void {
  if (tool !== 'room' && !home.getState().plan.rooms.length) { complain({ key: 'mode.first', tone: 'wrong' }); return; }
  tryAgain();
  letGo();
  desk.setState({ tool, swapped: false });
}

/**
 * Keeps the tool and the numbers in step with what is selected. The store forgets a selection for which the 3D picture has no surface:
 * a gap in the wall, a long size, or a door that slides from now on. Here they stay selected as long as they are in the plan.
 */
export function followHome(): () => void {
  let selected = selectedId();
  return home.subscribe((now, before) => {
    const id = selectedId();
    if (now.plan !== before.plan) tryAgain();
    if (!id && selected && now.plan !== before.plan && now.open.id === before.open.id && targetOf(now.plan, selected)) { pickUp(selected); return; }
    if (id !== selected) desk.setState({ ...ABOUT_ONE, drawn: null, tape: null, spot: null });
    selected = id;
    const tool = now.plan.rooms.length ? id && kindOf(now.plan, id) : 'room';
    if (tool) desk.setState(id && tool === 'room' ? { tool, lastRoom: id } : { tool });
    // the first room is drawn on the mat as it is seen from above
    if (!now.plan.rooms.length) desk.setState({ swapped: false });
  });
}
