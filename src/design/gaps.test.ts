import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeOf } from '../plan/derive.ts';
import type { Home } from '../plan/home.ts';
import { insideOutline } from '../plan/outline.ts';
import { box, door, fixture, plan, room, someHomes, twoRooms } from '../plan/testing.ts';
import { SIDES, type Plan, type Point, type Rect, type Side } from '../plan/types.ts';
import { catalogById, standOf } from '../furniture/catalog.ts';
import { openSample } from '../samples/index.ts';
import { gapsOf, shownGaps, type Gap } from './gaps.ts';
import { clashes, placeItem } from './place.ts';
import type { FurnitureItem } from './types.ts';

interface More { id?: string; turn?: number; size?: [number, number, number]; up?: number }
/** A piece at a point of the plan. Centimetres, as in a file. */
function piece(catalogId: string, [x, y]: Point, { id = catalogId, turn = 0, size, up }: More = {}): FurnitureItem {
  const usual = catalogById.get(catalogId)!;
  return { id, catalogId, position: [x / 100, up === undefined ? usual.mount ?? 0 : up / 100, y / 100], rotationY: turn, size: size ? [size[0] / 100, size[1] / 100, size[2] / 100] : [...usual.size] };
}
/** The four numbers, north first and then clockwise. */
const numbers = (gaps: Gap[]): (number | null)[] => SIDES.map(side => gaps.find(g => g.side === side)?.cm ?? null);
const at = (gaps: Gap[], side: Side): Gap => gaps.find(g => g.side === side)!;
const oneRoom = (more: Partial<Plan> = {}): Home => homeOf(plan({ rooms: [room('living', box(0, 0, 500, 400), { use: 'living' })], ...more }));

test('picture 10: the sofa of the small courtyard home', () => {
  const { plan: courtyard, designs: [{ furniture }] } = openSample('courtyard'), home = homeOf(courtyard), sofa = furniture.find(f => f.catalogId === 'sofa-3')!;
  // it stands from 106 to 334 in a room that is 405 deep
  const alone = gapsOf(sofa, [sofa], home);
  assert.deepEqual(at(alone, 'north'), { side: 'north', from: [515, 106], to: [515, 0], cm: 106, at: { kind: 'wall', id: null } });
  assert.deepEqual(at(alone, 'south'), { side: 'south', from: [515, 334], to: [515, 405], cm: 71, at: { kind: 'wall', id: null } });
  assert.deepEqual(shownGaps(alone, null).map(g => g.side), ['north', 'south'], 'at the two ends of the sofa');
  // with everything else in the room the lamp and the small table come first
  const gaps = gapsOf(sofa, furniture, home), idOf = (catalogId: string) => furniture.find(f => f.catalogId === catalogId)!.id;
  assert.deepEqual([at(gaps, 'north').cm, at(gaps, 'north').at], [61, { kind: 'item', id: idOf('floor-lamp') }]);
  assert.deepEqual([at(gaps, 'south').cm, at(gaps, 'south').at], [12, { kind: 'item', id: idOf('side-table') }]);
  assert.deepEqual([at(gaps, 'south').from, at(gaps, 'south').to], [[505, 334], [505, 346]], 'the tape lies where the two meet');
});

test('it is the shortest way over the whole width, not the way from the middle', () => {
  const corner = homeOf(plan({ rooms: [room('hall', [[0, 0], [500, 0], [500, 200], [300, 200], [300, 400], [0, 400]])] }));
  const sideboard = piece('sideboard', [250, 100], { size: [200, 75, 80] }), below = at(gapsOf(sideboard, [], corner), 'south');
  assert.deepEqual([below.cm, below.from, below.to], [60, [325, 140], [325, 200]], 'only the right quarter of it meets the corner');
  assert.equal(at(gapsOf({ ...sideboard, position: [2, 0, 1] }, [], corner), 'south').cm, 260, 'a little further left it does not');

  // columns at the north wall, 30 cm deep; the sofa stands 100 cm from that wall and reaches from 200 to 440
  const north = (...columns: [number, number][]) => {
    const wall = columns.flatMap(([a, b]): Point[] => [[a, 0], [a, 30], [b, 30], [b, 0]]), home = homeOf(plan({ rooms: [room('hall', [[0, 0], ...wall, [600, 0], [600, 400], [0, 400]])] }));
    const { cm, from, to } = at(gapsOf(piece('sofa-3', [320, 140], { size: [240, 80, 80] }), [], home), 'north');
    return [cm, from, to];
  };
  assert.deepEqual(north([460, 500]), [100, [320, 100], [320, 0]], 'the column is not before it');
  assert.deepEqual(north([400, 460]), [70, [420, 100], [420, 30]], 'the tape lies before the part of the column that it meets');
  assert.deepEqual(north([290, 310], [360, 420]), [70, [390, 100], [390, 30]], 'before the wider one of two');
  assert.deepEqual(north([220, 280], [330, 350]), [70, [250, 100], [250, 30]], 'also when that is the first one');
  assert.deepEqual(north([220, 240], [360, 380]), [70, [370, 100], [370, 30]], 'before the one nearer to the middle when they are the same');
});

