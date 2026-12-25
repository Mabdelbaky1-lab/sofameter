// A home that somebody has seen whole is seen whole again, and not tiny: after it has grown or shrunk, and after the plan has slid on
// under a hand.
import type { Home } from '../../plan/home.ts';
import type { Rect } from '../../plan/types.ts';
import type { CameraState, PageStudio } from '../../scene/page.ts';
import type { Studio } from '../../scene/studio.ts';
import { fitFlat, type FlatView } from '../flat.ts';
import { home, page } from '../state.ts';
import { desk } from './desk.ts';
import { FIRST_ROOM } from './places.ts';
import { fromAbove, onView } from './shapes.ts';

/** Seconds for the way back. */
const BACK = 0.35;
/** So many pixels too many are no reason to move the picture. On a phone the window ends there. */
const OVER = 10;
/** A home is tiny when the window has room for one that is so many times larger. */
const TINY = 1.5;
/** Width and height. With less room than this between the panels the engine rather lets a home run under them, and that has to do. */
export const LEAST = [300, 240] as const;

/** What is asked of the picture and of the window. */
export interface Scene extends Pick<PageStudio, 'camera' | 'moveCamera'>, Pick<Studio, 'frame'> {
  /** Where the plan lies in the window. desk.view says where it lay in the last picture. */
  view(): FlatView | null;
  /** What the panels and the tapes leave for the home, in pixels. */
  free(): Rect;
  /** Calls back before the next picture. */
  picture(run: (time: number) => void): void;
  /** true: the page leaves the picture where it is. */
  hold(on: boolean): void;
}

export const sceneOf = (studio: Studio): Scene => ({
  camera: () => studio.camera(), moveCamera: (to, seconds) => studio.moveCamera(to, seconds), frame: () => { studio.frame(); }, view: () => fromAbove(studio),
  free: () => {
    const [top, right, bottom, left] = getComputedStyle(document.documentElement).getPropertyValue('--free').split(' ').map(parseFloat);
    return [left, top, window.innerWidth - right, window.innerHeight - bottom];
  },
  picture: run => { requestAnimationFrame(run); }, hold: held => { page.setState({ held }); },
});

/** The place of a home in the window. */
function roomFor({ free }: Scene): Rect {
  const [left, top, right, bottom] = free(), [x, y] = [LEAST[0] - (right - left), LEAST[1] - (bottom - top)].map(lack => Math.max(0, lack) / 2);
  return [left - x, top - y, right + x, bottom + y];
}

/** The whole home, or the place for its first room, can be seen. */
export function isWhole(scene: Scene, { rooms, bounds }: Home, view: FlatView | null): boolean {
  if (!view) return false;
  const [x0, y0, x1, y1] = rooms.length ? bounds.map(metres => metres * 100) : FIRST_ROOM, [left, top, right, bottom] = roomFor(scene);
  return [onView([x0, y0], view), onView([x1, y1], view)].every(([x, y]) => x >= left - OVER && x <= right + OVER && y >= top - OVER && y <= bottom + OVER);
}

function isTiny(scene: Scene, home: Home, { scale }: FlatView): boolean {
  const [left, top, width, height] = roomFor(scene);
  return fitFlat(home, { width, height, insets: { left, top, right: 0, bottom: 0 } }).scale > TINY * scale;
}

/** Puts the plan where it was seen, and says from where the whole home is seen. Only frame() knows that, and it is a cut. */
function putBack({ camera, moveCamera, frame, view }: Scene, seen: FlatView): CameraState | null {
  frame();
  const whole = view(), to = camera();
  if (!whole) return null;
  // panels push the middle of the picture aside, so this looks for the point that has to lie there
  const [x, y] = onView(to.at, whole);
  void moveCamera({ at: [(x - seen.left) / seen.scale, (y - seen.top) / seen.scale], distance: (to.distance * whole.scale) / seen.scale }, 0);
  return to;
}

/**
 * Glides from the last picture to the whole home. First everything has to happen that belongs to the same click, and the card for what
 * was built has to open and take its part of the window. Until then the page would bring that thing into the picture with a cut.
 */
export async function showWhole(scene: Scene): Promise<void> {
  const { view: seen, goesBack } = desk.getState(), next = (): Promise<number> => new Promise(scene.picture);
  if (!seen || goesBack) return;
  desk.setState({ goesBack: true });
  await null;
  putBack(scene, seen);
  scene.hold(true);
  await next();
  // the page hears twice that a pointer was let go, and the second time it takes the picture again
  scene.hold(true);
  await next(); await next();
  scene.hold(false);
  const to = putBack(scene, seen);
  if (to && await scene.moveCamera(to, BACK)) scene.frame();
  desk.setState({ goesBack: false });
}

/** After every change that is not pulled. The engine does the same, but only when 40 pixels are missing, and on a phone that is past the edge. */
export function stayWhole(scene: Scene): () => void {
  return home.subscribe((now, old) => {
    if (now.home === old.home || now.open.id !== old.open.id || page.getState().held) return;
    const { view } = desk.getState(), isWellSeen = (home: Home): boolean => !!view && isWhole(scene, home, view) && !isTiny(scene, home, view);
    if (isWellSeen(old.home) && !isWellSeen(now.home)) void showWhole(scene);
  });
}
