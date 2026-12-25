// Checks a plan that was read or edited, and lists what is wrong with it. The words are in messages.ts.
import type { Issue, IssueCode, Plan, PlanFixture, Rect } from './types.ts';
import { LIMITS, isOutdoor } from './types.ts';
import { BUILD, wallHeights } from './derive.ts';
import { NOTHING, WALL, inYardWall, layoutOf, seatOpening, type Layout, type Seat } from './layout.ts';
import { crossesItself, insideOutline, outlineBounds, runsAlongX, slantedEdge, tileOutline } from './outline.ts';
import { wayOf } from './way.ts';

const cache = new WeakMap<Plan, Issue[]>();

/** All problems of a plan, errors first. An empty list means that everything is fine. */
export function checkPlan(plan: Plan): Issue[] {
  let issues = cache.get(plan);
  if (!issues) {
    issues = findProblems(plan);
    issues = [...issues.filter(i => i.level === 'error'), ...issues.filter(i => i.level === 'warning')];
    cache.set(plan, issues);
  }
  return issues;
}

export const hasErrors = (issues: Issue[]): boolean => issues.some(i => i.level === 'error');

function findProblems(plan: Plan): Issue[] {
  const issues: Issue[] = [];
  const add = (level: Issue['level'], code: IssueCode, ids: string[], data?: Issue['data']) => { issues.push({ code, level, ids, data }); };
  if (!plan.rooms.length) add('warning', 'no-rooms', []);
  // the same limits as for files, so that everything that can be drawn can also be opened again
  const counts: [string, number, number][] = [
    ['rooms', plan.rooms.length, LIMITS.rooms],
    ['rooms[].corners', plan.rooms.reduce((sum, r) => sum + r.corners.length, 0), LIMITS.allCorners],
    ['doors', plan.doors.length, LIMITS.openings],
    ['windows', plan.windows.length, LIMITS.openings],
    ['fixtures', plan.fixtures.length, LIMITS.fixtures],
    ['checks', plan.checks?.length ?? 0, LIMITS.checks],
  ];
  for (const [path, count, max] of counts) if (count > max) issues.push({ code: 'too-many', level: 'error', ids: [], path, data: { count, max } });
  if (issues.some(i => i.level === 'error')) return issues;

  // 1. each room on its own. A broken outline cannot be laid out, so the other checks have to wait.
  for (const room of plan.rooms) {
    if (room.corners.length < 4) { add('error', 'outline-corners', [room.id]); continue; }
    if (room.corners.length > LIMITS.corners) { issues.push({ code: 'too-many', level: 'error', ids: [room.id], path: `${room.id}.corners`, data: { count: room.corners.length, max: LIMITS.corners } }); continue; }
    const slanted = slantedEdge(room.corners);
    if (slanted) { add('error', 'outline-slanted', [room.id], { x0: slanted[0][0], y0: slanted[0][1], x1: slanted[1][0], y1: slanted[1][1] }); continue; }
    if (crossesItself(room.corners)) { add('error', 'outline-crosses', [room.id]); continue; }
    const [x0, y0, x1, y1] = outlineBounds(room.corners);
    const side = Math.min(x1 - x0, y1 - y0);
    if (side < LIMITS.roomSide) add('error', 'room-small', [room.id], { size: side, min: LIMITS.roomSide });
  }
  if (issues.some(i => i.level === 'error' && i.code !== 'room-small')) return issues;

  const layout = layoutOf(plan);
  checkRooms(plan, layout, add);
  const seats = checkOpenings(plan, layout, add);
  checkFixtures(plan, add);
  checkWays(plan, layout, seats, add);
  const [min, max] = LIMITS.checkLength;
  for (const { id, from, to, cm } of plan.checks ?? []) {
    if (cm < min || cm > max) issues.push({ code: 'out-of-range', level: 'error', ids: [id], path: `${id}.cm`, data: { value: cm, min, max } });
    if (!wayOf(plan, { from, to })) add('warning', 'check-off', [id]);
  }
  return issues;
}

type Add = (level: Issue['level'], code: IssueCode, ids: string[], data?: Issue['data']) => void;

