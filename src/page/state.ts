// What the page shows right now, and what it can do: go to another place, say something, change a setting. The home itself lives in
// core/store.ts, changes of its plan go through change.ts, and opening and keeping homes is in homes.ts.
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { keepSettings, loadSettings, type Settings } from '../core/settings.ts';
import type { SaveState } from '../core/storage.ts';
import { createHomeStore, type Selected, type State, type StepName } from '../core/store.ts';
import { emptyDesign, LIGHTING, type FurnitureItem } from '../design/types.ts';
import type { GetInQuestion } from '../getin/types.ts';
import { newId } from '../ids.ts';
import { emptyPlan } from '../plan/types.ts';
import type { Lang } from '../plan/words.ts';
import { openSample, SAMPLES } from '../samples/index.ts';
import { SMALL } from '../scene/first.ts';
import type { Studio } from '../scene/studio.ts';
import type { Unit } from '../units.ts';
import { say, type TextKey, type Values } from './texts.ts';

/** look: from above, only in a home that came in a link. */
export type Place = 'first' | 'draw' | 'furnish' | 'walk' | 'look';
export interface PlaceProps {
  /** null: the 3D picture is still on its way, or this browser shows none. */
  studio: Studio | null;
  small: boolean;
}
/** A window that is opened with page.setState({ open: 'save' }). */
export interface WindowProps { onClose(): void }

export interface MessageButton { key: TextKey; run(): void }
export interface Message {
  key: TextKey;
  values?: Values;
  /** More sentences below the first one, in the reader's language. */
  lines?: string[];
  tone: 'said' | 'wrong';
  button?: MessageButton;
  second?: MessageButton;
  /** Until something else is said, or it is taken away. */
  stays?: boolean;
  /** The keyboard goes to the button, because what had the focus is gone. */
  focus?: boolean;
  /** The message went away and nobody has pressed its button. */
  gone?(): void;
}

export interface PageState {
  place: Place;
  settings: Settings;
  /** Less movement, as set on the device. */
  calm: boolean;
  /** A phone, or a tablet held upright. */
  small: boolean;
  /** A finger does what a mouse does elsewhere: for words like "tap", also on a phone held sideways, which is not small. */
  touch: boolean;
  /** The 3D picture. none: this browser cannot show one. failed: it could not be loaded. Then the flat drawing stays. */
  picture: 'loading' | 'live' | 'none' | 'failed';
  /** Everything but the first page. null: not loaded yet, see useRest() in App.tsx. */
  rest: typeof import('./rest.ts') | null;
  /** The still picture of the first page, until the live one is there. It fades when First calls showLive(). */
  still: 'stands' | 'leaves' | 'gone';
  /** Something in the picture is held. A panel that opens meanwhile does not move the home. */
  held: boolean;
  saved: SaveState;
  message: Message | null;
  /** Only read out, for people who do not see what has changed. */
  heard: { key: TextKey; count: number } | null;
  open: 'menu' | 'more' | 'save' | 'share' | 'about' | null;
  /** The card "Will it get in?" is open. */
  question: GetInQuestion | null;
  /** After "Place it in …": the next piece that is chosen gets these sizes and stands in this room. */
  sized: { size: GetInQuestion['size']; room: string } | null;
  majlisRoom: string | null;
  /** The seats of a majlis while somebody tries them out. In the 3D picture the card shows them, in the flat drawing the page does. */
  tried: readonly FurnitureItem[];
  /** Counts up when the list of homes on this device has changed. */
  homes: number;
}

/** The home of the first visit. */
export const FIRST_HOME = SAMPLES[0].id;

const phone = window.matchMedia(SMALL), finger = window.matchMedia('(pointer: coarse)'), calmer = window.matchMedia('(prefers-reduced-motion: reduce)');

export const home = createHomeStore(openSample(FIRST_HOME), { sample: FIRST_HOME });
export const page = createStore<PageState>(() => ({
  place: 'first', settings: loadSettings(), calm: calmer.matches, small: phone.matches, touch: finger.matches, picture: 'loading', rest: null, still: 'stands', held: false, saved: 'saved',
  message: null, heard: null, open: null, question: null, sized: null, majlisRoom: null, tried: [], homes: 0,
}));
/** The 3D picture, once it is there. */
export const view: { studio: Studio | null } = { studio: null };

phone.addEventListener('change', () => { page.setState({ small: phone.matches }); });
finger.addEventListener('change', () => { page.setState({ touch: finger.matches }); });
calmer.addEventListener('change', () => { page.setState({ calm: calmer.matches }); });

export const useHome = <T,>(pick: (s: State) => T): T => useStore(home, pick);
export const usePage = <T,>(pick: (s: PageState) => T): T => useStore(page, pick);

