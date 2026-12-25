// The picture of the home. The live one in 3D is loaded late; until then a still picture or a drawing stands there.
import { useEffect, useRef, useState } from 'react';
import { getIn } from '../getin/index.ts';
import type { Studio } from '../scene/studio.ts';
import { stillOf } from '../scene/stills.ts';
import { isCutOff } from './cover.ts';
import { placeStill, stillGround } from './first/still.ts';
import { useFree } from './hooks.ts';
import { showPicture } from './picture.ts';
import { useSay } from './speak.tsx';
import { home, page, useHome, usePage, view } from './state.ts';
import { Button } from './ui.tsx';

/** Milliseconds, as .still in page.css says. */
const FADE = 200;

export function Stage() {
  const say = useSay(), place = usePage(s => s.place), picture = usePage(s => s.picture), still = usePage(s => s.still), calm = usePage(s => s.calm), rest = usePage(s => s.rest);
  const asking = usePage(s => s.question !== null), holder = useRef<HTMLDivElement>(null);
  const live = picture === 'live', scene = getIn ? say('first.alt', { n: getIn.firstSpare }) : say('first.late.alt');
  const name = { first: `${scene} ${say('a11y.view')}`, draw: say('a11y.flat'), furnish: say('a11y.view'), look: say('a11y.view'), walk: say('a11y.walk') }[place];

  useEffect(() => showPicture(holder.current!), []);
  useEffect(() => {
    if (!live) return;
    // it hears all keys itself, so a screen reader has to hand them on
    view.studio!.canvas.setAttribute('role', 'application');
    view.studio!.canvas.setAttribute('aria-label', name);
  }, [live, name]);
  useEffect(() => {
    if (still !== 'leaves') return;
    const wait = window.setTimeout(() => { page.setState({ still: 'gone' }); }, calm ? 0 : FADE);
    return () => { window.clearTimeout(wait); };
  }, [still, calm]);

  return (
    <>
      {live && !asking && place !== 'first' && place !== 'walk' && <ShowAll studio={view.studio!} />}
      {picture === 'loading' && <Loading />}
      {/* Draw brings a drawing of its own, with handles */}
      {!live && rest && place !== 'draw' && (place !== 'first' || picture !== 'loading') && <rest.FlatHome />}
      <div className="scene">
        <div ref={holder} className={live ? 'picture' : 'picture late'} />
        {place === 'first' && still !== 'gone' && (live || picture === 'loading' || !rest) && <Still name={scene} leaves={still === 'leaves'} />}
      </div>
    </>
  );
}

/** The first picture is there at once. It lies exactly on the live one, which it lets through when that shows the same. */
function Still({ name, leaves }: { name: string; leaves: boolean }) {
  const time = useHome(s => (s.design.lighting.time === 'day' ? 'day' : 'evening')), free = useFree();
  const background = free?.words && stillGround(placeStill(free.width, free.height, free.words), still => stillOf(still, time));
  return background && <div className={leaves ? 'still leaves' : 'still'} role="img" aria-label={name} style={{ background }} />;
}

/** Milliseconds after which the page says that it is still busy. They count from the moment somebody opened it. */
const LONG = 1000;

export function Loading() {
  const say = useSay(), [wait] = useState(() => Math.max(0, LONG - performance.now()));
  return <p className="loading" role="status" style={{ animationDelay: `${wait}ms` }}>{say('load.home')}</p>;
}

/** Milliseconds: the camera may be on its way. */
const PATIENCE = 400;

/** Appears when a part of the home is hidden or out of the picture, but not in the middle of a pull: a wall may well go past the edge. */
function ShowAll({ studio }: { studio: Studio }) {
  const say = useSay(), held = usePage(s => s.held), free = useFree(), latest = useRef(free), [needed, setNeeded] = useState(false);
  latest.current = free;
  useEffect(() => {
    let wait = 0;
    const isOut = (): boolean => {
      const { current: now } = latest;
      return !!now && isCutOff(home.getState().plan.rooms, at => studio.screenOf(at), now);
    };
    const look = (): void => {
      if (!isOut()) { window.clearTimeout(wait); wait = 0; setNeeded(false); return; }
      wait ||= window.setTimeout(() => { wait = 0; setNeeded(isOut()); }, PATIENCE);
    };
    look();
    const stop = studio.onDrawn(look);
    return () => { window.clearTimeout(wait); stop(); };
  }, [studio]);
  if (!needed || held) return null;
  // the button goes away with this, so the keyboard goes on in the picture
  return <Button look="btn paper all" icon="grow" onClick={() => { studio.frame(); studio.canvas.focus({ preventScroll: true }); }}>{say('view.all')}</Button>;
}
