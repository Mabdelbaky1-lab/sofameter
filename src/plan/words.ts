// The few words the engine itself needs, in English and Arabic: names of rooms, doors, windows and fixtures.
import type { FixtureKind, Plan, PlanDoor, PlanWindow, RoomUse, Side } from './types.ts';
import { isOutdoor } from './types.ts';
import { entryDoors, frontDoor } from './entry.ts';
import { layoutOf, seatOpening } from './layout.ts';
import { insideOutline } from './outline.ts';

export const LANGS = ['en', 'ar'] as const;
export type Lang = (typeof LANGS)[number];

export const useNames: Record<Lang, Record<RoomUse, string>> = {
  en: {
    living: 'Living room', dining: 'Dining room', kitchen: 'Kitchen', bedroom: 'Bedroom', bathroom: 'Bathroom',
    hall: 'Corridor', guest: 'Majlis', study: 'Office', laundry: 'Laundry', storage: 'Storage',
    balcony: 'Balcony', terrace: 'Terrace', other: 'Room', entrance: 'Hall', kids: 'Children’s room', courtyard: 'Courtyard',
  },
  ar: {
    living: 'الصالة', dining: 'غرفة الطعام', kitchen: 'المطبخ', bedroom: 'غرفة النوم', bathroom: 'دورة المياه',
    hall: 'الممر', guest: 'المجلس', study: 'المكتب', laundry: 'غرفة الغسيل', storage: 'المستودع',
    balcony: 'الشرفة', terrace: 'التراس', other: 'غرفة', entrance: 'المدخل', kids: 'غرفة الأطفال', courtyard: 'الحوش',
  },
};

export const fixtureNames: Record<Lang, Record<FixtureKind, string>> = {
  en: { toilet: 'toilet', basin: 'washbasin', 'kitchen-sink': 'kitchen sink', shower: 'shower', bathtub: 'bathtub' },
  ar: { toilet: 'كرسي الحمام', basin: 'المغسلة', 'kitchen-sink': 'مغسلة المطبخ', shower: 'الشاور', bathtub: 'البانيو' },
};

export const sideNames: Record<Lang, Record<Side, string>> = {
  en: { north: 'north', east: 'east', south: 'south', west: 'west' },
  ar: { north: 'الشمالي', east: 'الشرقي', south: 'الجنوبي', west: 'الغربي' },
};

/** The two doors that have a name of their own, whatever room they lead into. */
const entryNames: Record<Lang, { front: string; gate: string }> = {
  en: { front: 'Front door', gate: 'Courtyard gate' },
  ar: { front: 'باب البيت', gate: 'باب الشارع' },
};

/** A text in quotation marks. The invisible marks inside keep an Arabic name in an English sentence in order, and the other way round. */
export const quoted = (text: string, lang: Lang): string => (lang === 'ar' ? `«\u2068${text}\u2069»` : `“\u2068${text}\u2069”`);

/** A name that becomes part of a longer one, such as "Kitchen door". When it runs in the other direction, invisible marks keep the words around it in order. */
export const inside = (name: string, lang: Lang): string => ((lang === 'ar' ? /[a-z]/i : /[\u0590-\u08ff]/).test(name) ? `\u2068${name}\u2069` : name);

/** A room's own name, or the name of its use. Rooms without a name that share a use are numbered: "Bedroom 2". */
export function roomName(plan: Plan, id: string, lang: Lang): string {
  const room = plan.rooms.find(r => r.id === id);
  if (!room) return id;
  if (room.name) return room.name;
  const alike = plan.rooms.filter(r => !r.name && r.use === room.use);
  const name = useNames[lang][room.use];
  return alike.length > 1 ? `${name} ${alike.indexOf(room) + 1}` : name;
}

/** The rooms on the two sides of a door or window, as places in the list of rooms. The outside is not in it. */
function roomsAt(plan: Plan, opening: PlanDoor | PlanWindow): number[] {
  const seat = seatOpening(layoutOf(plan), opening.from, opening.to);
  return typeof seat === 'string' ? [] : [seat.sideA, seat.sideB].filter(s => s >= 0);
}

/** The room that a window belongs to. Between the house and the yard that is the room in the house. */
const windowRoom = (plan: Plan, w: PlanWindow): number | undefined => { const rooms = roomsAt(plan, w); return rooms.find(r => !isOutdoor(plan.rooms[r].use)) ?? rooms[0]; };

/** Which doors have a name of their own. */
function specialDoors(plan: Plan): Map<string, 'front' | 'gate'> {
  const front = frontDoor(plan), special = new Map<string, 'front' | 'gate'>(entryDoors(plan).filter(e => e.kind === 'gate').map(e => [e.id, 'gate']));
  return front === null ? special : special.set(front, 'front');
}

/** From the rooms that people pass through to those at the end of the way. Nobody says "the corridor door": a door is named after the room behind it. */
const BEHIND: readonly RoomUse[] = ['entrance', 'hall', 'living', 'dining', 'guest', 'kitchen', 'laundry', 'study', 'other', 'bedroom', 'kids', 'storage', 'bathroom', 'courtyard', 'terrace', 'balcony'];

