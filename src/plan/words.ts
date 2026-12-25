// The few words the engine itself needs, in English and Arabic: names of rooms, doors, windows and fixtures.
import type { FixtureKind, Plan, PlanDoor, PlanWindow, RoomUse, Side } from './types.ts';
import { isOutdoor } from './types.ts';
import { layoutOf, seatOpening } from './layout.ts';
import { insideOutline } from './outline.ts';

export const LANGS = ['en', 'ar'] as const;
export type Lang = (typeof LANGS)[number];

export const useNames: Record<Lang, Record<RoomUse, string>> = {
  en: {
    living: 'Living room', dining: 'Dining room', kitchen: 'Kitchen', bedroom: 'Bedroom', bathroom: 'Bathroom',
    hall: 'Hallway', guest: 'Guest lounge', study: 'Study', laundry: 'Laundry', storage: 'Storage',
    balcony: 'Balcony', terrace: 'Terrace', other: 'Room', entrance: 'Hall', kids: 'Children’s room', courtyard: 'Courtyard',
  },
  ar: {
    living: 'غرفة المعيشة', dining: 'غرفة الطعام', kitchen: 'المطبخ', bedroom: 'غرفة النوم', bathroom: 'دورة المياه',
    hall: 'الممر', guest: 'المجلس', study: 'المكتب', laundry: 'غرفة الغسيل', storage: 'المستودع',
    balcony: 'الشرفة', terrace: 'التراس', other: 'غرفة', entrance: 'المدخل', kids: 'غرفة الأطفال', courtyard: 'الحوش',
  },
};

export const fixtureNames: Record<Lang, Record<FixtureKind, string>> = {
  en: { toilet: 'toilet', basin: 'washbasin', 'kitchen-sink': 'kitchen sink', shower: 'shower', bathtub: 'bathtub' },
  ar: { toilet: 'المرحاض', basin: 'المغسلة', 'kitchen-sink': 'مغسلة المطبخ', shower: 'كابينة الدُّش', bathtub: 'حوض الاستحمام' },
};

export const sideNames: Record<Lang, Record<Side, string>> = {
  en: { north: 'north', east: 'east', south: 'south', west: 'west' },
  ar: { north: 'الشمالي', east: 'الشرقي', south: 'الجنوبي', west: 'الغربي' },
};

/** A text in quotation marks. The invisible marks inside keep an Arabic name in an English sentence in order, and the other way round. */
export const quoted = (text: string, lang: Lang): string => (lang === 'ar' ? `«\u2068${text}\u2069»` : `“\u2068${text}\u2069”`);

/** A room's own name, or the name of its use. Rooms without a name that share a use are numbered: "Bedroom 2". */
export function roomName(plan: Plan, id: string, lang: Lang): string {
  const room = plan.rooms.find(r => r.id === id);
  if (!room) return id;
  if (room.name) return room.name;
  const alike = plan.rooms.filter(r => !r.name && r.use === room.use);
  const name = useNames[lang][room.use];
  return alike.length > 1 ? `${name} ${alike.indexOf(room) + 1}` : name;
}

/**
 * How to speak about anything in the plan within a sentence: a room by its name, a door by the rooms it joins,
 * a window or a fixture by its room. Windows of the same room are numbered. In English the result starts with a
 * small letter, except for names.
 */
export function describe(plan: Plan, id: string, lang: Lang): string {
  if (plan.rooms.some(r => r.id === id)) return quoted(roomName(plan, id, lang), lang);
  const name = (index: number): string => describe(plan, plan.rooms[index].id, lang);
  const roomsAt = (opening: PlanDoor | PlanWindow): number[] => {
    const seat = seatOpening(layoutOf(plan), opening.from, opening.to);
    return typeof seat === 'string' ? [] : [seat.sideA, seat.sideB].filter(s => s >= 0);
  };

  const door = plan.doors.findIndex(d => d.id === id);
  if (door >= 0) {
    const rooms = roomsAt(plan.doors[door]);
    if (rooms.length === 2) return lang === 'ar' ? `الباب بين ${name(rooms[0])} و${name(rooms[1])}` : `the door between ${name(rooms[0])} and ${name(rooms[1])}`;
    if (rooms.length === 1) return lang === 'ar' ? `الباب الخارجي في ${name(rooms[0])}` : `the outside door of ${name(rooms[0])}`;
    return lang === 'ar' ? `الباب رقم ${door + 1}` : `door ${door + 1}`;
  }

  const index = plan.windows.findIndex(w => w.id === id);
  if (index >= 0) {
    const inside = (w: PlanWindow): number | undefined => roomsAt(w).find(r => !isOutdoor(plan.rooms[r].use));
    const room = inside(plan.windows[index]);
    if (room === undefined) return lang === 'ar' ? `النافذة رقم ${index + 1}` : `window ${index + 1}`;
    const alike = plan.windows.filter(w => inside(w) === room), number = alike.indexOf(plan.windows[index]) + 1;
    if (alike.length > 1) return lang === 'ar' ? `النافذة رقم ${number} في ${name(room)}` : `window ${number} of ${name(room)}`;
    return lang === 'ar' ? `النافذة في ${name(room)}` : `the window of ${name(room)}`;
  }

  const fixture = plan.fixtures.find(f => f.id === id);
  if (!fixture) return id;
  const [x, y] = fixture.corner, [w, h] = fixture.size, word = fixtureNames[lang][fixture.kind];
  const room = plan.rooms.findIndex(r => insideOutline(x + w / 2, y + h / 2, r.corners));
  if (lang === 'ar') return room < 0 ? word : `${word} في ${name(room)}`;
  return room < 0 ? `the ${word}` : `the ${word} in ${name(room)}`;
}

/** In Arabic, verbs and pronouns follow the thing they are about: a window, a room and a washbasin are feminine. */
export function isFeminine(plan: Plan, id: string): boolean {
  const fixture = plan.fixtures.find(f => f.id === id);
  return fixture ? ['basin', 'kitchen-sink', 'shower'].includes(fixture.kind) : !plan.doors.some(d => d.id === id);
}
