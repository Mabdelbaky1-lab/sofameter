// Drawing the home from the sizes on a tape measure: five tools on one sheet, and over the plan everything that explains it.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { roomName } from '../../plan/words.ts';
import type { Studio } from '../../scene/studio.ts';
import { fitFlat } from '../flat.ts';
import { isLost, useFree, useKeys, useMark } from '../hooks.ts';
import { isField } from '../keys.ts';
import { useHand } from '../pointer.ts';
import { home, useHome, usePage, type PlaceProps } from '../state.ts';
import { Button, Sheet, useLang, useSay } from '../ui.tsx';
import { Air, AirBelow } from './Air.tsx';
import { CheckCard, LongSizes } from './Check.tsx';
import { chooseTool, clearDesk, desk, followHome, letGo, selectedId, tryAgain, useDesk, useIsOver, useIsPulled, useSelectedId } from './desk.ts';
import './draw.css';
import { Flat } from './Flat.tsx';
import { useFocusInSheet, useSizeInUse } from './focus.ts';
import { drawHand } from './hand.ts';
import { KINDS, kindOf } from './kinds.ts';
import { OpeningCard } from './Opening.tsx';
import { Overlay, usePlanView } from './Overlay.tsx';
import { FIRST_ROOM } from './places.ts';
import { OnTop, RoomCard } from './Room.tsx';
import { onView } from './shapes.ts';
import { Small } from './Small.tsx';
import { addNextRoom, addOpeningTo, nudge, removeSelected } from './steps.ts';
import { isWhole, sceneOf, stayWhole } from './whole.ts';

export function Draw({ studio }: PlaceProps) {
  const isEmpty = useHome(s => !s.plan.rooms.length), hasCorners = useHome(s => s.plan.rooms.some(r => r.corners.length > 4)), held = usePage(s => s.held), goesBack = useDesk(d => d.goesBack);
  const swapped = useDesk(d => d.swapped), was = useRef(swapped);
  useEffect(() => { const stop = followHome(); return () => { stop(); tryAgain(); clearDesk(); }; }, []);
  useEffect(() => {
    // not in the beginning: the page is just tilting the picture, and the same view once more would end that at once
    if (!studio || was.current === swapped) return;
    was.current = swapped;
    // the home may have grown since it was last seen from the side
    if (swapped && isWhole(sceneOf(studio), home.getState().home, desk.getState().view)) studio.frame();
    studio.setMode(swapped ? 'orbit' : 'plan');
  }, [studio, swapped]);
  useHand(drawHand);
  useDrawKeys();
  useCursor();
  useMark(hasCorners ? 'cornered' : null);
  useMark(held || goesBack ? 'pulling' : null);
  useMark(useSizeInUse() ? 'sizing' : null);
  return (
    <>
      <DrawSheet />
      {isEmpty ? <Begin /> : <><Air at="top" /><Air at="left" /><Air at="right" /><AirBelow /></>}
      {studio ? <Live studio={studio} small={!isEmpty} /> : <Flat />}
    </>
  );
}

/** The signs lie over the picture as soon as it is seen straight from above. */
function Live({ studio, small }: { studio: Studio; small: boolean }) {
  const view = usePlanView(studio);
  useEffect(() => stayWhole(sceneOf(studio)), [studio]);
  return <>{view && <svg className="over" aria-hidden="true"><Overlay view={view} live /></svg>}{small && <Small studio={studio} />}</>;
}

// --- the sheet ---------------------------------------------------------------------------------------------------------------

function DrawSheet() {
  const say = useSay(), small = usePage(s => s.small), isPulled = useIsPulled(), plan = useHome(s => s.plan), id = useSelectedId(), kind = id && kindOf(plan, id);
  const drawn = useDesk(d => d.drawn), tape = useDesk(d => d.tape), swapped = useDesk(d => d.swapped), isTight = useIsTight(), isOver = useIsOver(), room = plan.rooms.find(r => r.id === id);
  // while something new is pulled, only the tools and one line of help are left
  const card = isPulled && (drawn || tape) ? null : drawn ? <OnTop /> : tape ? <CheckCard id={null} /> : room ? <RoomCard key={id} room={room} /> : kind === 'check' ? <CheckCard key={id} id={id} /> : id && kind && kind !== 'room' ? <OpeningCard key={id} id={id} kind={kind} /> : null;
  useMark(!plan.rooms.length ? 'blank' : kind === 'check' || tape ? 'checking' : kind && kind !== 'room' ? 'doorcard' : null);
  useFocusInSheet();
  return (
    <Sheet title={say('mode.draw')} at="start" look={card ? undefined : 'short'} over={isOver} head={<Tools />}>
      {isTight && !plan.rooms.length && <p className="tip">{say('draw.empty.text')}</p>}
      {/* a press on the large 3D picture turns the home and draws nothing */}
      {plan.rooms.length > 0 && !(small && card) && !swapped && <Tip />}
      {card ? <>{!small && <div className="cut" />}{card}</> : plan.rooms.length > 0 && !isPulled && <Next />}
    </Sheet>
  );
}

