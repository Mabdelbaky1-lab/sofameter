import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../testing.ts';
import type { CheckPart, CheckResult } from '../../plan/checks.ts';
import { homeOf } from '../../plan/derive.ts';
import { box, door, plan, room, twoRooms } from '../../plan/testing.ts';
import type { PlanDoor, Point, Rect } from '../../plan/types.ts';
import { placeOn } from './places.ts';
import { LARGE, LOW, RING, SMALL, aboveFinger, apart, flagAt, fromAbove, gapOf, insetOf, isInward, labelAt, labelsOf, marksOf, partsOfTape, sideAt, slideOf, swingsOf, tapesInHand, tapesOf, tooMuch, wide, within, type LongSigns, type Look } from './shapes.ts';

const count = (path: string): number => path.split('M').length - 1;

test('a tape has a mark every ten centimetres, longer ones at half a metre and thick ones at a metre', () => {
  const { thin, thick } = marksOf(520, 0.76, 20);
  assert.equal(count(thick), 5); assert.equal(count(thin), 46);
  assert.ok(thin.startsWith('M7.6 10v-4.4'), thin.slice(0, 40)); assert.ok(thin.includes('M38 10v-8')); assert.ok(thick.startsWith('M76 10v-12.4'));
});

test('where the marks would lie on each other, the small ones are left out', () => {
  const small = marksOf(520, 0.388, 11), tiny = marksOf(520, 0.06, 11);
  assert.equal(count(small.thin), 5); assert.equal(count(small.thick), 5); assert.equal(count(tiny.thin), 0); assert.equal(count(tiny.thick), 5);
});

test('the widths of words are near enough to what a browser draws', () => {
  // measured in the pictures of the design
  for (const [words, em] of [['5.20 m', 3.1], ['15 cm', 2.85], ['5.20 م', 2.75]] as const) assert.ok(Math.abs(wide(words) - em) < 0.3, `${words}: ${wide(words)}`);
  // measured in the browser: a name that seems wider than it is would be turned or made smaller for nothing, and one that seems narrower would run into a wall
  const names = [['Bathroom', 4.57], ['Living room', 5.55], ['Courtyard', 4.73], ['Kitchen', 3.54], ['الصالة', 2.5], ['المطبخ', 2.8], ['دورة المياه', 4.12], ['غرفة النوم', 4.03],
    ['المستودع', 3.88], ['غرفة الأطفال', 4.98], ['الممر', 2.02], ['المدخل', 3.06], ['المجلس', 3.33], ['المكتب', 2.86], ['الحوش', 2.81], ['التراس', 2.5]] as const;
  for (const [words, em] of names) assert.ok(Math.abs(wide(words) / em - 1) < 0.08, `${words}: ${wide(words)} instead of ${em}`);
});

test('two tapes beside an inner corner lie in the room, because outside they would cross', () => {
  const hall = [[0, 0], [400, 0], [400, 200], [200, 200], [200, 400], [0, 400]] as [number, number][];
  assert.deepEqual(hall.map((_, i) => isInward(hall, i)), [false, false, true, true, false, false]);
  assert.deepEqual(box(0, 0, 100, 100).map((_, i) => isInward(box(0, 0, 100, 100), i)), [false, false, false, false]);
});

test('what is too much of a typed size is a strip along the wall that would have moved', () => {
  const home = plan({ walls: { outer: 15, inner: 15 }, rooms: [room('a', box(0, 0, 300, 250)), room('l', [[600, 0], [1000, 0], [1000, 200], [800, 200], [800, 400], [600, 400]], { typed: [2] })] });
  assert.deepEqual(tooMuch(home, { room: 'a', side: 0, cm: 340, by: 20 }), [320, 0, 340, 250]);
  assert.deepEqual(tooMuch(home, { room: 'a', side: 1, cm: 300, by: 50 }), [0, 250, 300, 300]);
  // its right wall also ends the lower side, which somebody typed, so the left wall would have to move
  assert.deepEqual(tooMuch(home, { room: 'l', side: 0, cm: 440, by: 10 }), [560, 0, 570, 400]);
});

