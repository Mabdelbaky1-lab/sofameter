// The card of a room: its name, its sizes, its floor. And what can become of a rectangle that lies on another room.
import { useEffect, useRef, useState, type RefObject } from 'react';
import { setRoom } from '../../plan/edit.ts';
import { edgesOf } from '../../plan/outline.ts';
import { sideOf } from '../../plan/typed.ts';
import { LIMITS, type PlanRoom, type RoomUse } from '../../plan/types.ts';
import { roomName, useNames } from '../../plan/words.ts';
import { sizeText, squareMetres } from '../../units.ts';
import { home, take, useHome, usePage } from '../state.ts';
import { Button, SizeField, Sizes, useLang, useSay } from '../ui.tsx';
import { desk, letGo, useDesk } from './desk.ts';
import { FLOORS, floorOf } from './floors.ts';
import { useWanted } from './focus.ts';
import { More } from './More.tsx';
import { pullSize, typeSide } from './sizes.ts';
import { offers, removeSelected, takeOffer, type Offer } from './steps.ts';

/** In the order in which a home is usually measured, and not the one of the file. */
const USES: readonly RoomUse[] = ['living', 'guest', 'dining', 'kitchen', 'bedroom', 'kids', 'bathroom', 'entrance', 'hall', 'study', 'laundry', 'storage', 'balcony', 'terrace', 'courtyard', 'other'];

export function RoomCard({ room }: { room: PlanRoom }) {
  const say = useSay(), lang = useLang(), small = usePage(s => s.small), plan = useHome(s => s.plan), area = useHome(s => s.home.roomsById.get(room.id)!.area);
  const more = useDesk(d => d.more), fresh = useDesk(d => d.fresh), name = useRef<HTMLButtonElement>(null);
  const close = (): void => { desk.setState({ more: false }); name.current?.focus({ preventScroll: true }); };
  return (
    <>
      <div className="head">
        <h2 tabIndex={-1}><More at={name}>{roomName(plan, room.id, lang)}</More></h2>
        <span className="num area">{squareMetres(area, lang)}</span>
      </div>
      {more ? <RoomNames room={room} onDone={close} /> : (
        <>
          <RoomSizes room={room} />
          {fresh?.room === room.id && <Offers all={offers(plan, { drawn: null, fresh })} most={small ? 2 : 4} />}
          <p className="tip wide-only">{say('draw.inside')}</p>
        </>
      )}
      {/* on a phone the arrow beside the name opens these, too */}
      {more === small && <><Floors room={room.id} /><Button look="tb remove" icon="remove" onClick={removeSelected}>{say('draw.remove')}</Button></>}
    </>
  );
}

function RoomNames({ room, onDone }: { room: PlanRoom; onDone(): void }) {
  const say = useSay(), lang = useLang(), [own, setOwn] = useState(room.name ?? '');
  const choose = (to: Pick<PlanRoom, 'name' | 'use'>): void => { take(setRoom(home.getState().plan, room.id, to)); onDone(); };
  return (
    <>
      <div className="uses" role="group" aria-label={say('draw.name')}>
        {USES.map(use => <button key={use} type="button" aria-pressed={!room.name && use === room.use} onClick={() => { choose({ use, name: '' }); }}>{useNames[lang][use]}</button>)}
      </div>
      <form className="own-name" onSubmit={e => { e.preventDefault(); choose({ use: room.use, name: own.trim() }); }}>
        <label>{say('draw.name.other')}<input type="text" dir="auto" maxLength={LIMITS.nameLength} enterKeyHint="done" autoComplete="off" value={own} onChange={e => { setOwn(e.target.value); }} /></label>
        <Button icon="check" name={say('draw.name.save')} onClick={() => { choose({ use: room.use, name: own.trim() }); }} />
      </form>
    </>
  );
}

