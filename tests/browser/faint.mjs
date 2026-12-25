// Runs inside the page, sent there as text by run.mjs. It reads the real colours, whatever rule they come from.

/**
 * Words that are hard to read: less contrast than 4.5, or 3 when they are large, as WCAG 2 asks. Where no panel lies behind the words,
 * the colour of the mat counts. Buttons that have nothing to do right now may be pale. Nothing wrong gives an empty list.
 * Names and sizes in the drawing lie on floors whose colours only the picture knows: parts/draw.mjs measures them there.
 */
export function faint() {
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  /** Red, green, blue from 0 to 255 and how much it covers, from 0 to 1. The browser reads its own colours best. */
  const read = colour => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = colour; canvas.fillRect(0, 0, 1, 1); const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  const over = (top, below) => [...[0, 1, 2].map(i => top[i] * top[3] + below[i] * (1 - top[3])), 1];
  const brightness = colour => colour.slice(0, 3).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const behind = e => { const { backgroundColor } = getComputedStyle(e), own = read(backgroundColor); return own[3] > 0.99 || !e.parentElement ? own : over(own, behind(e.parentElement)); };

  const wrong = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const { data, parentElement: e } = walk.currentNode, words = data.trim();
    if (!words || !e.getClientRects().length || e.closest('script, style, noscript, [disabled], [aria-disabled=true], [inert], .quiet, svg.over')) continue;
    const { visibility, color, fill, fontSize, fontWeight } = getComputedStyle(e);
    if (visibility !== 'visible') continue;
    const size = parseFloat(fontSize), least = size >= 24 || (size >= 18.66 && fontWeight >= 600) ? 3 : 4.5;
    const ground = behind(e), [light, dark] = [brightness(over(read(e.closest('svg') ? fill : color), ground)), brightness(ground)].sort((a, b) => b - a), contrast = (light + 0.05) / (dark + 0.05);
    if (contrast < least) wrong.push(`"${words.slice(0, 40)}": ${contrast.toFixed(2)} instead of ${least}`);
  }
  return [...new Set(wrong)];
}