/**
 * The unit of everything that is smaller than a room, for fields and for signs in the picture: usePage(smallUnit). Rooms and long
 * sizes take settings.units: whoever writes a room as 5.20 m still says that a door is 90 cm wide.
 */
export const smallUnit = ({ settings: { units } }: Pick<PageState, 'settings'>): Unit => (units === 'm' ? 'cm' : units);

/** The part of an id that names the room, door, window or fixture: "living.wall.north" belongs to "living". */
export const ownerOf = (target: Selected): string => (target.kind === 'surface' ? target.id.split('.')[0] : target.id);

export function setSettings(patch: Partial<Settings>): void {
  const settings = { ...page.getState().settings, ...patch };
  page.setState({ settings });
  keepSettings(settings);
}

// --- saying something --------------------------------------------------------------------------------------------------

/** One message at a time. null takes it away. */
export function tell(message: Message | null): void {
  const before = page.getState().message;
  page.setState({ message });
  if (before && before !== message) before.gone?.();
}

/** Somebody pressed the button of the message, or its second one. */
export function answer(button?: MessageButton): void {
  const { message } = page.getState(), pressed = button ?? message?.button;
  page.setState({ message: null });
  pressed?.run();
}

/** A message with "Undo" about the step that was just made. The next step takes it away, because then the button would undo that one. */
export function tellUndo(about: Pick<Message, 'key' | 'values' | 'lines' | 'second'>, focus = true): Message {
  const message: Message = { ...about, tone: 'said', focus, button: { key: 'bar.undo', run: undo } };
  tell(message);
  const stop = home.subscribe((now, before) => {
    if (now.past === before.past) return;
    stop();
    if (page.getState().message === message) tell(null);
  });
  return message;
}

// --- places --------------------------------------------------------------------------------------------------------------

/** Opens a place and closes what was open in the old one. A new sheet, card or question is set after this. */
export function go(wanted: Place): void {
  const { open, home: built, select } = home.getState(), { picture, still } = page.getState();
  // in a home from a link there are only two places
  const place = open.link && wanted !== 'walk' ? 'look' : wanted;
  if (!built.rooms.length && (place === 'furnish' || place === 'walk')) { tell({ key: 'mode.first', tone: 'wrong' }); return; }
  if (place === 'walk' && ['none', 'failed'].includes(picture)) { tellNoPicture(); return; }
  if (place === 'first' && open.sample !== FIRST_HOME) showSample(FIRST_HOME);
  select(null);
  page.setState({ place, open: null, question: null, sized: null, majlisRoom: null, tried: [], still: picture === 'live' ? 'gone' : still });
}

/** The live picture shows the same as the still one, which may go now. */
export function showLive(): void {
  if (page.getState().still === 'stands') page.setState({ still: 'leaves' });
}

const again: MessageButton = { key: 'error.again', run: () => { location.reload(); } };

/** Why there is no 3D picture. */
export function tellNoPicture(): void {
  tell(page.getState().picture === 'failed' ? { key: 'error.picture', tone: 'wrong', button: again } : { key: 'error.webgl', tone: 'wrong' });
}

/** A part of the page that somebody needs now did not arrive. */
export function tellIncomplete(): void {
  tell({ key: 'error.page', tone: 'wrong', stays: true, button: again });
}

/** A sample has no light of its own: it is shown in the light that was chosen last. */
function showSample(id: string): void {
  const { time } = home.getState().design.lighting;
  home.getState().openHome(openSample(id), { sample: id });
  if (home.getState().design.lighting.time !== time) home.getState().setLight(time);
}

export function openSampleHome(id: string): void {
  showSample(id);
  go('furnish');
}

/** A new home without a room. It is kept as soon as something is drawn. */
export function openEmpty(): void {
  const { time } = home.getState().design.lighting;
  const plan = { ...emptyPlan(), ceiling: 300, walls: { outer: 15, inner: 15 } }, design = { ...emptyDesign(newId('d'), ''), lighting: { ...LIGHTING[time] } };
  home.getState().openHome({ plan, designs: [design], pictures: {} });
  go('draw');
}

/** The name people see: their own, the name of the sample, or "My new home". */
export const homeTitle = ({ plan, open }: Pick<State, 'plan' | 'open'>, lang: Lang): string =>
  plan.name || SAMPLES.find(s => s.id === open.sample)?.names[lang] || say(lang, 'home.mine');

// --- steps ------------------------------------------------------------------------------------------------------------------

const hear = (step: StepName | null, key: TextKey): void => { if (step) page.setState(s => ({ heard: { key, count: (s.heard?.count ?? 0) + 1 } })); };
export const undo = (): void => { hear(home.getState().undo(), 'bar.undone'); };
export const redo = (): void => { hear(home.getState().redo(), 'bar.redone'); };

/** They come with the parts that need them. */
export { planBefore, sentences, take, takeBack } from './change.ts';
