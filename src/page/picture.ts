// Connects the 3D picture with the page: which home it shows, how it looks at it, and which part of the window is free for it.
import type { State } from '../core/store.ts';
import type { Studio, ViewMode } from '../scene/studio.ts';
import { bringNear, placeOf } from './camera.ts';
import { freeOn, watchFree, type Free } from './cover.ts';
import { listenToPointer } from './pointer.ts';
import { home, page, tell, tellNoPicture, view, type Message, type Place } from './state.ts';

const MODES: Record<Place, ViewMode> = { first: 'orbit', draw: 'plan', furnish: 'orbit', walk: 'walk', look: 'orbit' };

/** The page is painted first. Only then the 3D part is loaded, and the home is built in it. The answer takes the picture away again. */
export function showPicture(holder: HTMLElement): () => void {
  let gone = false, wait = 0, stop = (): void => undefined;
  const load = async (): Promise<void> => {
    const engine = await import('../scene/studio.ts').catch(() => null);
    if (gone) return;
    const studio = engine && make(engine.Studio, holder);
    if (studio) stop = connect(studio);
    else { page.setState({ picture: engine ? 'none' : 'failed' }); tellNoPicture(); }
  };
  const painted = requestAnimationFrame(() => { wait = window.setTimeout(() => { void load(); }); });
  return () => { gone = true; cancelAnimationFrame(painted); window.clearTimeout(wait); stop(); };
}

/** null: this browser shows no 3D. */
function make(Engine: typeof Studio, holder: HTMLElement): Studio | null {
  let stopped: Message | null = null;
  const drawn = (): void => { if (page.getState().picture !== 'live') page.setState({ picture: 'live' }); };
  const lost = (now: boolean): void => {
    if (now) { stopped = { key: 'error.lost', tone: 'wrong', stays: true }; tell(stopped); }
    else if (page.getState().message === stopped) tell(null);
  };
  const near = (door: string): void => { home.getState().toggleDoor(door); };
  try { return new Engine(holder, { drawn, lost, near }, id => home.getState().pictures[id]); } catch { return null; }
}

function connect(studio: Studio): () => void {
  let free: Free | null = null, upright = window.innerHeight > window.innerWidth;

  const show = (now: State, old?: State): void => {
    // the same home under a new name in the storage is no reason to move the camera
    const fresh = !old || (now.open.id !== old.open.id && now.plan !== old.plan);
    if (fresh || now.home !== old.home) studio.setHome(now.home, { frame: fresh });
    if (fresh || now.design !== old.design) studio.setDesign(now.design, { fresh });
    if (fresh || now.selection !== old.selection) { studio.setSelection(now.selection); reveal(); }
  };

  /** The big tape measure lies beside the home on the first page only. */
  const enter = (place: Place): void => { studio.setBigTape(place === 'first'); studio.setMode(MODES[place]); };

  /** Room names stand in the picture where somebody looks at a home from above. The place Draw writes its own. */
  const dress = (): void => {
    const { settings, place, calm } = page.getState();
    studio.setSettings({ ...settings, labels: settings.labels && (place === 'furnish' || place === 'look') });
    studio.setWalking({ ...settings.walk, steps: settings.walk.steps && !calm });
  };

  /** The picture stands still when something is selected, unless a panel would hide it. */
  const reveal = (): void => { const { selection } = home.getState(); if (selection && free) studio.reveal(selection, free.insets); };

  /** The home stands in the middle of what the panels leave free. It does not move under a finger that holds something, nor behind a window. */
  const fit = (): void => {
    const { place, held, open } = page.getState();
    if (!free || held || open) return;
    const turned = upright !== free.height > free.width;
    upright = free.height > free.width;
    if (studio.setInsets(freeOn(place, free).insets)) return;
    // on a phone that was turned a home would be tiny, or run out of the picture
    if (turned) studio.frame(); else reveal();
  };

  dress();
  enter(page.getState().place);
  const stops = [
    watchFree(now => { free = now; fit(); }),
    home.subscribe(show),
    page.subscribe((now, old) => {
      const moved = now.place !== old.place;
      if (moved || now.settings !== old.settings || now.calm !== old.calm) dress();
      if (moved) {
        const room = studio.walker()?.room;
        enter(now.place);
        // whoever comes out of a room sees this room from above
        if (room && (now.place === 'furnish' || now.place === 'look')) bringNear(studio, placeOf({ kind: 'surface', id: `${room}.floor` }, home.getState())!, 0);
        // whoever turned the home on the first page still finds the whole of it in the next place, and again when coming back
        if (now.place === 'first' || old.place === 'first') studio.frame();
      }
      if (moved || now.held !== old.held || now.open !== old.open) fit();
    }),
    listenToPointer(studio),
  ];
  // only now that the free part is known, so that the home does not have to glide there
  show(home.getState());
  view.studio = studio;
  return () => {
    stops.forEach(stop => { stop(); });
    studio.dispose();
    view.studio = null;
    page.setState({ picture: 'loading' });
  };
}
