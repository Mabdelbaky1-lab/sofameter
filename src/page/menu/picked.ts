// What a home from a link says about the thing that somebody taps: its name and its size.
import type { Selected, State } from '../../core/store.ts';
import { itemName } from '../../export/list.ts';
import { surfaceName, surfacesOf } from '../../geometry/surfaces.ts';
import type { Lang } from '../../plan/words.ts';
import { cm, sizeText, squareMetres, type Unit } from '../../units.ts';
import { homeTitle, ownerOf } from '../state.ts';
import type { TextKey } from '../texts.ts';

/** Each size with its own word, because nobody knows for sure which number of "228 × 95 × 84" is the depth. */
export interface Picked { name: string; sizes: [TextKey, string][] }

const capital = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1);

/** null: it is not there any more. */
export function picked(target: Selected, state: Pick<State, 'plan' | 'home' | 'design' | 'open'>, units: Unit, lang: Lang): Picked | null {
  const { home, design } = state, id = ownerOf(target);
  const long = (what: TextKey, metres: number): [TextKey, string] => [what, sizeText(cm(metres), units, lang)];
  const small = (what: TextKey, metres: number): [TextKey, string] => [what, sizeText(cm(metres), units === 'm' ? 'cm' : units, lang)];
  const area = (what: TextKey, metres: number): [TextKey, string] => [what, squareMetres(metres, lang)];

  if (target.kind === 'furniture') {
    const item = design.furniture.find(f => f.id === id);
    return item ? { name: itemName(item, lang), sizes: [small('furnish.width', item.size[0]), small('furnish.depth', item.size[2]), small('furnish.height', item.size[1])] } : null;
  }
  const wall = home.facesById.get(target.id), room = home.roomsById.get(id), door = home.doorsById.get(id), window = home.windowsById.get(id), fixture = home.fixtures.find(f => f.id === id);
  if (wall) return { name: surfaceName(home, surfacesOf(home).get(wall.id)!, lang), sizes: [long('draw.length', wall.length), long('furnish.height', wall.height)] };
  if (room) {
    const [x0, y0, x1, y1] = room.bounds, sides = room.polygon.length === 4 ? [long('draw.width', x1 - x0), long('draw.length', y1 - y0)] : [];
    return { name: room.names[lang], sizes: [...sides, area('shared.area', room.area)] };
  }
  if (door) return { name: door.names[lang], sizes: [small('furnish.width', door.width), small('furnish.height', door.height)] };
  if (window) return { name: window.names[lang], sizes: [small('furnish.width', window.width), small('furnish.height', window.head - window.sill), small('draw.sill', window.sill)] };
  if (fixture) {
    const [x0, y0, x1, y1] = fixture.rect, across = fixture.back === 'west' || fixture.back === 'east', [width, depth] = across ? [y1 - y0, x1 - x0] : [x1 - x0, y1 - y0];
    return { name: capital(fixture.names[lang]), sizes: [small('furnish.width', width), small('furnish.depth', depth)] };
  }
  if (id !== 'building') return null;
  return { name: homeTitle(state, lang), sizes: [area('rooms.inside', home.area.indoor), ...(home.area.outdoor ? [area('rooms.outside', home.area.outdoor)] : [])] };
}
