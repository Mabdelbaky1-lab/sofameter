// How a piece moves and turns with the keys. "Up" means away from whoever looks at the picture, wherever the camera stands.
import { placeItem } from '../../design/place.ts';
import type { FurnitureItem } from '../../design/types.ts';
import { standOf } from '../../furniture/catalog.ts';
import { roomAt } from '../../plan/derive.ts';
import type { Home, Vec2 } from '../../plan/home.ts';

export const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'] as const;
export type Arrow = (typeof ARROWS)[number];

const radians = (degrees: number): number => (degrees * Math.PI) / 180;

/** The direction on the plan (east, south) in which an arrow points on the screen. `azimuth`: 0 when the camera stands in the south, 90 in the east. */
export function along(arrow: Arrow, azimuth: number): Vec2 {
  const turn = radians(Math.round(azimuth / 90) * 90), east = Math.round(Math.cos(turn)), north = Math.round(Math.sin(turn));
  const [dx, dy]: Vec2 = arrow === 'ArrowLeft' || arrow === 'ArrowRight' ? [east, -north] : [-north, -east], way = arrow === 'ArrowRight' || arrow === 'ArrowUp' ? 1 : -1;
  return [dx * way, dy * way];
}

const FARTHEST_ROOM = 4;

/**
 * The piece, `by` centimetres further. A wall stops it. With `hop` a piece that stands at the wall already goes on in the next room,
 * because somebody without a mouse has no other way to bring it there.
 */
export function nudge(item: FurnitureItem, arrow: Arrow, by: number, azimuth: number, home: Home, others: readonly FurnitureItem[], hop: boolean): FurnitureItem {
  const [x, height, y] = item.position, far = by / 100, to = (dx: number, dy: number): FurnitureItem => placeItem(item, x + dx, y + dy, home, { others, snap: false });
  if (standOf(item) === 'wall') {
    if (arrow === 'ArrowUp' || arrow === 'ArrowDown') return placeItem({ ...item, position: [x, height + (arrow === 'ArrowUp' ? far : -far), y] }, x, y, home);
    // right for whoever stands in front of it may be left for the camera
    const turn = radians(item.rotationY), right = [Math.cos(turn), -Math.sin(turn)], seen = along('ArrowRight', azimuth);
    const way = (right[0] * seen[0] + right[1] * seen[1] < -0.01 ? -1 : 1) * (arrow === 'ArrowRight' ? far : -far);
    return to(right[0] * way, right[1] * way);
  }
  const [dx, dy] = along(arrow, azimuth), next = to(dx * far, dy * far);
  if (!hop || movedBy(item, next)) return next;
  const here = roomAt(home, x, y);
  for (let m = 0.1; m < FARTHEST_ROOM; m += 0.1) {
    const room = roomAt(home, x + dx * m, y + dy * m);
    if (room && room !== here) return to(dx * m, dy * m);
  }
  return next;
}

/** Metres. Above every wall, and what a plan allows without one. */
const SKY = 99, HIGHEST = 5.9;

/** The lowest and the highest place of a piece on its wall, in metres above the ground. */
export function heightsFor(item: FurnitureItem, home: Home): [lowest: number, highest: number] {
  const [x, , y] = item.position, hung = (height: number): number => placeItem({ ...item, position: [x, height, y] }, x, y, home).position[1], highest = hung(SKY);
  return highest === SKY ? [0, HIGHEST] : [hung(-SKY), highest];
}

/** Along which side of the plan a piece was moved. null: it stands where it stood. */
export function movedBy({ position: [x0, , y0] }: FurnitureItem, { position: [x1, , y1] }: FurnitureItem): 'x' | 'y' | null {
  const [dx, dy] = [Math.abs(x1 - x0), Math.abs(y1 - y0)];
  return Math.max(dx, dy) < 0.001 ? null : dx > dy ? 'x' : 'y';
}

export const turnedBy = ({ rotationY }: FurnitureItem, degrees: number): number => (((rotationY + degrees) % 360) + 360) % 360;
