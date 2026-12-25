// What keys and buttons do with the chosen piece, or with the chosen toilet or basin.
import { newGesture } from '../../core/store.ts';
import { clashes, placeItem, placeNew } from '../../design/place.ts';
import type { FurnitureItem, Vec3 } from '../../design/types.ts';
import { itemName } from '../../export/list.ts';
import { standOf } from '../../furniture/catalog.ts';
import { furnitureCollider, rectsOverlap, type Collider } from '../../geometry/collision.ts';
import { roomAt } from '../../plan/derive.ts';
import { moveFixture, remove, turnFixture } from '../../plan/edit.ts';
import type { Fixture, Vec2 } from '../../plan/home.ts';
import { home, ownerOf, page, take, tellUndo } from '../state.ts';
import { fixtureName } from './builtIn.ts';
import { desk } from './desk.ts';
import { tellLocked } from './hand.ts';
import { along, movedBy, nudge, turnedBy, type Arrow } from './moves.ts';
import { resized } from './own.ts';

export function chosenPiece(): FurnitureItem | undefined {
  const { selection, design } = home.getState();
  return selection?.kind === 'furniture' ? design.furniture.find(f => f.id === selection.id) : undefined;
}
export function chosenFixture(): Fixture | undefined {
  const { selection, home: built } = home.getState();
  return selection?.kind === 'surface' ? built.fixtures.find(f => f.id === ownerOf(selection)) : undefined;
}

// ---------- moving ----------

/** Presses that follow each other within this time are one movement and one step for "Undo". Milliseconds. */
const PAUSE = 800;
let walk = { id: '', gesture: '', time: 0 };

/** An arrow key. `azimuth`: where the camera stands. `time`: now, in milliseconds. */
export function moveChosen(arrow: Arrow, fine: boolean, azimuth: number, time: number): void {
  const item = chosenPiece(), fixture = chosenFixture(), id = item?.id ?? fixture?.id, by = fine ? 1 : 10;
  if (!id) return;
  if (item?.locked) { tellLocked(id); return; }
  const fresh = walk.id !== id || time - walk.time > PAUSE;
  walk = { id, gesture: fresh ? newGesture() : walk.gesture, time };
  if (fixture) moveBuiltIn(fixture, arrow, by, azimuth, walk.gesture);
  if (!item) return;
  const { home: built, design, changeFurniture } = home.getState(), others = design.furniture.filter(f => f.id !== id);
  // a key that is held stops at the wall
  const next = nudge(item, arrow, by, azimuth, built, others, fresh && !fine);
  changeFurniture(id, { position: next.position, rotationY: next.rotationY }, { gesture: walk.gesture });
  desk.setState({ moved: movedBy(item, next) ?? desk.getState().moved });
}

const ACROSS_A_ROOM = 1000;

/** What is built in clings to its wall, so away from it the first step is as long as it takes to get loose. */
function moveBuiltIn({ id, rect }: Fixture, arrow: Arrow, by: number, azimuth: number, gesture: string): void {
  const { plan, home: built } = home.getState(), [dx, dy] = along(arrow, azimuth), [x, y] = [(rect[0] + rect[2]) * 50, (rect[1] + rect[3]) * 50], here = roomAt(built, x / 100, y / 100);
  for (let far = by; far < ACROSS_A_ROOM; far += 10) {
    const to = [Math.round(x + dx * far), Math.round(y + dy * far)] as const;
    if (roomAt(built, to[0] / 100, to[1] / 100) !== here) return;
    const edit = moveFixture(plan, id, [...to]), { corner, size } = edit.plan.fixtures.find(f => f.id === id)!;
    if ((corner[0] + size[0] / 2 - x) * dx + (corner[1] + size[1] / 2 - y) * dy >= 1) { take(edit, { gesture }); return; }
  }
}

// ---------- turning ----------

/** Where a piece stood before it was turned. A wall pushes it away while its long side stands across; turned on, it comes back. */
let pivot: { turned: FurnitureItem | undefined; at: Vec3 } | null = null;

export function turnChosen(degrees: number): void {
  const item = chosenPiece(), fixture = chosenFixture(), { plan, home: built, design, changeFurniture } = home.getState();
  if (fixture) take(turnFixture(plan, fixture.id));
  // what hangs on a wall has its back to it
  if (!item || standOf(item) === 'wall') return;
  if (item.locked) { tellLocked(item.id); return; }
  const at = pivot?.turned === item ? pivot.at : item.position;
  const { position, rotationY } = placeItem({ ...item, position: at, rotationY: turnedBy(item, degrees) }, at[0], at[2], built, { others: design.furniture.filter(f => f.id !== item.id), snap: false });
  changeFurniture(item.id, { position, rotationY });
  pivot = { turned: chosenPiece(), at };
}