function checkRooms(plan: Plan, layout: Layout, add: Add): void {
  const { xs, ys, nx, ny, cells } = layout;
  if (nx && ny) {
    const size = Math.max(xs[nx] - xs[0], ys[ny] - ys[0]);
    if (size > LIMITS.extent) add('error', 'home-large', [], { size, max: LIMITS.extent });
  }
  for (const { a, b, area } of layout.overlaps) {
    add('error', 'rooms-overlap', [plan.rooms[a].id, plan.rooms[b].id], { size: Math.min(area[2] - area[0], area[3] - area[1]) });
  }

  // Thin walls, and rooms without a wall towards a balcony: read along every row and column.
  const thin = new Map<string, number>(), open = new Set<string>();
  const key = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const outdoor = (r: number) => isOutdoor(plan.rooms[r].use);
  const scan = (lines: number[], count: number, cell: (k: number) => number) => {
    let last = -1, lastEnd = 0, onlyWall = true;            // the last room seen, and where it ended
    for (let k = 0; k < count; k++) {
      const c = cell(k);
      if (c < 0) { if (c === NOTHING) onlyWall = false; continue; }
      if (last >= 0) {
        const gap = lines[k] - lastEnd, pair = key(last, c);
        if (gap === 0 && last !== c && outdoor(last) !== outdoor(c)) open.add(pair);
        if (gap > 0 && gap < LIMITS.wall[0] && onlyWall) thin.set(pair, Math.min(thin.get(pair) ?? Infinity, gap));
      }
      last = c; lastEnd = lines[k + 1]; onlyWall = true;
    }
  };
  for (let j = 0; j < ny; j++) scan(xs, nx, i => cells[j * nx + i]);
  for (let i = 0; i < nx; i++) scan(ys, ny, j => cells[j * nx + i]);

  const ids = (k: string) => Array.from(new Set(k.split('|').map(r => plan.rooms[Number(r)].id)));
  for (const [k, size] of thin) add('error', 'wall-thin', ids(k), { size, min: LIMITS.wall[0] });
  for (const k of open) add('warning', 'outdoor-open', ids(k), { size: plan.walls.outer });
}

type Seated = { id: string; door: boolean; seat: Seat };

function checkOpenings(plan: Plan, layout: Layout, add: Add): Seated[] {
  const seated: Seated[] = [];
  const all = [...plan.doors.map(o => ({ o, door: true })), ...plan.windows.map(o => ({ o, door: false }))];
  for (const { o, door } of all) {
    const width = Math.abs(o.to[0] - o.from[0]) + Math.abs(o.to[1] - o.from[1]);
    const [min, max] = door ? LIMITS.doorWidth : LIMITS.windowWidth;
    const seat = seatOpening(layout, o.from, o.to);
    if (seat === 'opening-slanted') { add('error', seat, [o.id]); continue; }
    if (width < min || width > max) { add('error', 'opening-width', [o.id], { size: width, min, max }); continue; }
    if (typeof seat === 'string') { add('error', seat, [o.id]); continue; }
    if ('clearWidth' in o && o.clearWidth !== undefined && o.clearWidth > width) add('error', 'clear-wide', [o.id], { size: o.clearWidth, max: width });
    if (door && seat.halfOutside) { add('error', 'opening-past-end', [o.id]); continue; }
    seated.push({ id: o.id, door, seat });
  }

  for (let i = 0; i < seated.length; i++) for (let j = i + 1; j < seated.length; j++) {
    const p = seated[i].seat, q = seated[j].seat;
    if (p.axis === q.axis && p.faceA < q.faceB && q.faceA < p.faceB && p.s0 < q.s1 && q.s0 < p.s1) {
      add('error', 'openings-overlap', [seated[i].id, seated[j].id]);
    }
  }

  const byId = new Map(seated.map(s => [s.id, s.seat]));
  const ceilingOver = (seat: Seat): number => {
    const rooms = [seat.sideA, seat.sideB].filter(r => r >= 0).map(r => plan.rooms[r]).filter(r => !isOutdoor(r.use));
    return Math.min(...rooms.map(r => r.ceiling ?? plan.ceiling), Infinity);
  };
  const wall = wallHeights(plan).yard, max = wall - BUILD.aboveGate;
  const checkTop = (id: string, seat: Seat, size: number): void => {
    const ceiling = ceilingOver(seat);
    if (size > ceiling) add('error', 'opening-high', [id], { size, ceiling });
    if (size > max && inYardWall(layout, seat)) add('warning', 'opening-over-yard', [id], { size, wall, max });
  };
  for (const d of plan.doors) {
    const seat = byId.get(d.id); if (!seat) continue;
    checkTop(d.id, seat, d.height);
    if (d.kind === 'swing' && runsAlongX(d.opens) !== (seat.axis === 'x')) add('warning', 'door-direction', [d.id]);
  }
  for (const w of plan.windows) {
    if (w.top - w.sill < LIMITS.windowHeight[0]) add('error', 'window-flat', [w.id], { size: w.top - w.sill, min: LIMITS.windowHeight[0] });
    const seat = byId.get(w.id); if (!seat) continue;
    checkTop(w.id, seat, w.top);
    const inside = [seat.sideA, seat.sideB].filter(r => r >= 0 && !isOutdoor(plan.rooms[r].use));
    if (inside.length === 2 && inside[0] !== inside[1]) add('warning', 'window-inside', [w.id, plan.rooms[inside[0]].id, plan.rooms[inside[1]].id]);
  }
  return seated;
}

