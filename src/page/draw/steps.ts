// The steps of drawing that are made with one click, one button or one key. Each of them is one step for "Undo".
import { newGesture } from '../../core/store.ts';
import { homeOf } from '../../plan/derive.ts';
import { addRoom, moveOpening, moveRoom, rectCorners, remove, reshapeRoom, type Edit } from '../../plan/edit.ts';
import { joinsOf } from '../../plan/join.ts';
import { edgesOf } from '../../plan/outline.ts';
import type { Plan, Point, Rect, RoomUse } from '../../plan/types.ts';
import { roomName } from '../../plan/words.ts';
import { home, page, planBefore, take } from '../state.ts';
import { say } from '../texts.ts';
import { complain, desk, pickUp, selectedId, type Desk } from './desk.ts';
import { endsAt, placeFor, placeForRoom, placeOn, withOpening, type NoPlace, type OpeningKind } from './places.ts';
import { pulledRoom } from './pull.ts';

/** A new room, which is selected right away. */
export function buildRoom(rect: Rect): void {
  const { plan: before } = home.getState(), edit = addRoom(before, { use: before.rooms.length ? 'other' : 'living', corners: rectCorners(rect) });
  if (!take(edit).ok) return;
  pickUp(edit.id!);
  desk.setState({ drawn: null, fresh: { room: edit.id!, rect, before, plan: home.getState().plan } });
}

/** The button for everybody who types: a room of 4 by 3 m with the cursor in its width. */
export function addNextRoom(): void {
  buildRoom(placeForRoom(home.getState().plan));
  desk.setState({ wanted: 0 });
}

/** What can become of a rectangle that somebody drew: part of a room, or a piece cut out of it. */
export interface Offer { room: string; how: 'add' | 'cut'; edit: Edit }
/** Rooms that often have more than four corners. One without a name may be the first half of such a room. */
const CORNERED: readonly RoomUse[] = ['hall', 'entrance', 'living', 'guest', 'courtyard', 'terrace', 'other'];

/** For a rectangle that lies on a room and waits, and for the room that was drawn last, as long as nothing else has happened. The likeliest comes first. */
export function offers(plan: Plan, { drawn, fresh }: Pick<Desk, 'drawn' | 'fresh'>): Offer[] {
  const waits = drawn && !drawn.held, begun = waits ? { before: plan, rect: drawn.rect } : !drawn && fresh?.plan === plan ? fresh : null;
  if (!begun) return [];
  const { before, rect } = begun, offer = (room: string, how: Offer['how'], part: Rect): Offer[] => { const edit = reshapeRoom(before, room, part, how); return edit ? [{ room, how, edit }] : []; };
  const joins = joinsOf(before, rect), isCornered = (id: string): boolean => CORNERED.includes(before.rooms.find(r => r.id === id)!.use);
  if (!waits) joins.sort((p, q) => Number(isCornered(q.room)) - Number(isCornered(p.room)));
  return joins.flatMap(({ room, add, cut }) => [...(add ? offer(room, 'add', add) : []), ...(waits && cut ? offer(room, 'cut', rect) : [])]);
}

export function takeOffer({ room, edit }: Offer): void {
  if (!take(edit).ok) return;
  pickUp(room);
  desk.setState({ drawn: null, fresh: null });
}

const WHY = { far: 'draw.nowall', inside: 'draw.inner', full: 'draw.full' } as const satisfies Record<NoPlace, string>;

export function putOpening(kind: OpeningKind, at: Point, reach: number, slides?: number): boolean {
  const { plan } = home.getState(), spot = placeFor(plan, kind, at, reach, slides);
  if (typeof spot === 'string') { complain({ key: WHY[spot], tone: 'wrong' }); return false; }
  const edit = withOpening(plan, kind, spot), { ok } = take(edit);
  if (ok) pickUp(edit.id!);
  return ok;
}

/** For everybody who does not point: into the wall of this room where it is most likely wanted. */
export function addOpeningTo(room: string, kind: OpeningKind): void {
  const { plan, home: built } = home.getState(), { corners } = plan.rooms.find(r => r.id === room)!;
  const middles = edgesOf(corners).filter(e => e.length >= 60).sort((p, q) => q.length - p.length)
    .flatMap(e => [0.5, 0.25, 0.75].map((part): Point => [e.a[0] + e.dx * e.length * part, e.a[1] + e.dy * e.length * part]));
  const places = middles.flatMap(at => { const spot = placeFor(plan, kind, at, 1, Infinity); return typeof spot === 'string' ? [] : [{ at, spot }]; });
  /** A room without any door comes first, then one that is not joined to this one, then the outside. A second window goes into another wall. */
  const rank = ({ spot }: (typeof places)[number]): number => {
    if (kind === 'window') return built.windows.filter(w => w.rooms.includes(room) && (w.axis === 'x') === (spot.from[1] === spot.to[1])).length;
    const other = spot.rooms.find(id => id !== room), doors = built.doors.filter(d => d.rooms.includes(other ?? null));
    return !other ? 2 : !doors.length ? 0 : doors.some(d => d.rooms.includes(room)) ? 3 : 1;
  };
  const [best] = places.sort((p, q) => rank(p) - rank(q));
  if (!best) complain({ key: kind === 'window' && middles.length ? 'draw.inner' : 'draw.full', tone: 'wrong' });
  // the keyboard of a phone would cover the plan, and nobody would see where it is
  else if (putOpening(kind, best.at, 1, Infinity) && !page.getState().touch) desk.setState({ wanted: 0 });
}

/** Arrow keys that are pressed one after the other are one movement, until something else happens. */
let going: { id: string; gesture: string; plan: Plan; by: Point } | null = null;

/** Moves the selected room, or the selected opening along its wall. */
export function nudge(dx: number, dy: number): void {
  const { plan } = home.getState(), id = selectedId();
  if (!id) return;
  const last = going?.id === id && going.plan === plan ? going : { gesture: newGesture(), by: [0, 0] as Point };
  const next = movedBy(planBefore(last.gesture), id, [last.by[0] + dx, last.by[1] + dy]);
  if (next && take(next.edit, { gesture: last.gesture }).ok) going = { id, gesture: last.gesture, plan: home.getState().plan, by: next.by };
}

/** The room or the opening moved by so much, and how far it really came: a room stops at the next wall, and an opening at the end of its own. */
function movedBy(plan: Plan, id: string, far: Point): { edit: Edit; by: Point } | null {
  if (plan.rooms.some(r => r.id === id)) { const by = pulledRoom(plan, id, ...far, { step: 1, reach: 0 }); return { edit: moveRoom(plan, id, ...by), by }; }
  const place = placeOn(plan, id), drawn = [...plan.doors, ...plan.windows].find(o => o.id === id);
  if (!place || !drawn) return null;
  const width = place.s1 - place.s0, start = Math.min(Math.max(place.s0 + far[place.axis], place.lo), place.hi - width), by = start - place.s0;
  return { edit: moveOpening(plan, id, { ...endsAt(drawn, start, start + width), rooms: homeOf(plan).doorsById.get(id)?.rooms ?? [null, null] }), by: place.axis === 0 ? [by, 0] : [0, by] };
}

/** Never asks: the message about it has the button "Undo". */
export function removeSelected(): void {
  const { plan, home: built } = home.getState(), { lang } = page.getState().settings, id = selectedId();
  if (!id) return;
  const opening = built.doorsById.get(id) ?? built.windowsById.get(id);
  take(remove(plan, [id]), { removed: opening ? opening.names[lang] : plan.rooms.some(r => r.id === id) ? roomName(plan, id, lang) : say(lang, 'check.title') });
}
