// The plan in the corner while somebody walks: which room this is, where in it, and which way the eyes look. It is a map as well: a
// click on a room leads there. The hidden list of the page has the rooms as buttons, for everybody who does not see the plan.
import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import type { Studio } from '../../scene/studio.ts';
import { drawn } from '../flat.ts';
import { useLang, useSay } from '../speak.tsx';
import { useHome } from '../state.ts';
import { goTo, roomNear } from './where.ts';

/** How far he sees on the plan, in centimetres, and how wide, in degrees; and how large his dot is. */
const SIGHT = 300, WIDE = 60, DOT = 30;
/** Pixels beside a room that still mean it. */
const BESIDE = 8;
/** Centimetres around the walls. A door that opens to the outside may be cut off, so that the home is as large as it can be. */
const MARGIN = 15;
/** The colours of the panels in the evening. By day the drawing has the colours of the page anyway. */
const EVENING = { paper: '#17393B', floor: '#17393B', outdoor: '#0F2C2E', wall: '#F2F7F4', line: '#7FA09C', thing: '#24494B', edge: '#7FA09C' };

const half = (WIDE / 2) * (Math.PI / 180), [side, front] = [Math.sin(half) * SIGHT, Math.cos(half) * SIGHT].map(Math.round);
const CONE = `M0 0L${-side} ${-front}A${SIGHT} ${SIGHT} 0 0 1 ${side} ${-front}Z`;

export function SmallPlan({ studio, onStep }: { studio: Studio; onStep(): void }) {
  const say = useSay(), lang = useLang(), home = useHome(s => s.home), design = useHome(s => s.design), day = design.lighting.time === 'day';
  const plan = useRef<SVGSVGElement>(null), here = useRef<SVGGElement>(null), [room, setRoom] = useState<string | null>(null);
  const { address, box: [x, y, width, height] } = useMemo(() => { const look = { lang, names: false, colours: day ? undefined : EVENING }; return drawn(home, design, look); }, [home, design, lang, day]);
  const [x0, y0, x1, y1] = home.bounds.map(v => v * 100);
  useLayoutEffect(() => {
    const move = (): void => {
      const walker = studio.walker();
      if (!walker) return;
      here.current!.setAttribute('transform', `translate(${walker.at.join(' ')}) rotate(${walker.look})`);
      // on a threshold the last room still counts
      if (walker.room) setRoom(walker.room);
    };
    move();
    return studio.onDrawn(move);
  }, [studio]);

  const leadThere = ({ clientX, clientY }: MouseEvent): void => {
    const matrix = plan.current!.getScreenCTM()!, at = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
    const to = roomNear(home, [at.x, at.y], BESIDE / matrix.a);
    if (to) { goTo(studio, to, [at.x, at.y]); onStep(); }
  };

  return (
    <aside className="mini" data-covers="" aria-label={say('walk.here')}>
      <div className="head" role="status">{room && home.roomsById.get(room)?.names[lang]}</div>
      <div className="plan" onClick={leadThere}>
        <svg ref={plan} viewBox={[x0 - MARGIN, y0 - MARGIN, x1 - x0 + 2 * MARGIN, y1 - y0 + 2 * MARGIN].join(' ')} aria-hidden="true">
          <image href={address} x={x} y={y} width={width} height={height} />
          <g ref={here}><path d={CONE} /><circle r={DOT} /></g>
        </svg>
      </div>
    </aside>
  );
}
