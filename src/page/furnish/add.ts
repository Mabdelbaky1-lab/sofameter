// New things for the home: where a piece from the list goes, and where a toilet or a sink finds a free wall.
import { freshItem, newGesture, type State } from '../../core/store.ts';
import { clashes, placeNew } from '../../design/place.ts';
import type { FurnitureItem } from '../../design/types.ts';
import { FIXTURE_PARTS } from '../../geometry/surfaces.ts';
import { FIXTURE_SIZES, addFixture, type Edit } from '../../plan/edit.ts';
import type { Room } from '../../plan/home.ts';
import type { FixtureKind, PlanFixture, Point, RoomUse } from '../../plan/types.ts';
import { roomInUse } from '../question.ts';
import { home, page, take, tell } from '../state.ts';
import { isFixture } from './builtIn.ts';
import { desk } from './desk.ts';
import { showRoom } from './near.ts';

/** The room that new pieces go to. */
export function roomForNew(): string | null {
  const { roomsById } = home.getState().home, wanted = [page.getState().sized?.room, desk.getState().shelf, roomInUse()];
  return wanted.find(id => id && roomsById.has(id)) ?? null;
}

/** A piece from the list, without a place. After "Will it get in?" it has the sizes from the shop. */
export function newPiece(id: string): FurnitureItem | null {
  const item = freshItem(id), { sized } = page.getState();
  return item && sized ? { ...item, size: [sized.size.width / 100, sized.size.height / 100, sized.size.depth / 100] } : item;
}

function put(item: FurnitureItem): void {
  home.getState().addFurniture(item);
  page.setState({ sized: null });
}

/** Puts a new piece at a free place in the room that is in use. */
export function place(item: FurnitureItem): void {
  const { home: built, design } = home.getState(), { shelf } = desk.getState(), room = roomForNew();
  if (!room) { tell({ key: 'mode.first', tone: 'wrong' }); return; }
  const placed = placeNew(item, room, built, design.furniture);
  put(placed);
  goOn(shelf);
  showRoom(room, [placed.position[0] * 100, placed.position[2] * 100]);
}

/** The same list goes on: somebody who furnishes the bedroom wants more than the bed. On a phone it makes room for the home. */
const goOn = (shelf: string | null): void => { desk.setState({ shelf, adding: false }); };

/** What hangs on the pointer stays where it is. With `again` the next one of its kind hangs there. */
export function putDown(again: boolean): void {
  const { held, shelf } = desk.getState();
  if (!held?.at) return;
  if ('item' in held) put(held.at as FurnitureItem); else choose(held.kind, held.at as string);
  goOn(shelf);
  desk.setState({ held: !again ? null : 'item' in held ? { ...held, at: null } : { ...held, gesture: newGesture(), at: null } });
  if (again) home.getState().select(null);
}

/** Something from the list was tapped. */
export function add(id: string): void {
  if (isFixture(id)) { build(id); return; }
  const item = newPiece(id);
  if (item) place(item);
}

// ---------- what is built in ----------

const BELONGS: Record<FixtureKind, RoomUse> = { toilet: 'bathroom', basin: 'bathroom', shower: 'bathroom', bathtub: 'bathroom', 'kitchen-sink': 'kitchen' };
/** Centimetres from one place to the next while a free one is looked for. */
const STEP = 10;

function build(kind: FixtureKind): void {
  const state = home.getState(), { shelf } = desk.getState(), wanted = roomForNew();
  if (!wanted) { tell({ key: 'mode.first', tone: 'wrong' }); return; }
  // a toilet that somebody found by its name does not belong into the living room
  const { rooms, roomsById } = state.home, rank = ({ id, use }: Room): number => (id === shelf ? 0 : use !== BELONGS[kind] ? 3 : id === wanted ? 1 : 2);
  const fitting = [...rooms].sort((a, b) => rank(a) - rank(b)).filter(room => rank(room) < 3), [first, ...others] = fitting.length ? fitting : [roomsById.get(wanted)!];
  const middle: Point = [first.labelPos[0] * 100, first.labelPos[1] * 100];
  const edit = [first, ...others].reduce<Edit | null>((found, room) => found ?? freeWall(kind, room, state), null) ?? addFixture(state.plan, kind, middle);
  if (!take(edit).ok) return;
  choose(kind, edit.id!);
  goOn(shelf);
  const { room, rect: [x0, y0, x1, y1] } = home.getState().home.fixtures.find(f => f.id === edit.id)!;
  if (room) showRoom(room, [(x0 + x1) * 50, (y0 + y1) * 50]);
}

/** The first part of it stands for the whole. */
const choose = (kind: FixtureKind, id: string): void => { home.getState().select({ kind: 'surface', id: `${id}.${Object.keys(FIXTURE_PARTS[kind])[0]}` }); };

/** It gets in the way of the same things as a cabinet of its size. */
const bodyOf = ({ corner: [x, y], size: [w, d] }: PlanFixture, floor: number): FurnitureItem =>
  ({ id: '', catalogId: 'base-cabinet', position: [(x + w / 2) / 100, floor, (y + d / 2) / 100], rotationY: 0, size: [w / 100, 0.85, d / 100] });

/** The middle of the longest stretch of wall where it is in nobody's way. */
function freeWall(kind: FixtureKind, room: Room, { plan, home: built, design }: Pick<State, 'plan' | 'home' | 'design'>): Edit | null {
  const [wide, deep] = FIXTURE_SIZES[kind];
  const at = (point: Point): Edit | null => {
    const edit = addFixture(plan, kind, point), fixture = edit.plan.fixtures.at(-1)!;
    return clashes(bodyOf(fixture, room.floorLevel), design.furniture, built).length ? null : edit;
  };
  let longest: Edit[] = [];
  for (const { a, b, length, inward, spans } of room.walls) for (const [from, to] of spans) {
    let free: Edit[] = [];
    for (let s = from * 100 + wide / 2; s <= to * 100 - wide / 2; s += STEP) {
      const [x, y] = [0, 1].map(i => a[i] * 100 + ((b[i] - a[i]) / length) * s + (inward[i] * deep) / 2), edit = at([Math.round(x), Math.round(y)]);
      free = edit ? [...free, edit] : [];
      if (free.length > longest.length) longest = free;
    }
  }
  return longest[Math.floor(longest.length / 2)] ?? null;
}
