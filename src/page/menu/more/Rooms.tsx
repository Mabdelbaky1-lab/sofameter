// Every room with its area; and for one room its ceiling, its colours, and the start of the walk.
import { roomAt } from '../../../plan/derive.ts';
import { setHome, setRoom, setStart } from '../../../plan/edit.ts';
import { LIMITS } from '../../../plan/types.ts';
import { roomSize, squareMetres } from '../../../units.ts';
import { afterPanels, bringNear, placeOf } from '../../camera.ts';
import { useLang, useSay } from '../../speak.tsx';
import { go, home, page, take, useHome, usePage, view, type WindowProps } from '../../state.ts';
import { Button, Row, SizeField } from '../../ui.tsx';
import type { GroupProps } from '../More.tsx';
import { startIn } from './start.ts';

export function Rooms({ lead }: GroupProps) {
  const say = useSay();
  return <Row icon="room" leads onClick={() => { lead({ name: 'rooms' }); }}>{say('more.rooms')}</Row>;
}

export function AllRooms({ lead }: GroupProps) {
  const say = useSay(), lang = useLang(), { rooms, area, doors, windows } = useHome(s => s.home), plan = useHome(s => s.plan), [min, max] = LIMITS.wall;
  if (!rooms.length) return <p className="tip">{say('mode.first')}</p>;
  return (
    <>
      <ul role="list" className="bare" aria-label={say('more.rooms')}>
        {rooms.map(({ id, names, area: size }) => <li key={id}><Row leads note={<span className="num">{squareMetres(size, lang)}</span>} onClick={() => { lead({ name: 'room', id }); }}><bdi>{names[lang]}</bdi></Row></li>)}
      </ul>
      <div className="leg"><span>{say('rooms.inside')}</span><span className="num">{squareMetres(area.indoor, lang)}</span></div>
      {area.outdoor > 0 && <div className="leg"><span>{say('rooms.outside')}</span><span className="num">{squareMetres(area.outdoor, lang)}</span></div>}
      <p className="tip">{say('rooms.count', { doors: doors.length, windows: windows.length })}</p>
      <SizeField label={say('rooms.outer')} cm={plan.walls.outer} min={min} max={max} onChange={outer => take(setHome(plan, { outer })).ok} />
      <SizeField label={say('rooms.inner')} cm={plan.walls.inner} min={min} max={max} note={say('rooms.inner.help')} onChange={inner => take(setHome(plan, { inner })).ok} />
    </>
  );
}

export function OneRoom({ id, onClose }: WindowProps & { id: string }) {
  const say = useSay(), lang = useLang(), plan = useHome(s => s.plan), built = useHome(s => s.home), units = usePage(s => s.settings.units), room = built.roomsById.get(id), [min, max] = LIMITS.ceiling;
  // "Undo" may have taken the room away
  if (!room) return null;
  const own = plan.rooms.find(r => r.id === id)!.ceiling, startsHere = roomAt(built, ...built.start.position)?.id === id;

  const show = (): void => {
    const { studio } = view;
    onClose();
    if (page.getState().place === 'walk') { studio?.walkTo(room.labelPos); return; }
    const target = { kind: 'surface', id: `${id}.floor` } as const;
    home.getState().select(target);
    if (studio) afterPanels(() => { bringNear(studio, placeOf(target, home.getState())!); });
  };
  /** The card with colours and materials belongs to "Furnish", and opens for whatever is selected there. */
  const paint = (surface: string) => () => { go('furnish'); home.getState().select({ kind: 'surface', id: surface }); };
  return (
    <>
      <p className="what"><span className="num">{roomSize(room, lang)}</span>{room.polygon.length === 4 && <span className="num">{squareMetres(room.area, lang)}</span>}</p>
      <Row icon="find" onClick={show}>{say('rooms.show')}</Row>
      <Row icon={startsHere ? 'check' : 'walk'} current={startsHere} onClick={() => { take(setStart(plan, startIn(built, id))); }}>{say('draw.start')}</Row>
      {room.ceiling !== null && (
        <>
          <h3>{say('paint.ceiling')}</h3>
          <SizeField label={say('menu.height')} cm={own ?? plan.ceiling} min={min} max={max} unit={units} note={own === undefined && say('rooms.ceiling.same')} onChange={ceiling => take(setRoom(plan, id, { ceiling })).ok} />
          <Button disabled={own === undefined} onClick={() => { take(setRoom(plan, id, { ceiling: null })); }}>{say('rooms.ceiling.back')}</Button>
        </>
      )}
      <h3>{say('rooms.paint')}</h3>
      <div className="bare">
        <Row leads onClick={paint(`${id}.floor`)}>{say('paint.floor')}</Row>
        {room.walls.length > 0 && <Row leads onClick={paint(room.walls[0].id)}>{say('paint.wall')}</Row>}
        {room.ceiling !== null && <Row leads onClick={paint(`${id}.ceiling`)}>{say('paint.ceiling')}</Row>}
      </div>
    </>
  );
}
