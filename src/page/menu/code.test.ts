import '../testing.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Code } from '../../link/qr.ts';
import { codePicture } from './code.ts';

/** A code of invented squares: no row and no column is like another one. */
const invented = (size: number): Code => ({ size, dark: (x, y) => (x * x + 3 * y + x * y) % 5 < 2 });

/** Reads the picture as a phone would see it: every square of the drawing, dark or not. */
function squares(address: string): boolean[][] {
  const svg = decodeURIComponent(address.slice('data:image/svg+xml,'.length)), side = Number(/viewBox="0 0 (\d+) \1"/.exec(svg)![1]);
  const all = Array.from({ length: side }, () => Array.from({ length: side }, () => false));
  for (const [, x, y, long] of svg.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) for (let i = 0; i < Number(long); i++) all[Number(y)][Number(x) + i] = true;
  return all;
}

test('the drawn code has every dark square in its place and four white ones around', () => {
  for (const size of [21, 117]) {
    const code = invented(size), drawn = squares(codePicture(code, 1, 3).address);
    assert.equal(drawn.length, size + 8);
    drawn.forEach((row, y) => { row.forEach((dark, x) => {
      const [i, j] = [x - 4, y - 4], inside = i >= 0 && j >= 0 && i < size && j < size;
      assert.equal(dark, inside && code.dark(i, j), `${size}: ${x} ${y}`);
    }); });
  }
});

test('every square gets the same whole number of pixels of the screen, however fine that is', () => {
  for (const density of [1, 1.25, 1.5, 1.75, 2, 2.625, 3]) for (const size of [57, 117]) for (const about of [2, 3]) {
    const { side } = codePicture(invented(size), density, about), each = side / (size + 8), onScreen = each * density, where = `${size} squares, density ${density}, about ${about}: ${each}`;
    assert.ok(Math.abs(onScreen - Math.round(onScreen)) < 1e-9, where);
    assert.ok(Math.abs(each - about) * density < 0.5 + 1e-9, where);
  }
});
