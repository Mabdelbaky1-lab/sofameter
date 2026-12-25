// The plan side of the planner, under the names that from-plan.ts uses.
import type { Point } from '../plan/types.ts';
import { seatOpening as seat, type Layout, type Seat } from '../plan/layout.ts';
export type { Plan, PlanDoor } from '../plan/types.ts';
export type { Layout, Seat } from '../plan/layout.ts';
export { isOutdoor } from '../plan/types.ts';
export { NOTHING, WALL, layoutOf, mergeCells } from '../plan/layout.ts';
export const seatOpening = (layout: Layout, from: Point, to: Point): Seat | null => { const found = seat(layout, from, to); return typeof found === 'string' ? null : found; };