test('a rectangle has a tape above it and one on its left, and a room with more corners has one along every side', () => {
  const view = { left: 100, top: 50, scale: 0.5 };
  assert.deepEqual(tapesOf(box(0, 0, 400, 300), view, LARGE), [
    { side: 0, cm: 400, from: [100, 50 - LARGE.above], to: [300, 50 - LARGE.above], wall: 50 },
    { side: 3, cm: 300, from: [100 - LARGE.beside, 50], to: [100 - LARGE.beside, 200], wall: 100 },
  ]);
  const hall = tapesOf([[0, 0], [400, 0], [400, 200], [200, 200], [200, 400], [0, 400]], view, LARGE);
  assert.deepEqual(hall.map(t => t.cm), [400, 200, 200, 200, 200, 400]);
  assert.equal(hall[1].from[0], 300 + LARGE.beside); assert.equal(hall[2].from[1], 150 - LARGE.inside, 'beside the inner corner it lies in the room'); assert.equal(hall[3].from[0], 200 - LARGE.inside);
});

test('the red flag hangs above its place, on a phone below it, beside a tape that runs down, and never behind a panel', () => {
  const phone: Rect = [0, 66, 390, 530], computer: Rect = [336, 72, 1440, 800], text = '12 cm', at = ([x, y]: Point, look: Look, free: Rect, down?: boolean) => { const { x: atX, y: atY, w, h } = flagAt(text, [x, y], look, free, down); return { x: atX - x, y: atY - y, w, h, atX, atY }; };
  assert.deepEqual([at([700, 400], LARGE, computer).x, Math.sign(at([700, 400], LARGE, computer).y)], [0, -1]);
  assert.deepEqual([at([200, 300], SMALL, phone).x, Math.sign(at([200, 300], SMALL, phone).y)], [0, 1]);
  const right = at([385, 300], SMALL, phone); assert.ok(right.atX + right.w / 2 <= 386);
  const low = at([200, 512], SMALL, phone); assert.ok(low.y < 0, 'the sheet is below it, so it hangs above');
  const down = at([100, 512], SMALL, phone, true); assert.ok(down.x + down.w / 2 < -SMALL.tape / 2, 'to the left of the tape'); assert.ok(down.atY + down.h / 2 <= 526);
  const nearWall = at([20, 512], SMALL, phone, true); assert.ok(nearWall.x - nearWall.w / 2 > SMALL.tape / 2, 'to the right of it, where there is room');
});

test('a tape is found with the pointer, and so is its label where it is wider than the tape', () => {
  const tapes = tapesOf(box(0, 0, 400, 300), { left: 100, top: 50, scale: 0.5 }, LARGE);
  const at = (x: number, y: number) => sideAt(tapes, [x, y], LARGE, 4);
  assert.equal(at(120, 12), 0); assert.equal(at(62, 60), 3); assert.equal(at(200, 100), null); assert.equal(at(200, 50 - LARGE.above + 28), null);
  assert.equal(at(62 - 30, 125), 3, 'on the end of the label'); assert.equal(at(62 - 30, 60), null);
});

test('a label stands in the middle of its tape, but never under the handle of the wall beside it', () => {
  const hall = [[0, 0], [400, 0], [400, 200], [200, 200], [200, 400], [0, 400]] as [number, number][], view = { left: 100, top: 50, scale: 0.5 };
  for (const look of [LARGE, SMALL]) {
    const labels = labelsOf(tapesOf(hall, view, look), look, cm => `${(cm / 100).toFixed(2)} m`, 3), of = (side: number) => labels.find(l => l.side === side)!;
    assert.equal(of(0).x, 200); assert.equal(of(0).y, 50 - look.above);
    // the walls of the sides 3 and 5 run down: one label lies in the room, and one outside of it
    assert.ok(of(3).x + of(3).w / 2 < 200 - look.handle[1] / 2 && of(3).x < 200 - look.inside, 'in the room'); assert.equal(of(3).y, 200);
    assert.ok(of(5).x + of(5).w / 2 < 100 - look.handle[1] / 2, 'outside');
  }
});

test('where two labels would lie on each other, the one of the chosen side stays, and then the one of the longer side', () => {
  const step = [[0, 0], [300, 0], [300, 40], [340, 40], [340, 200], [0, 200]] as [number, number][], view = { left: 0, top: 0, scale: 0.3 }, text = (cm: number): string => `${(cm / 100).toFixed(2)} m`;
  const shown = (first?: number): number[] => labelsOf(tapesOf(step, view, SMALL), SMALL, text, first).map(l => l.side);
  assert.ok(shown(1).includes(1)); assert.ok(shown(2).includes(2)); assert.ok(!shown(1).includes(2) && !shown(2).includes(1), 'both are short and close together');
  assert.ok(shown().includes(0) && shown().includes(4));
});

