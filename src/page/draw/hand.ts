// What a mouse or a finger does to the plan. Everything is moved from where it was when the press began, so that nothing stays behind
// when somebody pulls it out and back again.
import { newGesture } from '../../core/store.ts';
import { homeOf } from '../../plan/derive.ts';
import { moveOpening, moveRoom, moveWall, setDoor, setWindow, type Spot } from '../../plan/edit.ts';
import { edgesOf, insideOutline, runsAlongX } from '../../plan/outline.ts';
import { pickPlan, wallSpot } from '../../plan/snap.ts';
import { freeSize, heldBy } from '../../plan/typed.ts';
import { LIMITS, type Plan, type PlanRoom, type Point } from '../../plan/types.ts';
import { sizeField } from '../../units.ts';
import type { Grip, Hand, Press } from '../pointer.ts';
import { home, ownerOf, take, takeBack, view } from '../state.ts';
import { complain, desk, letGo, pickUp, selectedId, tryAgain } from './desk.ts';
import { slidesOf, slidingAlong } from './edge.ts';
import { kindOf, type Kind } from './kinds.ts';
import { tapeBetween } from './longs.ts';
import { FIRST_ROOM, endsAt, placeFor, placeOn, withOpening, type OpeningKind, type Place } from './places.ts';
import { handleAt, pulledRect, pulledRoom, pulledWall, type Steps } from './pull.ts';
import { onView, sideAt, tapesOf } from './shapes.ts';
import { buildRoom, putOpening } from './steps.ts';

/** Pixels beside a thin thing that still count, for a mouse and for a finger. */
const beside = (touch: boolean): number => (touch ? 22 : 8);
/** A new door goes into a wall that is at most this many pixels away. */
const NEAR = 28;
/** A door follows the pointer on its own wall until it is this many pixels away. */
const LEAVES = 40;
/** How far, in pixels, the end of a window reaches along the wall, for whoever wants to pull it. */
const END = 14;

/** Where something is pressed, and how many centimetres a pixel is there. */
interface At { point: Point; px: number; touch: boolean; steps: (even: number) => Steps }

function placed({ point, touch, shift }: Press): At | null {
  const { view, swapped } = desk.getState();
  if (!point || !view || swapped) return null;
  const px = 1 / view.scale;
  // a finger does not see the centimetre under it, so walls attract it from a little further away
  return { point: [point[0], point[1]], px, touch, steps: even => ({ step: shift ? 1 : even, reach: Math.max(15, beside(touch) * px * 0.4) }) };
}

/** The side of a room whose tape is at a point. */
function tapeAt({ corners }: PlanRoom, { point, touch }: At): number | null {
  const { view, look } = desk.getState();
  return view && sideAt(tapesOf(corners, view, look), onView(point, view), look, touch ? 12 : 4);
}

const selectedRoom = (plan: Plan): PlanRoom | undefined => plan.rooms.find(r => r.id === selectedId());
const isOpening = (kind: Kind | null): kind is OpeningKind => kind !== null && kind !== 'room' && kind !== 'check';

/** The door, window or opening at a point. */
function openingAt(plan: Plan, { point, px, touch }: At): string | null {
  const { doors, windows } = homeOf(plan);
  const near = [...doors, ...windows].map(({ id, axis, faceA, faceB, s0, s1 }) => {
    const [along, across] = axis === 'x' ? point : [point[1], point[0]];
    return { id, along: Math.max(s0 * 100 - along, along - s1 * 100, 0), across: Math.max(faceA * 100 - across, across - faceB * 100, 0) };
  }).filter(o => o.along <= 6 * px && o.across <= beside(touch) * px);
  return near.sort((p, q) => p.along + p.across - q.along - q.across)[0]?.id ?? null;
}

