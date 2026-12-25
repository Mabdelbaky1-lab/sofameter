// The walls of a home as small upright blocks, sorted into parts that can be cut low one by one: an outer wall belongs to the side
// of the home that it faces, an inner wall to the two rooms that it separates. Nothing here knows how a wall looks.
import type { Door, Home, Vec2, WallFace, Window } from '../plan/home.ts';
import type { Rect } from '../plan/types.ts';

/** Level of the ground around the home. */
export const GROUND = -0.12;
/** A wall is never thicker than this. What is longer runs along the wall. */
const THICK = 0.6;

/** A block has the same height everywhere. Above a window sill it is empty as far as the lintel. */
export interface Block {
  rect: Rect;
  /** Where it is solid, from below. */
  solid: [number, number][];
  /** Railing of this balcony. */
  rail?: string;
  /** The blocks to the north, east, south and west of it. */
  near: (Block | null)[];
  part: WallPart;
}

export interface WallPart {
  id: string;
  /** Only rooms that have just been added need it. It can grow while the walls that stood there before stay as they are. */
  added: boolean;
  /** "yard": low walls around a courtyard and railings. */
  kind: 'outer' | 'yard' | 'inner';
  /** The way out of the home. An inner wall has none. */
  out: Vec2 | null;
  /** Height of the whole wall. */
  height: number;
  blocks: Block[];
  /** Stretches of the painted faces in the rooms that this part carries, in metres along each face. */
  faces: { face: WallFace; from: number; to: number }[];
  doors: Door[];
  windows: Window[];
}

