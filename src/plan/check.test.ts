import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, checkPlan, explain, homeOf, type Issue, type Plan, type PlanRoom, type Point } from './index.ts';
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
  assert.equal(words(issue, p, 'ar'), 'يوجد تداخل بمقدار 20 سم بين «المطبخ» و«صالة». حرّك أحد المكانين أو صغّره.');
  // only two corners, and one room inside another
  assert.equal(find(plan({ rooms: [room('a', box(0, 0, 300, 300)), room('b', box(295, 293, 600, 600))] }), 'rooms-overlap').data?.size, 5);
  assert.ok(codes(plan({ rooms: [room('a', box(0, 0, 500, 500)), room('b', box(100, 100, 300, 300))] })).includes('rooms-overlap'));
});

test('a room that is too small or has no proper outline', () => {
  const small = plan({ rooms: [room('a', box(0, 0, 400, 45))] });
  assert.equal(words(find(small, 'room-small'), small), '“Room” is only 45 cm wide. A room needs at least 60 cm.');
  assert.deepEqual([59, 60].map(cm => codes(plan({ rooms: [room('a', box(0, 0, 400, cm))] }))), [['room-small'], []]);
  assert.ok(codes(plan({ rooms: [room('a', [[0, 0], [400, 0]])] })).includes('outline-corners'));
  const slanted = plan({ rooms: [room('a', [[0, 0], [400, 0], [380, 300], [0, 300]])] });
  assert.match(words(find(slanted, 'outline-slanted'), slanted), /from 400, 0 to 380, 300/);
  const eight: Point[] = [[0, 0], [300, 0], [300, 200], [100, 200], [100, 100], [400, 100], [400, 300], [0, 300]];
  assert.ok(codes(plan({ rooms: [room('a', eight)] })).includes('outline-crosses'));
  // two squares that touch at one corner only
  const touching: Point[] = [[0, 0], [200, 0], [200, 400], [400, 400], [400, 200], [0, 200]];
  assert.ok(codes(plan({ rooms: [room('a', touching)] })).includes('outline-crosses'));
  // a small room can be drawn, so everything else is said as well; a broken outline comes first
  const doors = [door('d', [150, 200], [240, 200])];
  assert.deepEqual([small, slanted].map(p => codes({ ...p, doors })), [['room-small', 'opening-off-wall'], ['outline-slanted']]);
});

test('a wall that is too thin, between two rooms and inside one', () => {
  const thin = plan({ rooms: [room('a', box(0, 0, 300, 300), { use: 'study' }), room('b', box(303, 0, 600, 300), { use: 'laundry' })] });
  assert.match(words(find(thin, 'wall-thin'), thin), /The wall between “Office” and “Laundry” is only 3 cm thick/);
  const between = (gap: number) => codes(plan({ rooms: [room('a', box(0, 0, 300, 300)), room('b', box(300 + gap, 0, 700, 300))] })).filter(c => c === 'wall-thin').length;
  assert.deepEqual([1, 4, 5].map(between), [1, 1, 0], 'a wall of 5 cm is a wall');
  const slot: Point[] = [[0, 0], [600, 0], [600, 400], [302, 400], [302, 100], [300, 100], [300, 400], [0, 400]];
  const inside = plan({ rooms: [room('a', slot)] });
  assert.match(words(find(inside, 'wall-thin'), inside), /A wall inside “Room” is only 2 cm thick/);
  // rooms that touch are one open space, not a mistake
  assert.deepEqual(codes(plan({ rooms: [room('a', box(0, 0, 300, 300)), room('b', box(300, 0, 600, 300))] })), []);
});

test('a home that is far too large, for example in millimetres', () => {
  const big = plan({ rooms: [room('a', box(0, 0, 4000, 3000)), room('b', box(4010, 0, 8000, 3000))] });
  assert.match(words(find(big, 'home-large'), big), /typed in millimetres\?/);
  // 60 m with the walls are allowed, along both directions and wherever the drawing begins
  const wide = (cm: number, turned: boolean, at: number) => { const corners = turned ? box(0, at, 400, at + cm) : box(at, 0, at + cm, 400); return codes(plan({ walls: { outer: 20, inner: 10 }, rooms: [room('a', corners)] })).includes('home-large'); };
  for (const turned of [false, true]) for (const at of [0, 500, -3000]) assert.deepEqual([5960, 5961].map(cm => wide(cm, turned, at)), [false, true], `${turned}, from ${at}`);
});