export const fixtureRect = (f: PlanFixture): Rect => [f.corner[0], f.corner[1], f.corner[0] + f.size[0], f.corner[1] + f.size[1]];
const covers = (a: Rect, b: Rect): number => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

function checkFixtures(plan: Plan, add: Add): void {
  const rects = plan.fixtures.map(fixtureRect);
  rects.forEach((rect, i) => {
    const area = (rect[2] - rect[0]) * (rect[3] - rect[1]);
    const inside = plan.rooms.some(room => tileOutline(room.corners).reduce((sum, tile) => sum + covers(tile, rect), 0) === area);
    if (!inside) add('warning', 'fixture-outside', [plan.fixtures[i].id]);
    for (let j = i + 1; j < rects.length; j++) if (covers(rect, rects[j]) > 0) add('warning', 'fixtures-overlap', [plan.fixtures[i].id, plan.fixtures[j].id]);
  });
}

/** Rooms that nobody can walk into, and a start point that is not in a room. */
function checkWays(plan: Plan, layout: Layout, seated: Seated[], add: Add): void {
  if (plan.start) {
    const [x, y] = plan.start.at;
    if (!plan.rooms.some(r => insideOutline(x + 0.5, y + 0.5, r.corners))) add('warning', 'start-outside', []);
  }
  if (plan.rooms.length < 2) return;
  const next = plan.rooms.map(() => new Set<number>());
  const join = (a: number, b: number) => { if (a >= 0 && b >= 0 && a !== b) { next[a].add(b); next[b].add(a); } };
  for (const s of seated) if (s.door) join(s.seat.sideA, s.seat.sideB);
  const { nx, ny, cells } = layout;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = cells[j * nx + i];
    if (i + 1 < nx) join(c, cells[j * nx + i + 1]);
    if (j + 1 < ny) join(c, cells[(j + 1) * nx + i]);
  }
  // rooms that can be reached from each other
  const groups: number[][] = [];
  const seen = new Set<number>();
  plan.rooms.forEach((_, i) => {
    if (seen.has(i)) return;
    const group = [i];
    seen.add(i);
    for (const r of group) for (const n of next[r]) if (!seen.has(n)) { seen.add(n); group.push(n); }
    groups.push(group);
  });
  // The home is what the outside doors lead into. In a drawing without one, it is the largest group.
  const entered = new Set(seated.filter(s => s.door && (s.seat.sideA < 0 || s.seat.sideB < 0)).map(s => Math.max(s.seat.sideA, s.seat.sideB)));
  const open = groups.filter(g => g.some(r => entered.has(r)));
  const largest = groups.reduce((a, b) => (b.length > a.length ? b : a));
  const reachable = new Set((open.length ? open : [largest]).flat());
  plan.rooms.forEach((room, i) => { if (!reachable.has(i)) add('warning', 'room-closed', [room.id]); });
}
