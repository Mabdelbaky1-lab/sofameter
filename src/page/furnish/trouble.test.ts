import '../testing.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freshItem } from '../../core/store.ts';
import type { Gap } from '../../design/gaps.ts';
import { itemName } from '../../export/list.ts';
import type { FurnitureItem } from '../../design/types.ts';
import { openSample } from '../../samples/index.ts';
import { homeOf } from '../../plan/derive.ts';
import { say } from '../texts.ts';
import { spaceLeft, troubleWith } from './trouble.ts';

const { plan, designs: [design] } = openSample('courtyard'), home = homeOf(plan);
const plain = (text: string): string => text.replace(/[\u2068\u2069]/g, '');
const chair = (x: number, y: number, id = 'x'): FurnitureItem => ({ ...freshItem('armchair')!, id, position: [x, 0, y] });
const only = (item: FurnitureItem, ...others: FurnitureItem[]): Parameters<typeof troubleWith>[1] => ({ home, design: { ...design, furniture: [item, ...others] } });

test('a piece with room around it is in nobody’s way', () => {
  assert.equal(troubleWith(chair(3, 2.2), only(chair(3, 2.2)), 'en'), null);
});

test('in front of a door the words are about the door, and its name is there', () => {
  const door = home.doors.find(d => d.kind === 'swing')!, inside = door.rooms.find(Boolean)!, [x0, y0, x1, y1] = home.roomsById.get(inside)!.bounds;
  const s = (door.s0 + door.s1) / 2, at = door.axis === 'x' ? [s, Math.abs(door.faceA - y0) < Math.abs(door.faceA - y1) ? y0 + 0.5 : y1 - 0.5] : [Math.abs(door.faceA - x0) < Math.abs(door.faceA - x1) ? x0 + 0.5 : x1 - 0.5, s];
  const item = chair(at[0], at[1]), trouble = troubleWith(item, only(item), 'en')!;
  assert.equal(trouble.title, 'furnish.door'); assert.deepEqual(trouble.doors, [door.id]); assert.equal(plain(trouble.what), door.names.en);
  assert.equal(plain(troubleWith(item, only(item), 'ar')!.what), door.names.ar);
});

test('another piece and a wall are named, each one once', () => {
  const item = chair(3, 2.2), other = chair(3.1, 2.3, 'y'), third = chair(2.9, 2.3, 'z');
  const trouble = troubleWith(item, only(item, other), 'en')!;
  assert.equal(trouble.title, 'furnish.nofit'); assert.equal(plain(trouble.what), itemName(other, 'en')); assert.deepEqual(trouble.doors, []);
  assert.equal(plain(troubleWith(item, only(item, other, third), 'en')!.what), itemName(other, 'en'), 'two armchairs are one word');
  const [x0, y0] = home.roomsById.get('living')!.bounds, corner = chair(x0, y0 + 1.2);
  assert.equal(plain(troubleWith(corner, only(corner), 'ar')!.what), say('ar', 'paint.wall'));
  const both = { ...other, name: 'Red one' }, near = chair(x0, y0 + 1.2), stands = { ...both, position: [x0 + 0.3, 0, y0 + 1.3] as [number, number, number] };
  assert.equal(plain(troubleWith(near, only(near, stands), 'en')!.what), `${say('en', 'paint.wall')} and Red one`);
});

test('what is taller than its room does not fit in any place of it, and the ceiling is named', () => {
  const at = (x: number, y: number, height: number): FurnitureItem => ({ ...chair(x, y), size: [0.8, height, 0.8] }), high = home.roomsById.get('living')!.ceiling!;
  assert.equal(troubleWith(at(3, 2.2, high), only(at(3, 2.2, high)), 'en'), null, 'it may touch the ceiling');
  for (const lang of ['en', 'ar'] as const) {
    const { title, what, tooTall } = troubleWith(at(3, 2.2, high + 0.01), only(at(3, 2.2, high + 0.01)), lang)!;
    assert.deepEqual([title, plain(what), tooTall], ['furnish.nofit', say(lang, 'paint.ceiling'), true]);
  }
  const [x, y] = home.roomsById.get('courtyard')!.labelPos, tree = at(x, y, 5);
  assert.equal(troubleWith(tree, only(tree), 'en'), null, 'over a courtyard there is only the sky');
  assert.equal(troubleWith(chair(3, 2.2), only(chair(3, 2.2), chair(3.1, 2.3, 'y')), 'en')!.tooTall, false);
});

test('outside of the home nothing is in the way, there is only no floor', () => {
  const item = chair(-6, -6), trouble = troubleWith(item, only(item), 'en')!;
  assert.deepEqual([trouble.title, trouble.what], ['furnish.nofit', '']);
});

test('what is left beside a piece can be heard, with the names of what stands there', () => {
  const now = { home, design }, table = design.furniture.find(f => f.catalogId === 'coffee-table-round')!, [sink] = home.fixtures;
  const gaps: Gap[] = [{ side: 'west', from: [0, 0], to: [106, 0], cm: 106, at: { kind: 'wall', id: null } }, { side: 'east', from: [300, 0], to: [370, 0], cm: 70, at: { kind: 'item', id: table.id } }];
  assert.equal(plain(spaceLeft(gaps, now, 'cm', 'en')), `${say('en', 'paint.wall')} 106 cm and ${itemName(table, 'en')} 70 cm`);
  assert.ok(plain(spaceLeft([{ ...gaps[0], at: { kind: 'fixture', id: sink.id } }], now, 'cm', 'ar')).includes('106')); assert.equal(spaceLeft([], now, 'cm', 'en'), '');
});
