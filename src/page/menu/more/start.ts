// Where somebody stands when the walk starts in a certain room: just inside its door, looking in.
import { roomAt } from '../../../plan/derive.ts';
import type { Door, Home, Room } from '../../../plan/home.ts';
import type { Point } from '../../../plan/types.ts';
import { cm } from '../../../units.ts';

/** Metres from the door, or from the wall. */
const STEP = 0.6;
/** Half the room that a person needs. */
const BODY = 0.2;

export interface Start { at: Point; /** 0 = to the north, 90 = to the east. */ look: number }

export function startIn(home: Home, id: string): Start {
  const room = home.roomsById.get(id)!, doors = home.doors.filter(d => d.rooms.includes(id)).sort((a, b) => Number(b.exterior) - Number(a.exterior));
  const isFree = ({ at: [x, y] }: Start): boolean => [-BODY, BODY].every(i => [-BODY, BODY].every(j => roomAt(home, x / 100 + i, y / 100 + j)?.id === id));
  // one step behind a door in a narrow part of the room there may be a wall
  return doors.map(d => through(d, room)).find(isFree) ?? fromTheEnd(room);
}

function through({ axis, faceA, faceB, s0, s1, rooms }: Door, { id, bounds: [x0, y0, x1, y1] }: Room): Start {
  const beyond = rooms[1] === id, along = (s0 + s1) / 2, step = Math.min(STEP, (axis === 'x' ? y1 - y0 : x1 - x0) / 2), across = beyond ? faceB + step : faceA - step;
  return axis === 'x' ? { at: [cm(along), cm(across)], look: beyond ? 180 : 0 } : { at: [cm(across), cm(along)], look: beyond ? 90 : 270 };
}

/** From the narrow side of the room, along the long one. */
function fromTheEnd({ labelRect: [x0, y0, x1, y1] }: Room): Start {
  const wide = x1 - x0 > y1 - y0, step = Math.min(STEP, Math.max(x1 - x0, y1 - y0) / 2);
  return wide ? { at: [cm(x0 + step), cm((y0 + y1) / 2)], look: 90 } : { at: [cm((x0 + x1) / 2), cm(y0 + step)], look: 180 };
}
