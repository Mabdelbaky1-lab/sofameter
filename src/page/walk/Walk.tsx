// Walking through the home at eye height: a click on the floor leads there, a drag looks around, and the keys work as well. On a
// phone there is one button for the thumb. Under "More" somebody can choose two thumbs, or keys and mouse as in a game.
import { useEffect, useState } from 'react';
import type { XY } from '../../scene/page.ts';
import type { Hit, Studio } from '../../scene/studio.ts';
import { actionOf, operate } from '../camera.ts';
import { useKeys } from '../hooks.ts';
import { useHand, type Grip, type Press } from '../pointer.ts';
import { useSay } from '../speak.tsx';
import { home, page, usePage, type PlaceProps } from '../state.ts';
import type { TextKey } from '../texts.ts';
import { Icon } from '../ui.tsx';
import { doorAhead } from './ahead.ts';
import { SmallPlan } from './SmallPlan.tsx';
import { Spot } from './Spot.tsx';
import { useCapturedMouse, useWalkingKeys } from './ways.ts';
import { placeUnder } from './where.ts';

/** How far the look goes for one pixel. The picture comes along with the hand, so it goes the other way. */
const DRAG = { mouse: -1.6, finger: -2.2 };
/** Pixels between the thumb and the middle of its stick at full speed. */
const STICK = 56;
/** From so far, in metres, somebody who plays opens a door or switches a lamp. */
const REACH = 3;

export const Walk = ({ studio, small }: PlaceProps) => studio && <Walking studio={studio} small={small} />;

function Walking({ studio, small }: { studio: Studio; small: boolean }) {
  const say = useSay(), touch = usePage(s => s.touch), { way: chosen, body } = usePage(s => s.settings.walk), map = usePage(s => s.settings.map);
  // a finger cannot be captured, and a mouse has no second thumb
  const way = chosen === (touch ? 'game' : 'thumbs') ? 'click' : chosen;
  const { captured, capture } = useCapturedMouse(studio, way === 'game');
  const [under, setUnder] = useState<XY | null>(null), [goal, setGoal] = useState<XY | null>(null), [thumb, setThumb] = useState<{ from: XY; by: XY } | null>(null);
  const { help, onStep } = useHelp(way, touch, captured);

  const go = (hit: Hit | null): void => {
    const to = placeUnder(home.getState().home, hit);
    if (!to || !studio.glideTo(to.at)) return;
    setGoal(to.low ? to.at : null);
    setUnder(null);
    onStep();
  };
  useEffect(() => goal ? studio.onDrawn(() => { if (!studio.player.wantsToMove) setGoal(null); }) : undefined, [studio, goal]);

  /** Opens or closes the door in front of him. In a game the thing in the middle of the picture counts first. */
  const act = (): void => {
    const now = home.getState(), door = doorAhead(now.home, studio.walker()!);
    if (!(captured && operate(studio.lookTarget(REACH)?.target, now)) && door) now.toggleDoor(door);
  };

  const look = (from: Press): Grip => {
    let last = from;
    const by = from.touch ? DRAG.finger : DRAG.mouse, turn = (to: Press): void => { studio.player.look((to.x - last.x) * by, (to.y - last.y) * by); studio.wake(); setUnder(null); last = to; };
    return { moves: null, move: turn, end: turn, cancel: () => undefined };
  };
  const push = (from: Press): Grip => {
    const lean = (to: Press): void => {
      const x = to.x - from.x, y = to.y - from.y, most = Math.max(1, Math.hypot(x, y) / STICK), by: XY = [x / most, y / most];
      studio.player.push(by[0] / STICK, -by[1] / STICK);
      studio.wake();
      setThumb({ from: [from.x, from.y], by });
      onStep();
    };
    const release = (): void => { studio.player.push(0, 0); setThumb(null); };
    return { moves: null, move: lean, end: release, cancel: release };
  };
  useHand({
    press: p => (captured ? null : way === 'thumbs' && p.touch && p.x < window.innerWidth / 2 ? push(p) : look(p)),
    click: ({ hit }) => {
      if (captured) act();
      else if (way === 'game') capture();
      else if (!operate(hit?.target, home.getState())) go(hit);
      return true;
    },
    hover: p => {
      const hit = way === 'game' ? null : p?.hit ?? null, acts = !!actionOf(hit?.target, home.getState()), to = !acts && placeUnder(home.getState().home, hit);
      studio.canvas.style.cursor = acts ? 'pointer' : '';
      setUnder(to && to.low && !studio.player.wantsToMove ? to.at : null);
    },
  });

  useWalkingKeys(studio, () => { setUnder(null); onStep(true); });
  useKeys({ Enter: act, KeyE: () => (captured ? act() : false), KeyR: () => { studio.walkTo(); } });
  // the button that led here is gone, or Enter would press it again
  useEffect(() => { if (!page.getState().open) studio.canvas.focus({ preventScroll: true }); }, [studio]);

  const ring = goal ?? under;
  return (
    <>
      {help && <p className="hint">{say(help)}</p>}
      {(touch || small) && way !== 'thumbs' && <HoldToWalk studio={studio} onStep={onStep} />}
      {ring && <Spot stage={studio} at={ring} reach={body} />}
      {thumb && <span className="stick" style={{ left: thumb.from[0], top: thumb.from[1] }}><span style={{ transform: `translate(${thumb.by[0]}px, ${thumb.by[1]}px)` }} /></span>}
      {captured && <span className="cross" />}
      {map && <SmallPlan studio={studio} onStep={onStep} />}
    </>
  );
}

/** One line of help. It is gone after the first step, or after the first key. */
function useHelp(way: 'click' | 'game' | 'thumbs', touch: boolean, captured: boolean): { help: TextKey | undefined; onStep(byKey?: boolean): void } {
  const [steps, setSteps] = useState(0);
  const lines: TextKey[] = touch ? [way === 'thumbs' ? 'walk.hint.thumbs' : 'walk.hint.touch'] : ['walk.hint', 'walk.keys'];
  return {
    help: way === 'game' ? (captured ? 'walk.leave' : 'walk.take') : lines[steps],
    onStep: byKey => { setSteps(n => (byKey ? lines.length : n + 1)); },
  };
}

/** Milliseconds. A screen reader can press a button but not hold it: then this is one step. */
const STEP = 600;
const HOLDS = ['Space', 'Enter'];

function HoldToWalk({ studio, onStep }: { studio: Studio; onStep(): void }) {
  const say = useSay(), walk = (): void => { studio.hold(1); onStep(); }, stop = (): void => { studio.hold(0); };
  return (
    <button
      type="button" className="step"
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); walk(); }} onPointerUp={stop} onLostPointerCapture={stop}
      onKeyDown={e => { if (HOLDS.includes(e.code)) { e.preventDefault(); walk(); } }} onKeyUp={stop} onBlur={stop}
      onClick={e => { if (!e.detail) { walk(); window.setTimeout(stop, STEP); } }} onContextMenu={e => { e.preventDefault(); }}
    ><Icon name="walk" />{say('walk.hold')}</button>
  );
}