test('things that stand side by side are one front, in whatever order they came: the tape lies in the middle of it', () => {
  const chest = piece('chest', [250, 100], { size: [200, 80, 40] }), front = (id: string, from: number, to: number) => piece('sideboard', [(from + to) / 2, 320], { id, size: [to - from, 80, 40] });
  const list = [front('right', 300, 330), front('left', 100, 200), front('middle', 200, 300), front('in the middle one', 210, 230)];
  // the chest reaches from 150 to 350, so it would meet them from 150 to 330
  for (const things of [list, [...list].reverse()]) assert.deepEqual(at(gapsOf(chest, things, oneRoom()), 'south'), { side: 'south', from: [240, 120], to: [240, 300], cm: 180, at: { kind: 'item', id: 'middle' } });
});

test('a piece that is turned is measured from its outermost corners', () => {
  const chest = piece('chest', [200, 200], { turn: 45, size: [100, 80, 100] }), gaps = gapsOf(chest, [], oneRoom());
  assert.deepEqual(numbers(gaps), [129, 229, 129, 129]);           // half the diagonal is 70.71
  assert.deepEqual([at(gaps, 'east').from, at(gaps, 'east').to], [[270.71, 200], [500, 200]]);
  // and two that are turned meet where their corners meet
  const other = piece('chest', [400, 200], { id: 'other', turn: 45, size: [100, 80, 100] }), between = at(gapsOf(chest, [other], oneRoom()), 'east');
  assert.deepEqual([between.cm, between.from, between.to, between.at.id], [58, [270.71, 200], [329.29, 200], 'other']);
});

test('rugs, curtains and what hangs above do not count; what stands or hangs at the same height does', () => {
  const home = oneRoom(), sofa = piece('sofa-2', [250, 200], { size: [160, 80, 90] }), wardrobe = piece('wardrobe-2', [250, 200], { size: [120, 220, 60] });
  const others = (...list: FurnitureItem[]) => ({ sofa: numbers(gapsOf(sofa, [sofa, ...list], home)), wardrobe: numbers(gapsOf(wardrobe, [wardrobe, ...list], home)) });
  const free = { sofa: [155, 170, 155, 170], wardrobe: [170, 190, 170, 190] };
  assert.deepEqual(others(), free);
  assert.deepEqual(others(piece('rug', [250, 330]), piece('rug', [250, 100], { id: 'thick', size: [200, 4, 100] })), free);
  assert.deepEqual(others(piece('curtain', [250, 0])), free);
  assert.deepEqual(others(piece('ceiling-light', [250, 100])), free);
  // a cupboard on the wall, 148 to 218 cm above the floor: the sofa fits below it, the wardrobe does not
  assert.deepEqual(others(piece('wall-cabinet', [250, 0], { size: [120, 70, 34], up: 148 })), { sofa: [155, 170, 155, 170], wardrobe: [136, 190, 170, 190] });
  assert.deepEqual(others(piece('plant-small', [250, 380], { size: [20, 40, 20], up: 0 })), { sofa: [155, 170, 125, 170], wardrobe: [170, 190, 140, 190] });
  // rugs and curtains are measured to the walls, whatever stands on them or before them
  assert.deepEqual(numbers(gapsOf(piece('rug', [250, 200], { size: [200, 4, 100] }), [sofa, wardrobe], home)), [150, 150, 150, 150]);
  assert.deepEqual(numbers(gapsOf(piece('curtain', [150, 0], { size: [180, 240, 12] }), [piece('wardrobe-2', [320, 30])], home)), [0, 260, 388, 60]);
  assert.deepEqual(numbers(gapsOf(sofa, [], oneRoom({ fixtures: [fixture('sink', 'kitchen-sink', [100, 0], [200, 60], 'north')] }))), [95, 170, 155, 170]);
});