test('too many things', () => {
  const rooms = Array.from({ length: 61 }, (_, i) => room(`r${i}`, box((i % 10) * 110, Math.floor(i / 10) * 110, (i % 10) * 110 + 100, Math.floor(i / 10) * 110 + 100)));
  assert.deepEqual(codes(plan({ rooms })), ['too-many']);
  // the corners of all rooms together
  const round = (corners: number): PlanRoom => room(`r${corners}`, Array.from({ length: corners }, (): Point => [0, 0]));
  const many = (last: number) => checkPlan(plan({ rooms: [...Array.from({ length: LIMITS.allCorners / LIMITS.corners - 1 }, () => round(LIMITS.corners)), round(last)] })).filter(i => i.path === 'rooms[].corners').map(i => i.data);
  assert.deepEqual([many(LIMITS.corners), many(LIMITS.corners + 1)], [[], [{ count: LIMITS.allCorners + 1, max: LIMITS.allCorners }]]);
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
  const hall = plan({ rooms: [room('a', box(0, 0, 1200, 300))] }), isRefused = (more: Partial<Plan>) => codes(add(hall, more)).includes('opening-width');
  assert.deepEqual([49, 50, 600, 601].map(cm => isRefused({ doors: [door('d', [100, 0], [100 + cm, 0])] })), [true, false, false, true]);
  assert.deepEqual([19, 20, 1000, 1001].map(cm => isRefused({ windows: [window('w', [100, 0], [100 + cm, 0])] })), [true, false, false, true]);
  const high = add(base, { windows: [window('w', [100, 0], [200, 0], { top: 300 })] });
  assert.equal(words(find(high, 'opening-high'), high), 'The window of “Kitchen” reaches 300 cm high, but the ceiling is at 270 cm.');
  assert.deepEqual([270, 271].map(top => codes(add(base, { windows: [window('w', [100, 0], [200, 0], { top })] })).includes('opening-high')), [false, true], 'up to the ceiling');
  assert.ok(codes(add(base, { windows: [window('w', [100, 0], [200, 0], { sill: 200, top: 190 })] })).includes('window-flat'));
  const low = add(base, { rooms: [{ ...base.rooms[0], ceiling: 205 }, base.rooms[1]] });
  assert.ok(codes(low).includes('opening-high'), 'the lower of the two ceilings counts');
});

test('a gate that leaves no wall above it', () => {
  const base = twoRooms(), garden = door('garden', [600, 250], [420, 250], { kind: 'slide', height: 245 });
  const gated = (height: number, yard: Partial<PlanRoom> = {}, parts: Partial<Plan> = {}): Plan =>
    add(base, { rooms: [...base.rooms, room('yard', box(0, 275, 700, 700), { use: 'courtyard', ...yard })], doors: [base.doors[0], garden, door('gate', [100, 700], [220, 700], { height })], ...parts });
  // the wall around a yard is 240 cm high; the door to the yard stands in the wall of the house and may be higher
  assert.deepEqual(codes(gated(230)), []);
  const p = gated(235), issue = find(p, 'opening-over-yard');
  assert.deepEqual([issue.level, issue.ids, codes(p).length], ['warning', ['gate'], 1]);
  assert.equal(words(issue, p), 'The courtyard gate reaches 235 cm high, but the wall around the courtyard is only 240 cm high. Make it 230 cm or lower, so that some wall stays above it.');
  assert.equal(words(issue, p, 'ar'), 'باب الشارع: الارتفاع يصل إلى 235 سم، بينما ارتفاع سور الحوش 240 سم فقط. اجعل الارتفاع 230 سم أو أقل، ليبقى جزء من السور في الأعلى.');
  // a yard with a wall height of its own, and a house that is lower than that
  assert.deepEqual([codes(gated(170, { ceiling: 180 })), codes(gated(171, { ceiling: 180 })), codes(gated(250, { ceiling: 300 })), codes(gated(261, { ceiling: 300 }))], [[], ['opening-over-yard'], [], ['opening-over-yard']]);
  // a window in that wall
  const view = gated(210, {}, { windows: [window('view', [400, 700], [500, 700], { top: 236 })] });
  assert.match(words(find(view, 'opening-over-yard'), view), /^The window of “Courtyard” reaches 236 cm high, but the wall around the courtyard is only 240 cm high\./);
});

test('two openings in the same place', () => {
  const base = twoRooms();
  const p = add(base, { windows: [window('a', [50, 0], [150, 0]), window('b', [140, -25], [240, -25])] });
  assert.deepEqual(find(p, 'openings-overlap').ids, ['a', 'b']);
  const beside = [window('a', [50, 0], [150, 0]), window('b', [150, 0], [240, 0])];
  for (const windows of [beside, [...beside].reverse()]) assert.deepEqual(codes(add(base, { windows })), []);
});

test('a window between two rooms is a question, not an error', () => {
  const p = add(twoRooms(), { windows: [window('w', [310, 180], [310, 240])] });
  const issue = find(p, 'window-inside');
  assert.equal(issue.level, 'warning');
  assert.equal(words(issue, p), 'There is a window between “Kitchen” and “Living room”. Was a door meant, or a window in an outer wall?');
  assert.equal(words(issue, p, 'ar'), 'توجد نافذة بين «المطبخ» و«الصالة». هل المقصود باب، أم نافذة في جدار خارجي؟');
});

test('a room without a door', () => {
  const base = twoRooms();
  const closed = add(base, { doors: [base.doors[1]] });
  assert.deepEqual(find(closed, 'room-closed').ids, ['left']);
  // most rooms have a masculine name in Arabic and some a feminine one, so the sentence fits both
  assert.equal(words(find(closed, 'room-closed'), closed, 'ar'), 'لا يمكن الدخول إلى «المطبخ»: لا يوجد باب يربط هذا المكان ببقية البيت.');
  // its own door to the outside is enough
  assert.deepEqual(codes(add(base, { doors: [base.doors[1], door('own', [50, 250], [150, 250])] })), []);
  // a door between two rooms does not lead into the home when neither has one to the outside
  const apart = plan({ rooms: [room('a', box(0, 0, 300, 300)), room('b', box(310, 0, 600, 300)), room('c', box(700, 0, 1000, 300))], doors: [door('between', [300, 100], [300, 190]), door('own', [800, 0], [890, 0])] });
  assert.deepEqual(checkPlan(apart).map(i => [i.code, ...i.ids]), [['room-closed', 'a'], ['room-closed', 'b']]);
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
