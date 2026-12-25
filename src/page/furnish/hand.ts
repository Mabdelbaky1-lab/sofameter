// What a mouse or a finger does to the furniture.
import { newGesture, type Selected } from '../../core/store.ts';
import { clashes, placeItem } from '../../design/place.ts';
import type { FurnitureItem, Vec3 } from '../../design/types.ts';
import { standOf } from '../../furniture/catalog.ts';
import { furnitureCollider, rectsOverlap } from '../../geometry/collision.ts';
import { roomAt } from '../../plan/derive.ts';
import { addFixture, moveFixture } from '../../plan/edit.ts';
import type { Fixture } from '../../plan/home.ts';
import type { FixtureKind, Rect } from '../../plan/types.ts';
import { bringNear, operate, placeOf } from '../camera.ts';
import type { Grip, Hand, Press } from '../pointer.ts';
import { home, ownerOf, page, planBefore, take, takeBack, tell, view } from '../state.ts';
import { putDown } from './add.ts';
import { desk, type HeldFixture } from './desk.ts';
import { movedBy, turnedBy } from './moves.ts';
import { showRoom } from './near.ts';

/** What of a press counts for a place. */
type Pointed = Pick<Press, 'x' | 'y' | 'point'>;
interface Spot { at: Vec3; /** The wall under the pointer, for things that hang. */ wall: string | null }

/** Where the pointer is for this piece: on the wall, on the floor, or at the height where it hangs. Metres. */
function spotFor(item: FurnitureItem, { x, y, point }: Pointed): Spot | null {
  const { studio } = view, stand = standOf(item), height = item.position[1];
  const onWall = stand === 'wall' ? studio?.wallPoint(x, y) : null;
  if (onWall) return { at: onWall.point, wall: onWall.wall };
  const floor = stand === 'ceiling' && studio ? studio.floorPoint(x, y, height) : point && [point[0] / 100, point[1] / 100];
  return floor && { at: [floor[0], height, floor[1]], wall: null };
}

function placedAt(item: FurnitureItem, { at, wall }: Spot, [dx, dy, dz]: Vec3, autoTurn = false): FurnitureItem {
  const { home: built, design } = home.getState(), { step } = page.getState().settings, [x, , z] = item.position;
  const lifted: FurnitureItem = wall ? { ...item, position: [x, Math.max(0, at[1] + dy), z] } : item;
  return placeItem(lifted, at[0] + dx, at[2] + dz, built, { others: design.furniture.filter(f => f.id !== item.id), autoTurn, step });
}

// ---------- what stands in the home ----------

function dragPiece(item: FurnitureItem, press: Press): Grip {
  const from = spotFor(item, press), gesture = newGesture(), before = desk.getState().moved;
  return {
    move(p) {
      const to = spotFor(item, p);
      if (!from || !to) return;
      const { changeFurniture, select, selection } = home.getState(), caught = item.position.map((v, i) => v - from.at[i]) as Vec3;
      // on another wall, or when the pointer has left the wall, the middle comes to the pointer
      const next = placedAt(item, to, to.wall === from.wall ? caught : [0, caught[1], 0]);
      if (selection?.id !== item.id) select({ kind: 'furniture', id: item.id });
      changeFurniture(item.id, { position: next.position, rotationY: next.rotationY }, { gesture });
      desk.setState({ moved: movedBy(item, next) ?? before });
    },
    end: () => undefined,
    cancel() { takeBack(gesture); desk.setState({ moved: before }); },
    moves: item.id,
  };
}

/** Says once that a piece is kept in place, instead of doing nothing. */
export function tellLocked(id: string): void {
  tell({ key: 'item.locked', tone: 'said', button: { key: 'item.unlock', run: () => { home.getState().changeFurniture(id, { locked: undefined }); } } });
}
function lockedGrip(id: string): Grip {
  let told = false;
  return { move() { if (!told) tellLocked(id); told = true; }, end: () => undefined, cancel: () => undefined, moves: id };
}

/** The toilet and the others are part of the plan: they are moved there, and turn their back to the nearest wall. */
function dragFixture({ id, rect: [x0, y0, x1, y1] }: Fixture, { point }: Press): Grip | null {
  if (!point) return null;
  const gesture = newGesture(), [dx, dy] = [(x0 + x1) * 50 - point[0], (y0 + y1) * 50 - point[1]];
  return {
    move: ({ point: to }) => { if (to) take(moveFixture(planBefore(gesture), id, [Math.round(to[0] + dx), Math.round(to[1] + dy)]), { gesture }); },
    end: () => undefined, cancel: () => { takeBack(gesture); },
  };
}

