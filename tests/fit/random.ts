// Random invented homes: a square that is cut into rooms again and again, doors between neighbours, open door leaves, fixtures.
import type { FloorPart, Piece, Problem, Rect } from '../../src/fit/types.ts';

/** Small repeatable random numbers. */
export function dice(seed: number) {
  let s = seed >>> 0;
  const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, whole: (a: number, b: number) => a + Math.floor(next() * (b - a + 1)), pick: <T>(list: readonly T[]) => list[Math.floor(next() * list.length)] };
}

export function randomPiece(d: ReturnType<typeof dice>): Piece {
  const kinds: [number, number, number, number, number, number][] = [
    [160, 300, 80, 110, 70, 100], // sofa
    [190, 210, 90, 200, 20, 40],  // mattress or bed base
    [80, 250, 40, 65, 180, 240],  // wardrobe
    [100, 260, 70, 110, 70, 78],  // table
    [60, 100, 60, 100, 70, 110],  // armchair
    [80, 240, 35, 60, 40, 90],    // sideboard
  ];
  const k = d.pick(kinds);
  return { length: d.whole(k[0], k[1]), depth: d.whole(k[2], k[3]), height: d.whole(k[4], k[5]) };
}

export function randomHome(seed: number, size = 1200, rooms = 10): Problem {
  const d = dice(seed), wall = d.pick([8, 10, 15]);
  let parts: Rect[] = [[0, 0, size, size]];
  while (parts.length < rooms) {
    // cut the largest room, sometimes into a hall and the rest
    parts.sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]));
    const r = parts.shift()!, along = r[2] - r[0] > r[3] - r[1] ? 0 : 1, long = r[along + 2] - r[along];
    const short = r[3 - along] - r[1 - along];
    const hall = d.next() < 0.35, at = r[along] + (hall ? d.whole(90, 140) : d.whole(Math.floor(long * 0.35), Math.floor(long * 0.65)));
    if (r[along + 2] - at - wall < 90 || short < 90) { parts.push(r); break; }
    const one = r.slice() as Rect, two = r.slice() as Rect;
    one[along + 2] = at; two[along] = at + wall;
    parts.push(one, two);
  }
  const floor: FloorPart[] = parts.map((rect, i) => ({ rect, top: d.pick([240, 250, 270, 300]), name: `room ${i}` }));
  // doors between neighbours: first as many as it takes to reach every room, then a few more
  const reached = new Set([0]), pairs: [number, number, Rect][] = [];
  for (let i = 0; i < parts.length; i++) for (let j = 0; j < parts.length; j++) for (const a of [0, 1] as const) {
    const p = parts[i], q = parts[j], b = 1 - a;
    if (q[a] - p[a + 2] !== wall) continue;
    const lo = Math.max(p[b], q[b]), hi = Math.min(p[b + 2], q[b + 2]);
    if (hi - lo < 80) continue;
    const width = Math.min(hi - lo, d.whole(68, 105)), from = d.whole(lo, hi - width);
    const rect: Rect = a === 0 ? [p[2], from, q[0], from + width] : [from, p[3], from + width, q[1]];
    pairs.push([i, j, rect]);
  }
  const add = (rect: Rect) => floor.push({ rect, top: d.pick([195, 200, 205, 210, 220]), name: `door ${floor.length}` });
  for (let grown = true; grown;) {
    grown = false;
    for (const [i, j, rect] of pairs) if (reached.has(i) !== reached.has(j)) { reached.add(i); reached.add(j); add(rect); grown = true; }
  }
  for (const [i, j, rect] of pairs) if (d.next() < 0.1 && reached.has(i) && reached.has(j)) add(rect);
  // the front door in the bottom wall of a room that touches it
  const outer = parts.map((r, i) => ({ r, i })).filter(({ r, i }) => r[3] === size && reached.has(i) && r[2] - r[0] >= 100);
  const { r: entry, i: entryRoom } = d.pick(outer), w = d.whole(80, 100), x = d.whole(entry[0], entry[2] - w);
  floor.push({ rect: [x, size, x + w, size + 25], top: 210, name: 'front door' });
  const outside: Rect = [x - 150, size + 25, x + w + 150, size + 325];
  floor.push({ rect: outside, top: 400, name: 'outside' });
  const targets = Array.from(reached).filter(i => i !== entryRoom);
  const goal = parts[targets.length ? d.pick(targets) : entryRoom];
  return { id: `random ${seed}`, floor, start: [outside], goal: [goal], piece: randomPiece(d), poses: d.pick([['flat'], ['flat', 'back'], ['flat', 'back', 'end'], ['flat', 'back', 'end']]) };
}

/** The rectangle without the hole: up to four pieces. */
function minus([x0, y0, x1, y1]: Rect, [a0, b0, a1, b1]: Rect): Rect[] {
  if (a0 >= x1 || a1 <= x0 || b0 >= y1 || b1 <= y0) return [[x0, y0, x1, y1]];
  const all: Rect[] = [[x0, y0, x1, b0], [x0, b1, x1, y1], [x0, y0, a0, y1], [a1, y0, x1, y1]];
  return all.filter(r => r[2] > r[0] && r[3] > r[1]);
}

/** The same homes with open door leaves and fixtures standing in the rooms. */
export function furnished(seed: number, size = 1200, rooms = 10): Problem {
  const p = randomHome(seed, size, rooms), d = dice(seed + 99991);
  const holes: Rect[] = [];
  const parts = p.floor.filter(f => f.name!.startsWith('room')), doors = p.floor.filter(f => f.name!.startsWith('door') || f.name === 'front door');
  for (const { rect: [x0, y0, x1, y1] } of doors) {
    if (d.next() < 0.3) continue;
    const leaf = 4, first = d.next() < 0.5;
    const horizontal = parts.some(({ rect: r }) => (r[3] === y0 || r[1] === y1) && r[0] <= x0 && r[2] >= x1);
    if (horizontal) { const w = x1 - x0, x = first ? x0 - leaf : x1, up = d.next() < 0.5 || y1 === size + 25; holes.push(up ? [x, y0 - w, x + leaf, y0] : [x, y1, x + leaf, y1 + w]); }
    else { const w = y1 - y0, y = first ? y0 - leaf : y1, left = d.next() < 0.5; holes.push(left ? [x0 - w, y, x0, y + leaf] : [x1, y, x1 + w, y + leaf]); }
  }
  for (const { rect: [x0, y0, x1, y1] } of parts) for (let k = d.whole(0, 3); k > 0; k--) {
    const w = d.whole(35, 80), h = d.whole(35, 80), side = d.whole(0, 3);
    if (x1 - x0 < w + 100 || y1 - y0 < h + 100) continue;
    const x = side === 0 ? x0 : side === 1 ? x1 - w : d.whole(x0, x1 - w), y = side === 2 ? y0 : side === 3 ? y1 - h : d.whole(y0, y1 - h);
    const hole: Rect = [x, y, x + w, y + h];
    // not in front of a door
    if (doors.some(({ rect: r }) => r[0] < hole[2] + 80 && r[2] > hole[0] - 80 && r[1] < hole[3] + 80 && r[3] > hole[1] - 80)) continue;
    holes.push(hole);
  }
  const cut = (rect: Rect) => holes.reduce<Rect[]>((list, hole) => list.flatMap(r => minus(r, hole)), [rect]);
  return { ...p, id: `furnished ${seed}`, floor: p.floor.flatMap(f => f.name!.startsWith('room') ? cut(f.rect).map(rect => ({ ...f, rect })) : [f]), goal: p.goal.flatMap(cut) };
}
