// Where the name of a room stands on the plan. All in pixels.
import type { Point, Rect } from '../../plan/types.ts';
import { wide } from './shapes.ts';

/** The middle of a name and its area, the height of its letters, and what became of it where there is little space. */
export interface NamePlace { x: number; y: number; size: number; area: boolean; turned: boolean }

/** Room around the letters. Smaller letters than SMALLEST cannot be read. */
const MARGIN = 4, SMALLEST = 10;
/** Heights of the letters of a name: alone, and with the area below it, which makes it stand a little lower. */
const ALONE = 1.2, WITH_AREA = 2.25, LOWER = 0.35;

/** The place inside `room`, as near to the middle as open doors and `signs` (tapes and labels) allow. An open door is thin: where there is no
 *  other place, a name across it can still be read. Null: there is no room for it. */
export function nameIn(room: Rect, name: string, area: string, letters: { name: number; area: number }, doors: readonly Rect[], signs: readonly Rect[] = []): NamePlace | null {
  const ways = [false, true].flatMap(turned => [1, 0.88, 0.77].flatMap(smaller => [true, false].map(withArea => ({ size: letters.name * smaller, turned, area: withArea }))))
    .filter(way => way.size >= SMALLEST)
    .map(way => {
      const long = Math.max(wide(name) * way.size, way.area ? wide(area) * letters.area : 0), high = way.size * (way.area ? WITH_AREA : ALONE), [w, h] = way.turned ? [high, long] : [long, high];
      const free: Point = [room[2] - room[0] - w - 2 * MARGIN, room[3] - room[1] - h - 2 * MARGIN], lower = way.area && !way.turned ? Math.min(LOWER * way.size, Math.max(0, free[1] / 2)) : 0;
      const middle: Point = [(room[0] + room[2]) / 2, (room[1] + room[3]) / 2 + lower];
      return { place: { size: way.size, area: way.area, turned: way.turned }, w, h, free, middle };
    })
    .filter(({ free: [x, y] }) => x >= 0 && y >= 0);
  const around = signs.map(([x0, y0, x1, y1]): Rect => [x0 - MARGIN, y0 - MARGIN, x1 + MARGIN, y1 + MARGIN]);
  for (const taken of [[...doors, ...around], around]) for (const { place, w, h, free, middle } of ways) {
    const inside = (y: number): boolean => y - h / 2 >= room[1] + MARGIN && y + h / 2 <= room[3] - MARGIN, clear = ([x, y]: Point): boolean => taken.every(t => x + w / 2 <= t[0] || x - w / 2 >= t[2] || y + h / 2 <= t[1] || y - h / 2 >= t[3]);
    const steps = [0, -1, 1, -2, 2, -3, 3, -4, 4].map(i => i / 8), places = steps.flatMap(i => steps.map((k): Point => [middle[0] + free[0] * i, middle[1] + free[1] * k])).filter(([, y]) => inside(y) || y === middle[1]);
    const away = ([x, y]: Point): number => Math.hypot(x - middle[0], y - middle[1]), near = places.filter(clear).sort((p, q) => away(p) - away(q))[0];
    if (near) return { x: near[0], y: near[1], ...place };
  }
  return null;
}
