import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FIRST, placeFirst } from './first.ts';

test('the free part of the live picture is the free part of the still one, at every size of the window', () => {
  for (const lang of ['en', 'ar'] as const) for (const [width, height] of [[1440, 900], [1280, 720], [1920, 1080], [1024, 768], [768, 1024], [390, 844], [412, 915], [844, 390], [320, 640]]) {
    const { still, left, top, scale, insets } = placeFirst(width, height, lang), { width: w, height: h, insets: i } = FIRST[still];
    assert.ok(Math.abs(width - insets.left - insets.right - (w - i.left - i.right) * scale) < 1e-6);
    assert.ok(Math.abs(height - insets.top - insets.bottom - (h - i.top - i.bottom) * scale) < 1e-6);
    // no gap beside the still picture, except on large phones, where the mat goes on
    if (still !== 'tall') assert.ok(left <= 1e-6 && top <= 1e-6 && left + w * scale >= width - 1e-6 && top + h * scale >= height - 1e-6);
    assert.equal(still, width < 560 || (width < 860 && height >= width) ? 'tall' : lang === 'ar' ? 'wide-ar' : 'wide-en');
  }
  assert.deepEqual(placeFirst(1440, 900, 'en').insets, FIRST['wide-en'].insets);
});
