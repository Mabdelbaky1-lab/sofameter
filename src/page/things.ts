// What can be selected in the picture, in words: for people who do not see it, or cannot point at it.
import type { Selected, State } from '../core/store.ts';
import { itemName } from '../export/list.ts';
import { roomAt } from '../plan/derive.ts';
import type { Lang } from '../plan/words.ts';
import { cm, number } from '../units.ts';
import { say } from './texts.ts';

export interface Thing { target: Selected; words: string }

export function thingsOf({ home, design }: Pick<State, 'home' | 'design'>, lang: Lang): Thing[] {
  const surface = (id: string): Selected => ({ kind: 'surface', id }), long = (metres: number): string => number(metres, lang, 2, 2);
  return [
    ...home.rooms.map(({ id, names, bounds: [x0, y0, x1, y1] }) => ({
      target: surface(`${id}.floor`), words: say(lang, 'a11y.room', { name: names[lang], w: long(x1 - x0), l: long(y1 - y0) }),
    })),
    ...home.doors.map(({ id, names, width, kind }) => ({
      target: surface(`${id}.${({ swing: 'leaf', slide: 'glass', open: 'frame' })[kind]}`), words: say(lang, 'a11y.opening', { name: names[lang], w: cm(width) }),
    })),
    ...home.windows.map(({ id, names, width }) => ({ target: surface(`${id}.glass`), words: say(lang, 'a11y.opening', { name: names[lang], w: cm(width) }) })),
    ...design.furniture.map(item => {
      const { id, size: [width, , depth], position: [x, , y] } = item, room = roomAt(home, x, y)?.names[lang] ?? say(lang, 'rooms.outside');
      return { target: { kind: 'furniture', id } as const, words: say(lang, 'a11y.item', { name: itemName(item, lang), w: cm(width), d: cm(depth), room }) };
    }),
  ];
}