function Tools() {
  const say = useSay(), tool = useDesk(d => d.tool);
  return (
    <div className="tools" role="group" aria-label={say('mode.draw')}>
      {KINDS.map(kind => <Button key={kind} look="act" icon={kind === 'check' ? 'measure' : kind} pressed={kind === tool} onClick={() => { chooseTool(kind); }}>{say(`draw.${kind}`)}</Button>)}
    </div>
  );
}

function Tip() {
  const say = useSay(), tool = useDesk(d => d.tool), touch = usePage(s => s.touch);
  const words = tool === 'check' ? 'draw.check.tip' : tool === 'room' ? (touch ? 'draw.tip.touch' : 'draw.tip') : (`draw.${tool}.tip${touch ? '.touch' : ''}` as const);
  return <p className="tip">{say(words)}</p>;
}

/** Everything can also be added without pointing at the plan. */
function Next() {
  const say = useSay(), lang = useLang(), tool = useDesk(d => d.tool), last = useDesk(d => d.lastRoom), plan = useHome(s => s.plan), room = plan.rooms.find(r => r.id === last) ?? plan.rooms[plan.rooms.length - 1];
  if (tool === 'check') return <LongSizes />;
  if (tool === 'room') return <Button look="tb next" icon="plus" onClick={addNextRoom}>{say('draw.empty.add')}</Button>;
  return <Button look="tb next" icon="plus" onClick={() => { addOpeningTo(room.id, tool); }}>{say(`draw.to.${tool}`, { room: roomName(plan, room.id, lang) })}</Button>;
}

/** In a low window the dashed place on the empty mat has no room for a sentence, too. Then this stands on the sheet. */
const useIsTight = (): boolean => useDesk(d => !!d.view && (FIRST_ROOM[2] - FIRST_ROOM[0]) * d.view.scale < 240);

/** The words in the dashed place on the empty mat. A press goes through them, because the first room is drawn right there. */
function Begin() {
  const say = useSay(), free = useFree(), home = useHome(s => s.home), view = useDesk(d => d.view) ?? (free && fitFlat(home, free)), isDrawn = useDesk(d => !!d.drawn), [x0, y0, x1, y1] = FIRST_ROOM;
  const isTight = useIsTight(), words = useRef<HTMLDivElement>(null), isThere = !!view && !isDrawn;
  // the button that led here is gone, and whoever has pressed it with the keyboard goes on from this one and not from the top of the place
  useEffect(() => { if (isThere && (isLost() || document.activeElement!.matches('main'))) words.current!.querySelector('button')!.focus({ preventScroll: true }); }, [isThere]);
  if (!view || isDrawn) return null;
  const [left, top] = onView([(x0 + x1) / 2, (y0 + y1) / 2], view);
  return (
    <div ref={words} className={isTight ? 'begin tight' : 'begin'} style={{ left, top, maxWidth: (x1 - x0) * view.scale }}>
      <h1>{say('draw.empty.title')}</h1>{!isTight && <p>{say('draw.empty.text')}</p>}
      <Button look="btn paper" icon="plus" onClick={addNextRoom}>{say('draw.empty.add')}</Button>
    </div>
  );
}

// --- keys and pointer ----------------------------------------------------------------------------------------------------------

const onSelected = (run: (step: number) => void) => (shift: boolean): void | false => (selectedId() ? run(shift ? 1 : 10) : false);

function useDrawKeys(): void {
  const remove = onSelected(removeSelected);
  useKeys({
    ArrowLeft: onSelected(cm => { nudge(-cm, 0); }), ArrowRight: onSelected(cm => { nudge(cm, 0); }), ArrowUp: onSelected(cm => { nudge(0, -cm); }), ArrowDown: onSelected(cm => { nudge(0, cm); }),
    Delete: remove, Backspace: remove,
    Escape: () => { const { drawn, tape } = desk.getState(); return drawn || tape ? letGo() : false; },
  });
  // whoever has just drawn a room can type its size right away, without looking for the field
  useEffect(() => {
    const type = (e: KeyboardEvent): void => {
      const field = document.querySelector<HTMLInputElement>('.sheet .size input');
      if (field && !isField(e.target) && !(e.ctrlKey || e.metaKey || e.altKey) && /^\p{Nd}$/u.test(e.key)) field.focus();
    };
    window.addEventListener('keydown', type);
    return () => { window.removeEventListener('keydown', type); };
  }, []);
}

function useCursor(): void {
  const cursor = useDesk(d => d.cursor), held = usePage(s => s.held), { style } = document.documentElement;
  useLayoutEffect(() => { style.setProperty('--cursor', held && cursor === 'grab' ? 'grabbing' : cursor); return () => { style.removeProperty('--cursor'); }; }, [style, held, cursor]);
}
