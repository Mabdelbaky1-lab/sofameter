// Aims the camera, and finds the place of a thing.
import { catalogById } from '../furniture/catalog.ts';
import type { Rect } from '../plan/types.ts';
import type { PageStudio } from '../scene/page.ts';
import type { Selected, State } from '../core/store.ts';
import { ownerOf, page } from './state.ts';

/** Never closer than this many centimetres of floor. */
const NEAR = 300;
const SECONDS = 0.35;

/** Brings a part of the home into view. The direction stays as it is, only the distance and the middle change. */
export function bringNear(studio: Pick<PageStudio, 'camera' | 'cameraFor' | 'moveCamera'>, [x0, y0, x1, y1]: Rect, seconds = page.getState().calm ? 0 : SECONDS): void {
  const x = (x0 + x1) / 2, y = (y0 + y1) / 2, w = Math.max(NEAR, x1 - x0) / 2, h = Math.max(NEAR, y1 - y0) / 2, { azimuth, elevation } = studio.camera();
  void studio.moveCamera(studio.cameraFor([[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]], { azimuth, elevation }), seconds);
}

/** The card or the list that opens or closes now takes its part of the window first: that would stop the flight of the camera. */
export const afterPanels = (run: () => void): void => { requestAnimationFrame(() => { requestAnimationFrame(run); }); };

/** Where a thing stands, in plan centimetres. */
export function placeOf(target: Selected, { home, design }: Pick<State, 'home' | 'design'>): Rect | null {
  const cm = (rect: readonly number[]): Rect => rect.map(v => v * 100) as Rect;
  if (target.kind === 'furniture') {
    const item = design.furniture.find(f => f.id === target.id), reach = item ? Math.max(item.size[0], item.size[2]) / 2 : 0;
    return item ? cm([item.position[0] - reach, item.position[2] - reach, item.position[0] + reach, item.position[2] + reach]) : null;
  }
  const id = ownerOf(target), room = home.roomsById.get(id), opening = home.doorsById.get(id) ?? home.windowsById.get(id), fixture = home.fixtures.find(f => f.id === id);
  if (opening) { const { axis, faceA, faceB, s0, s1 } = opening; return cm(axis === 'x' ? [s0, faceA, s1, faceB] : [faceA, s0, faceB, s1]); }
  return room ? cm(room.bounds) : fixture ? cm(fixture.rect) : null;
}

/** What a click on a door or a lamp does. null: it is neither. */
export function actionOf(target: Selected | null | undefined, { home, design, toggleDoor, toggleLamp }: State): (() => void) | null {
  if (!target) return null;
  const id = ownerOf(target), door = target.kind === 'surface' ? home.doorsById.get(id) : undefined, item = design.furniture.find(f => f.id === id);
  if (door && door.kind !== 'open') return () => { toggleDoor(id); };
  return item && catalogById.get(item.catalogId)?.light ? () => { toggleLamp(id); } : null;
}

/** Opens or closes a door, or switches a lamp. False when it is neither. */
export function operate(target: Selected | null | undefined, state: State): boolean {
  const act = actionOf(target, state);
  act?.();
  return !!act;
}
