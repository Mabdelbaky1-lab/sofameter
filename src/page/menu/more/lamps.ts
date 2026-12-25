// Every lamp of the shown design, and a switch for each.
import type { State } from '../../../core/store.ts';
import { LIGHTING, type Design, type FurnitureItem } from '../../../design/types.ts';
import { itemName } from '../../../export/list.ts';
import { catalogById, standOf } from '../../../furniture/catalog.ts';
import { roomOf } from '../../../plan/settle.ts';
import type { Lang } from '../../../plan/words.ts';
import { home } from '../../state.ts';

export interface Lamp {
  id: string;
  name: string;
  /** null: it stands in no room. */
  room: string | null;
  /** It shines now. */
  lit: boolean;
}

const lampsIn = (design: Design): FurnitureItem[] => design.furniture.filter(item => catalogById.get(item.catalogId)?.light);
/** Its own switch. It only counts while the lamps of the home are on. */
const isOn = (lamp: FurnitureItem): boolean => lamp.light?.on ?? true;

/** In the order of the rooms. */
export function lampsOf({ design, home: { rooms }, home: built }: Pick<State, 'design' | 'home'>, lang: Lang): Lamp[] {
  const all = lampsIn(design).map(item => ({ item, room: roomOf(item, standOf(item), built) })), place = (room: (typeof all)[number]['room']): number => (room ? rooms.indexOf(room) : rooms.length);
  return all.sort((a, b) => place(a.room) - place(b.room))
    .map(({ item, room }) => ({ id: item.id, name: itemName(item, lang), room: room?.names[lang] ?? null, lit: design.lighting.lamps && isOn(item) }));
}

const isLit = (id: string): boolean => { const { design } = home.getState(); return design.lighting.lamps && lampsIn(design).some(item => item.id === id && isOn(item)); };

export function switchLamp(id: string, on: boolean): void {
  if (isLit(id) !== on) home.getState().toggleLamp(id);
  // while all lamps are off, toggleLamp() only lights those that were on before, and this one may not be among them
  if (isLit(id) !== on) home.getState().toggleLamp(id);
}

/** Sun, sky and lamps are as they usually are at this time of the day. */
export function isUsual(design: Design): boolean {
  const { lighting } = design, usual = LIGHTING[lighting.time];
  return (Object.keys(usual) as (keyof typeof usual)[]).every(name => lighting[name] === usual[name]) && lampsIn(design).every(isOn);
}

export function usualLight(): void {
  const { design, setLight } = home.getState();
  for (const lamp of lampsIn(design)) if (!isOn(lamp)) switchLamp(lamp.id, true);
  setLight(design.lighting.time);
}
