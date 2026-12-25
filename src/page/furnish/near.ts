// Shows a room so near that a sofa in it can be caught with a finger. The whole home comes back with "Show all".
import type { Point, Rect } from '../../plan/types.ts';
import { bringNear } from '../camera.ts';
import { home, view } from '../state.ts';

/** More of a large room would make everything in it small again. Centimetres. */
const MOST = 450;
/** So much is seen around the floor of a room: its walls. Centimetres. */
const WALLS = 20;

function stretch(from: number, to: number, at: number): [number, number] {
  if (to - from <= MOST) return [from, to];
  const start = Math.min(to - MOST, Math.max(from, at - MOST / 2));
  return [start, start + MOST];
}

/** The part of a room around a point. */
export function partOf([x0, y0, x1, y1]: Rect, [x, y]: Point): Rect {
  const [left, right] = stretch(x0, x1, x), [top, bottom] = stretch(y0, y1, y);
  return [left, top, right, bottom];
}

/** Whoever has moved the camera already is left alone, as long as it is not much farther away or looks elsewhere. */
const FAR = { times: 1.25, beside: 100 };

/** `at`: what the room is shown for, in plan centimetres. Without it somebody has asked for the room itself, and all of it is shown. */
export function showRoom(id: string, at?: Point): void {
  const { studio } = view;
  if (studio?.mode !== 'orbit') return;
  // the card or the list that opens or closes now takes its part of the window first
  requestAnimationFrame(() => { requestAnimationFrame(() => {
    const room = home.getState().home.roomsById.get(id);
    if (!room || studio !== view.studio) return;
    const whole = room.bounds.map((v, i) => v * 100 + (i < 2 ? -WALLS : WALLS)) as Rect, [x0, y0, x1, y1] = at ? partOf(whole, at) : whole;
    const now = studio.camera(), near = studio.cameraFor([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], now);
    if (!at || now.distance > near.distance * FAR.times || Math.hypot(now.at[0] - near.at[0], now.at[1] - near.at[1]) > FAR.beside) bringNear(studio, [x0, y0, x1, y1]);
  }); });
}