/** The end of a window or a gap that is at this point. Doors have none: they are as wide as they were measured. */
function endAt(plan: Plan, id: string, { point, px, touch }: At): 's0' | 's1' | null {
  const place = placeOn(plan, id), kind = kindOf(plan, id);
  if (!place || kind === 'door') return null;
  const away = Math.abs(point[1 - place.axis] - place.face), [first, last] = [place.s0, place.s1].map(s => Math.abs(point[place.axis] - s));
  return away > beside(touch) * px || Math.min(first, last) > Math.min(END * px, (place.s1 - place.s0) / 3) ? null : first < last ? 's0' : 's1';
}

// --- pulling -------------------------------------------------------------------------------------------------------------

/** One step for undo: every movement begins again from the plan of the beginning. */
function pulling(moves: string, move: (to: Press, gesture: string) => void, done: () => void = () => undefined): Grip {
  const gesture = newGesture();
  return { moves, move: to => { if (to.point) move(to, gesture); }, end: done, cancel: () => { takeBack(gesture); done(); } };
}

function pullWall(plan: Plan, room: PlanRoom, edge: number, { point: from }: At): Grip {
  const axis = runsAlongX(edgesOf(room.corners)[edge].side) ? 1 : 0;
  if (heldBy(plan, room.id, edge).length) {
    let said = false;
    return pulling(room.id, () => { if (!said) { said = true; tellHeld(room.id, edge); } });
  }
  desk.setState({ pulledFrom: plan });
  return pulling(room.id, (to, gesture) => {
    const by = pulledWall(plan, room.id, edge, to.point![axis] - from[axis], placed(to)!.steps(10));
    take(moveWall(plan, room.id, edge, by), { gesture });
  }, () => { desk.setState({ pulledFrom: null }); });
}

/** Why a wall does not move. The button frees the size that holds it, and when another one still does, that one is named next. */
export function tellHeld(room: string, edge: number): void {
  const { plan } = home.getState(), [size] = heldBy(plan, room, edge), gone = (): void => { desk.setState({ stays: null }); };
  if (!size) return;
  desk.setState({ stays: edge });
  const run = (): void => { gone(); take(freeSize(home.getState().plan, size.room, size.side)); tellHeld(room, edge); };
  complain({ key: 'draw.typed.why', values: { n: sizeField(size.cm, 'm') }, tone: 'said', gone, button: { key: 'draw.typed.free', run } });
}

function carryRoom(plan: Plan, id: string, { point: from }: At): Grip {
  return pulling(id, (to, gesture) => {
    const [x, y] = to.point!;
    take(moveRoom(plan, id, ...pulledRoom(plan, id, x - from[0], y - from[1], placed(to)!.steps(10))), { gesture });
  });
}

function drawRoom(plan: Plan, { point: from }: At): Grip {
  return {
    moves: null,
    move: to => {
      const at = placed(to);
      if (!at) return;
      if (selectedId()) letGo();
      desk.setState({ drawn: { ...pulledRect(plan, from, at.point, at.steps(10)), touch: at.touch, held: true } });
    },
    end: () => {
      const { drawn } = desk.getState();
      if (!drawn) return;
      if (drawn.small) { desk.setState({ drawn: null }); complain({ key: 'draw.further', tone: 'wrong' }); } else if (drawn.free) buildRoom(drawn.rect); else desk.setState({ drawn: { ...drawn, held: false } });
      // a rectangle that was refused in words does not stay
      if (desk.getState().drawn?.held) desk.setState({ drawn: null });
    },
    cancel: () => { desk.setState({ drawn: null }); },
  };
}

function slideOpening(plan: Plan, id: string, place: Place, { point: from }: At): Grip {
  const { axis, face, lo, hi, s0, s1 } = place, width = s1 - s0, taken = from[axis] - s0, outside = kindOf(plan, id) === 'window';
  return pulling(id, (to, gesture) => {
    const { point, px, steps } = placed(to)!, { step } = steps(5), away = LEAVES * px;
    const start = Math.min(Math.max(lo + Math.round((point[axis] - taken - lo) / step) * step, lo), hi - width), middle: Point = axis === 0 ? [start + width / 2, face] : [face, start + width / 2];
    const hasLeft = Math.abs(point[1 - axis] - face) > away || point[axis] < lo - away || point[axis] > hi + away;
    const spot = (hasLeft ? wallSpot(plan, point, width, { moving: id, outside, reach: away }) : null) ?? wallSpot(plan, middle, width, { moving: id, outside, reach: 1 });
    if (spot) take(moveOpening(plan, id, spot), { gesture });
  }, () => { desk.setState({ corner: null }); });
}