test('what hangs is measured as well: along the wall, and from lamp to lamp', () => {
  const home = oneRoom(), picture = piece('art-frame', [100, 0], { size: [70, 90, 3] }), next = piece('art-frame', [200, 0], { id: 'next', size: [70, 90, 3] });
  const gaps = gapsOf(picture, [picture, next], home);
  assert.deepEqual([numbers(gaps), shownGaps(gaps, null).map(g => `${g.side} ${g.cm}`)], [[0, 30, 397, 65], ['west 65', 'east 30']]);
  const lamp = placeItem(piece('pendant', [100, 200]), 1, 2, home), second = placeItem(piece('pendant', [100, 200], { id: 'second' }), 2.2, 2, home);
  assert.equal(at(gapsOf(lamp, [lamp, second], home), 'east').cm, 78);
});

test('a chair is measured to its table until it is pushed under it', () => {
  const home = oneRoom(), table = piece('dining-table', [250, 200], { size: [160, 75, 90] }), size: [number, number, number] = [46, 84, 50];
  const opposite = piece('dining-chair', [250, 260], { id: 'opposite', turn: 180, size }), vase = piece('plant-small', [250, 200], { size: [20, 30, 20], up: 75 });
  const beside = piece('dining-chair', [200, 140], { id: 'beside', size }), things = [table, opposite, vase, beside];
  assert.deepEqual(at(gapsOf(piece('dining-chair', [250, 110], { id: 'me', size }), things, home), 'south').at, { kind: 'item', id: 'dining-table' });
  // 20 cm under the table: it can go on until it meets the chair on the other side, and sideways until it meets its neighbour
  const under = gapsOf(piece('dining-chair', [250, 150], { id: 'me', size }), things, home);
  assert.deepEqual([numbers(under), at(under, 'south').at.id, at(under, 'west').at.id], [[125, 227, 60, 4], 'opposite', 'beside']);
  assert.equal(at(gapsOf(table, things, home), 'south').cm, 155, 'the chairs under a table are not in its way either');
});

test('a door counts as closed; a passage goes on into the next room, as far as the piece fits through', () => {
  const shut = twoRooms(), open: Plan = { ...shut, doors: shut.doors.map(d => (d.id === 'between' ? { ...d, kind: 'open' } : d)) };
  const stool = piece('stool', [260, 125], { size: [40, 68, 40] }), east = (p: Plan, item: FurnitureItem) => at(gapsOf(item, [], homeOf(p)), 'east');
  assert.deepEqual([east(shut, stool).cm, east(shut, stool).at], [20, { kind: 'wall', id: null }]);
  assert.equal(east(open, stool).cm, 420);
  assert.equal(east(open, { ...stool, size: [0.4, 0.68, 1] }).cm, 20, 'wider than the passage');
  assert.equal(east(open, { ...stool, size: [0.4, 2.2, 0.4] }).cm, 20, 'higher than the passage');
  const outside = homeOf(plan({ ...twoRooms(), doors: [door('front', [600, 250], [500, 250], { kind: 'open' })] }));
  assert.equal(at(gapsOf(piece('stool', [550, 200], { size: [40, 68, 40] }), [], outside), 'south').cm, 30, 'the home ends at the front door');
});

test('half a centimetre in the wall beside it does not end the way along that wall', () => {
  // a depth of 95 cannot stand exactly at the wall, because places are whole centimetres: it ends at 500.5
  const home = oneRoom(), sofa = piece('sofa-3', [453, 210], { turn: 270, size: [228, 83, 95] });
  assert.deepEqual(numbers(gapsOf(sofa, [sofa], home)), [96, 0, 76, 405]);
  // the same between two pieces side by side
  const table = piece('side-table', [430, 74], { size: [45, 50, 45] });
  assert.equal(at(gapsOf(table, [table, piece('chest', [385, 200], { size: [45, 80, 45] })], home), 'south').cm, 303);
  // both stand on whole centimetres, so together they may be one too close, but not more
  assert.deepEqual([386, 386.6].map(x => at(gapsOf(table, [table, piece('chest', [x, 96.5], { size: [45, 80, 90] })], home), 'south').cm), [303, 0]);
  // but what stands before it counts to the last millimetre, and what it really stands in leaves no way at all
  assert.equal(at(gapsOf(table, [table, piece('chest', [385.4, 200], { size: [45, 80, 45] })], home), 'south').cm, 81);
  assert.equal(at(gapsOf(table, [table, piece('chest', [430, 110], { size: [45, 80, 45] })], home), 'south').cm, 0);
});

