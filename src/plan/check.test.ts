import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPlan, explain, homeOf, type Issue, type Plan, type Point } from './index.ts';
import { box, door, fixture, plan, randomHome, room, twoRooms, window } from './testing.ts';

const codes = (p: Plan) => checkPlan(p).map(i => i.code);
const find = (p: Plan, code: string): Issue => {
  const issue = checkPlan(p).find(i => i.code === code);
  assert.ok(issue, `${code} was expected, found: ${codes(p).join(', ') || 'nothing'}`);
  return issue;
};
const add = (base: Plan, parts: Partial<Plan>): Plan => ({ ...base, ...parts });
/** The sentence without the invisible marks around names. */
const words = (i: Issue, p: Plan, lang: 'en' | 'ar' = 'en') => explain(i, p, lang).replace(/[\u2066-\u2069]/g, '');

test('a sound plan has no problems', () => {
  assert.deepEqual(checkPlan(twoRooms()), []);
  for (let seed = 1; seed <= 200; seed++) {
    const errors = checkPlan(randomHome(seed)).filter(i => i.level === 'error');
    assert.deepEqual(errors, [], `seed ${seed}`);
  }
});

test('rooms that overlap', () => {
  const p = add(twoRooms(), { rooms: [room('left', box(0, 0, 300, 250), { use: 'kitchen' }), room('right', box(280, 0, 700, 250), { name: 'صالة' })] });
  const issue = find(p, 'rooms-overlap');
  assert.equal(issue.level, 'error');
  assert.deepEqual(issue.ids, ['left', 'right']);
  assert.equal(words(issue, p), '“Kitchen” and “صالة” overlap by 20 cm. Move one of them or make it smaller.');
  assert.equal(words(issue, p, 'ar'), '«المطبخ» و«صالة» متداخلتان بمقدار 20 سم. حرّك إحداهما أو صغّرها.');
  // one room inside another
  assert.ok(codes(plan({ rooms: [room('a', box(0, 0, 500, 500)), room('b', box(100, 100, 300, 300))] })).includes('rooms-overlap'));
});

test('a room that is too small or has no proper outline', () => {
  const small = plan({ rooms: [room('a', box(0, 0, 400, 45))] });
  assert.equal(words(find(small, 'room-small'), small), '“Room” is only 45 cm wide. A room needs at least 60 cm.');
  assert.ok(codes(plan({ rooms: [room('a', [[0, 0], [400, 0]])] })).includes('outline-corners'));
  const slanted = plan({ rooms: [room('a', [[0, 0], [400, 0], [380, 300], [0, 300]])] });
  assert.match(words(find(slanted, 'outline-slanted'), slanted), /from 400, 0 to 380, 300/);
  const eight: Point[] = [[0, 0], [300, 0], [300, 200], [100, 200], [100, 100], [400, 100], [400, 300], [0, 300]];
  assert.ok(codes(plan({ rooms: [room('a', eight)] })).includes('outline-crosses'));
  // two squares that touch at one corner only
  const touching: Point[] = [[0, 0], [200, 0], [200, 400], [400, 400], [400, 200], [0, 200]];
  assert.ok(codes(plan({ rooms: [room('a', touching)] })).includes('outline-crosses'));
});

test('a wall that is too thin, between two rooms and inside one', () => {
  const thin = plan({ rooms: [room('a', box(0, 0, 300, 300), { use: 'study' }), room('b', box(303, 0, 600, 300), { use: 'laundry' })] });
  assert.match(words(find(thin, 'wall-thin'), thin), /The wall between “Study” and “Laundry” is only 3 cm thick/);
  const slot: Point[] = [[0, 0], [600, 0], [600, 400], [302, 400], [302, 100], [300, 100], [300, 400], [0, 400]];
  const inside = plan({ rooms: [room('a', slot)] });
  assert.match(words(find(inside, 'wall-thin'), inside), /A wall inside “Room” is only 2 cm thick/);
  // rooms that touch are one open space, not a mistake
  assert.deepEqual(codes(plan({ rooms: [room('a', box(0, 0, 300, 300)), room('b', box(300, 0, 600, 300))] })), []);
});

test('a home that is far too large, for example in millimetres', () => {
  const big = plan({ rooms: [room('a', box(0, 0, 4000, 3000)), room('b', box(4010, 0, 8000, 3000))] });
  assert.match(words(find(big, 'home-large'), big), /typed in millimetres\?/);
});

test('too many things', () => {
  const rooms = Array.from({ length: 61 }, (_, i) => room(`r${i}`, box((i % 10) * 110, Math.floor(i / 10) * 110, (i % 10) * 110 + 100, Math.floor(i / 10) * 110 + 100)));
  assert.deepEqual(codes(plan({ rooms })), ['too-many']);
});