/** With a mouse somebody can press on a wall and pull along it right away. A finger may just want to move the picture. */
function slideNew(plan: Plan, kind: OpeningKind, at: At): Grip | null {
  const spot = placeFor(plan, kind, at.point, NEAR * at.px);
  if (at.touch || typeof spot === 'string') return null;
  const { plan: withNew, id } = withOpening(plan, kind, spot), place = id && placeOn(withNew, id);
  if (!id || !place) return null;
  const grip = slideOpening(withNew, id, place, at);
  return { ...grip, moves: null, move: to => { grip.move(to); if (selectedId() !== id) pickUp(id); } };
}

function pullEnd(plan: Plan, id: string, end: 's0' | 's1', { axis, lo, hi, s0, s1 }: Place): Grip {
  const drawn = [...plan.doors, ...plan.windows].find(o => o.id === id)!, isWindow = kindOf(plan, id) === 'window', [least] = isWindow ? LIMITS.windowWidth : LIMITS.doorWidth;
  return pulling(id, (to, gesture) => {
    const { step } = placed(to)!.steps(5), wanted = lo + Math.round((to.point![axis] - lo) / step) * step;
    const ends = end === 's0' ? endsAt(drawn, Math.min(Math.max(wanted, lo), s1 - least), s1) : endsAt(drawn, s0, Math.max(Math.min(wanted, hi), s0 + least));
    take(isWindow ? setWindow(plan, id, ends) : setDoor(plan, id, ends), { gesture });
  }, () => { desk.setState({ corner: null }); });
}

function pullTape(plan: Plan, { point: from }: At): Grip {
  return {
    moves: null,
    move: to => {
      const at = placed(to);
      if (!at) return;
      if (selectedId()) letGo();
      const { point, px, touch } = at, found = tapeBetween(plan, from, point, beside(touch) * px);
      // as long as no wall is found, the tape simply goes from the first point to the pointer
      const loose: Point = Math.abs(point[0] - from[0]) >= Math.abs(point[1] - from[1]) ? [point[0], from[1]] : [from[0], point[1]];
      desk.setState({ tape: { ...(found ?? { from, to: loose }), fits: !!found, touch } });
    },
    end: () => {
      const { tape } = desk.getState();
      if (tape?.fits) { desk.setState({ wanted: tape.touch ? null : 'tape' }); return; }
      desk.setState({ tape: null });
      complain({ key: 'draw.check.across', tone: 'wrong' });
    },
    cancel: () => { desk.setState({ tape: null }); },
  };
}

function press(p: Press): Grip | null {
  const at = placed(p), { plan } = home.getState(), { tool } = desk.getState();
  if (!at) return null;
  if (tool === 'check') return plan.rooms.length ? pullTape(plan, at) : null;
  if (tool === 'room') {
    const room = selectedRoom(plan), edge = room ? handleAt(room.corners, at.point, at.px) : null;
    if (room && edge !== null) return pullWall(plan, room, edge, at);
    return room && insideOutline(...at.point, room.corners) ? carryRoom(plan, room.id, at) : drawRoom(plan, at);
  }
  // a finger moves only what is selected, and with every other movement it moves the picture
  const selected = selectedId(), id = at.touch ? (openingAt(plan, at) === selected ? selected : null) : openingAt(plan, at), place = id && placeOn(plan, id);
  if (!id || !place) return slideNew(plan, tool, at);
  const end = id === selected ? endAt(plan, id, at) : null;
  return end ? pullEnd(plan, id, end, place) : slideOpening(plan, id, place, at);
}

// --- clicking ------------------------------------------------------------------------------------------------------------

