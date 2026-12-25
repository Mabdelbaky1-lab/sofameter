// Sizes that a person typed. They stay as typed: no wall that would change one of them moves by itself.
//
// Side number i of a room runs from corner i to the next corner. In a room with four corners the width is the side that
// runs along x with the smaller number, and the length is the side along y with the smaller number.
import type { DoorKind, Plan, PlanRoom } from './types.ts';
import { LIMITS } from './types.ts';
import { checkPlan, hasErrors } from './check.ts';
import { BUILD } from './derive.ts';
import { asDrawn, setDoor, type Edit } from './edit.ts';
import { layoutOf, seatOpening } from './layout.ts';
import { edgesOf, runsAlongX } from './outline.ts';
import { pushSide, type Push } from './push.ts';
import { isTyped, markOf, moveSides, untrueSizes, withMarks, type TypedSize } from './sides.ts';
import { wallSpot } from './snap.ts';

export { heldBy, typedSizes, type TypedSize } from './sides.ts';

export type SizeName = 'width' | 'length';

export interface TypedEdit extends Push {
  /** Nothing was changed: these typed sizes would no longer be true. */
  held?: TypedSize[];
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
  const at = plan.rooms.findIndex(r => r.id === room), corners = plan.rooms[at]?.corners ?? [], edge = corners[side] && edgesOf(corners)[markOf(corners, side)];
  const unchanged: TypedEdit = { plan, dropped: [], moved: [] };
  if (!edge) return unchanged;
  const others = marked(plan, room, edge.index, false), more = cm - edge.length;
  if (!more) return isTyped(plan.rooms[at], side) ? unchanged : { ...unchanged, plan: marked(plan, room, edge.index, true), id: room };

  // the walls at both ends, the right or the lower one first
  const n = corners.length, ends = [{ wall: (edge.index + 1) % n, by: more }, { wall: (edge.index + n - 1) % n, by: -more }];
  if (edge.dx + edge.dy < 0) { ends.reverse(); for (const end of ends) end.by = -end.by; }
  const held: TypedSize[] = [];
  let failed: TypedEdit | null = null, closed: TypedEdit | null = null;
  for (const { wall, by } of ends) {
    const holding = untrueSizes(others, moveSides(plan.rooms, [{ room: at, edge: wall }], by));
    if (holding.length) { held.push(...holding); continue; }
    const edit = pushSide(marked(plan, room, edge.index, true), { room: at, edge: wall }, by);
    // a new wall between two rooms that were open to each other is the last choice
    if (!edit.hits && !hasErrors(checkPlan(edit.plan))) { if (!edit.closes) return edit; closed ??= edit; continue; }
    // beside a corner that points inwards a shorter side makes the room larger, and there the other end may still be free
    if (edit.hits && more > 0) return closed ?? { ...edit, plan };
    failed ??= edit.hits ? { ...edit, plan } : edit;
  }
  return closed ?? (failed && !held.length ? failed : { ...unchanged, held });
}

/** "Let it change": takes the mark away. The size itself stays until somebody changes it. */
export function freeSize(plan: Plan, room: string, side: number): Edit {
  return { plan: marked(plan, room, side, false), id: room, dropped: [] };
}

/** The plan with or without the mark of one side. */
function marked(plan: Plan, room: string, side: number, typed: boolean): Plan {
  return { ...plan, rooms: plan.rooms.map(r => (r.id === room ? withMarks(r, [...(r.typed ?? []).filter(i => markOf(r.corners, i) !== markOf(r.corners, side)), ...(typed ? [side] : [])]) : r)) };
}

/** What the frame, one leaf, and the frame, the overlap and the handles of a sliding door usually take from an opening, in centimetres. */
const FRAME = 8, LEAF = 4, SLIDING = 20;

