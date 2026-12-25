// Writes the file that people save: JSON that a person can read, with one room, door or piece of furniture per line.
import type { Plan, PlanCheck, PlanDoor, PlanFixture, PlanRoom, PlanWindow } from './types.ts';
import { PLAN_FORMAT, PLAN_VERSION } from './types.ts';

/** Only doors on hinges say where these are. A sliding door is written from the end where its leaf stays, so it opens the same half again. */
const endsOf = ({ kind, hinge, from, to }: PlanDoor): Pick<PlanDoor, 'from' | 'to'> => (kind === 'slide' && hinge === 'to' ? { from: to, to: from } : { from, to });

/** The plan as the top part of a saved file. Fields that would only repeat a default are left out. */
export function planFields(plan: Plan): Record<string, unknown> {
  return {
    format: PLAN_FORMAT,
    version: PLAN_VERSION,
    unit: 'cm',
    name: plan.name,
    ceiling: plan.ceiling,
    walls: { outer: plan.walls.outer, inner: plan.walls.inner },
    rooms: plan.rooms.map((r): PlanRoom => ({ id: r.id, ...(r.name ? { name: r.name } : {}), use: r.use, corners: r.corners, ...(r.ceiling !== undefined ? { ceiling: r.ceiling } : {}), ...(r.typed?.length ? { typed: r.typed } : {}) })),
    doors: plan.doors.map((d): Partial<PlanDoor> => ({ id: d.id, kind: d.kind, ...endsOf(d), height: d.height, ...(d.kind === 'swing' ? { hinge: d.hinge, opens: d.opens } : {}), ...(d.clearWidth !== undefined ? { clearWidth: d.clearWidth } : {}) })),
    windows: plan.windows.map((w): PlanWindow => ({ id: w.id, from: w.from, to: w.to, sill: w.sill, top: w.top })),
    fixtures: plan.fixtures.map((f): PlanFixture => ({ id: f.id, kind: f.kind, corner: f.corner, size: f.size, back: f.back })),
    ...(plan.checks?.length ? { checks: plan.checks.map((c): PlanCheck => ({ id: c.id, from: c.from, to: c.to, cm: c.cm })) } : {}),
    ...(plan.start ? { start: { at: plan.start.at, look: plan.start.look } } : {}),
  };
}

/** The whole text of a file. `extra` holds what other parts of the app save, for example the designs. */
export const writePlan = (plan: Plan, extra: Record<string, unknown> = {}): string => `${layOut({ ...planFields(plan), ...extra })}\n`;

const WIDTH = 150;
const isGroup = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Is there a list of groups inside, such as rooms or furniture? */
const hasRows = (v: unknown): boolean => (Array.isArray(v) ? v.some(e => isGroup(e) || hasRows(e)) : isGroup(v) && Object.values(v).some(hasRows));

/** JSON with short groups on one line, so that a room does not take thirty lines. */
export function layOut(value: unknown, indent = ''): string {
  const flat = oneLine(value);
  if (typeof value !== 'object' || value === null) return flat;
  const list = Array.isArray(value);
  // the outermost level and lists of groups are always spread out: one entry per line
  if (indent !== '' && !hasRows(value) && indent.length + flat.length <= WIDTH) return flat;
  const inner = `${indent}  `;
  const lines = list
    ? value.map(v => inner + layOut(v, inner))
    : Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => `${inner}${JSON.stringify(k)}: ${layOut(v, inner)}`);
  if (!lines.length) return list ? '[]' : '{}';
  return `${list ? '[' : '{'}\n${lines.join(',\n')}\n${indent}${list ? ']' : '}'}`;
}

function oneLine(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(oneLine).join(', ')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    return entries.length ? `{ ${entries.map(([k, v]) => `${JSON.stringify(k)}: ${oneLine(v)}`).join(', ')} }` : '{}';
  }
  return JSON.stringify(value) ?? 'null';
}