test('between the wall and the edge of a narrow phone there is no room for the unit, so the number stands there alone', () => {
  const text = (_: number, short?: boolean): string => (short ? '3.90' : '3.90 m'), left = (from: number) => labelsOf(tapesOf(box(0, 0, 520, 390), { left: from, top: 90, scale: 0.36 }, SMALL), SMALL, text).find(l => l.side === 3)!;
  assert.equal(left(62).text, '3.90 m', '390 pixels wide'); assert.equal(left(53).text, '3.90', '360 pixels wide');
  for (const from of [62, 53]) assert.ok(left(from).x - left(from).w / 2 > 0 && left(from).x + left(from).w / 2 < from - SMALL.handle[1] / 2, `${from}`);
});

test('in a low window the tape above a room is nearer to it, so that the bar does not cover its label, and the handle is still free', () => {
  const [{ from: [, y], wall }] = tapesOf(box(0, 0, 520, 390), { left: 100, top: 90, scale: 0.3 }, LOW), { h } = labelAt('5.20 m', 0, y, LOW.letters);
  assert.ok(y + h / 2 < wall - LOW.handle[1] / 2, 'above the handle'); assert.ok(y - h / 2 > wall - 30, 'the page keeps 23 pixels free above the outer wall');
});

test('the distance from the corner lies in the room, along the wall, with its label beside it', () => {
  const home = twoRooms(), view = { left: 0, top: 0, scale: 1 }, text = (cm: number): string => `${cm} cm`;
  // the door between the rooms opens to the right, 80 cm below the upper corner
  const low = gapOf(placeOn(home, 'between')!, 'lo', view, LARGE, text)!, high = gapOf(placeOn(home, 'between')!, 'hi', view, LARGE, text)!;
  assert.deepEqual([low.from, low.to, low.label.text], [[328, 0], [328, 80], '80 cm']); assert.ok(low.label.x - low.label.w / 2 > 328 + LARGE.tape / 2);
  assert.deepEqual([high.from, high.to, high.label.text], [[328, 170], [328, 250], '80 cm']);
  assert.equal(gapOf({ ...placeOn(home, 'between')!, s0: 0 }, 'lo', view, LARGE, text), null, 'it stands in the corner');
});

test('the plan has a place in the window only when it is seen straight from above', () => {
  const seen = (tilt: number, mode = 'plan') => fromAbove({ mode: mode as 'plan', screenOf: ([x, y]) => [40 + x * 0.5 + y * tilt, 60 + y * 0.5] });
  assert.deepEqual(seen(0), { left: 40, top: 60, scale: 0.5 }); assert.equal(seen(0.01), null, 'the camera is still on its way'); assert.equal(seen(0, 'orbit'), null);
  assert.equal(fromAbove({ mode: 'plan', screenOf: () => null }), null);
});

test('labels that would lie on each other are moved on, and when there is no place for them, they are left out', () => {
  const labels = [labelAt('5.20 m', 100, 20, 17), labelAt('15 cm', 150, 20, 17), labelAt('2.70 m', 190, 20, 17), labelAt('3.00 m', 100, 60, 17)];
  assert.deepEqual(apart(labels).map(l => l.text), ['5.20 m', '2.70 m', '3.00 m'], 'the first ones in the list stay');
  assert.deepEqual(apart(labels.slice(0, 3), [0, 30]).map(l => [l.text, l.y]), [['5.20 m', 20], ['15 cm', 50], ['2.70 m', 20]]);
  assert.equal(apart([1, 2, 3, 4].map(() => labels[0]), [0, 30]).length, 3);
  // measured in the pictures of the design
  assert.ok(Math.abs(labels[0].w - 69.7) < 2 && Math.abs(labels[0].h - 27.5) < 0.5, `${labels[0].w} x ${labels[0].h}`);
});

test('the leaf of a door goes along a quarter of a circle, from its closed place to its open one', () => {
  const home = homeOf(plan({ walls: { outer: 15, inner: 15 }, rooms: [room('a', box(0, 0, 400, 300))], doors: [door('d', [100, 300], [190, 300], { hinge: 'from', opens: 'north' })] }));
  const [swing] = swingsOf(home.doors[0], { left: 0, top: 0, scale: 1 });
  assert.match(swing.arc, /^M184 300A79 79 0 0 0 1\d\d(\.\d+)? 22\d(\.\d+)?$/);
  assert.ok(swing.around[0] >= 104 && swing.around[2] <= 185 && swing.around[1] >= 220 && swing.around[3] <= 301, swing.around.join());
});

