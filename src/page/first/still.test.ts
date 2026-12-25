import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Lang } from '../../plan/words.ts';
import { FIRST } from '../../scene/first.ts';
import { gateIn, placeStill, stillGround, type StillPlace, type Words } from './still.ts';

const near = (a: number, b: number, what: string): void => { assert.ok(Math.abs(a - b) < 0.01, `${what}: ${a} instead of ${b}`); };
/** Beside the home on a wide window the words are `wide` pixels wide, 56 pixels away from the edge. */
const beside = (lang: Lang, width: number, wide = 404): Words => ({ lang, top: 200, left: lang === 'ar' ? width - 56 - wide : 56, right: lang === 'ar' ? width - 56 : 56 + wide });
const below = (top: number, width = 390): Words => ({ lang: 'en', top, left: 20, right: width - 20 });

test('in the window for which it was taken the still picture fills the window', () => {
  for (const [lang, still] of [['en', 'wide-en'], ['ar', 'wide-ar']] as const) {
    const { insets, ...place } = placeStill(1440, 900, beside(lang, 1440)), first = FIRST[still].insets;
    assert.equal(place.still, still);
    near(place.scale, 1, 'scale'); near(place.left, 0, 'left'); near(place.top, 0, 'top');
    for (const side of ['left', 'top', 'right', 'bottom'] as const) near(insets[side], first[side], side);
    assert.equal(stillGround({ ...place, insets }, () => 'home.webp'), `url("home.webp") ${place.left}px ${place.top}px / ${1440 * place.scale}px ${900 * place.scale}px no-repeat`);
  }
});

test('a flat window makes the home smaller instead of cutting it off, and it stands in the middle of the room beside the words', () => {
  for (const [width, height] of [[1920, 950], [1536, 730], [1366, 650], [844, 330]]) for (const lang of ['en', 'ar'] as const) {
    const { insets: { left, top, right, bottom } } = placeStill(width, height, beside(lang, width, 300)), [before, after] = lang === 'ar' ? [0, 356] : [356, 0], what = `${width} x ${height} ${lang}`;
    assert.ok(top > 0 && bottom > 0 && left > before - 15 && right > after - 15, `${what}: ${JSON.stringify({ left, top, right, bottom })}`);
    near((width - left - right) / (height - top - bottom), 960 / 808, `${what}: the shape of the free part`);
    // a little closer to the words than to the edge of the window, as in the window for which the picture was taken
    const [toWords, toEdge] = lang === 'ar' ? [right - after, left - before] : [left - before, right - after];
    near(toEdge - toWords, (48 * height) / 900, `${what}: in the middle`);
  }
});

test('a narrow window makes room for the words, too', () => {
  const { scale, insets } = placeStill(1024, 768, beside('en', 1024, 350));
  assert.ok(scale > 0.55 && insets.left > 390 && insets.right > 0, JSON.stringify(insets));
});

test('on a phone the home stands between the bar and the words, and with very large letters behind them rather than as a stamp', () => {
  const seen = ({ scale, insets: { top } }: StillPlace): number[] => [0.074, 0.914].map(share => top + share * 420 * scale);
  near(placeStill(390, 844, below(500)).scale, 1, 'as wide as the window');
  const low = placeStill(390, 664, below(400)), [top, bottom] = seen(low);
  near(top, 66, 'below the bar'); near(bottom, 376, 'above the words'); assert.ok(low.scale > 0.85 && low.scale < 1);
  for (const words of [340, 40]) {
    const place = placeStill(375, 553, below(words, 375)), { left, right } = place.insets;
    near(375 - left - right, 300, `words at ${words}: as wide as the live picture at least`); near(seen(place)[0], 66, 'still below the bar');
  }
});

test('where the picture ends inside of the window, its mat goes over into the bare one', () => {
  const ground = stillGround(placeStill(1920, 950, beside('en', 1920)), name => `${name}.webp`)!;
  assert.match(ground, /^linear-gradient\(to right, var\(--mat\) [\d.]+px, transparent [\d.]+px\), linear-gradient\(to left, var\(--mat\) [\d.]+px, transparent [\d.]+px\), url\("wide-en\.webp"\) /);
  assert.equal(stillGround(placeStill(390, 844, below(500)), () => null), null, 'no picture, no ground');
});

test('the gate moves with the picture', () => {
  const [x, y] = gateIn(placeStill(1440, 900, beside('en', 1440))), smaller = placeStill(1536, 730, beside('en', 1536)), [x2, y2] = gateIn(smaller);
  near((x2 - smaller.left) / smaller.scale, x, 'across'); near((y2 - smaller.top) / smaller.scale, y, 'down');
});