/**
 * Short names of all doors and windows, for lists, buttons and prompts: "Kitchen door", "Kitchen to outside", "Kitchen window". No two are the
 * same, so that people can choose one from a list: two doors to the courtyard are "Majlis to courtyard" and "Kitchen to courtyard".
 */
export function openingNames(plan: Plan, lang: Lang): Map<string, string> {
  const ar = lang === 'ar', special = specialDoors(plan), use = (room: number) => plan.rooms[room].use;
  const name = (room: number): string => inside(roomName(plan, plan.rooms[room].id, lang), lang);
  // within a name only what somebody typed keeps its capital letter
  const second = (room: number): string => (plan.rooms[room].name ? name(room) : name(room).charAt(0).toLowerCase() + name(room).slice(1));
  const doors = plan.doors.map(d => {
    const kind = special.get(d.id), [behind, near] = roomsAt(plan, d).sort((a, b) => BEHIND.indexOf(use(b)) - BEHIND.indexOf(use(a)));
    if (kind) return [entryNames[lang][kind]];
    if (behind === undefined) return [ar ? 'باب' : 'Door'];
    if (near === undefined) return [ar ? `بين ${name(behind)} والخارج` : `${name(behind)} to outside`];
    return ar ? [`باب ${name(behind)}`, `بين ${name(near)} و${name(behind)}`] : [`${name(behind)} door`, `${name(near)} to ${second(behind)}`];
  });
  const windows = plan.windows.map(w => { const room = windowRoom(plan, w); return room === undefined ? [ar ? 'نافذة' : 'Window'] : [ar ? `نافذة ${name(room)}` : `${name(room)} window`]; });
  const [doorNames, windowNames] = [doors, windows].map(apart);
  return new Map([...plan.doors.map((d, i) => [d.id, doorNames[i]] as const), ...plan.windows.map((w, i) => [w.id, windowNames[i]] as const)]);
}

/** Everything gets the first of its names that nothing else has. When there is none it keeps the first one, with a number, as rooms do. */
function apart(things: string[][]): string[] {
  const names = things.map(own => own.find(name => things.filter(other => other.includes(name)).length === 1) ?? own[0]);
  return names.map((name, i) => (names.filter(n => n === name).length > 1 ? `${name} ${names.slice(0, i + 1).filter(n => n === name).length}` : name));
}

/**
 * How to speak about anything in the plan within a sentence: a room by its name, a door by the rooms it joins, a window or a fixture by
 * its room. Doors and windows that would sound the same are counted. In English the result starts with a small letter, except for names.
 */
export function describe(plan: Plan, id: string, lang: Lang): string {
  if (plan.rooms.some(r => r.id === id)) return quoted(roomName(plan, id, lang), lang);
  const ar = lang === 'ar', name = (index: number): string => describe(plan, plan.rooms[index].id, lang);
  // "the window", but "window 2" when there are several
  const counted = (word: string, number: number): string => (ar ? `${word}${number ? ` رقم ${number}` : ''}` : number ? `${word} ${number}` : `the ${word}`);
  const among = <T>(thing: T, alike: T[]): number => (alike.length > 1 ? alike.indexOf(thing) + 1 : 0);

  const door = plan.doors.find(d => d.id === id);
  if (door) {
    const special = specialDoors(plan), joins = (d: PlanDoor): string => special.get(d.id) ?? roomsAt(plan, d).sort().join();
    const kind = special.get(id), [first, second] = roomsAt(plan, door), number = among(door, plan.doors.filter(d => joins(d) === joins(door)));
    if (kind) return counted(ar ? entryNames.ar[kind] : entryNames.en[kind].toLowerCase(), number);
    const word = counted(ar ? 'الباب' : 'door', first === undefined ? plan.doors.indexOf(door) + 1 : number);
    if (first === undefined) return word;
    if (second === undefined) return ar ? `${word} بين ${name(first)} والخارج` : `${word} from ${name(first)} to the outside`;
    return ar ? `${word} بين ${name(first)} و${name(second)}` : `${word} between ${name(first)} and ${name(second)}`;
  }

  const window = plan.windows.find(w => w.id === id);
  if (window) {
    const room = windowRoom(plan, window), word = ar ? 'النافذة' : 'window';
    if (room === undefined) return counted(word, plan.windows.indexOf(window) + 1);
    return `${counted(word, among(window, plan.windows.filter(w => windowRoom(plan, w) === room)))} ${ar ? 'في' : 'of'} ${name(room)}`;
  }

  const fixture = plan.fixtures.find(f => f.id === id);
  if (!fixture) return id;
  const [x, y] = fixture.corner, [w, d] = fixture.size, room = plan.rooms.findIndex(r => insideOutline(x + w / 2, y + d / 2, r.corners)), word = counted(fixtureNames[lang][fixture.kind], 0);
  return room < 0 ? word : `${word} ${ar ? 'في' : 'in'} ${name(room)}`;
}

/** In Arabic, verbs and pronouns follow the thing they are about: a window, a room and a washbasin are feminine. */
export function isFeminine(plan: Plan, id: string): boolean {
  const fixture = plan.fixtures.find(f => f.id === id);
  return fixture ? ['basin', 'kitchen-sink'].includes(fixture.kind) : !plan.doors.some(d => d.id === id);
}
