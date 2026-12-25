// "Will it get in?" and the seats of a majlis: what their cards change in the home. The cards themselves stand in getin/ and majlis/.
import { newGesture, type State } from '../core/store.ts';
import type { FurnitureItem } from '../design/types.ts';
import { itemName } from '../export/list.ts';
import type { GetInQuestion } from '../getin/types.ts';
import { roomAt } from '../plan/derive.ts';
import { go, home, ownerOf, page } from './state.ts';

type Size = GetInQuestion['size'];

let last = { home: '', room: '' };
function roomOf({ selection, home: built, design }: State): string | null {
  if (!selection) return null;
  const item = design.furniture.find(f => f.id === selection.id);
  return (item ? roomAt(built, item.position[0], item.position[2]) : built.roomsById.get(ownerOf(selection)))?.id ?? null;
}
home.subscribe(s => { const room = roomOf(s); if (room) last = { home: s.open.id, room }; });

/** The room somebody worked in last, otherwise the living room, otherwise the largest one. */
export function roomInUse(): string | null {
  const { open, home: { rooms, roomsById } } = home.getState();
  if (last.home === open.id && roomsById.has(last.room)) return last.room;
  const inside = rooms.filter(r => !r.outdoor), all = inside.length ? inside : rooms;
  return (all.find(r => r.use === 'living') ?? [...all].sort((a, b) => b.area - a.area)[0])?.id ?? null;
}

/** All size changes on one open card are one step for "Undo". */
let gesture = '';

/** Opens the question for a piece in the home; without one for a piece from a shop, whose sizes are typed on the card. */
export function ask(id: string | null): void {
  const item = home.getState().design.furniture.find(f => f.id === id), room = roomInUse();
  gesture = newGesture();
  if (item) page.setState({ question: about(item) });
  else if (room) page.setState({ question: { item: null, name: null, size: { width: 0, depth: 0, height: 0 }, room } });
}

function about(item: FurnitureItem): GetInQuestion {
  const [width, height, depth] = item.size.map(metres => Math.round(metres * 100));
  const room = roomAt(home.getState().home, item.position[0], item.position[2])?.id ?? roomInUse() ?? '';
  return { item: item.id, name: itemName(item, page.getState().settings.lang), size: { width, depth, height }, room };
}

// a piece can be changed or removed in other ways while its card is open, for example with "Undo"
home.subscribe(({ design }, before) => {
  const { question } = page.getState();
  if (!question?.item || design === before.design) return;
  const item = design.furniture.find(f => f.id === question.item);
  page.setState({ question: item ? about(item) : null });
});

/** Another size was typed on the card. */
export function sizeTyped(size: Size): void {
  const { question } = page.getState();
  if (question?.item) home.getState().changeFurniture(question.item, { size: [size.width / 100, size.height / 100, size.depth / 100] }, { gesture });
  else if (question) page.setState({ question: { ...question, size } });
}

/** "Place it in …": the list opens, and the piece that is chosen next gets these sizes and stands in this room. */
export function placeSized(room?: string): void {
  const { question } = page.getState();
  if (!question) return;
  go('furnish');
  page.setState({ sized: { size: question.size, room: room ?? question.room } });
}

export function trySeats(tried: readonly FurnitureItem[]): void {
  page.setState({ tried });
}

/** `instead`: the seats that stood there before. */
export function placeSeats(seats: readonly FurnitureItem[], instead: readonly string[] = []): void {
  const together = newGesture(), { addFurniture, removeFurniture, select } = home.getState();
  removeFurniture([...instead]);
  for (const { id: _, ...seat } of seats) addFurniture(seat, { gesture: together });
  select(null);
  leaveMajlis();
}

export function leaveMajlis(): void {
  page.setState({ majlisRoom: null, tried: [] });
}
