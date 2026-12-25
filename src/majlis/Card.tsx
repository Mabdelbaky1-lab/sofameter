// The card "Majlis seating": choose the walls on a small plan, and see how many metres of seats that makes and about how many people can sit there.
// Like any other piece from the list, the seats are there at once and stay when the card closes.
import { useEffect, useMemo, useRef, useState } from 'react';
import { clashes } from '../design/place.ts';
import { itemName } from '../export/list.ts';
import '../getin/card.css';
import { Button, Sheet, SizeField, useSay } from '../page/ui.tsx';
import type { Room } from '../plan/home.ts';
import { SIDES, type Side } from '../plan/types.ts';
import { number } from '../units.ts';
import type { MajlisProps } from './index.ts';
import { InPicture } from './InPicture.tsx';
import { seatsAlong, seatsThere, usualWalls, type SeatSize } from './seats.ts';
import { SmallPlan } from './SmallPlan.tsx';
import './majlis.css';

/** The width for one person is our assumption, not a standard. */
const USUAL: SeatSize = { depth: 70, seat: 18, person: 60 };
/** What can be typed, with the smallest and the largest number. */
const FIELDS = [['depth', 'furnish.depth', 40, 150], ['seat', 'majlis.seat', 5, 60], ['person', 'majlis.person', 40, 120]] as const;

export default function Card({ room: id, ...props }: MajlisProps) {
  const room = props.home.roomsById.get(id);
  useEffect(() => { if (!room) { props.onTry([]); props.onClose(); } }, [!room]);
  return room ? <Seats key={id} {...props} room={room} /> : null;
}

function Seats({ home, room, lang, design, stage, calm = false, onTry, onDone, onClose }: Omit<MajlisProps, 'room'> & { room: Room }) {
  const say = useSay(), card = useRef<HTMLDivElement>(null), comma = lang === 'ar' ? '، ' : ', ';
  const [earlier] = useState(() => seatsThere(home, room.id, design?.furniture ?? [], USUAL.person)), [instead] = useState(earlier?.ids ?? []);
  const [size, setSize] = useState<SeatSize>(earlier ? { ...USUAL, depth: earlier.depth, seat: earlier.seat } : USUAL);
  const [walls, setWalls] = useState<readonly Side[]>(() => earlier?.walls ?? usualWalls(home, room.id, USUAL, design?.furniture));

  const along = (sides: readonly Side[]) => seatsAlong(home, room.id, sides, size), seating = useMemo(() => along(walls), [home, room, walls, size]);
  const lengths = Object.fromEntries(SIDES.map(side => [side, along([side]).metres])) as Record<Side, number>, possible = SIDES.some(side => lengths[side]);
  const inTheWay = useMemo(() => {
    const others = design?.furniture.filter(({ id }) => !instead.includes(id)) ?? [];
    const touched = seating.items.flatMap(seat => clashes(seat, others, home)).filter(({ kind }) => kind === 'furniture').map(({ id }) => id);
    return others.filter(({ id }) => touched.includes(id));
  }, [design, seating, home, instead]);

  useEffect(() => onTry(seating.items), [seating]);
  useEffect(() => { (card.current!.querySelector<HTMLElement>('.walls button:enabled') ?? card.current!.querySelector('button'))?.focus({ preventScroll: true }); }, []);

  const leave = (): void => { onTry([]); onClose(); };
  const close = (): void => {
    const asBefore = earlier && earlier.depth === size.depth && earlier.seat === size.seat && [...earlier.walls].sort().join() === [...walls].sort().join();
    if (!asBefore && (earlier || seating.items.length)) onDone(seating.items, instead);
    leave();
  };
  const remove = (): void => { if (earlier) onDone([], instead); leave(); };

  return (
    <div ref={card} className="majlis" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      {stage && <InPicture stage={stage} room={room} seating={seating} instead={instead} inTheWay={inTheWay} calm={calm} />}
      <Sheet title={say('item.majlis')} at="end" onClose={close}>
        <div className="card-body seat">
          <div className="plan-row">
            {room.walls.length > 0 && (
              <div>
                <p className="lab">{say('majlis.walls')}</p>
                <SmallPlan room={room} label={`${say('majlis.walls')}: ${room.names[lang]}`} chosen={walls} lengths={lengths} seats={seating.items}
                  free={along(SIDES.filter(side => !walls.includes(side))).items}
                  onChoose={side => setWalls(walls.includes(side) ? walls.filter(one => one !== side) : [...walls, side])} />
              </div>
            )}
            <div className="result" role="status">
              {!possible && say('majlis.none')}
              {seating.metres > 0 && <b>{say('majlis.length', { n: number(seating.metres, lang, 2, 2) })}</b>}
              {seating.people > 0 && <span>{say('majlis.people', { n: seating.people })}</span>}
            </div>
          </div>
          {room.walls.length > 0 && (
            <>
              <div className="three">
                {FIELDS.map(([key, label, min, max]) => <SizeField key={key} label={say(label)} cm={size[key]} min={min} max={max} onChange={cm => setSize({ ...size, [key]: cm })} />)}
              </div>
              {inTheWay.length > 0 && <p className="tip">{say('furnish.clash.with', { what: [...new Set(inTheWay.map(item => itemName(item, lang)))].join(comma) })}</p>}
              <div className="last">
                <p className="tip">{say('majlis.note')}</p>
                <Button icon="remove" onClick={remove}>{say('furnish.remove')}</Button>
              </div>
            </>
          )}
        </div>
      </Sheet>
    </div>
  );
}