const NAMES = ['north', 'east', 'south', 'west'] as const;
export const WAYS: readonly Vec2[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const CORNERS: readonly Vec2[] = [[1, -1], [-1, -1], [1, 1], [-1, 1]];

export interface Walls { parts: WallPart[]; blockAt: (x: number, y: number) => Block | null }

export function wallsOf(home: Home, added: readonly string[] = []): Walls {
  const { solids, yard, yardHeight, height, blocks } = home.structure, holes = [...home.doors, ...home.windows].map(rectOf), lintels = blocks.filter(b => b.kind === 'lintel'), sills = blocks.filter(b => b.kind === 'sill');
  const rails = home.rooms.flatMap(r => r.rails.filter(x => x.visible).map(({ rect, height }) => ({ rect, height, room: r.id })));
  const all = [...solids, ...holes, ...rails.map(r => r.rect), ...home.rooms.flatMap(r => r.rects)];
  const xs = sorted(all.flatMap(r => [r[0], r[2]])), ys = sorted(all.flatMap(r => [r[1], r[3]])), wide = xs.length - 1, deep = ys.length - 1;

  const cells: (Block | null)[] = Array(Math.max(0, wide * deep)).fill(null), space: (string | null)[] = Array(cells.length).fill(null), low = new Set<Block>();
  const each = ([x0, y0, x1, y1]: Rect, visit: (index: number, i: number, j: number) => void) => {
    for (let j = ys.indexOf(y0); j >= 0 && j < ys.indexOf(y1); j++) for (let i = xs.indexOf(x0); i >= 0 && i < xs.indexOf(x1); i++) visit(j * wide + i, i, j);
  };
  const block = (index: number, i: number, j: number): Block => cells[index] ??= { rect: [xs[i], ys[j], xs[i + 1], ys[j + 1]], solid: [], near: [], part: undefined as unknown as WallPart };
  for (const room of home.rooms) room.rects.forEach(r => each(r, index => { space[index] = room.id; }));
  for (const r of solids) each(r, (index, i, j) => { block(index, i, j).solid = [[GROUND, height]]; });
  for (const r of yard) each(r, (index, i, j) => { const b = block(index, i, j); b.solid = [[GROUND, yardHeight]]; low.add(b); });
  for (const { rect, height: top, room } of rails) each(rect, (index, i, j) => { if (!cells[index]) { const b = block(index, i, j); b.solid = [[GROUND, top]]; b.rail = room; low.add(b); } });
  for (const r of holes) each(r, (index, i, j) => { block(index, i, j).solid = []; });
  for (const s of sills) each(s.rect, index => { cells[index]?.solid.push([GROUND, s.z1]); });
  for (const l of lintels) each(l.rect, index => { const b = cells[index]; b?.solid.push([l.z0, l.z1]); if (b && l.z1 < height) low.add(b); });

  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= wide || j >= deep ? null : cells[j * wide + i]);
  const roomAt = (i: number, j: number) => (i < 0 || j < 0 || i >= wide || j >= deep ? null : space[j * wide + i]);
  /** What is behind the wall in a direction: a room, null for the open, undefined when the wall runs on. And how far that is. */
  const look = (i: number, j: number, [dx, dy]: Vec2): { room: string | null | undefined; far: number } => {
    let far = 0;
    for (let a = i + dx, b = j + dy; ; a += dx, b += dy) {
      if (!at(a, b)) return { room: far > THICK ? undefined : roomAt(a, b), far };
      far += dx ? xs[a + 1] - xs[a] : ys[b + 1] - ys[b];
    }
  };

  const parts = new Map<string, WallPart>(), crossings: Block[] = [];
  let corners: { block: Block; ways: number[]; outer: (way: number) => void }[] = [];
  const join = (b: Block, kind: WallPart['kind'], name: string, out: Vec2 | null, isAdded = false) => {
    const id = `${isAdded ? 'added ' : ''}${kind === 'inner' ? '' : `${kind} `}${name}`, top = Math.max(0, ...b.solid.map(s => s[1])), part = parts.get(id) ?? { id, added: isAdded, kind, out, height: 0, blocks: [], faces: [], doors: [], windows: [] };
    parts.set(id, part);
    part.blocks.push(b); part.height = Math.max(part.height, top); b.part = part;
  };
  cells.forEach((b, index) => {
    if (!b) return;
    const i = index % wide, j = (index - i) / wide, [x0, y0, x1, y1] = b.rect, seen = WAYS.map(way => look(i, j, way)), kind = low.has(b) ? 'yard' : 'outer';
    b.near = WAYS.map(([dx, dy]) => at(i + dx, j + dy));
    const names = (list: { room: string | null | undefined }[]) => list.flatMap(({ room }) => room ?? []), beside = names(seen), around = beside.length ? beside : names(CORNERS.map(way => look(i, j, way)));
    const isAdded = around.length > 0 && around.every(room => added.includes(room)), outer = (way: number) => join(b, kind, NAMES[way], WAYS[way], isAdded);
    // the thin direction of a wall says between what it stands
    const thick = [seen[0].far + seen[2].far + y1 - y0, seen[1].far + seen[3].far + x1 - x0], across = thick[0] <= THICK && thick[0] <= thick[1] ? [0, 2] : thick[1] <= THICK ? [3, 1] : null;
    if (across) {
      const out = across.find(way => seen[way].room === null);
      if (out !== undefined) outer(out); else join(b, 'inner', across.map(way => seen[way].room).sort().join(' '), null, isAdded);
      return;
    }
    const beyond = CORNERS.find(way => look(i, j, way).room === null), ways = [0, 1, 2, 3].filter(way => seen[way].room === null);
    if (beyond && !ways.length) ways.push(beyond[1] < 0 ? 0 : 2, beyond[0] > 0 ? 1 : 3);
    if (ways.length) corners.push({ block: b, ways, outer }); else crossings.push(b);
  });
  // a corner goes with a wall that runs on beside it: alone it would stand there like a post. Walls from west to east go through
  const runsOn = ({ near }: Block, way: number) => [1, 3].some(turn => near[(way + turn) % 4]?.part?.out === WAYS[way]);
  for (const sides of [[0, 2], [1, 3]]) corners = settle(corners, ({ block, ways, outer }) => {
    const way = ways.find(w => sides.includes(w) && runsOn(block, w));
    if (way !== undefined) outer(way);
    return way !== undefined;
  });
  // where inner walls meet, the crossing goes with one of them
  settle([...crossings, ...corners.map(c => c.block)], b => {
    const near = [3, 1, 0, 2].flatMap(way => b.near[way]?.part ?? []), beside = near.find(p => !p.added) ?? near[0];
    if (!beside) return false;
    beside.blocks.push(b); b.part = beside;
    return true;
  }).forEach(b => join(b, 'inner', 'between', null));

  const blockAt = (x: number, y: number) => at(xs.filter(v => v <= x).length - 1, ys.filter(v => v <= y).length - 1);
  const inside = ([x0, y0, x1, y1]: Rect) => blockAt((x0 + x1) / 2, (y0 + y1) / 2)?.part;
  for (const d of home.doors) inside(rectOf(d))?.doors.push(d);
  for (const w of home.windows) inside(rectOf(w))?.windows.push(w);
  for (const room of home.rooms) for (const face of room.walls) {
    const along = face.a[0] !== face.b[0] ? 0 : 1, turn = Math.sign(face.b[along] - face.a[along]);
    const cuts = sorted([0, face.length, ...(along ? ys : xs).map(v => (v - face.a[along]) * turn).filter(s => s > 0 && s < face.length)]);
    for (let k = 0; k + 1 < cuts.length; k++) {
      const s = (cuts[k] + cuts[k + 1]) / 2, p: Vec2 = [face.a[0] - face.inward[0] * 0.01, face.a[1] - face.inward[1] * 0.01];
      p[along] += s * turn;
      const part = blockAt(...p)?.part, last = part?.faces.at(-1);
      if (last?.face === face && last.to === cuts[k]) last.to = cuts[k + 1]; else part?.faces.push({ face, from: cuts[k], to: cuts[k + 1] });
    }
  }
  return { parts: [...parts.values()], blockAt };
}

/** Asks again and again, because each one that finds its place can be the place for the next. Gives back those that found none. */
function settle<T>(list: T[], finds: (one: T) => boolean): T[] {
  const left = list.filter(one => !finds(one));
  return left.length === list.length ? left : settle(left, finds);
}

export const rectOf = (o: Pick<Door, 'axis' | 's0' | 's1' | 'faceA' | 'faceB'>): Rect => (o.axis === 'x' ? [o.s0, o.faceA, o.s1, o.faceB] : [o.faceA, o.s0, o.faceB, o.s1]);
const sorted = (v: number[]) => [...new Set(v)].sort((a, b) => a - b);
