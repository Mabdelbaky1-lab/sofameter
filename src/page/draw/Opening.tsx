// The card of a door, a window or an opening: how large it is, how far from the corner, and which way a door opens.
import { useRef, useState } from 'react';
import { setDoor } from '../../plan/edit.ts';
import type { Door, Window } from '../../plan/home.ts';
import { openingFor, usualClear, widenDoor } from '../../plan/typed.ts';
import { LIMITS, type Plan } from '../../plan/types.ts';
import { roomName, type Lang } from '../../plan/words.ts';
import { home, take, useHome, usePage } from '../state.ts';
import { say as sayIn } from '../texts.ts';
import { Button, Choice, SizeField, Sizes, useLang, useSay } from '../ui.tsx';
import { useDesk } from './desk.ts';
import { useWanted } from './focus.ts';
import { More } from './More.tsx';
import { gapTo, nextWay, placeOn, type OpeningKind } from './places.ts';
import { ceilingOver, cornerOf, liftWindow, moveFromCorner, setClear, sizeHeight, sizeOpening } from './sizes.ts';
import { removeSelected } from './steps.ts';

export function OpeningCard({ id, kind }: { id: string; kind: OpeningKind }) {
  const say = useSay(), lang = useLang(), small = usePage(s => s.small), more = useDesk(d => d.more), all = more || !small, plan = useHome(s => s.plan);
  const door = useHome(s => s.home.doorsById.get(id)), window = useHome(s => s.home.windowsById.get(id)), moves = !!door && door.kind !== 'open', name = say(`draw.${kind}`);
  const rooms = <span className="joins">{joins(plan, (door ?? window)!, lang)}</span>;
  const flip = (): void => { const { plan: now } = home.getState(); take(setDoor(now, id, nextWay(now.doors.find(d => d.id === id)!, door!.leaves))); };
  return (
    <>
      <div className="head">
        <h2 tabIndex={-1}>{small ? <More>{name}</More> : name}</h2>
        {small && moves ? <Button look="tb" icon="turn" onClick={flip}>{say('draw.flip')}</Button> : rooms}
      </div>
      {small && more && moves && rooms}
      {all && moves && (
        <Choice
          name={say('draw.door')} value={door.kind} onChange={to => { take(setDoor(home.getState().plan, id, { kind: to })); }}
          options={[{ value: 'swing', words: say('draw.door.hinged') }, { value: 'slide', words: say('draw.door.sliding') }]}
        />
      )}
      <OpeningSizes id={id} all={all} door={door} />
      {!small && moves ? (
        <div className="acts duo"><Button look="act" icon="turn" onClick={flip}>{say('draw.flip')}</Button><Button look="act stop" icon="remove" onClick={removeSelected}>{say('draw.removeit')}</Button></div>
      ) : all && <Button look="tb remove" icon="remove" onClick={removeSelected}>{say('draw.removeit')}</Button>}
    </>
  );
}

/** A door leads out of one room and opens into the other one. A window belongs to the room behind it. */
function joins(plan: Plan, opening: Door | Window, lang: Lang): string {
  const [first, second] = opening.rooms, back = 'kind' in opening && opening.kind === 'swing' && opening.swingTo < 0;
  const [a, b] = (back ? [second, first] : [first, second]).flatMap(room => (room ? [roomName(plan, room, lang)] : []));
  return !('kind' in opening) ? a : b ? sayIn(lang, 'draw.between', { a, b }) : sayIn(lang, 'draw.outside', { a });
}

function OpeningSizes({ id, all, door }: { id: string; all: boolean; door?: Door }) {
  const say = useSay(), plan = useHome(s => s.plan), window = plan.windows.find(w => w.id === id), planned = plan.doors.find(d => d.id === id), drawn = (window ?? planned)!, place = placeOn(plan, id);
  /** A clear width that is wider than the opening. It waits in its field until the opening is wide enough, or until another one is typed. */
  const [waits, setWaits] = useState<number | null>(null), width = Math.abs(drawn.to[0] - drawn.from[0]) + Math.abs(drawn.to[1] - drawn.from[1]), wall = place ? place.hi - place.lo : width;
  const rooms = useHome(s => (s.home.doorsById.get(id) ?? s.home.windowsById.get(id))!.rooms), ceiling = ceilingOver(plan, rooms), [least, most] = window ? LIMITS.windowWidth : LIMITS.doorWidth;
  const height = 'height' in drawn ? drawn.height : drawn.top - drawn.sill, [low, high] = window ? LIMITS.windowHeight : LIMITS.doorHeight, box = useRef<HTMLDivElement>(null);
  useWanted(box);
  const widen = (cm: number, gesture?: string): boolean => {
    const clear = waits !== null && waits <= cm ? waits : undefined;
    if (!sizeOpening(id, cm, gesture, clear)) return false;
    if (clear) setWaits(null);
    return true;
  };
  return (
    <div ref={box}>
      <Sizes columns={2}>
        <SizeField label={say('draw.width')} cm={width} min={least} max={Math.min(most, wall)} tape steps onChange={(cm, _, gesture) => widen(cm, gesture)} onPull={(cm, gesture) => { sizeOpening(id, cm, gesture); }} />
        {all && (
          <SizeField
            label={say('furnish.height')} cm={height} min={low} max={Math.min(high, ceiling - (window?.sill ?? 0))} tape steps
            onChange={(cm, _, gesture) => sizeHeight(id, cm, gesture)} onPull={(cm, gesture) => { sizeHeight(id, cm, gesture); }}
          />
        )}
        {all && window && (
          <SizeField label={say('draw.sill')} cm={window.sill} min={0} max={ceiling - height} tape steps onChange={(cm, _, gesture) => liftWindow(id, cm, gesture)} onPull={(cm, gesture) => { liftWindow(id, cm, gesture); }} />
        )}
        {place && (
          <SizeField
            label={say('draw.corner')} cm={gapTo(place, cornerOf(place))} min={0} max={wall - width} tape steps
            onChange={(cm, _, gesture) => moveFromCorner(id, cm, gesture)} onPull={(cm, gesture) => { moveFromCorner(id, cm, gesture); }}
          />
        )}
        {door && door.kind !== 'open' && (
          <div className="leg clear">
            <SizeField
              label={say('way.clear')} cm={waits ?? planned?.clearWidth ?? null} min={LIMITS.clearWidth[0]} max={LIMITS.clearWidth[1]}
              note={waits === null && planned?.clearWidth === undefined && say('door.clear.none', { n: usualClear(door.kind, width) })} onChange={cm => { setWaits(setClear(id, cm) ? null : cm); }}
            />
            {waits !== null && <TooNarrow id={id} door={door} width={width} clear={waits} onWider={() => { setWaits(null); }} />}
          </div>
        )}
      </Sizes>
    </div>
  );
}

/** More was measured between the frame and the open leaf than the opening in the plan is wide. It never grows by itself. */
function TooNarrow({ id, door, width, clear, onWider }: { id: string; door: Door; width: number; clear: number; onWider(): void }) {
  const say = useSay(), plan = useHome(s => s.plan), wider = widenDoor(plan, id, clear);
  return (
    <>
      <p className="bad" role="alert">{say('door.clear.wide', { n: width })}{!wider && <> {say('draw.clear.again')}</>}</p>
      {wider && <Button kind="outline" onClick={() => { if (take(wider).ok) onWider(); }}>{say('door.clear.widen', { n: openingFor(door.kind, clear) })}</Button>}
    </>
  );
}
