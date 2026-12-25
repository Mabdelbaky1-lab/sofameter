import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeOf } from './derive.ts';
import { explain } from './messages.ts';
import { box, door, fixture, plan, room, someHomes, window } from './testing.ts';
import type { IssueCode, Plan, RoomUse } from './types.ts';
import { describe, fixtureNames, isFeminine, LANGS, roomName, sideNames, useNames } from './words.ts';

/** A house with a yard: a front door, a back door, a gate, and doors to the yard and to a balcony. */
const villa = (more: Partial<Plan> = {}): Plan => plan({
  walls: { outer: 15, inner: 10 },
  rooms: [room('living', box(0, 0, 500, 400), { use: 'living' }), room('kitchen', box(510, 0, 800, 400), { use: 'kitchen' }), room('yard', box(0, 415, 500, 700), { use: 'courtyard' }), room('high', box(815, 0, 1000, 400), { use: 'balcony' })],
  doors: [
    door('main', [0, 100], [0, 200]), door('back', [600, 400], [685, 400]), door('between', [500, 50], [500, 140], { opens: 'east' }),
    door('garden', [200, 400], [380, 400], { kind: 'slide' }), door('gate', [300, 700], [410, 700]), door('up', [800, 50], [800, 230], { kind: 'slide' }),
  ],
  windows: [window('view', [100, 0], [250, 0])],
  ...more,
});

test('doors are called what people at home call them', () => {
  const names = (p: Plan) => homeOf(p).doors.map(d => [d.id, d.names.en, d.names.ar]);
  assert.deepEqual(names(villa()), [
    ['main', 'Front door', 'باب البيت'], ['back', 'Kitchen to outside', 'بين المطبخ والخارج'], ['between', 'Kitchen door', 'باب المطبخ'],
    ['garden', 'Courtyard door', 'باب الحوش'], ['gate', 'Courtyard gate', 'باب الشارع'], ['up', 'Balcony door', 'باب الشرفة'],
  ]);
  assert.deepEqual(homeOf(villa()).windows.map(w => w.names), [{ en: 'Living room window', ar: 'نافذة الصالة' }]);
});

test('typing a clear width changes no name and does not move the start of the walk', () => {
  const before = homeOf(villa());
  for (const id of ['back', 'gate', 'main']) {
    const after = homeOf(villa({ doors: villa().doors.map(d => (d.id === id ? { ...d, clearWidth: 74 } : d)) }));
    assert.deepEqual([after.doors.map(d => d.names), after.start], [before.doors.map(d => d.names), before.start], id);
  }
  assert.deepEqual(before.start, { position: [0.6, 1.5], yaw: -90 });
  // also when the back door was drawn before the front door
  assert.deepEqual(homeOf(villa({ doors: [...villa().doors].reverse() })).start, before.start);
  // a house that is only entered over its yard: the walk starts at the gate, and at the same one of two gates
  const doors = [...villa().doors.filter(d => d.id !== 'main' && d.id !== 'back'), door('second', [50, 700], [150, 700])], starts = [doors, doors.map(d => (d.id === 'second' ? { ...d, clearWidth: 88 } : d))].map(d => homeOf(villa({ doors: d })).start);
  assert.deepEqual(starts, [{ position: [3.55, 6.4], yaw: 0 }, { position: [3.55, 6.4], yaw: 0 }]);
});

test('a door is named after the room behind it, not after the room that people pass through', () => {
  const uses = (left: RoomUse, right: RoomUse) => homeOf(plan({ rooms: [room('a', box(0, 0, 300, 300), { use: left }), room('b', box(310, 0, 600, 300), { use: right })], doors: [door('d', [300, 100], [300, 190])] })).doors[0].names;
  assert.deepEqual([uses('entrance', 'living').en, uses('hall', 'entrance').ar, uses('living', 'hall').en, uses('guest', 'entrance').ar], ['Living room door', 'باب الممر', 'Living room door', 'باب المجلس']);
  // the maid's room lies behind the laundry, and a small kitchen behind the majlis
  assert.deepEqual([uses('laundry', 'bedroom').en, uses('kitchen', 'laundry').en, uses('guest', 'kitchen').ar, uses('storage', 'bathroom').en], ['Bedroom door', 'Laundry door', 'باب المطبخ', 'Bathroom door']);
});