test('a sliding door has an arrow beside it that points to where it goes', () => {
  const view = { left: 0, top: 0, scale: 1 }, walls = { outer: 15, inner: 15 }, rooms = [room('a', box(0, 0, 400, 300))];
  const arrow = (from: [number, number], to: [number, number], more: Partial<PlanDoor>): string[] | undefined => slideOf(homeOf(plan({ walls, rooms, doors: [door('d', from, to, more)] })).doors[0], view)?.match(/[\d.]+ [\d.]+/g)?.slice(0, 2);
  assert.deepEqual(arrow([100, 300], [190, 300], { kind: 'slide', hinge: 'from', opens: 'north' }), ['190 288', '100 288']);
  assert.deepEqual(arrow([100, 300], [260, 300], { kind: 'slide', hinge: 'to', opens: 'south' }), ['100 327', '260 327']);
  assert.deepEqual(arrow([400, 100], [400, 190], { kind: 'slide', hinge: 'to', opens: 'west' }), ['388 100', '388 190']);
  assert.equal(arrow([100, 300], [190, 300], { hinge: 'from', opens: 'north' }), undefined, 'on hinges it has a way of its own');
});

test('the line around a room lies inside of it, also at a corner that points inwards', () => {
  const view = { left: 10, top: 0, scale: 0.5 };
  assert.deepEqual(insetOf([[0, 0], [400, 0], [400, 200], [200, 200], [200, 400], [0, 400]], view, 2), [[12, 2], [208, 2], [208, 98], [108, 98], [108, 198], [12, 198]]);
});

const parts: CheckPart[] = [
  { kind: 'room', room: 'living', size: 'width', cm: 520, mark: 'typed' }, { kind: 'wall', between: ['living', 'kitchen'], cm: 15, mark: 'guess' }, { kind: 'room', room: 'kitchen', size: 'width', cm: 270, mark: 'drawn' },
];
const result = (off: number, state: CheckResult['state']): CheckResult => ({ parts, plan: 805, tape: 805 + off, off, normal: 2, state, order: [2, 1, 0] });
const signs = (from: Point, to: Point, of: CheckResult, view = { left: 10, top: 0, scale: 0.5 }) => partsOfTape({ from, to }, of, view, LARGE, [0, 0, 1000, 1000], cm => `${cm}`);

test('the parts of a long size stand along the tape, from its first end on, and the sizes that nobody typed are marked', () => {
  const along = (axis: 'x' | 'y', { labels }: LongSigns): Record<string, number> => Object.fromEntries(labels.map(l => [l.text, l[axis]]));
  const there = signs([0, 200], [805, 200], result(0, 'same')), back = signs([805, 200], [0, 200], { ...result(0, 'same'), parts: [...parts].reverse() }), down = signs([50, 0], [50, 805], result(0, 'same'));
  assert.deepEqual([there.from, there.to, there.red], [[10, 100], [412.5, 100], null]); assert.deepEqual([back.from, back.to], [there.from, there.to]); assert.deepEqual([down.from, down.to], [[35, 0], [35, 402.5]]);
  assert.deepEqual(along('x', there), { 520: 140, 15: 273.75, 270: 345 }); assert.deepEqual(along('x', back), { 520: 140, 15: 273.75, 270: 345 }); assert.deepEqual(along('y', down), { 520: 130, 15: 263.75, 270: 335 });
  assert.deepEqual(there.labels.filter(l => l.isTyped).map(l => l.text), ['520']);
  for (const label of there.labels) assert.ok(label.y - label.h / 2 > 100 + LARGE.tape / 2, `${label.text} stands below the tape`);
  // seen from far away there is no room for both, and then the size of the room keeps its place
  const [size, wall] = signs([0, 200], [285, 200], { ...result(0, 'same'), parts: [parts[1], parts[2]] }, { left: 10, top: 0, scale: 0.15 }).labels;
  assert.deepEqual([size.text, wall.text], ['270', '15']); assert.ok(size.y + size.h / 2 <= wall.y - wall.h / 2);
});

