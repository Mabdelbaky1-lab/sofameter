// L-shaped rooms: which room a drawn rectangle can be added to, or cut out of.
import type { Plan, Rect } from './types.ts';
import { LIMITS } from './types.ts';
import { checkPlan, hasErrors } from './check.ts';
import { reshapeRoom } from './edit.ts';
import { edgesOf, runsAlongX, tileOutline } from './outline.ts';

export interface Join {
  room: string;
  /** For reshapeRoom(plan, room, add, 'add'): the rectangle, longer by the walls between when there are any. Null: nothing to add, or it would not be one room. */
  add: Rect | null;
  /** Part of the rectangle lies in this room, and cutting it out leaves one room. */
  cut: boolean;
}

/** The rooms that a rectangle overlaps, touches, or lies beside with only a wall between. The one it shares most with comes first. */
export function joinsOf(plan: Plan, rect: Rect): Join[] {
  const works = (id: string, r: Rect, how: 'add' | 'cut'): boolean => { const edit = reshapeRoom(plan, id, r, how); return edit !== null && !hasErrors(checkPlan(edit.plan)); };
  const [x0, y0, x1, y1] = rect, found: (Join & { shared: number })[] = [];
  for (const { id, corners } of plan.rooms) {
    const over = tileOutline(corners).reduce((sum, t) => sum + Math.max(0, Math.min(x1, t[2]) - Math.max(x0, t[0])) * Math.max(0, Math.min(y1, t[3]) - Math.max(y0, t[1])), 0);
    const near = edgesOf(corners).map(e => {
      const alongX = runsAlongX(e.side), side = { south: y0, north: y1, east: x0, west: x1 }[e.side], out = e.side === 'south' || e.side === 'east' ? 1 : -1;
      return { e, gap: (side - e.line) * out, shared: Math.min(e.hi, alongX ? x1 : y1) - Math.max(e.lo, alongX ? x0 : y0) };
    }).filter(n => n.gap >= 0 && n.gap <= LIMITS.wall[1] && n.shared > 0).sort((a, b) => a.gap - b.gap || b.shared - a.shared);
    if (!over && !near.length) continue;
    // the wall between goes, and in the corner of a room both of them; a space that is wider than the walls of this home was drawn on purpose
    const longer: Rect = [...rect], gone = near.filter((n, i) => n.gap <= plan.walls.inner || (i === 0 && !over));
    for (const { e } of gone) longer[{ west: 2, north: 3, east: 0, south: 1 }[e.side]] = e.line;
    const add = over < (x1 - x0) * (y1 - y0) && works(id, longer, 'add') ? longer : null, cut = over > 0 && works(id, rect, 'cut');
    if (add || cut) found.push({ room: id, add, cut, shared: over || near[0].shared });
  }
  return found.sort((a, b) => b.shared - a.shared).map(({ room, add, cut }) => ({ room, add, cut }));
}
