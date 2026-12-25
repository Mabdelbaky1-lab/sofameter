// What lies under a straight line across the plan: rooms, walls and the open air, with the faces between them. The long sizes stand on it.
//
// A line runs along x at y = `at` (axis 0), or along y at x = `at` (axis 1).
import type { Plan, PlanCheck, Point } from './types.ts';
import { LIMITS } from './types.ts';
import { NOTHING, WALL, layoutOf, stepAt } from './layout.ts';

export type Axis = 0 | 1;

/** A piece of the line. `cell` is a place in plan.rooms, WALL or NOTHING. */
export interface Stretch { cell: number; lo: number; hi: number }

/** The whole line. It begins and ends in the open air. */
export function stretchesOn(plan: Plan, axis: Axis, at: number): Stretch[] {
  const { xs, ys, nx, cells } = layoutOf(plan), along = axis === 0 ? xs : ys, row = stepAt(axis === 0 ? ys : xs, at);
  const out: Stretch[] = [{ cell: NOTHING, lo: -Infinity, hi: Infinity }];
  const add = (cell: number, lo: number): void => {
    const last = out[out.length - 1];
    if (last.cell !== cell) { last.hi = lo; out.push({ cell, lo, hi: Infinity }); }
  };
  if (row < 0) return out;
  for (let i = 0; i + 1 < along.length; i++) add(cells[axis === 0 ? row * nx + i : i * nx + row], along[i]);
  add(NOTHING, along[along.length - 1]);
  return out;
}

/** Where a tape can be held: at both faces of every wall, and at the railing of a balcony. Not where two rooms are open to each other. */
export const facesOn = (line: Stretch[]): number[] => line.flatMap((s, i) => (i > 0 && (s.cell < 0 || line[i - 1].cell < 0) ? [s.lo] : []));

/** A room that an end of a tape goes along with. `out` 1: the end is at its right or lower side, -1 at the other one; `over`: on the other face of the wall behind this side. */
export interface Held { cell: number; line: number; out: 1 | -1; over: boolean }

/** The room whose side this face is; and the room on the other side of the wall, for an outer face or when the first room is taken away. */
export function roomsAt(line: Stretch[], face: number): Held[] {
  const i = line.findIndex(s => s.lo === face), places: { at: number; out: 1 | -1; over: boolean }[] = [{ at: i - 1, out: 1, over: false }, { at: i, out: -1, over: false }];
  if (line[i - 1].cell === WALL) places.push({ at: i - 2, out: 1, over: true });
  if (line[i].cell === WALL) places.push({ at: i + 1, out: -1, over: true });
  return places.flatMap(({ at, out, over }) => { const { cell, lo, hi } = line[at]; return cell >= 0 ? [{ cell, line: out > 0 ? hi : lo, out, over }] : []; });
}

/**
 * What a tape goes over between two places of a line. Null when it cannot be held there, when one end meets only the corner of a wall and no
 * room behind it, when it crosses no room, or when it would have to run along inside a wall.
 */
function over(plan: Plan, line: Stretch[], p: number, q: number): Stretch[] | null {
  const faces = facesOn(line), way = line.filter(s => s.lo >= Math.min(p, q) && s.hi <= Math.max(p, q)), { outer } = plan.walls;
  const thickest = (i: number): number => (line[i - 1].cell >= 0 && line[i + 1].cell >= 0 ? Math.max(LIMITS.wall[1], 2 * outer) : outer);
  const possible = [p, q].every(end => faces.includes(end) && roomsAt(line, end).length) && way.some(s => s.cell >= 0) && way.every(s => s.cell !== WALL || s.hi - s.lo <= thickest(line.indexOf(s)));
  return possible ? way : null;
}

export const axisOf = ({ from, to }: Pick<PlanCheck, 'from' | 'to'>): Axis => (from[1] === to[1] ? 0 : 1);

/** A long size on its line, from its first end to the other one. `beyond` is what lies behind these two ends. */
export interface Way { over: Stretch[]; beyond: [Stretch, Stretch] }

/** Null when no tape can run like this: not from wall to wall, across no room, or inside a wall. */
export function wayOf(plan: Plan, check: Pick<PlanCheck, 'from' | 'to'>): Way | null {
  const axis = axisOf(check), { from, to } = check;
  if (from[1 - axis] !== to[1 - axis]) return null;
  const line = stretchesOn(plan, axis, from[1 - axis]), way = over(plan, line, from[axis], to[axis]);
  if (!way) return null;
  const before = line[line.indexOf(way[0]) - 1], behind = line[line.indexOf(way[way.length - 1]) + 1];
  return from[axis] < to[axis] ? { over: way, beyond: [before, behind] } : { over: way.reverse(), beyond: [behind, before] };
}

/** The line nearest to `wish`, at most `reach` away, on which a tape can run. `ends` names its two ends on a line, or null. */
export function nearestLine(plan: Plan, axis: Axis, wish: number, reach: number, ends: (line: Stretch[]) => Point | null): { from: Point; to: Point } | null {
  const { xs, ys } = layoutOf(plan), rows = axis === 0 ? ys : xs;
  // nothing changes between two grid lines, so the nearest place of every row is enough
  const places = rows.slice(0, -1).map((lo, i) => Math.max(lo, Math.min(wish, rows[i + 1] - 1))).filter(at => Math.abs(at - wish) <= reach);
  for (const at of places.sort((p, q) => Math.abs(p - wish) - Math.abs(q - wish))) {
    const line = stretchesOn(plan, axis, at), found = ends(line);
    if (!found || Math.abs(found[1] - found[0]) < LIMITS.checkLength[0] || !over(plan, line, ...found)) continue;
    return axis === 0 ? { from: [found[0], at], to: [found[1], at] } : { from: [at, found[0]], to: [at, found[1]] };
  }
  return null;
}
