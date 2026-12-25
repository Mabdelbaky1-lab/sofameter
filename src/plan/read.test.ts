import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanText, explain, LIMITS, readPlan, writePlan, type Issue } from './index.ts';
import { box, twoRooms } from './testing.ts';

const file = (parts: Record<string, unknown> = {}) => ({ format: 'home-plan', version: 1, rooms: [{ use: 'living', corners: box(0, 0, 400, 300) }], ...parts });
const codes = (issues: Issue[]) => issues.map(i => i.code);
const only = (source: unknown) => { const r = readPlan(source); assert.equal(r.issues.length, 1, JSON.stringify(r.issues)); return { ...r.issues[0], plan: r.plan }; };

test('reads a short file written by hand and fills in the rest', () => {
  const { plan, issues } = readPlan(JSON.stringify(file({
    name: 'بيت الواحة',
    doors: [{ from: [100, 300], to: [190, 300] }],
    windows: [{ from: [50, 0], to: [150, 0] }],
    fixtures: [{ kind: 'basin', corner: [0, 0], size: [60, 48] }],
  })));
  assert.deepEqual(issues, []);
  assert.equal(plan!.name, 'بيت الواحة');
  assert.equal(plan!.ceiling, 270);
  assert.deepEqual(plan!.walls, { outer: 20, inner: 10 });
  assert.deepEqual(plan!.rooms[0], { id: 'room-1', use: 'living', corners: box(0, 0, 400, 300) });
  assert.deepEqual(plan!.doors[0], { id: 'door-1', kind: 'swing', from: [100, 300], to: [190, 300], height: 210, hinge: 'from', opens: 'north' });
  assert.deepEqual(plan!.windows[0], { id: 'window-1', from: [50, 0], to: [150, 0], sill: 90, top: 210 });
  assert.equal(plan!.fixtures[0].back, 'north');
  assert.equal(plan!.start, undefined);
  // the walk looks to the north, if nothing else is said
  assert.deepEqual([{}, { look: 0 }, { look: 359 }].map(look => readPlan(file({ start: { at: [100, 200], ...look } })).plan!.start), [0, 0, 359].map(look => ({ at: [100, 200], look })));
});

test('what was written can be read again, without any change', () => {
  const before = { ...twoRooms(), start: { at: [500, 100] as [number, number], look: 270 } };
  before.rooms[0].name = 'مطبخ "الزاوية" \\ <b>';
  before.rooms[0].ceiling = 240;
  const { plan, issues } = readPlan(writePlan(before));
  assert.deepEqual(issues, []);
  assert.deepEqual(plan, before);
});

test('refuses files that are not plans, and says so', () => {
  for (const text of ['', '{', 'hello', '\u0000\u0001', '{"format":"home-plan",}']) assert.equal(only(text).code, 'not-json');
  for (const value of ['[]', 'null', '12', '"home-plan"', '{}', '{"format":"other","version":1}']) assert.equal(only(value).code, 'not-a-plan');
  for (const version of [undefined, null, 0, -1, 1.5, '1']) assert.equal(only({ ...file(), version }).code, 'no-version');
  const newer = only({ ...file(), version: 7 });
  assert.equal(newer.code, 'newer-version');
  assert.equal(newer.plan, null);
  assert.match(explain(newer, null, 'en'), /newer version of the app \(format 7; this one reads up to 1\)/);
  assert.match(explain(newer, null, 'ar'), /الصيغة 7/);
});