test('doors and windows that are not on a wall', () => {
  const base = twoRooms();
  const off = add(base, { doors: [door('d', [150, 100], [240, 100])] });
  assert.match(words(find(off, 'opening-off-wall'), off), /^Door 1 does not sit on a wall\. Drag it onto one\.$/);
  const past = add(base, { doors: [door('d', [310, 200], [310, 290])] });
  assert.ok(codes(past).includes('opening-past-end'));
  const across = add(base, { windows: [window('w', [250, 0], [360, 0])] });
  assert.ok(codes(across).includes('opening-past-end'), 'a window may not run across the wall between two rooms');
  const slanted = add(base, { windows: [window('w', [100, 0], [200, 10])] });
  assert.ok(codes(slanted).includes('opening-slanted'));
  const point = add(base, { windows: [window('w', [100, 0], [100, 0])] });
  assert.ok(codes(point).includes('opening-slanted'));
  // anywhere inside the wall is fine: on either face or in the middle
  for (const y of [0, -1, -12, -24, -25]) assert.deepEqual(codes(add(base, { windows: [window('w', [100, y], [200, y])] })), [], `y = ${y}`);
  for (const y of [1, -26]) assert.ok(codes(add(base, { windows: [window('w', [100, y], [200, y])] })).includes('opening-off-wall'), `y = ${y}`);
});

test('openings with impossible sizes', () => {
  const base = twoRooms();
  assert.ok(codes(add(base, { doors: [door('d', [310, 50], [310, 80])] })).includes('opening-width'));
  const high = add(base, { windows: [window('w', [100, 0], [200, 0], { top: 300 })] });
  assert.equal(words(find(high, 'opening-high'), high), 'The window of “Kitchen” reaches 300 cm high, but the ceiling is at 270 cm.');
  assert.ok(codes(add(base, { windows: [window('w', [100, 0], [200, 0], { sill: 200, top: 190 })] })).includes('window-flat'));
  const low = add(base, { rooms: [{ ...base.rooms[0], ceiling: 205 }, base.rooms[1]] });
  assert.ok(codes(low).includes('opening-high'), 'the lower of the two ceilings counts');
});

test('two openings in the same place', () => {
  const base = twoRooms();
  const p = add(base, { windows: [window('a', [50, 0], [150, 0]), window('b', [140, -25], [240, -25])] });
  assert.deepEqual(find(p, 'openings-overlap').ids, ['a', 'b']);
  assert.deepEqual(codes(add(base, { windows: [window('a', [50, 0], [150, 0]), window('b', [150, 0], [240, 0])] })), []);
});

test('a window between two rooms is a question, not an error', () => {
  const p = add(twoRooms(), { windows: [window('w', [310, 180], [310, 240])] });
  const issue = find(p, 'window-inside');
  assert.equal(issue.level, 'warning');
  assert.equal(words(issue, p), 'There is a window between “Kitchen” and “Living room”. Was a door meant, or a window in an outer wall?');
  assert.equal(words(issue, p, 'ar'), 'توجد نافذة بين «المطبخ» و«غرفة المعيشة». هل المقصود باب، أم نافذة في جدار خارجي؟');
});

test('a room without a door', () => {
  const base = twoRooms();
  const closed = add(base, { doors: [base.doors[1]] });
  assert.deepEqual(find(closed, 'room-closed').ids, ['left']);
  // its own door to the outside is enough
  assert.deepEqual(codes(add(base, { doors: [base.doors[1], door('own', [50, 250], [150, 250])] })), []);
  // rooms that are open to each other need no door
  assert.deepEqual(codes(plan({ rooms: [room('a', box(0, 0, 300, 300)), room('b', box(300, 0, 600, 300))] })), []);
});

test('balconies belong at the outer face of the wall', () => {
  const base = twoRooms();
  const right = add(base, { rooms: [...base.rooms, room('out', box(100, 275, 300, 400), { use: 'balcony' })], doors: [...base.doors, door('b', [150, 250], [250, 250], { kind: 'slide' })] });
  assert.deepEqual(codes(right), []);
  // further away or nearer: the wall behind the balcony becomes thicker or thinner
  for (const top of [262, 290, 310]) assert.deepEqual(codes(add(right, { rooms: [...base.rooms, room('out', box(100, top, 300, 400), { use: 'balcony' })] })), [], `${top}`);
  const thin = add(right, { rooms: [...base.rooms, room('out', box(100, 253, 300, 400), { use: 'balcony' })] });
  assert.ok(codes(thin).includes('wall-thin'));
  const open = add(base, { rooms: [...base.rooms, room('out', box(0, 250, 200, 400), { use: 'terrace' })], doors: base.doors.slice(0, 1) });
  assert.match(words(find(open, 'outdoor-open'), open), /There is no wall between “Kitchen” and “Terrace”\. Leave a gap of 25 cm/);
});

