// The seats in the 3D picture while somebody tries things out: with a yellow line around them, and the metres on signs.
import { useEffect } from 'react';
import type { FurnitureItem } from '../design/types.ts';
import { showRoom } from '../getin/view.ts';
import { useLang } from '../page/ui.tsx';
import type { Room } from '../plan/home.ts';
import type { FilmStage } from '../scene/page.ts';
import { metres } from '../units.ts';
import { Posts } from './Posts.tsx';
import type { Seating } from './seats.ts';

/** Centimetres of floor in which the line around a seat lies. */
const AROUND = 6;

interface InPictureProps {
  stage: FilmStage;
  room: Room;
  seating: Seating;
  /** Seats from an earlier time. They are in the home until these here take their place. */
  instead: readonly string[];
  inTheWay: readonly FurnitureItem[];
  calm: boolean;
}

export function InPicture({ stage, room, seating: { items, stretches }, instead, inTheWay, calm }: InPictureProps) {
  const lang = useLang();
  useEffect(() => showRoom(stage, room, calm), [stage, room.id]);
  useEffect(() => {
    const undo = [stage.hide(instead), stage.pale(inTheWay.map(({ id }) => id)), ...items.map(item => {
      const seat = stage.piece(item);
      seat.name = item.id;
      return stage.add(seat);
    })];
    stage.setOutlines(items.map(({ position: [x, , y], size: [length, , depth], rotationY }) => ({
      at: [x * 100, y * 100], size: [length * 100 + 2 * AROUND, depth * 100 + 2 * AROUND], angle: rotationY, tone: 'measure',
    })));
    return () => { stage.setOutlines([]); undo.forEach(back => back()); };
  }, [stage, items, instead, inTheWay]);
  return <Posts stage={stage} signs={stretches.map(({ at: [x, y], length }) => ({ at: [x * 100, y * 100], text: metres(length, lang) }))} />;
}
