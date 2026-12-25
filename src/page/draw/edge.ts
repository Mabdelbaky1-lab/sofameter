// At the edge of the free part the plan slides on under a hand that holds something. On a phone there is never enough of it beside a
// home to pull the next room, and nobody should have to let go, move the plan with two fingers and begin again.
import type { Point, Rect } from '../../plan/types.ts';
import type { Studio } from '../../scene/studio.ts';
import type { Grip, Press } from '../pointer.ts';
import { home } from '../state.ts';
import { isWhole, sceneOf, showWhole, type Scene } from './whole.ts';

/** It begins so many pixels before the edge, and at the edge itself it goes so many pixels in a second. The last wall of a home that fills
 *  the window is a little farther away from it (draw.css), so whoever draws along that wall can keep the hand still. */
const EDGE = 22, FASTEST = 300;

export interface Slides extends Scene, Pick<Studio, 'floorPoint'> {
  /** Where a hand can go: the part of the window between the panels, in pixels. */
  reach(): Rect;
}

export const slidesOf = (studio: Studio): Slides => ({ ...sceneOf(studio), floorPoint: (x, y) => studio.floorPoint(x, y), reach: betweenPanels });

/** The part of the window that no panel covers. The small window is no obstacle, because it steps aside. */
export function betweenPanels(): Rect {
  const panels = [...document.querySelectorAll('[data-covers]:not(.air, .live)')].map(panel => panel.getBoundingClientRect());
  return between(panels.map(({ left, top, right, bottom }): Rect => [left, top, right, bottom]), window.innerWidth, window.innerHeight);
}

/** What panels leave free. Each one is taken off at the side where it leaves the most of the window. */
export function between(panels: readonly Rect[], width: number, height: number): Rect {
  const free: Rect = [0, 0, width, height];
  for (const [left, top, right, bottom] of panels) {
    const rest = [1 - right / width, 1 - bottom / height, left / width, top / height], side = rest.indexOf(Math.max(...rest)), end = [right, bottom, left, top][side];
    free[side] = side < 2 ? Math.max(free[side], end) : Math.min(free[side], end);
  }
  return free;
}

/** Which way the plan slides, and how fast: from -1 to 1. Whoever begins near the edge has to come nearer to it. */
export function pushAt(at: Point, start: Point, [left, top, right, bottom]: Rect): Point {
  const towards = (away: number, began: number): number => { const zone = Math.max(0, Math.min(EDGE, began)); return away < zone ? Math.min(1, (zone - away) / zone) ** 2 : 0; };
  const push = (now: number, began: number, low: number, high: number): number => towards(high - now, high - began) - towards(now - low, began - low);
  return [push(at[0], start[0], left, right), push(at[1], start[1], top, bottom)];
}

/** The same grip, for a plan that slides on as long as the pointer rests at the edge. */
export function slidingAlong(grip: Grip, from: Press, slides: Slides): Grip {
  const start: Point = [from.x, from.y], canSeeAll = (): boolean => isWhole(slides, home.getState().home, slides.view()), couldSeeAll = canSeeAll();
  let last: Press | null = null, waits = false, before = 0, hasSlid = false;
  const ask = (): void => { if (!waits) { waits = true; slides.picture(slide); } };
  const slide = (time: number): void => {
    waits = false;
    const push = last && pushAt([last.x, last.y], start, slides.reach()), view = slides.view(), seconds = before ? Math.min(0.05, (time - before) / 1000) : 1 / 60;
    if (!last || !push || !view || (!push[0] && !push[1])) { before = 0; return; }
    const { x, y, touch, shift } = last, far = (seconds * FASTEST) / view.scale, { at } = slides.camera();
    void slides.moveCamera({ at: [at[0] + push[0] * far, at[1] + push[1] * far] }, 0);
    before = time; hasSlid = true;
    const floor = slides.floorPoint(x, y);
    grip.move({ x, y, touch, shift, hit: null, point: floor && [Math.round(floor[0] * 100), Math.round(floor[1] * 100)] });
    ask();
  };
  const stop = (): void => { last = null; if (couldSeeAll && (hasSlid || !canSeeAll())) void showWhole(slides); };
  return { ...grip, move: p => { last = p; grip.move(p); ask(); }, end: p => { grip.end(p); stop(); }, cancel: () => { grip.cancel(); stop(); } };
}