test('where a long size does not agree, a red strip with a flag stands at its end: outside for what is missing, inside for what is too much', () => {
  const { red: short } = signs([0, 200], [805, 200], result(12, 'short')), { red: long } = signs([0, 200], [805, 200], result(-20, 'long')), { red: back } = signs([805, 200], [0, 200], result(12, 'short'));
  assert.deepEqual([short!.strip[0], short!.strip[2], short!.at, short!.flag.text], [412.5, 418.5, [415.5, 100], '12']);
  assert.deepEqual([long!.strip[0], long!.strip[2], long!.flag.text], [402.5, 412.5, '20']);
  assert.deepEqual([back!.strip[0], back!.strip[2]], [4, 10]);
  assert.equal(signs([0, 200], [805, 200], result(2, 'near')).red, null, 'two centimetres are normal');
  // on a small phone the size of the last room stands close to the flag, which then hangs a little lower
  const phone = partsOfTape({ from: [0, 200], to: [805, 200] }, result(12, 'short'), { left: 40, top: 0, scale: 0.31 }, SMALL, [0, 58, 375, 400], (cm, of) => (of === 'room' ? `${cm / 100}0 m` : `${cm} cm`)), { flag } = phone.red!;
  for (const l of phone.labels) assert.ok(Math.abs(l.x - flag.x) >= (l.w + flag.w) / 2 || Math.abs(l.y - flag.y) >= (l.h + flag.h) / 2, `the flag lies on ${l.text}`);
  const { red: down } = signs([50, 0], [50, 805], result(12, 'short')); assert.equal(down!.flag.y, down!.at[1], 'beside a tape that runs down'); assert.ok(Math.abs(down!.flag.x - 35) > LARGE.tape);
});

test('the tapes of a rectangle in the hand lie beside the corner that moves, and never under a panel', () => {
  const view = { left: 0, top: 0, scale: 1 }, free: Rect = [300, 72, 900, 600], at = (rect: Rect, corner: Point, look = LARGE) => tapesInHand(rect, corner, view, look, free).map(({ side, cm, from, to }) => ({ side, cm, from, to }));
  assert.deepEqual(at([400, 200, 580, 440], [580, 440]), [{ side: 0, cm: 180, from: [400, 472], to: [580, 472] }, { side: 1, cm: 240, from: [612, 200], to: [612, 440] }]);
  assert.deepEqual(at([400, 200, 580, 440], [400, 200]).map(t => t.from), [[400, 168], [368, 200]], 'the other way round');
  const [flat, down] = tapesInHand([700, 300, 880, 580], [880, 580], view, LARGE, free), [label] = labelsOf([down], LARGE, () => '2.80 m').map(l => within(l, free));
  assert.ok(flat.from[1] + LARGE.tape / 2 < 600, `${flat.from[1]}`); assert.ok(down.from[0] + LARGE.tape / 2 < 900, `${down.from[0]}`); assert.ok(label.x + label.w / 2 < 900, `${label.x}`);
  const [high, left] = tapesInHand([310, 80, 500, 200], [310, 80], view, SMALL, free); assert.ok(high.from[1] - SMALL.tape / 2 > 72); assert.ok(left.from[0] - SMALL.tape / 2 > 300);
});

test('the size of a rectangle stands above the finger, and beside it only where the bar or the small window would cover it', () => {
  const phone: Rect = [0, 58, 390, 530], live: Rect = [256, 66, 380, 155], at = (top: Point, finger: Point, free: Rect, hole: Rect | null) => aboveFinger('1.80 × 2.40 m', top, finger, free, hole);
  const above = at([200, 300], [260, 420], phone, live); assert.equal(above.x, 200); assert.ok(above.y + above.h / 2 < 300);
  assert.ok(at([385, 300], [388, 420], phone, live).x < 340, 'inside of the window');
  for (const [top, finger] of [[[100, 80], [160, 200]], [[300, 170], [360, 300]]] as [Point, Point][]) { const beside = at(top, finger, phone, live); assert.equal(beside.y, finger[1]); assert.ok(beside.x + beside.w / 2 <= finger[0] - RING); }
  // on a tablet the small window stands in the lower corner, and nothing covers what is above it
  const tablet = at([1040, 360], [1080, 470], [336, 72, 1180, 736], [900, 540, 1156, 796]); assert.equal(tablet.x, 1040); assert.ok(tablet.y < 360);
});
