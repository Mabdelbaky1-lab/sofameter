// The rectangles that have to fit, one layer each: the footprint of every allowed pose, the same inside the start and
// inside the goal, and the room that every change of the pose needs.
import type { Layer } from './search.ts';
import type { Piece, Pose, Position, Problem, Rect } from './types.ts';
import { wallsAround, wallsBothWays } from './walls.ts';

type Size = [length: number, width: number];

/** Footprint and height of the piece in a pose. */
export function held({ length, depth, height }: Piece, pose: Pose): { size: Size; tall: number } {
  if (pose === 'flat') return { size: [length, depth], tall: height };
  if (pose === 'back') return { size: [length, height], tall: depth };
  return { size: [height, depth], tall: length };
}

/**
 * How the angle changes when the piece is tipped from one pose into another. It counts where the length lies, or the side
 * "height" when the piece stands on its end. Lying on its back and tipped up from there, it stands with this side across.
 */
export const quarter = (from: Pose, to: Pose): 0 | 90 | -90 => (from === 'back' && to === 'end' ? 90 : from === 'end' && to === 'back' ? -90 : 0);

/** A place, seen before the piece is tipped over there: still in the pose `from`. */
export const before = (from: Pose, at: Position): Position => ({ ...at, pose: from, angle: at.angle - quarter(from, at.pose) });

/** The room that is needed to tip the piece from one pose into another, and back. The rectangle lies as in the pose `from`. */
export function tipped({ length, depth, height }: Piece): { from: Pose; to: Pose; size: Size; tall: number }[] {
  const side = Math.hypot(depth, height), front = Math.hypot(length, height), top = Math.hypot(length, depth);
  return [
    { from: 'flat', to: 'back', size: [length, side], tall: side },
    { from: 'flat', to: 'end', size: [front, depth], tall: front },
    { from: 'back', to: 'end', size: [top, height], tall: top },
  ];
}

export function layersOf({ floor, start, goal, piece, poses }: Problem): Layer[] {
  const layer = (role: Layer['role'], { size, tall }: { size: Size; tall: number }, rects: Rect[], pose: Pose, to?: Pose): Layer => {
    const least = (k: number) => Math.min(...rects.map(r => r[k])), most = (k: number) => Math.max(...rects.map(r => r[k]));
    const bounds: Rect = [least(0), least(1), most(2), most(3)];
    return { role, pose, to, size, tall, walls: wallsAround(rects), walls2: wallsBothWays(rects), bounds, next: [] };
  };
  const below = (tall: number) => floor.filter(part => part.top >= tall).map(part => part.rect);
  const layers: Layer[] = [], floors = new Map<Pose, Layer>();
  const add = (one: Layer, ...beside: Layer[]) => {
    for (const other of beside) { one.next.push(other); other.next.push(one); }
    layers.push(one);
  };
  for (const pose of poses) {
    const footprint = held(piece, pose), rects = below(footprint.tall);
    if (!rects.length) continue;
    const own = layer('floor', footprint, rects, pose);
    floors.set(pose, own);
    add(own);
    add(layer('start', footprint, start, pose), own);
    if (pose === 'flat') add(layer('goal', footprint, goal, pose), own);
  }
  for (const tip of tipped(piece)) {
    const one = floors.get(tip.from), other = floors.get(tip.to), rects = below(tip.tall);
    if (!one || !other || !rects.length) continue;
    const change = layer('change', tip, rects, tip.from, tip.to);
    if (quarter(tip.from, tip.to)) change.quarter = other;
    add(change, one, other);
  }
  return layers;
}
