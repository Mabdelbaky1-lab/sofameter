// The small pictures of the list. A tap puts the piece into the room.
import { useId, useState, type MouseEvent } from 'react';
import { pictureOf } from '../../furniture/pictures.ts';
import { majlis } from '../../majlis/index.ts';
import { hasWalls } from '../../plan/types.ts';
import { sizeField, sizeText } from '../../units.ts';
import { home, page, smallUnit, tell, usePage } from '../state.ts';
import { useLang, useSay } from '../ui.tsx';
import { add, newPiece } from './add.ts';
import { isFixture } from './builtIn.ts';
import { desk } from './desk.ts';
import { pullOut } from './drag.ts';
import { pickUp } from './hand.ts';
import { drawingOf, thingOf } from './pieces.ts';
import { Star } from './Star.tsx';

/** `room`: where seats along the walls would stand. They come first where people sit on the floor, or when somebody looks for that. */
export function Things({ ids, room }: { ids: readonly string[]; room: string | null }) {
  const first = ids[0] === 'majlis', seats = room !== null && ids.includes('majlis') && <Seats room={room} />;
  return <div className="things">{first && seats}{ids.map(id => <Thing key={id} id={id} />)}{!first && seats}</div>;
}

/** A photograph, or a drawing where there is none, and as long as it does not load. */
function SmallPicture({ id }: { id: string }) {
  const photo = pictureOf(id), [missing, setMissing] = useState(false), drawn = !photo || missing;
  return <span className="pic"><img className={drawn ? 'drawn' : undefined} src={drawn ? drawingOf(id) : photo} alt="" loading="lazy" draggable={false} onError={() => { setMissing(true); }} /></span>;
}

/** It is said once. Whoever adds a second piece knows by then how to move the first one. */
let hinted = false;

function Thing({ id }: { id: string }) {
  const lang = useLang(), unit = usePage(smallUnit), size = useId(), { name, size: [width, depth] } = thingOf(id, lang);
  const press = ({ shiftKey, detail }: MouseEvent): void => {
    // the keyboard makes clicks that count as none
    const byKeys = detail === 0, piece = shiftKey && !byKeys && !isFixture(id) ? newPiece(id) : null;
    if (piece) { pickUp(piece); return; }
    const before = home.getState().past.length;
    add(id);
    if (byKeys || hinted || home.getState().past.length === before) return;
    hinted = true;
    tell({ key: 'furnish.drag', tone: 'said' });
  };
  return (
    <div className="tile">
      <button type="button" className="thing" aria-describedby={size} onClick={press} onPointerDown={e => { pullOut(id, e); }}><SmallPicture id={id} /><b>{name}</b></button>
      <small id={size}>{sizeField(width, unit)} × {sizeText(depth, unit, lang)}</small>
      <Star of="items" id={id} name={name} />
    </div>
  );
}

/** Seats along the walls of a room: a card of its own asks for the walls. */
function Seats({ room }: { room: string }) {
  const say = useSay(), words = useId(), use = home.getState().plan.rooms.find(r => r.id === room)?.use;
  if (!majlis || !use || !hasWalls(use)) return null;
  const open = (): void => { desk.setState({ adding: false }); page.setState({ majlisRoom: room }); };
  return (
    <div className="tile">
      <button type="button" className="thing" aria-describedby={words} onClick={open}><SmallPicture id="majlis" /><b>{say('item.majlis')}</b></button>
      <small id={words}>{say('majlis.walls')}</small>
    </div>
  );
}
