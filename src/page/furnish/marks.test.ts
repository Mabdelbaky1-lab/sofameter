import '../testing.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Gap } from '../../design/gaps.ts';
import type { FurnitureItem } from '../../design/types.ts';
import { doorLeaves } from '../../geometry/doors.ts';
import { home, openSampleHome } from '../state.ts';
import { say } from '../texts.ts';
import { marksOf, stripsOf } from './marks.ts';
import type { Trouble } from './trouble.ts';

const now = () => home.getState();
const sofa = (): FurnitureItem => ({ ...now().design.furniture.find(f => f.catalogId === 'sofa-3')!, position: [5, 0, 2], size: [2.28, 0.85, 0.95], rotationY: 90 });
/** What the engine would find: 106 cm to the north, and to the south it touches. */
const GAPS: Gap[] = [{ side: 'north', from: [500, 86], to: [500, 192], cm: 106, at: { kind: 'wall', id: null } }, { side: 'south', from: [500, 314], to: [500, 314], cm: 0, at: { kind: 'item', id: 'x' } }];

test('two tapes say what is left beside the piece, with the number of the engine', () => {
  openSampleHome('courtyard');
  const { tapes, signs, outlines, swings } = marksOf(sofa(), null, GAPS, now().home, 'cm', 'en');
  assert.deepEqual(tapes, [{ from: [500, 86], to: [500, 192], height: 0, tone: 'measure' }], 'where nothing is left there is no tape, but a sign');
  assert.deepEqual(signs.map(s => [s.words, s.at.join(), s.tone]), [['106 cm', '500,139', 'measure'], ['0 cm', '500,314', 'measure']]);
  assert.equal(outlines.length + swings.length, 0, 'the line around what is chosen is drawn by the picture itself');
  const inMillimetres = marksOf(sofa(), null, GAPS, now().home, 'mm', 'ar').signs[0].words;
  assert.ok(/1.?060|١.?٠٦٠/.test(inMillimetres) && inMillimetres.includes('\u0645'), inMillimetres);
});

test('for what does not stand on the floor the tapes hang as high as the piece', () => {
  openSampleHome('courtyard');
  const { tapes, signs } = marksOf({ ...sofa(), position: [5, 1.2, 2] }, null, GAPS, now().home, 'cm', 'en');
  assert.equal(tapes[0].height, 120); assert.equal(signs[0].height, 120);
});

test('a blocked door: a red line around the piece, the way of the leaf, and the sign stands in it', () => {
  openSampleHome('courtyard');
  const door = now().home.doors.find(d => d.kind === 'swing')!, trouble: Trouble = { title: 'furnish.door', what: 'x', doors: [door.id], tooTall: false };
  const { tapes, signs, outlines, swings } = marksOf(sofa(), trouble, GAPS, now().home, 'cm', 'ar'), [{ hinge, width }] = doorLeaves(door);
  assert.equal(tapes.length, 0, 'nobody measures as long as it does not fit'); assert.deepEqual(swings, [door.id]);
  assert.deepEqual(outlines, [{ at: [500, 200], size: [228, 95], angle: 90, tone: 'wrong' }]);
  assert.equal(signs.length, 1); assert.equal(signs[0].words, say('ar', 'furnish.door')); assert.equal(signs[0].tone, 'no');
  const [x, y] = signs[0].at.map(v => v / 100), far = Math.hypot(x - hinge[0], y - hinge[1]);
  assert.ok(far > 0.3 * width && far < width, `${far} from the hinge of a leaf of ${width}`);
});

test('something else in the way: the sign stands on the piece', () => {
  openSampleHome('courtyard');
  for (const doors of [[], [now().home.doors.find(d => d.kind === 'slide')!.id]]) {
    const { signs, swings } = marksOf(sofa(), { title: 'furnish.nofit', what: 'x', doors, tooTall: false }, [], now().home, 'cm', 'en');
    assert.deepEqual([signs[0].at, signs[0].height, signs[0].words], [[500, 200], 85, say('en', 'furnish.nofit')]); assert.deepEqual(swings, doors);
  }
});

test('every wall that gets the paint has a yellow strip at its foot, on the side of the room and not where a room is open', () => {
  openSampleHome('courtyard'); const { home: built } = now(), living = built.roomsById.get('living')!, [x0, y0, x1, y1] = living.bounds.map(v => v * 100);
  const strips = stripsOf(built, living.walls.map(w => w.id)), area = ({ size: [w, d] }: { size: readonly [number, number] }): number => w * d;
  assert.ok(strips.length >= 4 && strips.every(s => s.tone === 'measure' && s.filled && Math.min(...s.size) === 10 && area(s) > 0));
  for (const { at: [x, y], size: [w, d] } of strips) assert.ok(x - w / 2 >= x0 - 1 && x + w / 2 <= x1 + 1 && y - d / 2 >= y0 - 1 && y + d / 2 <= y1 + 1, `${x},${y} ${w}×${d} lies in the room`);
  assert.deepEqual(stripsOf(built, ['living.floor', 'living.ceiling', 'd-front.leaf']), [], 'only walls');
});