test('names the place of every mistake', () => {
  const wrong: [Record<string, unknown>, string, string][] = [
    [{ rooms: undefined }, 'missing', 'rooms'],
    [{ rooms: {} }, 'wrong-type', 'rooms'],
    [{ rooms: [5] }, 'wrong-type', 'rooms[0]'],
    [{ rooms: [{ use: 'living' }] }, 'missing', 'rooms[0].corners'],
    [{ rooms: [{ use: 'pool', corners: box(0, 0, 9, 9) }] }, 'unknown-choice', 'rooms[0].use'],
    [{ rooms: [{ corners: [[0, 0], [400.5, 0], [400, 300], [0, 300]] }] }, 'not-whole', 'rooms[0].corners[1][0]'],
    [{ rooms: [{ corners: [[0, 0], [400], [400, 300], [0, 300]] }] }, 'wrong-type', 'rooms[0].corners[1]'],
    [{ rooms: [{ corners: [[0, 0], ['400', 0], [400, 300], [0, 300]] }] }, 'wrong-type', 'rooms[0].corners[1][0]'],
    [{ rooms: [{ corners: [[0, 0], [4e9, 0], [400, 300], [0, 300]] }] }, 'out-of-range', 'rooms[0].corners[1][0]'],
    [{ rooms: [{ id: 'a b', corners: box(0, 0, 400, 300) }] }, 'bad-id', 'rooms[0].id'],
    [{ rooms: [{ id: 'constructor', corners: box(0, 0, 400, 300) }] }, 'bad-id', 'rooms[0].id'],
    [{ rooms: [{ name: 7, corners: box(0, 0, 400, 300) }] }, 'wrong-type', 'rooms[0].name'],
    [{ ceiling: 27 }, 'out-of-range', 'ceiling'],
    [{ walls: 12 }, 'wrong-type', 'walls'],
    [{ walls: { outer: 1 } }, 'out-of-range', 'walls.outer'],
    [{ unit: 'mm' }, 'unknown-choice', 'unit'],
    [{ doors: [{ from: [0, 0] }] }, 'missing', 'doors[0].to'],
    [{ start: { at: [1, 2], look: 400 } }, 'out-of-range', 'start.look'],
  ];
  for (const [parts, code, path] of wrong) {
    const issue = only(file(parts));
    assert.equal(issue.code, code, path);
    assert.equal(issue.path, path);
    assert.equal(issue.plan, null);
    for (const lang of ['en', 'ar'] as const) {
      const text = explain(issue, null, lang);
      assert.ok(text.includes(path), text);
      assert.doesNotMatch(text, /undefined|NaN|\[object/);
    }
  }
});

test('every number in a file may go to its limit, and not one further', () => {
  const room = { corners: box(0, 0, 400, 300) }, ends = { from: [100, 300], to: [190, 300] }, heights = [0, LIMITS.ceiling[1]] as const;
  const numbers: [path: string, put: (value: number) => Record<string, unknown>, range: readonly [min: number, max: number]][] = [
    ['ceiling', ceiling => ({ ceiling }), LIMITS.ceiling], ['rooms[0].ceiling', ceiling => ({ rooms: [{ ...room, ceiling }] }), LIMITS.ceiling],
    ['walls.outer', outer => ({ walls: { outer } }), LIMITS.wall], ['walls.inner', inner => ({ walls: { inner } }), LIMITS.wall],
    ['doors[0].height', height => ({ doors: [{ ...ends, height }] }), LIMITS.doorHeight],
    ['windows[0].sill', sill => ({ windows: [{ ...ends, sill }] }), heights], ['windows[0].top', top => ({ windows: [{ ...ends, top }] }), heights],
    ['fixtures[0].size[1]', depth => ({ fixtures: [{ kind: 'basin', corner: [0, 0], size: [60, depth] }] }), LIMITS.fixtureSide],
    ['start.at[0]', x => ({ start: { at: [x, 200] } }), [-LIMITS.coordinate, LIMITS.coordinate]], ['start.look', look => ({ start: { at: [100, 200], look } }), [0, 359]],
  ];
  for (const [path, put, [min, max]] of numbers) {
    const said = (value: number) => readPlan(file(put(value))).issues.map(i => `${i.code} ${i.path}`);
    assert.deepEqual([min - 1, min, max, max + 1].map(said), [[`out-of-range ${path}`], [], [], [`out-of-range ${path}`]]);
  }
});

test('an id that is used twice is an error, a field that is unknown is only a warning', () => {
  const twice = only(file({ rooms: [{ id: 'a', corners: box(0, 0, 300, 300) }], doors: [{ id: 'a', from: [300, 50], to: [300, 140] }] }));
  assert.equal(twice.code, 'duplicate-id');
  assert.deepEqual(twice.ids, ['a']);
  const typo = readPlan(file({ cieling: 250 }));
  assert.deepEqual(codes(typo.issues), ['unknown-field']);
  assert.ok(typo.plan);
  assert.equal(typo.issues[0].path, 'cieling');
});

test('given ids are never given to other things', () => {
  const { plan } = readPlan(file({ rooms: [{ corners: box(0, 0, 300, 300) }, { id: 'room-1', corners: box(310, 0, 600, 300) }, { corners: box(610, 0, 900, 300) }] }));
  assert.deepEqual(plan!.rooms.map(r => r.id), ['room-2', 'room-1', 'room-3']);
});

test('a hostile file does no harm', () => {
  const evil = readPlan(`{"format":"home-plan","version":1,"__proto__":{"ceiling":1},"constructor":{"prototype":{"x":1}},
    "rooms":[{"use":"living","__proto__":{"ceiling":999},"name":"<img src=x onerror=alert(1)>","corners":[[0,0],[400,0],[400,300],[0,300]]}]}`);
  assert.ok(evil.plan);
  assert.equal(({} as Record<string, unknown>).x, undefined);
  assert.equal(evil.plan!.ceiling, 270);
  assert.equal(evil.plan!.rooms[0].ceiling, undefined);
  assert.deepEqual(Object.keys(evil.plan!.rooms[0]).sort(), ['corners', 'id', 'name', 'use']);
  // the name stays what it is: a text. The page shows it with textContent.
  assert.equal(evil.plan!.rooms[0].name, '<img src=x onerror=alert(1)>');

  const lots = Array.from({ length: 5000 }, () => ({ corners: box(0, 0, 100, 100) }));
  assert.equal(only(file({ rooms: lots })).code, 'too-many');
  assert.equal(only(file({ rooms: [{ corners: Array.from({ length: 500 }, (_, i) => [i, i]) }] })).code, 'too-many');
  // no room has too many corners, but all of them together do
  const stairs = { corners: Array.from({ length: 20 }, (_, i) => [[i * 10, i * 10], [i * 10 + 10, i * 10]]).flat() };
  const tooMany = (rooms: number) => readPlan(file({ rooms: Array(rooms).fill(stairs) })).issues.filter(i => i.code === 'too-many').map(i => [i.path, i.data?.count]);
  assert.deepEqual([tooMany(10), tooMany(11)], [[], [['rooms[].corners', 440]]]);
  assert.equal(only('x'.repeat(LIMITS.fileChars + 1)).code, 'too-big');
  assert.equal(only('['.repeat(200_000)).code, 'not-json');

  // a thousand mistakes give a short list
  const { issues, plan } = readPlan(file({ windows: Array.from({ length: 200 }, () => ({ from: 'a', to: 'b', sill: 'c' })) }));
  assert.equal(plan, null);
  assert.equal(issues.length, 41);
  assert.equal(issues[40].code, 'more-problems');
});

test('names become plain, short, single-line text', () => {
  assert.equal(cleanText('  Living\n\troom  '), 'Living room');
  assert.equal(cleanText('abc\u202Egnp.exe'), 'abcgnp.exe');
  assert.equal(cleanText('\u2066a\u2069\u0000b'), 'a b');
  assert.equal(cleanText('غرفة الضيوف'), 'غرفة الضيوف');
  assert.equal(Array.from(cleanText('😀'.repeat(100))).length, LIMITS.nameLength);
  assert.equal(cleanText('\u0000\u0007'), '');
  const { plan } = readPlan(file({ rooms: [{ name: ' \n ', corners: box(0, 0, 300, 300) }] }));
  assert.equal('name' in plan!.rooms[0], false);
});

test('outlines are brought into order', () => {
  // counter-clockwise, with a repeated corner and one in the middle of a side
  const { plan } = readPlan(file({ rooms: [{ corners: [[0, 0], [0, 300], [0, 300], [400, 300], [400, 100], [400, 0]] }] }));
  assert.deepEqual(plan!.rooms[0].corners, [[0, 0], [400, 0], [400, 300], [0, 300]]);
});

test('the file is readable: one room, door or window per line', () => {
  const text = writePlan(twoRooms(), { designs: [{ name: 'First', furniture: [{ item: 'sofa', at: [1, 2] }, { item: 'desk', at: [3, 4] }] }] });
  const lines = text.split('\n');
  assert.equal(lines[1], '  "format": "home-plan",');
  assert.ok(lines.includes('    { "id": "left", "use": "kitchen", "corners": [[0, 0], [300, 0], [300, 250], [0, 250]] },'), text);
  assert.ok(lines.includes('    { "id": "view", "from": [60, 0], "to": [180, 0], "sill": 90, "top": 210 }'));
  assert.ok(lines.some(l => l.trim() === '{ "item": "sofa", "at": [1, 2] },'));
  const { rest, plan } = readPlan(text);
  assert.ok(plan);
  assert.equal((rest.designs as { name: string }[])[0].name, 'First');
});
