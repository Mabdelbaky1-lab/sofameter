// What is wrong with the place of a piece, in words that a person can do something with.
import type { State } from '../../core/store.ts';
import type { Gap } from '../../design/gaps.ts';
import { clashes, type Clash } from '../../design/place.ts';
import type { FurnitureItem } from '../../design/types.ts';
import { itemName } from '../../export/list.ts';
import { roomAt } from '../../plan/derive.ts';
import type { Home } from '../../plan/home.ts';
import type { Lang } from '../../plan/words.ts';
import { cm, sizeText, type Unit } from '../../units.ts';
import { say } from '../texts.ts';
import { fixtureName } from './builtIn.ts';

export interface Trouble {
  title: 'furnish.door' | 'furnish.nofit';
  /** The names of what is in the way. Empty when the piece stands outside. */
  what: string;
  /** Doors that cannot open any more. */
  doors: string[];
  /** It is taller than its room. Then no other place in the room helps, only another size. */
  tooTall: boolean;
}

type Built = Pick<State, 'home' | 'design'>;
const MOST = 3;

/** What a piece touches, or what stands next to it. */
function nameOf({ kind, id }: Clash | Gap['at'], { home, design }: Built, lang: Lang): string | undefined {
  if (kind === 'wall') return say(lang, 'paint.wall');
  if (kind === 'door') return home.doorsById.get(id)?.names[lang];
  if (kind === 'fixture') { const fixture = home.fixtures.find(f => f.id === id); return fixture && fixtureName(fixture.kind, lang); }
  const piece = design.furniture.find(f => f.id === id);
  return piece && itemName(piece, lang);
}
/** A name can be in the other language than the sentence around it. */
const listed = (names: readonly string[], lang: Lang): string => new Intl.ListFormat(lang).format(names.map(name => `\u2068${name}\u2069`));

/** The engine compares pieces with walls, doors and each other, but not with the ceiling. */
function isTooTall({ position: [x, , y], size: [, height] }: FurnitureItem, home: Home): boolean {
  const room = roomAt(home, x, y);
  return !!room && room.ceiling !== null && cm(height) > cm(room.ceiling - room.floorLevel);
}

export function troubleWith(item: FurnitureItem, built: Built, lang: Lang): Trouble | null {
  const found = clashes(item, built.design.furniture, built.home), doors = found.filter(c => c.kind === 'door').map(c => c.id), tooTall = isTooTall(item, built.home);
  if (!found.length && !tooTall) return null;
  const names = found.flatMap(c => nameOf(c, built, lang) ?? []), what = listed([...new Set(tooTall ? [say(lang, 'paint.ceiling'), ...names] : names)].slice(0, MOST), lang);
  return { title: !tooTall && doors.length === found.length ? 'furnish.door' : 'furnish.nofit', what, doors, tooTall };
}

/** What the yellow tapes show, for people who do not see them. */
export const spaceLeft = (gaps: readonly Gap[], built: Built, unit: Unit, lang: Lang): string =>
  listed(gaps.map(gap => `${nameOf(gap.at, built, lang)} ${sizeText(gap.cm, unit, lang)}`), lang);