/** The clear way that is counted on as long as nobody has measured a door. Of a wide sliding door only one half opens. */
export function usualClear(kind: DoorKind, width: number): number {
  const isWide = width >= BUILD.wideDoor;
  return kind === 'open' ? width : kind === 'slide' ? Math.floor(width / (isWide ? 2 : 1)) - SLIDING : width - FRAME - LEAF * (isWide ? 2 : 1);
}

/** The same turned round: how wide an opening has to be for a clear way of so many centimetres. */
export function openingFor(kind: DoorKind, clear: number): number {
  if (kind === 'open') return clear;
  const narrow = clear + (kind === 'slide' ? SLIDING : FRAME + LEAF);
  return narrow < BUILD.wideDoor ? narrow : kind === 'slide' ? narrow * 2 : narrow + LEAF;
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
  return setDoor(plan, id, { ...asDrawn(door, spot), clearWidth: clear });
}

/** Arabic and Persian digits as 0 to 9. */
export const plainDigits = (text: string): string => text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, digit => String(digit.charCodeAt(0) & 15));

/** The names of the units, and by how many places they move the decimal point of a size in centimetres. */
const UNITS = [
  { places: 2, names: ['m', 'metre', 'metres', 'meter', 'meters', 'م', 'متر', 'مترا', 'امتار'] },
  { places: 0, names: ['cm', 'centimetre', 'centimetres', 'centimeter', 'centimeters', 'سم', 'سنتيمتر', 'سنتمتر', 'سنتي'] },
  { places: -1, names: ['mm', 'millimetre', 'millimetres', 'millimeter', 'millimeters', 'مم', 'ملم', 'مليمتر', 'ملي'] },
];

/**
 * Reads what people type: 520, 5.20 m, 5,2 m, 5 m 20, 204.5 cm, ٥٢٠ سم, ٥٫٢٠ م. The unit behind the number counts, otherwise the unit of the
 * field. In a field in metres a whole number from 30 on means centimetres, and so does every number that is more metres than a home may have.
 * `exact` is false when it had to be rounded to a whole centimetre; half a centimetre is rounded up.
 */
export function readSize(text: string, unit: 'm' | 'cm' | 'mm'): { cm: number; exact: boolean } | null {
  const plain = plainDigits(text).normalize('NFKC').toLowerCase()
    .replace(/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069\u0640\u064b-\u0652]/g, '')          // marks of the writing direction, and vowel signs
    .replace(/[أإآ]/g, 'ا').replace(/\u066c/g, '').trim();
  const parts = /^(\d*[.,\u066b\u060c]?\d*)\s*(\p{L}*)\s*(?:(?:و|and )?\s*(\d{1,2})\s*(\p{L}*))?$/u.exec(plain);
  if (!parts || !/\d/.test(parts[1])) return null;
  const [, number, name, more, moreName] = parts, named = UNITS.find(u => u.names.includes(name));
  let [whole, part = ''] = number.split(/[.,\u066b\u060c]/);
  if ((name && !named) || whole.length > 9) return null;
  // 3.3333333333333335, copied from a calculator: what stands behind the sixth digit is noise
  part = part.slice(0, 6);
  if (more !== undefined) return named?.places === 2 && !part && ['', ...UNITS[1].names].includes(moreName) ? { cm: Number(whole) * 100 + Number(more), exact: true } : null;

  let places = named?.places ?? { m: 2, cm: 0, mm: -1 }[unit];
  if (!named && unit === 'm' && (Number(`${whole}.${part}`) > LIMITS.extent / 100 || (Number(whole) >= 30 && !part))) places = 0;
  // 1,250 cm: nobody measures thousandths of a centimetre
  if (places < 2 && number.includes(',') && part.length === 3) [whole, part] = [whole + part, ''];
  const digits = Number(whole + part), step = 10 ** Math.max(0, part.length - places), rest = digits % step;
  return { cm: ((digits - rest) / step + (rest * 2 >= step ? 1 : 0)) * 10 ** Math.max(0, places - part.length), exact: rest === 0 };
}