/** The look through the pointer meets this piece, also when something else stands before it. */
function isUnder(item: FurnitureItem, { x, y, point }: Press): boolean {
  const { studio } = view, foot = item.position[1], onPlan = point && [point[0] / 100, point[1] / 100];
  const [from, to] = [foot + item.size[1], foot].map(height => (studio ? studio.floorPoint(x, y, height) : onPlan));
  if (!from || !to) return false;
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const look = furnitureCollider({ id: '', position: [(from[0] + to[0]) / 2, 0, (from[1] + to[1]) / 2], rotationY: (-Math.atan2(dy, dx) * 180) / Math.PI, size: [Math.hypot(dx, dy), 0, 0] });
  return rectsOverlap(look, furnitureCollider(item, standOf(item) === 'wall'));
}

/** The chosen piece, when the pointer is inside its outline: between the legs of a table, behind a wall, or where it is stuck in another piece. */
function chosenAt(press: Press): FurnitureItem | undefined {
  const { home: built, design: { furniture }, selection } = home.getState(), chosen = furniture.find(f => f.id === selection?.id);
  if (!chosen || !isUnder(chosen, press)) return undefined;
  const id = press.hit && ownerOf(press.hit.target), stands = furniture.some(f => f.id === id) || built.fixtures.some(f => f.id === id);
  return !stands || id === chosen.id || clashes(chosen, furniture, built).some(c => c.id === id) ? chosen : undefined;
}

/** What the last click met, and where that is on the plan. */
let met: { target: Selected | undefined; place: Rect | null } = { target: undefined, place: null };

export const chooseHand: Hand = {
  press(press) {
    const chosen = chosenAt(press), { home: built, design, selection } = home.getState(), id = chosen?.id ?? (press.hit && ownerOf(press.hit.target));
    const item = design.furniture.find(f => f.id === id), fixture = built.fixtures.find(f => f.id === id);
    if (item?.locked) return selection?.id === id ? lockedGrip(item.id) : null;
    return item ? dragPiece(item, press) : fixture ? dragFixture(fixture, press) : null;
  },
  click(press) {
    const { hit, touch, point } = press, { selection, home: built, design, select } = home.getState(), besides = !hit || (hit.target.kind === 'surface' && built.roomsById.has(ownerOf(hit.target)));
    met = { target: hit?.target, place: hit?.target.kind === 'furniture' ? placeOf(hit.target, home.getState()) : point && [...point, ...point] };
    const tapped = touch && hit?.target.kind === 'furniture' ? design.furniture.find(f => f.id === hit.target.id) : undefined;
    if (tapped) {
      const { position: [x, , y] } = tapped, room = roomAt(built, x, y);
      select(hit!.target);
      // next a finger will pull it, and a finger needs something large
      if (room) showRoom(room.id, [x * 100, y * 100]);
      return true;
    }
    // a click on the floor beside a piece means "done with it", and not "paint the floor"
    if (selection?.kind !== 'furniture' || !besides) return false;
    if (!chosenAt(press)) select(null);
    return true;
  },
  /** pointer.ts would ask what is under the pointer now. But a card has opened with the first click, and the home has moved aside for it. */
  double() {
    if (!operate(met.target, home.getState()) && view.studio && met.place) bringNear(view.studio, met.place);
    return true;
  },
};

// ---------- something new on the pointer ----------

/** It hangs there until it is put down. */
export function pickUp(thing: FurnitureItem | FixtureKind): void {
  home.getState().select(null);
  desk.setState({ held: typeof thing === 'string' ? { kind: thing, gesture: newGesture(), at: null } : { item: thing, at: null } });
}

/** null: the pointer has left the picture. */
export function carry(pointed: Pointed | null): void {
  const { held } = desk.getState();
  if (!held) return;
  if ('kind' in held) { desk.setState({ held: { ...held, at: build(held, pointed?.point ?? null) } }); return; }
  const { item, at, turned } = held, spot = pointed && spotFor(at ?? item, pointed);
  desk.setState({ held: { ...held, at: spot && placedAt(item, spot, [0, -item.size[1] / 2, 0], !turned) } });
}

function build({ kind, gesture, at }: HeldFixture, point: Press['point']): string | null {
  if (!point) { takeBack(gesture); return null; }
  const edit = addFixture(planBefore(gesture), kind, [...point]);
  return take(edit, { gesture }).ok ? edit.id! : at;
}

export function turnHeld(degrees: number): void {
  const { held } = desk.getState();
  // what is built in always has its back to a wall
  if (!held || 'kind' in held) return;
  const { item, at } = held, rotationY = turnedBy(at ?? item, degrees);
  desk.setState({ held: { item: { ...item, rotationY }, at: at && { ...at, rotationY }, turned: true } });
}

export function letGo(): void {
  carry(null);
  desk.setState({ held: null });
}

const down = (p: Press): true => { carry(p); putDown(p.shift && !p.touch); return true; };
export const holdHand: Hand = {
  hover: carry,
  press: () => ({ moves: null, move: carry, end: down, cancel: () => { carry(null); } }),
  click: down,
  // two quick clicks with Shift are two pieces
  double: down,
};
