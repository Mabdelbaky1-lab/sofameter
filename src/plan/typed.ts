// Sizes that a person typed. They stay as typed: no wall that would change one of them moves by itself.
//
// Side number i of a room runs from corner i to the next corner. In a room with four corners the width is the side that
// runs along x with the smaller number, and the length is the side along y with the smaller number.
import type { Edit } from './edit.ts';
import { resizeRoom, setDoor } from './edit.ts';
import { layoutOf, seatOpening } from './layout.ts';
import { edgesOf, outlineBounds, runsAlongX } from './outline.ts';
import { wallSpot } from './snap.ts';
import type { DoorKind, Plan, PlanRoom } from './types.ts';
import { LIMITS } from './types.ts';

export type SizeName = 'width' | 'length';
export interface TypedSize { room: string; side: number; cm: number }

export interface TypedEdit extends Edit {
  /** Rooms that moved along as a whole. All their sizes are as before. */
  moved: { room: string; by: number }[];
  /** Nothing was changed: the size would run into this room by so many centimetres. */
  hits?: { room: string; by: number };
  /** Nothing was changed: these typed sizes would no longer be true. */
  held?: TypedSize[];
}

/** Every typed size of the plan. */
export function typedSizes(plan: Plan): TypedSize[] {
  return plan.rooms.flatMap(r => { const edges = edgesOf(r.corners); return (r.typed ?? []).filter(i => edges[i]).map(i => ({ room: r.id, side: i, cm: edges[i].length })); });
}

/** The side that carries the width or the length; null for a room that is not a rectangle. */
export function sideOf(room: PlanRoom, size: SizeName): number | null {
  if (room.corners.length !== 4) return null;
  return edgesOf(room.corners).find(e => runsAlongX(e.side) === (size === 'width'))?.index ?? null;
}

/**
 * Types a size: the side gets exactly this length and is marked as typed. The right or lower wall moves; when that one is
 * held by another typed size, the wall at the other end does. Rooms behind it move along as a whole.
 */
export function typeSize(plan: Plan, room: string, side: number, cm: number): TypedEdit {
  // STEP 1 ONLY: no mark, no holding, whole rooms only. Package 1, part A builds it.
  const at = plan.rooms.find(r => r.id === room), edge = at && edgesOf(at.corners)[side];
  if (!at || !edge) return { plan, dropped: [], moved: [] };
  const box = outlineBounds(at.corners), along = runsAlongX(edge.side), more = cm - edge.length;
  return { ...resizeRoom(plan, room, along ? { width: box[2] - box[0] + more } : { depth: box[3] - box[1] + more }), moved: [] };
}

/** "Let it change": takes the mark away. The size itself stays until somebody changes it. */
export function freeSize(plan: Plan, room: string, side: number): Edit {
  return { plan: { ...plan, rooms: plan.rooms.map(r => (r.id === room ? { ...r, typed: r.typed?.filter(i => i !== side) } : r)) }, id: room, dropped: [] };
}

/** The typed sizes that keep this wall where it is. Empty: it can be dragged. */
export function heldBy(plan: Plan, room: string, side: number): TypedSize[] {
  void plan; void room; void side;
  return []; // STEP 1 ONLY
}

/** How wide the opening in the wall usually is for a clear way of so many centimetres: the guesses of src/fit/from-plan.ts, turned round. */
export function openingFor(kind: DoorKind, clear: number): number {
  return kind === 'open' ? clear : kind === 'slide' ? (clear + 20) * 2 : clear + (clear + 12 < 120 ? 12 : 16);
}

/**
 * The tape says that a door is wider than its opening in the plan. Makes the opening wide enough around the same place and writes the
 * clear width down, as one step. Null: the wall has no room for it. The page asks first, because no size changes by itself.
 */
export function widenDoor(plan: Plan, id: string, clear: number): Edit | null {
  const door = plan.doors.find(d => d.id === id), layout = layoutOf(plan), old = door && seatOpening(layout, door.from, door.to);
  if (!door || !old || typeof old === 'string') return null;
  const width = openingFor(door.kind, clear), middle: [number, number] = [(door.from[0] + door.to[0]) / 2, (door.from[1] + door.to[1]) / 2];
  const spot = width > LIMITS.doorWidth[1] ? null : wallSpot(plan, middle, width, { moving: id }), next = spot && seatOpening(layout, spot.from, spot.to);
  if (!spot || !next || typeof next === 'string' || next.axis !== old.axis || next.faceA !== old.faceA || next.s0 > old.s0 || next.s1 < old.s1) return null;
  const forward = door.from[0] + door.from[1] < door.to[0] + door.to[1];
  return setDoor(plan, id, { from: forward ? spot.from : spot.to, to: forward ? spot.to : spot.from, clearWidth: clear });
}

/** Reads what people type: 520, 5.20 m, 5,2 m, 204.5 cm, ٥٢٠ سم. `exact` is false when it had to be rounded to a whole centimetre. */
export function readSize(text: string, unit: 'm' | 'cm' | 'mm'): { cm: number; exact: boolean } | null {
  const n = Number(text.replace(',', '.')); // STEP 1 ONLY: no units, no Arabic digits
  if (!text.trim() || !Number.isFinite(n)) return null;
  const cm = n * (unit === 'm' ? 100 : unit === 'mm' ? 0.1 : 1);
  return { cm: Math.round(cm), exact: Math.abs(cm - Math.round(cm)) < 1e-6 };
}