test('a wall is one thing, however many parts it has: a door beside a sofa in the same wall is not in its way', () => {
  const sofa = piece('sofa-3', [360, 353], { turn: 180, size: [228, 83, 95] }), below = room('hall', box(0, 410, 180, 600), { use: 'hall' });
  for (const home of [oneRoom(), oneRoom({ doors: [door('d', [100, 400], [190, 400])] }), oneRoom({ rooms: [room('living', box(0, 0, 500, 400), { use: 'living' }), below] })]) {
    assert.deepEqual(numbers(gapsOf(sofa, [sofa], home)), [305, 26, 0, 246]);
  }
});

test('a side that has nothing before it has no gap', () => {
  assert.deepEqual(numbers(gapsOf(piece('sofa-2', [-300, 200]), [], oneRoom())), [null, at(gapsOf(piece('sofa-2', [-300, 200]), [], oneRoom()), 'east').cm, null, null]);
  assert.deepEqual(gapsOf(piece('sofa-2', [0, 0]), [], homeOf(plan({}))), []);
});

test('two gaps are shown: along the last movement, otherwise along the longer side', () => {
  const home = oneRoom(), shown = (item: FurnitureItem, moved: 'x' | 'y' | null) => shownGaps(gapsOf(item, [item], home), moved).map(g => `${g.side} ${g.cm}`);
  const sofa = piece('sofa-2', [200, 100], { size: [160, 80, 90] });
  assert.deepEqual(shown(sofa, null), ['west 120', 'east 220']);
  assert.deepEqual(shown(sofa, 'x'), ['west 120', 'east 220']);
  assert.deepEqual(shown(sofa, 'y'), ['north 55', 'south 255']);
  assert.deepEqual(shown({ ...sofa, rotationY: 90 }, null), ['north 20', 'south 220']);
  assert.deepEqual(shown({ ...sofa, rotationY: 100 }, null).length, 2);
});

// ---------- the same numbers, found the slow way ----------

type Shape = { id: string; corners: Point[] };
const AWAY: Record<Side, Point> = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] };

/** Do two shapes overlap? Touching is not overlapping. */
const overlap = (p: Point[], q: Point[]): boolean => [p, q].every(shape => shape.every(([x0, y0], i) => {
  const [x1, y1] = shape[(i + 1) % shape.length], length = Math.hypot(x1 - x0, y1 - y0);
  const seen = (corners: Point[]) => corners.map(([x, y]) => ((x - x0) * (y1 - y0) - (y - y0) * (x1 - x0)) / length), a = seen(p), b = seen(q);
  return Math.max(...a) > Math.min(...b) + 1e-6 && Math.max(...b) > Math.min(...a) + 1e-6;
}));

function shapeOf(item: FurnitureItem): Shape {
  const [w, , d] = item.size.map(v => v * 100), turn = (item.rotationY * Math.PI) / 180, front: Point = [Math.sin(turn), Math.cos(turn)], right: Point = [Math.cos(turn), -Math.sin(turn)];
  const ahead = standOf(item) === 'wall' ? [d, 0] : [d / 2, -d / 2];
  const corner = (r: number, f: number): Point => [item.position[0] * 100 + right[0] * r + front[0] * f, item.position[2] * 100 + right[1] * r + front[1] * f];
  return { id: item.id, corners: [corner(-w / 2, ahead[0]), corner(w / 2, ahead[0]), corner(w / 2, ahead[1]), corner(-w / 2, ahead[1])] };
}

