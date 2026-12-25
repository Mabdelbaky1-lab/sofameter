import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Rect } from '../../src/fit/types.ts';
import { freeStretches, glides, openStretches, roomLeft, turned, wallsAround } from '../../src/fit/walls.ts';
import { dice, randomHome } from './random.ts';

test('walls are what no rectangle covers', () => {
  const area = (rects: Rect[]) => rects.reduce((sum, r) => sum + (r[2] - r[0]) * (r[3] - r[1]), 0), everything = 2e5 ** 2;
  assert.equal(area(wallsAround([])), everything);
  assert.equal(area(wallsAround([[0, 0, 300, 100], [0, 0, 100, 300]])), everything - 50_000);                 // two halls, they overlap
  assert.equal(area(wallsAround([[0, 0, 100, 100], [100, 20, 110, 90], [110, 0, 200, 100]])), everything - 19_700); // two rooms and a door
});

test('the room that is left: a box in the middle of a room, straight and turned', () => {
  const walls = wallsAround([[0, 0, 200, 100]]);
  assert.equal(roomLeft(walls, [50, 30], { x: 100, y: 50, angle: 0 }), 40);
  assert.equal(roomLeft(walls, [50, 30], { x: 100, y: 45, angle: 0 }), 30);
  // turned by 45 degrees it reaches 80 / sqrt(2) up and down
  assert.ok(Math.abs(roomLeft(walls, [50, 30], { x: 100, y: 50, angle: 45 }) - 2 * (50 - 80 / Math.SQRT2) / Math.SQRT2) < 1e-9);
});

test('free stretches are free, and what is not open is blocked', () => {
  const d = dice(5), inside = (stretches: number[], x: number) => stretches.some((from, k) => k % 2 === 0 && x > from + 1e-6 && x < stretches[k + 1] - 1e-6);
  let free = 0, blocked = 0;
  for (let n = 0; n < 3000; n++) {
    const walls = wallsAround(randomHome(n % 20).floor.map(part => part.rect)), half: [number, number] = [d.whole(20, 130), d.whole(15, 50)];
    const angle = d.pick([0, 90, d.next() * 180]), box = turned(half, angle), y0 = d.whole(0, 1200), y1 = y0 + d.whole(0, 60);
    const sure = freeStretches(walls, box, y0, y1, 0, 1200), open = openStretches(walls, box, box, y0, y1, 0, 1200);
    for (let k = 0; k < 20; k++) {
      const x = d.next() * 1200, y = y0 + d.next() * (y1 - y0), room = roomLeft(walls, half, { x, y, angle });
      if (inside(sure, x)) { free++; assert.ok(room > -1e-6); }
      if (!inside(open, x) && !open.includes(x)) { blocked++; assert.ok(room < 1e-6); }
    }
  }
  assert.ok(free > 3000 && blocked > 20_000, `${free} ${blocked}`);
});

test('a move is only called free if every place on it is free', () => {
  const d = dice(6);
  let free = 0;
  for (let n = 0; n < 4000; n++) {
    const walls = wallsAround(randomHome(n % 20).floor.map(part => part.rect)), half: [number, number] = [d.whole(10, 80), d.whole(10, 40)];
    const from = { x: d.next() * 1200, y: d.next() * 1200, angle: d.next() * 360 };
    const to = { x: from.x + d.whole(-150, 150), y: from.y + d.whole(-150, 150), angle: from.angle + d.pick([0, d.whole(-90, 90)]) };
    if (!glides(walls, half, from, to)) continue;
    free++;
    for (let t = 0; t <= 1; t += 1 / 64) {
      const at = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, angle: from.angle + (to.angle - from.angle) * t };
      assert.ok(roomLeft(walls, half, at) > -1e-5, JSON.stringify({ from, to, half, t }));
    }
  }
  assert.ok(free > 300, `${free}`);
});
