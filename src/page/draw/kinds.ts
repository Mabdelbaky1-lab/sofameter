// The five things that can be drawn. Each of them has its own tool and its own card.
import type { Selected } from '../../core/store.ts';
import type { Plan } from '../../plan/types.ts';

/** opening: a gap in the wall without a door. check: one long size across several rooms. */
export type Kind = 'room' | 'door' | 'window' | 'opening' | 'check';
export const KINDS: readonly Kind[] = ['room', 'door', 'window', 'opening', 'check'];

export function kindOf({ rooms, doors, windows, checks = [] }: Plan, id: string): Kind | null {
  const door = doors.find(d => d.id === id);
  if (door) return door.kind === 'open' ? 'opening' : 'door';
  return rooms.some(r => r.id === id) ? 'room' : windows.some(w => w.id === id) ? 'window' : checks.some(c => c.id === id) ? 'check' : null;
}

/** What the store selects for it: the part of it that people see from above. Null when there is no such thing in the plan. */
export function targetOf(plan: Plan, id: string): Selected | null {
  const kind = kindOf(plan, id), slides = plan.doors.some(d => d.id === id && d.kind === 'slide');
  return kind && { kind: 'surface', id: `${id}.${{ room: 'floor', door: slides ? 'glass' : 'leaf', window: 'glass', opening: 'frame', check: 'tape' }[kind]}` };
}