/** Everything that is not floor, as boxes between the lines of the drawing: the passages are floor, for a piece of this height that fits through below. */
function walls(p: Plan, height: number): Shape[] {
  const ways = homeOf(p).doors.filter(d => d.kind === 'open' && !d.exterior && height <= d.height)
    .map(d => (d.axis === 'x' ? [d.s0, d.faceA, d.s1, d.faceB] : [d.faceA, d.s0, d.faceB, d.s1]).map(v => Math.round(v * 100)) as Rect);
  const lines = (k: 0 | 1): number[] => [...new Set([-9999, 9999, ...p.rooms.flatMap(r => r.corners.map(c => c[k])), ...ways.flatMap(w => [w[k], w[k + 2]])])].sort((a, b) => a - b);
  const floor = (x: number, y: number) => p.rooms.some(r => insideOutline(x, y, r.corners)) || ways.some(w => x > w[0] && x < w[2] && y > w[1] && y < w[3]);
  const xs = lines(0), ys = lines(1), found: Shape[] = [];
  for (let j = 1; j < ys.length; j++) for (let i = 1, start = 0; i < xs.length; i++) {
    const solid = (k: number) => k < xs.length && !floor((xs[k - 1] + xs[k]) / 2, (ys[j - 1] + ys[j]) / 2);
    if (!solid(i)) start = i; else if (!solid(i + 1)) found.push({ id: 'wall', corners: box(xs[start], ys[j - 1], xs[i], ys[j]) });
  }
  return found;
}

/** Pushes a piece, one centimetre after the other and with its whole width, until it touches something. */
function push(me: Shape, side: Side, things: Shape[]): { cm: number; touched: string[] } {
  const [dx, dy] = AWAY[side], range = (s: Shape, direction: Point): [number, number] => { const at = s.corners.map(c => c[0] * direction[0] + c[1] * direction[1]); return [Math.min(...at), Math.max(...at)]; };
  const [from, to] = range(me, [dy, dx]), [back, front] = range(me, [dx, dy]);
  const near = things.map(t => ({ ...t, across: range(t, [dy, dx]), ahead: range(t, [dx, dy]) })).filter(t => t.across[1] > from && t.across[0] < to);
  for (let cm = 0; ; cm++) {
    const there = me.corners.map(([x, y]): Point => [x + dx * (cm + 1), y + dy * (cm + 1)]);
    const touched = near.filter(t => t.ahead[0] < front + cm + 1 && t.ahead[1] > back + cm + 1 && overlap(there, t.corners)).map(t => t.id);
    if (touched.length) return { cm, touched };
  }
}