test('a door that is half on the balcony', () => {
  const base = twoRooms();
  const p = add(base, { rooms: [...base.rooms, room('out', box(100, 275, 300, 400), { use: 'balcony' })], doors: [door('b', [50, 250], [150, 250])] });
  assert.ok(codes(p).includes('opening-past-end'));
});

test('a door that opens along its own wall', () => {
  const base = twoRooms();
  const p = add(base, { doors: [{ ...base.doors[0], opens: 'north' }, base.doors[1]] });
  assert.equal(find(p, 'door-direction').level, 'warning');
});

test('fixtures and the start point', () => {
  const base = twoRooms();
  const out = add(base, { fixtures: [fixture('wc', 'toilet', [280, 0], [40, 68], 'north')] });
  assert.match(words(find(out, 'fixture-outside'), out), /The toilet.* is not completely inside a room/);
  assert.ok(codes(add(base, { fixtures: [fixture('a', 'toilet', [0, 0], [40, 68], 'north'), fixture('b', 'basin', [30, 0], [60, 48], 'north')] })).includes('fixtures-overlap'));
  assert.ok(codes(add(base, { start: { at: [305, 100], look: 0 } })).includes('start-outside'));
  // a fixture may cross the border between two open rooms only if one room holds it completely
  assert.deepEqual(codes(add(base, { fixtures: [fixture('wc', 'toilet', [0, 0], [40, 68], 'north')], start: { at: [500, 100], look: 90 } })), []);
});

test('a message says which window or fixture is meant, and the Arabic follows its gender', () => {
  const base = twoRooms(), say = (p: Plan, code: string, lang: 'en' | 'ar') => words(find(p, code), p, lang);
  const two = add(base, { windows: [window('one', [20, 0], [120, 0]), window('two', [160, 0], [260, 0], { top: 290 })] });
  assert.match(say(two, 'opening-high', 'en'), /^Window 2 of “Kitchen” reaches 290 cm high/);
  assert.match(say(two, 'opening-high', 'ar'), /^النافذة رقم 2 في «المطبخ»/);
  const off = (kind: 'door' | 'window') => add(base, kind === 'door' ? { doors: [...base.doors, door('off', [50, 150], [140, 150])] } : { windows: [window('off', [50, 150], [140, 150])] });
  assert.match(say(off('door'), 'opening-off-wall', 'ar'), /^الباب رقم \d ليس على جدار\. اسحبه /);
  assert.match(say(off('window'), 'opening-off-wall', 'ar'), /^النافذة رقم 1 ليست على جدار\. اسحبها /);
  const wet = add(base, { fixtures: [fixture('a', 'toilet', [0, 0], [40, 68], 'north'), fixture('b', 'basin', [30, 0], [60, 48], 'north'), fixture('c', 'basin', [-20, 200], [60, 48], 'west')] });
  assert.equal(say(wet, 'fixtures-overlap', 'en'), 'The toilet in “Kitchen” and the washbasin in “Kitchen” are in the same place. Move one of them.');
  assert.match(say(wet, 'fixtures-overlap', 'ar'), /حرّك أحدهما\.$/);
  assert.match(say(wet, 'fixture-outside', 'ar'), /^المغسلة في «المطبخ» ليست بالكامل داخل الغرفة\. حرّكها\.$/);
});

test('every problem can be told in both languages, and a broken plan can still be drawn', () => {
  const base = twoRooms();
  const broken: Plan[] = [
    plan({}),
    plan({ rooms: [room('a', box(0, 0, 400, 45)), room('b', box(100, 10, 500, 300)), room('c', box(502, 10, 800, 300), { use: 'terrace' })], doors: [door('x', [0, 0], [30, 0]), door('y', [900, 900], [990, 900])] }),
    add(base, { windows: [window('w', [100, 0], [200, 0], { top: 300 }), window('v', [120, 0], [220, 0], { sill: 205 })] }),
  ];
  for (const p of broken) {
    assert.ok(checkPlan(p).length > 0);
    for (const issue of checkPlan(p)) for (const lang of ['en', 'ar'] as const) {
      const text = explain(issue, p, lang);
      assert.ok(text.length > 15, text);
      assert.doesNotMatch(text, /undefined|NaN|something|Infinity|عنصر/, text);
    }
    assert.doesNotThrow(() => homeOf(p));
  }
});