test('every door and every window has a name of its own, so that people can choose one from a list', () => {
  const both = (p: Plan) => { const home = homeOf(p); return [...home.doors, ...home.windows].map(o => [o.id, o.names.en, o.names.ar]); };
  const wide = villa({ rooms: villa().rooms.map(r => (r.id === 'yard' ? { ...r, corners: box(0, 415, 800, 700) } : r)) });
  // two doors to the yard: their rooms tell them apart
  assert.deepEqual(both(wide).slice(1, 5), [
    ['back', 'Kitchen to courtyard', 'بين المطبخ والحوش'], ['between', 'Kitchen door', 'باب المطبخ'], ['garden', 'Living room to courtyard', 'بين الصالة والحوش'], ['gate', 'Courtyard gate', 'باب الشارع'],
  ]);
  // what still has the same name is counted, as rooms are
  const more = villa({ doors: [...villa().doors, door('small', [50, 700], [140, 700]), door('second', [500, 250], [500, 340])], windows: [window('left', [50, 0], [150, 0]), window('right', [250, 0], [350, 0])] });
  assert.deepEqual(both(more).filter(([id]) => ['between', 'gate', 'small', 'second', 'left', 'right'].includes(id)), [
    ['between', 'Kitchen door 1', 'باب المطبخ 1'], ['gate', 'Courtyard gate 1', 'باب الشارع 1'], ['small', 'Courtyard gate 2', 'باب الشارع 2'], ['second', 'Kitchen door 2', 'باب المطبخ 2'],
    ['left', 'Living room window 1', 'نافذة الصالة 1'], ['right', 'Living room window 2', 'نافذة الصالة 2'],
  ]);
  const say = (id: string) => LANGS.map(lang => describe(more, id, lang).replace(/[\u2068\u2069]/g, ''));
  assert.deepEqual([say('small'), say('second'), say('right')], [['courtyard gate 2', 'باب الشارع رقم 2'], ['door 2 between “Living room” and “Kitchen”', 'الباب رقم 2 بين «الصالة» و«المطبخ»'], ['window 2 of “Living room”', 'النافذة رقم 2 في «الصالة»']]);

  for (const [where, home] of someHomes(200)) for (const lang of LANGS) for (const list of [homeOf(home).doors, homeOf(home).windows]) {
    const names = list.map(o => o.names[lang]);
    assert.equal(new Set(names).size, names.length, `${where}: ${names.join(', ')}`);
  }
});

test('the front door is the door from the yard, when the house is only entered over the yard', () => {
  const p = villa({ rooms: villa().rooms.map(r => (r.id === 'kitchen' ? { ...r, use: 'entrance' } : r.id === 'yard' ? { ...r, corners: box(0, 415, 800, 700) } : r)), doors: villa().doors.filter(d => d.id !== 'main') });
  assert.deepEqual(homeOf(p).doors.map(d => [d.id, d.names.en, d.names.ar]).filter(([id]) => ['back', 'garden', 'gate'].includes(id)), [['back', 'Front door', 'باب البيت'], ['garden', 'Courtyard door', 'باب الحوش'], ['gate', 'Courtyard gate', 'باب الشارع']]);
  assert.deepEqual(LANGS.map(lang => describe(p, 'back', lang)), ['the front door', 'باب البيت']);
});

test('sentences use the same words as buttons', () => {
  const say = (id: string) => LANGS.map(lang => describe(villa(), id, lang).replace(/[\u2068\u2069]/g, ''));
  assert.deepEqual(say('main'), ['the front door', 'باب البيت']);
  assert.deepEqual(say('gate'), ['the courtyard gate', 'باب الشارع']);
  assert.deepEqual(say('back'), ['the door from “Kitchen” to the outside', 'الباب بين «المطبخ» والخارج']);
  assert.deepEqual(say('garden'), ['the door between “Living room” and “Courtyard”', 'الباب بين «الصالة» و«الحوش»']);
  // a second door of the same room is not counted together with the front door
  const side = villa({ doors: [...villa().doors, door('side', [0, 300], [0, 385])] });
  assert.deepEqual(['main', 'side'].map(id => describe(side, id, 'en').replace(/[\u2068\u2069]/g, '')), ['the front door', 'the door from “Living room” to the outside']);
  // a window between the house and the yard belongs to the house, one in the wall around the yard to the yard
  const p = villa({ windows: [window('inner', [50, 400], [150, 400]), window('outer', [50, 700], [150, 700])] });
  assert.deepEqual(['inner', 'outer'].map(id => describe(p, id, 'en').replace(/[\u2068\u2069]/g, '')), ['the window of “Living room”', 'the window of “Courtyard”']);
  assert.deepEqual(homeOf(p).windows.map(w => [w.names.en, w.names.ar]), [['Living room window', 'نافذة الصالة'], ['Courtyard window', 'نافذة الحوش']]);
  // the same when the yard lies on the other side
  const north = plan({ rooms: [room('yard', box(0, 0, 500, 285), { use: 'courtyard' }), room('living', box(0, 300, 500, 700), { use: 'living' })], windows: [window('inner', [50, 300], [150, 300])] });
  assert.deepEqual([homeOf(north).windows[0].names.en, describe(north, 'inner', 'en').replace(/[\u2068\u2069]/g, '')], ['Living room window', 'the window of “Living room”']);
});

