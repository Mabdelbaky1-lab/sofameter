import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOARD, HERRINGBONE as side, boardAt } from './textures.ts';

test('a herringbone floor has no gap and no board that lies on another one, and its picture can be repeated', () => {
  const steps = 300, found = new Map<number, number>();
  for (let i = 0; i < steps; i++) for (let j = 0; j < steps; j++) {
    const x = ((i + 0.31) / steps) * side, y = ((j + 0.57) / steps) * side, { id, standing, along, across } = boardAt(x, y);
    assert.ok(along >= 0 && along < BOARD && across >= 0 && across < 1, `${x}, ${y}: ${along}, ${across}`);
    // the middle of this board belongs to it as well: along the board one way, and at a right angle to it the other way
    const r = Math.SQRT1_2, a = BOARD / 2 - along, b = 0.5 - across, [da, db] = standing ? [b, a] : [a, b], middle = boardAt(x + (da - db) * r, y + (da + db) * r);
    assert.equal(middle.id, id); assert.ok(Math.abs(middle.along - BOARD / 2) < 1e-6 && Math.abs(middle.across - 0.5) < 1e-6);
    for (const [dx, dy] of [[side, 0], [0, side], [-side, 3 * side]] as const) assert.equal(boardAt(x + dx, y + dy).id, id);
    found.set(id, (found.get(id) ?? 0) + 1);
  }
  assert.equal(found.size, 8 * BOARD, 'every board of the picture is there once');
  for (const [id, count] of found) assert.ok(Math.abs((count / steps ** 2) * side ** 2 - BOARD) < 0.15, `${id} covers ${(count / steps ** 2) * side ** 2}`);
});
