// A home for the tests. Not part of the app.
import { box, door, plan, room } from '../plan/testing.ts';
import type { Plan } from '../plan/types.ts';

interface Bend { ceiling?: number; hall?: number; opening?: number; front?: number | null; living?: number | null }

/** The hall goes from the front door to the north, round a corner, and then to the east to the door of the living room. null: nobody measured it. */
export const bend = ({ ceiling = 300, hall = 120, opening = 100, front = 92, living = 90 }: Bend = {}): Plan => plan({
  ceiling, walls: { outer: 15, inner: 15 },
  rooms: [room('hall', [[0, 0], [400, 0], [400, hall], [hall, hall], [hall, 400], [0, 400]], { use: 'entrance' }), room('living', box(415, -100, 915, 300), { use: 'living' })],
  doors: [
    door('front', [(hall - opening) / 2, 400], [(hall + opening) / 2, 400], front ? { clearWidth: front } : {}),
    door('in', [400, (hall - opening) / 2], [400, (hall + opening) / 2], { opens: 'east', ...(living && { clearWidth: living }) }),
  ],
});