test('a room keeps the name that was typed, and a name in the other writing direction keeps its own order inside a longer one', () => {
  const named = villa({ rooms: villa().rooms.map(r => (r.id === 'kitchen' ? { ...r, name: 'مطبخ أمي 2' } : r.id === 'high' ? { ...r, name: 'Roof (small)' } : r)) }), doors = homeOf(named).doorsById;
  assert.deepEqual([roomName(named, 'kitchen', 'en'), doors.get('back')!.names.en, doors.get('up')!.names.ar], ['مطبخ أمي 2', '\u2068مطبخ أمي 2\u2069 to outside', 'باب \u2068Roof (small)\u2069']);
  assert.deepEqual([doors.get('back')!.names.ar, doors.get('up')!.names.en], ['بين مطبخ أمي 2 والخارج', 'Roof (small) door']);
  // in the middle of a longer name only what somebody typed keeps its capital letter
  const twoWays = (name?: string) => homeOf(plan({
    rooms: [room('living', box(0, 0, 300, 300), { use: 'living' }), room('kitchen', box(310, 0, 600, 300), { use: 'kitchen', name }), room('dining', box(610, 0, 900, 300), { use: 'dining' })],
    doors: [door('left', [300, 100], [300, 190]), door('right', [600, 100], [600, 190])],
  })).doors.map(d => d.names.en);
  assert.deepEqual([twoWays(undefined), twoWays('Show kitchen')], [['Living room to kitchen', 'Dining room to kitchen'], ['Living room to Show kitchen', 'Dining room to Show kitchen']]);
});

test('the Arabic follows the gender of the thing', () => {
  const p = villa({ fixtures: [fixture('wc', 'toilet', [510, 0], [40, 68], 'north'), fixture('basin', 'basin', [560, 0], [60, 48], 'north'), fixture('rain', 'shower', [630, 0], [90, 90], 'north'), fixture('tub', 'bathtub', [510, 300], [70, 100], 'west'), fixture('sink', 'kitchen-sink', [600, 100], [80, 60], 'north')] });
  const feminine = (ids: string[]) => ids.filter(id => isFeminine(p, id));
  assert.deepEqual(feminine(['wc', 'basin', 'rain', 'tub', 'sink', 'view', 'main', 'living']), ['basin', 'sink', 'view', 'living']);
  assert.match(explain({ code: 'fixture-outside', level: 'error', ids: ['rain'] }, p, 'ar').replace(/[\u2068\u2069]/g, ''), /^الشاور في «المطبخ» ليس بالكامل داخل الغرفة\. حرّكه\.$/);
});

test('one word for one thing: none of the words that were given up is left', () => {
  // the type makes sure that no sentence is forgotten here
  const codes: Record<IssueCode, 1> = {
    'not-json': 1, 'too-big': 1, 'not-a-plan': 1, 'no-version': 1, 'newer-version': 1, missing: 1, 'wrong-type': 1, 'not-whole': 1, 'out-of-range': 1, 'unknown-choice': 1, 'unknown-field': 1,
    'bad-id': 1, 'duplicate-id': 1, 'too-many': 1, 'more-problems': 1, 'no-rooms': 1, 'outline-corners': 1, 'outline-slanted': 1, 'outline-crosses': 1, 'room-small': 1, 'rooms-overlap': 1,
    'wall-thin': 1, 'home-large': 1, 'room-closed': 1, 'outdoor-open': 1, 'opening-slanted': 1, 'opening-off-wall': 1, 'opening-past-end': 1, 'opening-width': 1, 'openings-overlap': 1,
    'opening-high': 1, 'opening-over-yard': 1, 'window-flat': 1, 'window-inside': 1, 'door-direction': 1, 'clear-wide': 1, 'typed-lost': 1, 'clear-lost': 1, 'check-off': 1, 'fixture-outside': 1, 'fixtures-overlap': 1,
    'start-outside': 1, 'left-out': 1, 'unknown-item': 1, 'unknown-material': 1, 'unknown-surface': 1, 'bad-picture': 1,
  };
  const p = villa(), all = LANGS.flatMap(lang => [
    ...Object.values(useNames[lang]), ...Object.values(fixtureNames[lang]), ...Object.values(sideNames[lang]), ...[...p.doors, ...p.windows, ...p.rooms].map(o => describe(p, o.id, lang)),
    ...homeOf(p).doors.map(d => d.names[lang]), ...(Object.keys(codes) as IssueCode[]).map(code => explain({ code, level: 'error', ids: ['living', 'kitchen'] }, p, lang)),
  ]);
  assert.ok(all.length > 150);
  for (const text of all) assert.doesNotMatch(text, OLD_WORDS, text);
});
/** What the page said before. The same things now have the words that people in Riyadh use. */
const OLD_WORDS = /منزل|غرفة المعيشة|تلفاز|بمفصلات|منزلق|الباب الخارجي|كابينة|المرحاض|hallway|guest lounge|outside door|study/i;