function click(p: Press): boolean {
  const at = placed(p), { plan } = home.getState(), { tool, swapped } = desk.getState();
  if (swapped) { const id = p.hit && ownerOf(p.hit.target); if (id && kindOf(plan, id)) pickUp(id); else letGo(); return true; }
  if (!at) { letGo(); return true; }
  const opening = openingAt(plan, at), had = selectedId() !== null, { point, px, touch } = at, room = selectedRoom(plan), side = room ? tapeAt(room, at) : null;
  // the tapes of the selected room lie on top of everything
  if (room && side !== null) { const isWide = runsAlongX(edgesOf(room.corners)[side].side); desk.setState({ side, wanted: room.corners.length > 4 || isWide ? 0 : 1 }); return true; }
  if (tool === 'check') { const id = checkAt(plan, at); if (id) { pickUp(id); return true; } }
  if (opening) { pickUp(opening); return true; }
  if (isOpening(tool)) {
    // a click far from every wall lets go first. When nothing is selected, it is said where a door can go
    if (had && typeof placeFor(plan, tool, point, NEAR * px) === 'string') letGo(); else putOpening(tool, point, NEAR * px);
    return true;
  }
  const found = pickPlan({ ...plan, fixtures: [] }, point, beside(touch) * px), [x0, y0, x1, y1] = FIRST_ROOM;
  if (found) pickUp(found.id);
  else if (!plan.rooms.length && point[0] >= x0 && point[0] <= x1 && point[1] >= y0 && point[1] <= y1) buildRoom(FIRST_ROOM);
  else letGo();
  return true;
}

/** The long size whose tape is at this point. */
function checkAt({ checks = [] }: Plan, { point: [x, y], px, touch }: At): string | null {
  const reach = beside(touch) * px + 6 * px;
  return checks.find(({ from, to }) => x >= Math.min(from[0], to[0]) - reach && x <= Math.max(from[0], to[0]) + reach && y >= Math.min(from[1], to[1]) - reach && y <= Math.max(from[1], to[1]) + reach)?.id ?? null;
}

// --- before a press --------------------------------------------------------------------------------------------------------

function hover(p: Press | null): void {
  const at = p && placed(p), { cursor, spot } = at ? promise(at) : { cursor: 'default', spot: null }, now = desk.getState();
  if (now.cursor !== cursor || now.spot?.from.join() !== spot?.from.join() || now.spot?.to.join() !== spot?.to.join()) desk.setState({ cursor, spot });
}

/** What a press or a click would do here. */
function promise(at: At): { cursor: string; spot: Spot | null } {
  const { plan } = home.getState(), { tool } = desk.getState(), room = selectedRoom(plan), only = (cursor: string) => ({ cursor, spot: null });
  const resize = (alongX: boolean): string => (alongX ? 'ew-resize' : 'ns-resize');
  if (tool === 'check') return only(checkAt(plan, at) ? 'pointer' : 'crosshair');
  if (tool === 'room') {
    const edge = room ? handleAt(room.corners, at.point, at.px) : null;
    if (room && edge !== null) return only(resize(!runsAlongX(edgesOf(room.corners)[edge].side)));
    return only(room && tapeAt(room, at) !== null ? 'pointer' : room && insideOutline(...at.point, room.corners) ? 'move' : 'crosshair');
  }
  const id = openingAt(plan, at);
  if (id) return only(id === selectedId() && endAt(plan, id, at) ? resize(placeOn(plan, id)!.axis === 0) : 'grab');
  const spot = placeFor(plan, tool, at.point, NEAR * at.px);
  return typeof spot === 'string' ? only('default') : { cursor: 'copy', spot };
}

/** The flat drawing always shows the whole home, so only the 3D picture slides on at the edge. */
function pressIn(p: Press): Grip | null {
  tryAgain();
  const grip = press(p), { studio } = view;
  return grip && studio ? slidingAlong(grip, p, slidesOf(studio)) : grip;
}

export const drawHand: Hand = { press: pressIn, click, hover };
