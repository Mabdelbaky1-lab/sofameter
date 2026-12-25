// Sizes from the cards: typed, stepped, or pulled with the yellow tape. What does not fit is not taken, and its number stays to be corrected.
import { setDoor, setWindow } from '../../plan/edit.ts';
import { freeSize, typeSize, type TypedEdit, type TypedSize } from '../../plan/typed.ts';
import type { DoorKind, Plan } from '../../plan/types.ts';
import { roomName } from '../../plan/words.ts';
import { sizeField } from '../../units.ts';
import { home, page, planBefore, take, tellUndo } from '../state.ts';
import { complain, desk } from './desk.ts';
import { kindOf } from './kinds.ts';
import { endsAt, nearCorner, placeOn, withGap, withWidth, type Corner, type Place } from './places.ts';

const planFor = (gesture?: string): Plan => (gesture ? planBefore(gesture) : home.getState().plan);

/** One side of a room gets exactly this length. False: it does not fit. `freed`: typed sizes that were in the way and may change now. */
export function typeSide(room: string, side: number, cm: number, gesture?: string, freed: readonly TypedSize[] = []): boolean {
  const from = freed.reduce((plan, size) => freeSize(plan, size.room, size.side).plan, planFor(gesture)), edit = typeSize(from, room, side, cm), [holds] = edit.held ?? [];
  if (tooLong(room, side, cm, edit.hits)) return false;
  if (holds) {
    const run = (): void => { typeSide(room, side, cm, undefined, [...freed, holds]); };
    complain({ key: 'draw.typed.why', values: { n: sizeField(holds.cm, 'm') }, tone: 'said', button: { key: 'draw.typed.free', run } });
    return false;
  }
  return takeMoving(edit, gesture);
}

/** Takes the edit and says which rooms have moved along with a wall. */
export function takeMoving(edit: TypedEdit, gesture?: string): boolean {
  const { message } = page.getState();
  if (!take(edit, { gesture }).ok) return false;
  const { message: said, settings: { lang } } = page.getState(), [first, ...more] = edit.moved;
  // doors that went with their wall are more important than rooms that have moved
  if (!first || (said && said !== message)) return true;
  const n = Math.abs(first.by), room = roomName(home.getState().plan, first.room, lang);
  tellUndo(more.length ? { key: 'draw.along.all', values: { k: more.length + 1, n } } : { key: 'draw.along', values: { room, n } }, false);
  return true;
}

/** While the tape is pulled the plan follows as far as it can. */
export function pullSize(room: string, side: number, cm: number, gesture: string): void {
  const edit = typeSize(planBefore(gesture), room, side, cm);
  if (!tooLong(room, side, cm, edit.hits) && !edit.held?.length) take(edit, { gesture });
}

function tooLong(room: string, side: number, cm: number, hits?: { room: string; by: number }): boolean {
  desk.setState({ tooLong: hits ? { room, side, cm, by: hits.by, hits: hits.room, plan: home.getState().plan } : null });
  return !!hits;
}

// --- doors, windows and openings ---------------------------------------------------------------------------------------------

/** The corner from which an opening is measured. */
export const cornerOf = (place: Place): Corner => desk.getState().corner ?? nearCorner(place);

function putEnds(id: string, ends: (place: Place, corner: Corner) => [number, number], gesture?: string, clearWidth?: number): boolean {
  const plan = planFor(gesture), place = placeOn(plan, id), drawn = [...plan.doors, ...plan.windows].find(o => o.id === id);
  if (!place || !drawn) return false;
  const corner = cornerOf(place), at = endsAt(drawn, ...ends(place, corner));
  // beyond the middle of the wall the other corner would be the nearer one, and the number would jump
  desk.setState({ corner });
  return take(kindOf(plan, id) === 'window' ? setWindow(plan, id, at) : setDoor(plan, id, clearWidth ? { ...at, clearWidth } : at), { gesture }).ok;
}

/** `clear`: a clear width that has waited for an opening that is wide enough. */
export const sizeOpening = (id: string, cm: number, gesture?: string, clear?: number): boolean => putEnds(id, (place, corner) => withWidth(place, corner, cm), gesture, clear);
export const moveFromCorner = (id: string, cm: number, gesture?: string): boolean => putEnds(id, (place, corner) => withGap(place, corner, cm), gesture);

/** From the floor to the top of a door, or from the lower to the upper edge of a window. */
export function sizeHeight(id: string, cm: number, gesture?: string): boolean {
  const plan = planFor(gesture), window = plan.windows.find(w => w.id === id);
  return take(window ? setWindow(plan, id, { top: window.sill + cm }) : setDoor(plan, id, { height: cm }), { gesture }).ok;
}

/** How high a window begins above the floor. It keeps its own height. */
export function liftWindow(id: string, cm: number, gesture?: string): boolean {
  const plan = planFor(gesture), { sill, top } = plan.windows.find(w => w.id === id)!;
  return take(setWindow(plan, id, { sill: cm, top: top + cm - sill }), { gesture }).ok;
}

/** The lower ceiling of the rooms beside a wall. */
export const ceilingOver = (plan: Plan, rooms: readonly (string | null)[]): number =>
  Math.min(...rooms.flatMap(id => (id ? [plan.rooms.find(r => r.id === id)?.ceiling ?? plan.ceiling] : [])));

/** What somebody has measured between the frame and the open leaf. False: that is more than the opening in the plan. */
export function setClear(id: string, cm: number): boolean {
  const { plan, home: built } = home.getState(), door = built.doorsById.get(id);
  return !!door && cm <= Math.round(door.width * 100) && take(setDoor(plan, id, { clearWidth: cm })).ok;
}

/** From this width on a door has two leaves or panels. */
const WIDE = 120;
/** What is counted on as long as nobody has measured a door, in centimetres: frame and leaves take their part, and of a wide sliding door
 *  one half stays shut. */
export function usualClear(kind: DoorKind, width: number): number {
  const parts = width >= WIDE ? 2 : 1;
  return kind === 'open' ? width : kind === 'slide' ? Math.floor(width / parts) - 20 : width - 8 - 4 * parts;
}