test('500 random homes and the real ones: exactly as many centimetres as the piece can really be pushed, never one more', () => {
  const met: Record<string, number> = { wall: 0, item: 0, fixture: 0 };
  let turned = 0, through = 0, dented = 0;
  for (const [name, drawn, roll] of someHomes(500)) {
    const somewhere = (margin: number): Point => {
      const corners = drawn.rooms[roll(0, drawn.rooms.length - 1)].corners, xs = corners.map(c => c[0]), ys = corners.map(c => c[1]);
      return [roll(Math.min(...xs) + margin, Math.max(...xs) - margin), roll(Math.min(...ys) + margin, Math.max(...ys) - margin)];
    };
    const home: Plan = { ...drawn, doors: drawn.doors.map(d => (roll(1, 3) > 1 ? { ...d, kind: 'open' as const } : d)), fixtures: [...drawn.fixtures, fixture('basin', 'basin', somewhere(25), [roll(30, 80), roll(30, 60)], 'north')] };
    if (home.rooms.some(r => r.corners.length > 4)) dented++;
    const doorHeights = [...new Set(homeOf(home).doors.map(d => d.height)), Infinity].sort((a, b) => a - b), built = doorHeights.map(h => walls(home, h));
    const fixtures = homeOf(home).fixtures.map(({ id, height, rect: [x0, y0, x1, y1] }) => ({ id, height, corners: box(x0 * 100, y0 * 100, x1 * 100, y1 * 100) }));
    /** What is in the way of a piece: walls, fixtures up to their rim, and all pieces that share more than three centimetres of its height. */
    const around = (item: FurnitureItem, items: FurnitureItem[]): Shape[] => {
      const heights = (f: FurnitureItem): [number, number] => [f.position[1], f.position[1] + f.size[1]], [low, high] = heights(item);
      const level = ([a, b]: [number, number]) => low < b - 0.03 && high > a + 0.03;
      return [...built[doorHeights.findIndex(h => high <= h)], ...fixtures.filter(f => level([0, f.height])), ...items.filter(o => o !== item && level(heights(o))).map(shapeOf)];
    };
    const items: FurnitureItem[] = [];
    for (let i = 0; i < 14 && items.length < 6; i++) {
      const kind = ['sofa-3', 'wardrobe-2', 'chest', 'plant', 'bed-single', 'wall-cabinet'][roll(0, 5)];
      const item = piece(kind, somewhere(20), { id: `piece-${i}`, turn: roll(1, 5) < 3 ? roll(0, 3) * 90 : roll(0, 359), size: [roll(20, 240), roll(20, 230), roll(20, 110)], up: kind === 'wall-cabinet' ? roll(20, 160) : 0 });
      // only pieces that stand free: none of them is in a wall or in another one
      if (!around(item, items).some(t => overlap(shapeOf(item).corners, t.corners))) items.push(item);
    }
    for (const item of items) {
      const things = around(item, items), gaps = gapsOf(item, items, homeOf(home));
      for (const side of SIDES) {
        const slow = push(shapeOf(item), side, things), gap = at(gaps, side), where = `${name}: ${item.id}, ${item.catalogId} turned ${item.rotationY} at ${item.position}, ${side}`;
        assert.equal(gap?.cm, slow.cm, where);
        assert.ok(slow.touched.includes(gap.at.id ?? gap.at.kind), `${where}: ${JSON.stringify(gap.at)}, but it touches ${slow.touched}`);
        // the tape starts at the piece, runs straight away from it, ends where the next thing begins, and is as long as the number says
        const [dx, dy] = AWAY[side], long = (gap.to[0] - gap.from[0]) * dx + (gap.to[1] - gap.from[1]) * dy, tape = `${where}: the tape from ${gap.from} to ${gap.to}`;
        const touches = ([x, y]: Point, shapes: Shape[]) => shapes.some(s => overlap(box(x - 0.01, y - 0.01, x + 0.01, y + 0.01), s.corners));
        assert.ok(gap.from[dx ? 1 : 0] === gap.to[dx ? 1 : 0] && long > gap.cm - 0.02 && long < gap.cm + 1.02, tape);
        assert.ok(touches(gap.from, [shapeOf(item)]) && touches(gap.to, things), tape);
        met[gap.at.kind]++; if (item.rotationY % 90) turned++;
        if (gap.at.kind === 'wall' && gap.cm > 0 && homeOf(home).doors.some(d => d.kind === 'open' && passes(d, gap))) through++;
      }
    }
  }
  assert.ok(met.wall > 2000 && met.item > 700 && met.fixture > 80 && turned > 2000 && through > 20 && dented > 200, JSON.stringify({ ...met, turned, through, dented }));
});

/** Does a tape run through this opening? */
function passes(d: Home['doors'][number], { from, to }: Gap): boolean {
  const [a, b] = d.axis === 'x' ? [from, to] : [[from[1], from[0]], [to[1], to[0]]];
  return a[0] / 100 > d.s0 && a[0] / 100 < d.s1 && a[0] === b[0] && Math.min(a[1], b[1]) / 100 < d.faceA && Math.max(a[1], b[1]) / 100 > d.faceB;
}

test('what the page calls free is free: no piece of the sample homes that can be moved by its gap gets in the way', () => {
  let moves = 0;
  for (const id of ['courtyard', 'studio', 'family', 'house']) {
    const { plan: p, designs: [{ furniture }] } = openSample(id), home = homeOf(p);
    for (const item of furniture) if (catalogById.get(item.catalogId)!.solid) for (const gap of gapsOf(item, furniture, home)) {
      const [dx, dy] = AWAY[gap.side], there = { ...item, position: [item.position[0] + (dx * gap.cm) / 100, item.position[1], item.position[2] + (dy * gap.cm) / 100] as FurnitureItem['position'] };
      const found = clashes(there, furniture, home).filter(c => c.kind !== 'door' && c.kind !== 'outside');
      assert.deepEqual(found, [], `${id}: ${item.catalogId} ${gap.cm} cm to the ${gap.side}`);
      if (gap.cm) moves++;
    }
  }
  assert.ok(moves > 200, String(moves));
});
