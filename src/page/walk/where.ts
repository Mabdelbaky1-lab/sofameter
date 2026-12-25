// Where a click leads: in the picture, and on the small plan.
import { roomAt } from '../../plan/derive.ts';
import type { Home, Room } from '../../plan/home.ts';
import type { XY } from '../../scene/page.ts';
import type { Hit, Studio } from '../../scene/studio.ts';

/** Metres. What lies lower is walked on, like a carpet. */
const LOW = 0.1;

/** The place under the pointer, in plan centimetres. null: nobody can walk there. */
export function placeUnder({ roomsById, doorsById, windowsById }: Home, hit: Hit | null): { at: XY; low: boolean } | null {
  if (!hit) return null;
  const { target: { kind, id }, point: [x, height, y] } = hit, [owner, part] = id.split('.');
  if (kind === 'surface' && part !== 'floor' && (roomsById.has(owner) || doorsById.has(owner) || windowsById.has(owner))) return null;
  return { at: [x * 100, y * 100], low: height < LOW };
}

/** The room at a point of the plan, or the closest one that is not further away than `reach`. All in centimetres. */
export function roomNear(home: Home, [cmX, cmY]: XY, reach: number): Room | null {
  const x = cmX / 100, y = cmY / 100, farFrom = ({ bounds: [x0, y0, x1, y1] }: Room): number => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)) * 100;
  const [closest] = home.rooms.filter(room => farFrom(room) <= reach).sort((a, b) => farFrom(a) - farFrom(b));
  return roomAt(home, x, y) ?? closest ?? null;
}

/** Takes the walker into a room, on foot if a way leads there. A room that has no door yet is reached all the same. */
export function goTo(studio: Pick<Studio, 'glideTo' | 'walkTo'>, { labelPos: [x, y] }: Room, at?: XY): void {
  if (at && studio.glideTo(at)) return;
  if (!studio.glideTo([x * 100, y * 100])) studio.walkTo([x, y]);
}