/** Width and length. A room with more than four corners has too many sizes for that, so one side is chosen: here, or with a click on its tape. */
function RoomSizes({ room }: { room: PlanRoom }) {
  const say = useSay(), lang = useLang(), unit = usePage(s => s.settings.units), edges = edgesOf(room.corners), chosen = useDesk(d => d.side) ?? 0, box = useRef<HTMLDivElement>(null);
  useWanted(box);
  const field = (side: number, label: string) => (
    <SizeField
      key={side} label={label} cm={edges[side].length} min={LIMITS.roomSide} max={LIMITS.extent} unit={unit} mark={room.typed?.includes(side) ? 'typed' : 'drawn'} tape steps
      onChange={(cm, _, gesture) => typeSide(room.id, side, cm, gesture)} onPull={(cm, gesture) => { pullSize(room.id, side, cm, gesture); }}
    />
  );
  return (
    <div ref={box}>
      {edges.length === 4 ? <Sizes columns={2}>{(['width', 'length'] as const).map(size => field(sideOf(room, size)!, say(`draw.${size}`)))}</Sizes> : (
        <>
          <div className="sides" role="group" aria-label={say('draw.side')}>
            {edges.map(({ index, length }) => {
              const n = sizeText(length, unit, lang);
              return <button key={index} type="button" className="num" aria-pressed={index === chosen} aria-label={say('draw.wall.n', { k: index + 1, n })} onClick={() => { desk.setState({ side: index }); }}>{n}</button>;
            })}
          </div>
          {field(chosen, say('draw.side'))}
        </>
      )}
      <DoesNotFit room={room.id} card={box} />
    </div>
  );
}

/** Why a typed size is not in the plan. It stays as long as its number stays in the field. */
function DoesNotFit({ room, card }: { room: string; card: RefObject<HTMLElement> }) {
  const say = useSay(), lang = useLang(), unit = usePage(s => s.settings.units), plan = useHome(s => s.plan), tooLong = useDesk(d => d.tooLong);
  useEffect(() => {
    if (!tooLong) return undefined;
    // the field does not tell when it forgets the number, so this looks one frame after everything that can make it forget
    const look = (): void => { requestAnimationFrame(() => { if (desk.getState().tooLong === tooLong && !card.current?.querySelector('[aria-invalid="true"]')) desk.setState({ tooLong: null }); }); };
    const all = ['focusin', 'pointerdown', 'input', 'keydown'];
    for (const event of all) window.addEventListener(event, look, true);
    return () => { for (const event of all) window.removeEventListener(event, look, true); };
  }, [card, tooLong]);
  if (tooLong?.room !== room || tooLong.plan !== plan) return null;
  const { by, cm, hits } = tooLong, other = roomName(plan, hits, lang);
  return <p className="bad" role="alert">{say('draw.nofit', { n: by, room: other })} <span>{say('draw.nofit.help', { n: sizeText(cm - by, unit, lang), room: other })}</span></p>;
}

function Floors({ room }: { room: string }) {
  const say = useSay(), built = useHome(s => s.home), design = useHome(s => s.design), chosen = floorOf(built, design, room);
  return (
    <div className="floors" role="group" aria-label={say('draw.floor')}>
      {FLOORS.map(({ category, words, material, picture }) => (
        <button key={category} type="button" aria-pressed={category === chosen} onClick={() => { if (category !== chosen) home.getState().paintSurfaces([`${room}.floor`], { materialId: material }); }}>
          <img src={picture} alt="" />{say(words)}
        </button>
      ))}
    </div>
  );
}

/** The other things that a rectangle can become. On a phone every line of buttons takes something from the plan. */
function Offers({ all, most = 4 }: { all: readonly Offer[]; most?: number }) {
  const say = useSay(), lang = useLang(), plan = useHome(s => s.plan);
  return all.length ? (
    <div className="offers">
      {all.slice(0, most).map(offer => <Button key={offer.how + offer.room} kind="outline" onClick={() => { takeOffer(offer); }}>{say(offer.how === 'add' ? 'draw.join' : 'draw.cut', { room: roomName(plan, offer.room, lang) })}</Button>)}
    </div>
  ) : null;
}

/** A rectangle that lies on a room is no room yet. */
export function OnTop() {
  const say = useSay(), plan = useHome(s => s.plan), drawn = useDesk(d => d.drawn);
  return (
    <>
      <p className="bad" role="alert">{say('draw.overlap')}</p>
      <Offers all={offers(plan, { drawn, fresh: null })} />
      <Button look="tb remove" icon="remove" onClick={letGo}>{say('draw.removeit')}</Button>
    </>
  );
}
