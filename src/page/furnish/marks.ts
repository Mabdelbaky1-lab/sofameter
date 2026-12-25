// What is drawn into the picture for the chosen piece: yellow tapes with the room that is left beside it, or in red what is in its way.
import type { Gap } from '../../design/gaps.ts';
import type { FurnitureItem } from '../../design/types.ts';
import { doorLeaves, type DoorLeaf } from '../../geometry/doors.ts';
import type { Home } from '../../plan/home.ts';
import type { Lang } from '../../plan/words.ts';
import type { Outline, Tape, XY } from '../../scene/page.ts';
import { cm, sizeText, type Unit } from '../../units.ts';
import { say } from '../texts.ts';
import type { Trouble } from './trouble.ts';

/** `height`: centimetres above the ground. */
export interface FlagSign { at: XY; height: number; words: string; tone: 'measure' | 'no' }
export interface Marks {
  tapes: Tape[];
  signs: FlagSign[];
  outlines: Outline[];
  /** Doors that cannot open. The floor that their leaves need is shown. */
  swings: string[];
}

export const NO_MARKS: Marks = { tapes: [], signs: [], outlines: [], swings: [] };

export function marksOf(item: FurnitureItem, trouble: Trouble | null, gaps: readonly Gap[], home: Home, unit: Unit, lang: Lang): Marks {
  const { position: [x, height, y], size: [width, tall, depth], rotationY } = item, at: XY = [cm(x), cm(y)];
  if (trouble) {
    const [leaf] = trouble.doors.flatMap(id => doorLeaves(home.doorsById.get(id)!)), place = leaf ? { at: insideOf(leaf), height: 0 } : { at, height: cm(height + tall) };
    return {
      tapes: [], swings: trouble.doors, outlines: [{ at, size: [cm(width), cm(depth)], angle: rotationY, tone: 'wrong' }],
      signs: [{ ...place, words: say(lang, trouble.title), tone: 'no' }],
    };
  }
  return {
    ...NO_MARKS,
    tapes: gaps.filter(gap => gap.cm > 0).map(({ from, to }) => ({ from, to, height: cm(height), tone: 'measure' })),
    signs: gaps.map(gap => ({ at: [(gap.from[0] + gap.to[0]) / 2, (gap.from[1] + gap.to[1]) / 2], height: cm(height), words: sizeText(gap.cm, unit, lang), tone: 'measure' })),
  };
}

/** The middle of the floor that a leaf sweeps over. */
const insideOf = ({ hinge: [x, y], along, into, width }: DoorLeaf): XY => [cm(x + ((along[0] + into[0]) * width) / 2), cm(y + ((along[1] + into[1]) * width) / 2)];

/** Centimetres. */
const STRIP = 10;

/** The picture can only mark one surface by itself. So all the walls that get the paint have a strip along their foot. */
export function stripsOf(home: Home, surfaces: readonly string[]): Outline[] {
  const wanted = new Set(surfaces);
  return home.rooms.flatMap(room => room.walls).filter(wall => wanted.has(wall.id)).flatMap(({ a, b, length, inward, spans }) => spans.map(([from, to]) => {
    const [dx, dy] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length], middle = (from + to) / 2, long = cm(to - from), alongX = Math.abs(dx) > Math.abs(dy);
    const at: XY = [cm(a[0] + dx * middle) + (inward[0] * STRIP) / 2, cm(a[1] + dy * middle) + (inward[1] * STRIP) / 2];
    return { at, size: alongX ? [long, STRIP] : [STRIP, long], angle: 0, tone: 'measure', filled: true };
  }));
}
