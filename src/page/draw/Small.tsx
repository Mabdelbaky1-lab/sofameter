// The small window in the corner: the home in 3D, where every change can be seen at once. A tap makes it big, and then the plan stands in it.
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { outlineBounds } from '../../plan/outline.ts';
import type { Studio } from '../../scene/studio.ts';
import { useHome, usePage } from '../state.ts';
import { Button, useLang, useSay } from '../ui.tsx';
import { Air } from './Air.tsx';
import { desk, useDesk, useIsPulled, useSelectedId } from './desk.ts';
import { boxOf } from './places.ts';
import { onView } from './shapes.ts';
import { LEAST } from './whole.ts';

/** The picture itself belongs to the studio, which draws it into the window behind this frame. */
export function Small({ studio }: { studio: Studio }) {
  const say = useSay(), lang = useLang(), swapped = useDesk(d => d.swapped), frame = useRef<HTMLElement>(null), pic = useRef<HTMLDivElement>(null);
  const isInTheWay = useInTheWay(frame), hasNoRoom = useHasNoRoom(frame, swapped), isAside = isInTheWay || hasNoRoom;
  const [box, setBox] = useState<Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>>();
  useLayoutEffect(() => {
    if (isAside) return;
    const show = (): void => {
      const { left, top, right, bottom, width, height } = pic.current!.getBoundingClientRect(), all = frame.current!.getBoundingClientRect();
      studio.setSecond({ left, top, width, height });
      desk.setState({ hole: [left, top, right, bottom] });
      setBox({ left: all.left, top: all.top, width: all.width, height: all.height });
    };
    show();
    // larger words make the frame higher, and that moves the picture in it
    const sizes = new ResizeObserver(show);
    sizes.observe(frame.current!);
    window.addEventListener('resize', show);
    return () => { sizes.disconnect(); window.removeEventListener('resize', show); studio.setSecond(null); desk.setState({ hole: null }); };
  }, [studio, lang, isAside]);
  const swap = (): void => { desk.setState({ swapped: !swapped }); };
  return (
    <>
      {/* first of the two: the page takes one panel after the other and forgets a box that is only a little larger than the one before */}
      {box && !hasNoRoom && <Air at="small" style={box} />}
      <aside ref={frame} className={isAside ? 'live aside' : 'live'} data-covers={hasNoRoom ? undefined : ''} aria-label={say(swapped ? 'draw.plan' : 'draw.live')}>
        <div ref={pic} className="pic" onClick={swap} />
        <div className="head wide-only"><span>{say(swapped ? 'draw.plan' : 'draw.live')}</span><Button icon="grow" name={say('draw.swap')} onClick={swap} /></div>
        <Button look="grow phone-only" icon="grow" name={say('draw.swap')} onClick={swap} />
        {hasNoRoom && !isInTheWay && <Button look="cube" icon="cube" name={say('draw.live')} onClick={swap} />}
      </aside>
    </>
  );
}

/** A wall or a new room that is pulled under this window would be hidden. So the window goes as soon as it comes near, and is back when the plan rests. */
function useInTheWay(frame: RefObject<HTMLElement>): boolean {
  const [isInTheWay, setInTheWay] = useState(false), held = usePage(s => s.held), goesBack = useDesk(d => d.goesBack), plan = useHome(s => s.plan), id = useSelectedId();
  const drawn = useDesk(d => d.drawn), tape = useDesk(d => d.tape), view = useDesk(d => d.view), look = useDesk(d => d.look);
  useLayoutEffect(() => {
    const box = drawn?.rect ?? (tape ? outlineBounds([tape.from, tape.to]) : id && boxOf(plan, id));
    if (!held && !goesBack) setInTheWay(false);
    if (!held || goesBack || !box || !view) return;
    const { left, top, right, bottom } = frame.current!.getBoundingClientRect(), [x0, y0] = onView([box[0], box[1]], view), [x1, y1] = onView([box[2], box[3]], view);
    // with the tapes around it
    const [beside, below] = (drawn ? look.held : [look.beside, look.above]).map(away => away + look.tape / 2);
    if (x1 + beside > left && x0 - beside < right && y1 + below > top && y0 - below < bottom) setInTheWay(true);
  }, [frame, held, goesBack, plan, id, drawn, tape, view, look]);
  return isInTheWay;
}

/**
 * On a low phone, or when somebody has made the page larger, this window and the home do not find room beside the sheet or above it
 * together. Then the plan, where somebody works, has the place for itself, and of the window only a button is left. While something is
 * pulled, and below a sheet that covers nearly everything, it stays as it was.
 */
function useHasNoRoom(frame: RefObject<HTMLElement>, swapped: boolean): boolean {
  const [hasNoRoom, setNoRoom] = useState(false), isPulled = useIsPulled(), isOpen = useDesk(d => d.more), id = useSelectedId(), tool = useDesk(d => d.tool);
  useLayoutEffect(() => {
    if (isPulled || isOpen) return;
    const sheet = document.querySelector<HTMLElement>('.sheet')!;
    // these numbers are right even while a sheet is still rising
    const measure = (): void => {
      const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = frame.current!, { offsetLeft, offsetTop, offsetWidth } = sheet;
      const beside = Math.max(x - offsetLeft - offsetWidth, offsetLeft - x - width), above = Math.max(offsetTop - y - height, y - offsetTop);
      setNoRoom(!swapped && beside < LEAST[0] && above < LEAST[1]);
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(sheet);
    window.addEventListener('resize', measure);
    return () => { sizes.disconnect(); window.removeEventListener('resize', measure); };
  }, [frame, swapped, isPulled, isOpen, id, tool]);
  return hasNoRoom;
}