// ---------- another size ----------

export type SizeName = 'width' | 'height' | 'depth';
const AXIS: Record<SizeName, 0 | 1 | 2> = { width: 0, height: 1, depth: 2 };
/** While somebody pulls the tape every size starts from the piece as it was at first. Otherwise a wall would push it further and further. */
let pull: { gesture: string; from: FurnitureItem } | null = null;

export function resizeChosen(name: SizeName, cm: number, gesture?: string): void {
  const now = chosenPiece(), { home: built, design, changeFurniture } = home.getState();
  if (!now) return;
  pull = gesture ? (pull?.gesture === gesture ? pull : { gesture, from: now }) : null;
  const item = pull?.from ?? now, size = item.size.map((v, i) => (i === AXIS[name] ? cm / 100 : v)) as Vec3, next = { ...item, ...resized(item, size) };
  const place = ([x, , y]: Vec3): FurnitureItem => placeItem(next, x, y, built, { others: design.furniture.filter(f => f.id !== item.id), snap: false });
  changeFurniture(item.id, { size: next.size, materials: next.materials, position: place(standOf(item) === 'floor' ? grownTo(item, next.size) : item.position).position }, { gesture });
}

/** Where the middle comes when a piece grows: away from a wall that it touches, otherwise it stays. It leans against that wall, so that the wall holds it without a gap. */
function grownTo(item: FurnitureItem, size: Vec3): Vec3 {
  const { home: built } = home.getState(), { position: [x, height, y], rotationY } = item, turn = (rotationY * Math.PI) / 180, right: Vec2 = [Math.cos(turn), -Math.sin(turn)], front: Vec2 = [Math.sin(turn), Math.cos(turn)];
  const touches = ([dx, dy]: Vec2, way: 1 | -1): boolean => {
    const { position: at } = placeItem(item, x + dx * way * NUDGE, y + dy * way * NUDGE, built, { snap: false });
    return Math.hypot(at[0] - x, at[2] - y) < NUDGE / 2;
  };
  const by = (direction: Vec2, more: number): number => (touches(direction, -1) ? more / 2 - NUDGE : touches(direction, 1) ? NUDGE - more / 2 : 0);
  const aside = by(right, size[0] - item.size[0]), ahead = by(front, size[2] - item.size[2]);
  return [x + right[0] * aside + front[0] * ahead, height, y + right[1] * aside + front[1] * ahead];
}
/** Metres. */
const NUDGE = 0.02;

// ---------- copying and removing ----------

const HAND = 0.05;

/** The places beside a piece, the nearest first: right and left of it, then in front of it and behind it. */
function* beside({ position: [x, , y], rotationY, size: [wide, , deep] }: FurnitureItem): Iterable<Vec2> {
  const turn = (rotationY * Math.PI) / 180, [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  for (const times of [1, 2, 3, 4]) {
    const side = times * (wide + HAND), front = times * (deep + HAND);
    yield [x + cos * side, y - sin * side];
    yield [x - cos * side, y + sin * side];
    yield [x + sin * front, y + cos * front];
    yield [x - sin * front, y - cos * front];
  }
}

export function copyChosen(): void {
  const item = chosenPiece(), { home: built, design: { furniture }, addFurniture } = home.getState();
  if (!item) return;
  const { locked: _, ...copy } = { ...item, id: '' }, room = roomAt(built, item.position[0], item.position[2]);
  const boxOf = (f: FurnitureItem): Collider => furnitureCollider(f, standOf(f) === 'wall');
  // rugs, lamps and pictures are in nobody's way, but two of a kind do not belong into the same place either
  const isFree = (next: FurnitureItem): boolean => roomAt(built, next.position[0], next.position[2]) === room && !clashes(next, furniture, built).length
    && !furniture.some(f => f.catalogId === next.catalogId && rectsOverlap(boxOf(f), boxOf(next), -0.01));
  const next = [...beside(item)].map(([x, y]) => placeItem(copy, x, y, built, { others: furniture, snap: false })).find(isFree);
  addFurniture(next ?? (room ? placeNew(copy, room.id, built, furniture) : copy));
}

export function removeChosen(): void {
  const item = chosenPiece(), fixture = chosenFixture(), { plan, removeFurniture } = home.getState(), { lang } = page.getState().settings;
  if (fixture) take(remove(plan, [fixture.id]), { removed: fixtureName(fixture.kind, lang) });
  if (!item) return;
  removeFurniture([item.id]);
  tellUndo({ key: 'furnish.removed', values: { name: itemName(item, lang) } });
}
