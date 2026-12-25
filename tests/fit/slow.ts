// A second opinion on the number, as simple as possible: a grid of positions, every one of them looked at, and a flood from
// the start to the goal. It does not look between the positions, so it is only right within a few centimetres, and it is slow.
import type { Pose, Problem, Rect } from '../../src/fit/types.ts';

/** Is there a chain of free grid positions for a piece that is `grow` centimetres longer and wider? */
export function slowlyThere({ floor, start, goal, piece: { length: l, depth: d, height: h }, poses }: Problem, grow: number, step: number, turn: number): boolean {
  const all = floor.map(part => part.rect), x0 = Math.min(...all.map(r => r[0])), y0 = Math.min(...all.map(r => r[1]));
  const nx = Math.floor((Math.max(...all.map(r => r[2])) - x0) / step) + 1, ny = Math.floor((Math.max(...all.map(r => r[3])) - y0) / step) + 1;
  const nt = Math.round(180 / turn), size = nx * ny * nt;

  /** 1 for every position at which a rectangle of this size lies inside the given ones. */
  const free = (rects: Rect[], length: number, width: number): Uint8Array => {
    const map = new Uint8Array(size).fill(1), a = Math.max(0.01, length + grow) / 2, b = Math.max(0.01, width + grow) / 2, R = Math.hypot(a, b);
    // the walls: every cell between the lines of the rectangles that none of them covers
    const lines = (k: 0 | 1) => [...new Set([-1e4, 1e4, ...rects.flatMap(r => [r[k], r[k + 2]])])].sort((p, q) => p - q), xs = lines(0), ys = lines(1);
    for (let i = 1; i < xs.length; i++) for (let j = 1; j < ys.length; j++) {
      if (rects.some(r => r[0] <= xs[i - 1] && r[2] >= xs[i] && r[1] <= ys[j - 1] && r[3] >= ys[j])) continue;
      const cx = (xs[i - 1] + xs[i]) / 2, cy = (ys[j - 1] + ys[j]) / 2, w = (xs[i] - xs[i - 1]) / 2, v = (ys[j] - ys[j - 1]) / 2;
      const ix0 = Math.max(0, Math.ceil((cx - w - R - x0) / step)), ix1 = Math.min(nx - 1, Math.floor((cx + w + R - x0) / step));
      const iy0 = Math.max(0, Math.ceil((cy - v - R - y0) / step)), iy1 = Math.min(ny - 1, Math.floor((cy + v + R - y0) / step));
      for (let t = 0; t < nt; t++) {
        const angle = t * turn * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle), c = Math.abs(cos), s = Math.abs(sin);
        for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
          const x = x0 + ix * step - cx, y = y0 + iy * step - cy;
          if (Math.abs(x) < w + a * c + b * s - 1e-6 && Math.abs(y) < v + a * s + b * c - 1e-6
            && Math.abs(x * cos + y * sin) < a + w * c + v * s - 1e-6 && Math.abs(y * cos - x * sin) < b + w * s + v * c - 1e-6) map[(t * ny + iy) * nx + ix] = 0;
        }
      }
    }
    return map;
  };
  const high = (tall: number) => floor.filter(part => part.top >= tall).map(part => part.rect);
  const shape: Record<Pose, [number, number, number]> = { flat: [l, d, h], back: [l, h, d], end: [h, d, l] };
  const maps = poses.map(pose => free(high(shape[pose][2]), shape[pose][0], shape[pose][1]));
  const tips: { a: number; b: number; map: Uint8Array }[] = [];
  const tip = (a: Pose, b: Pose, length: number, width: number, tall: number) => {
    if (poses.includes(a) && poses.includes(b)) tips.push({ a: poses.indexOf(a), b: poses.indexOf(b), map: free(high(tall), length, width) });
  };
  tip('flat', 'back', l, Math.hypot(d, h), Math.hypot(d, h));
  tip('flat', 'end', Math.hypot(l, h), d, Math.hypot(l, h));
  tip('back', 'end', Math.hypot(l, d), h, Math.hypot(l, d));

  const end = free(goal, l, d), seen = poses.map(() => new Uint8Array(size)), todo: number[] = [];
  const visit = (pose: number, k: number) => { if (maps[pose][k] && !seen[pose][k]) { seen[pose][k] = 1; todo.push(pose * size + k); } };
  poses.forEach((pose, i) => { const begin = free(start, shape[pose][0], shape[pose][1]); for (let k = 0; k < size; k++) if (begin[k]) visit(i, k); });
  while (todo.length) {
    const s = todo.pop()!, pose = Math.floor(s / size), k = s % size, ix = k % nx, iy = Math.floor(k / nx) % ny, t = Math.floor(k / nx / ny);
    if (poses[pose] === 'flat' && end[k]) return true;
    if (ix > 0) visit(pose, k - 1);
    if (ix < nx - 1) visit(pose, k + 1);
    if (iy > 0) visit(pose, k - nx);
    if (iy < ny - 1) visit(pose, k + nx);
    visit(pose, ((t + 1) % nt * ny + iy) * nx + ix);
    visit(pose, ((t + nt - 1) % nt * ny + iy) * nx + ix);
    for (const { a, b, map } of tips) {
      // tipped up from its back it stands across: another angle than before
      const across = poses[a] === 'back' && poses[b] === 'end' ? nt / 2 : 0, turned = (by: number) => ((t + by + nt) % nt * ny + iy) * nx + ix;
      if (pose === a && map[k]) visit(b, turned(across));
      if (pose === b && map[turned(-across)]) visit(a, turned(-across));
    }
  }
  return false;
}
