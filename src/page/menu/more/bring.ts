// Pictures and 3D models of one's own, on their way from a file to their place in the home.
import { createStore } from 'zustand/vanilla';
import { placeItem, placeNew } from '../../../design/place.ts';
import type { FurnitureItem } from '../../../design/types.ts';
import { roomAt } from '../../../plan/derive.ts';
import { bringNear, placeOf } from '../../camera.ts';
import { readModel, readPicture, type OwnPicture } from '../../furnish/own.ts';
import type { Press } from '../../pointer.ts';
import { roomInUse } from '../../question.ts';
import { go, home, page, view } from '../../state.ts';

/** A picture whose wall is not chosen yet. The file is there to be looked at: in the plan the picture is cut the way the frame needs it. */
export type Waiting = OwnPicture & { file: File };
export const waiting = createStore<{ picture: Waiting | null }>(() => ({ picture: null }));

page.subscribe(({ open }) => { if (open !== 'more' && waiting.getState().picture) waiting.setState({ picture: null }); });

/** false: there is no room yet, and the page has said so. */
function openHome(): boolean {
  go('furnish');
  return page.getState().place === 'furnish';
}

export async function bringPicture(file: File): Promise<void> {
  const picture = await readPicture(file, 'front');
  if (!openHome()) return;
  waiting.setState({ picture: { ...picture, file } });
  page.setState({ open: 'more' });
}

export async function bringModel(file: File): Promise<void> {
  const model = await readModel(file);
  if (openHome()) putSomewhere(model);
}

/** At a free place in the room that is used at the moment. The room comes near enough to see it there. */
export function putSomewhere(item: FurnitureItem): void {
  const { home: built, design, addFurniture } = home.getState(), placed = placeNew(item, roomInUse()!, built, design.furniture), [x, , y] = placed.position;
  addFurniture(placed);
  const room = roomAt(built, x, y), where = room && placeOf({ kind: 'surface', id: `${room.id}.floor` }, home.getState());
  // the card that opens for it takes its part of the window first
  requestAnimationFrame(() => { requestAnimationFrame(() => { if (view.studio && where) bringNear(view.studio, where); }); });
}

/** Where a picture hangs when somebody points here. null: this is no wall of a room, and no floor either. */
export function hangAt(frame: FurnitureItem, { x, y, point }: Pick<Press, 'x' | 'y' | 'point'>): FurnitureItem | null {
  const { home: built, design } = home.getState(), hit = view.studio?.wallPoint(x, y);
  const put = (atX: number, atY: number, height: number): FurnitureItem => {
    const placed = placeItem({ ...frame, position: [atX, Math.max(0, height), atY] }, atX, atY, built, { others: design.furniture });
    // the 3D picture builds the frame anew for every new list of sizes, and a mouse moves often
    return { ...placed, size: frame.size };
  };
  if (hit) return built.facesById.has(hit.wall) ? put(hit.point[0], hit.point[2], hit.point[1] - frame.size[1] / 2) : null;
  // the floor stands for the wall behind it: from above, walls are hard to hit
  return point && roomAt(built, point[0] / 100, point[1] / 100) ? put(point[0] / 100, point[1] / 100, frame.position[1]) : null;
}
