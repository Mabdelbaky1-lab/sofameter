// The yellow sign in the gate. It says how much room the sofa has, and it is there before the 3D picture is.
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { getIn } from '../../getin/index.ts';
import type { PageStudio, XY } from '../../scene/page.ts';
import type { Studio } from '../../scene/studio.ts';
import type { Free } from '../cover.ts';
import { useFree } from '../hooks.ts';
import { usePage } from '../state.ts';
import { Pin } from '../ui.tsx';
import { gateIn, lean, placeStill } from './still.ts';

type Ground = Pick<PageStudio, 'screenOf' | 'onDrawn'>;

/** The still picture knows one place only: the gate. Where it stands changes with the window, and then the page draws the sign anew. */
const stillGround = ({ width, height, words }: Free): Ground => ({
  screenOf: () => words ? gateIn(placeStill(width, height, words)) : null,
  onDrawn: () => () => undefined,
});

/** Where the gate is on the plan. */
const { firstAt = [0, 0] } = (getIn ?? {}) as { firstAt?: XY };

export function GateSign({ studio, children }: { studio: Studio | null; children: ReactNode }) {
  const free = useFree(), sign = useRef<HTMLSpanElement>(null);
  // behind the still picture the live one is still looking for its place
  const isLive = usePage(s => s.still !== 'stands'), ground = useMemo(() => (isLive && studio) || (free && stillGround(free)), [isLive, studio, free]);
  useEffect(() => {
    if (!ground) return undefined;
    const now = (): void => { lean(sign.current!); };
    now();
    return ground.onDrawn(now);
  }, [ground]);
  return ground && <Pin stage={ground} at={firstAt}><span ref={sign} className="sign measure">{children}</span></Pin>;
}
