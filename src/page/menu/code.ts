// The drawing of the code that another phone can scan.
import type { Code } from '../../link/qr.ts';

/** White squares around it. Without them a camera does not find the code. */
const EDGE = 4;

/**
 * The picture, and how long its sides are in pixels of the page. Every square is about `square` of them wide. `density` says how many
 * pixels of the screen one of them has: a square always gets whole ones, otherwise some would become thinner than others.
 */
export function codePicture({ size, dark }: Code, density: number, square: number): { address: string; side: number } {
  const squares = size + 2 * EDGE, runs: string[] = [];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (!dark(x, y)) continue;
    const from = x;
    while (x + 1 < size && dark(x + 1, y)) x++;
    const long = x + 1 - from;
    runs.push(`M${from + EDGE} ${y + EDGE}h${long}v1h-${long}z`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${squares} ${squares}" shape-rendering="crispEdges"><path d="${runs.join('')}"/></svg>`;
  return { address: `data:image/svg+xml,${encodeURIComponent(svg)}`, side: (squares * Math.round(square * density)) / density };
}
