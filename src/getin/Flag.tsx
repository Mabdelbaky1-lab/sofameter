// A yellow or red sign in the picture, with a line to the place that it speaks of.
import { useEffect, useRef, type ReactNode } from 'react';
import { Pin, useLang, useSay } from '../page/ui.tsx';
import type { PageStudio, XY } from '../scene/page.ts';
import type { Sign } from './signs.ts';
import './signs.css';

/** Anything that knows where a point of the home is in the window: the 3D picture or the flat plan. */
export type Ground = Pick<PageStudio, 'screenOf' | 'onDrawn'>;

/** Where the sign may stand, seen from its place: left or right of it, below or above. The first one that is free is taken. */
const SIDES = [[-1, 1], [1, 1], [-1, -1], [1, -1]] as const;
/** Pixels to the edge of the window. */
const EDGE = 8;
/** What lies over the picture. */
export const OVER = '.bar, .modes, .sheet, .player';

export function Flag({ ground, at, wrong = false, children }: { ground: Ground; at: XY; wrong?: boolean; children: ReactNode }) {
  const lang = useLang(), flag = useRef<HTMLDivElement>(null), sign = useRef<HTMLElement>(null);
  useEffect(() => {
    const to = ([across, down]: readonly [number, number], shift = 0): void => {
      for (const [name, value] of [['--across', across], ['--down', down], ['--shift', `${shift}px`]]) flag.current!.style.setProperty(String(name), String(value));
    };
    const settle = (): void => {
      if (isFree(sign.current!) || SIDES.some(side => { to(side); return isFree(sign.current!); })) return;
      // no side is free, for example with very large letters: then at least all of the sign stays in the window
      to(SIDES[0]);
      const { left, right } = sign.current!.getBoundingClientRect();
      to(SIDES[0], Math.max(EDGE - left, Math.min(0, window.innerWidth - EDGE - right)));
    };
    settle();
    return ground.onDrawn(settle);
  }, [ground, children]);
  return <Pin stage={ground} at={at}><div ref={flag} className={wrong ? 'flag wrong' : 'flag'}><i /><b ref={sign} dir={lang === 'ar' ? 'rtl' : 'ltr'}>{children}</b></div></Pin>;
}

/** The numbers of an answer at their places. */
export function Signs({ ground, signs }: { ground: Ground; signs: readonly Sign[] }) {
  const say = useSay();
  return <>{signs.map(({ at, text, n, wrong }) => <Flag key={at.join()} ground={ground} at={at} wrong={wrong}>{say(text, n === undefined ? {} : { n })}</Flag>)}</>;
}

/** Is the sign inside the window, and not over a sheet or another sign? */
function isFree(sign: Element): boolean {
  const me = sign.getBoundingClientRect();
  if (!me.width) return true;
  if (me.left < EDGE || me.top < EDGE || me.right > window.innerWidth - EDGE || me.bottom > window.innerHeight - EDGE) return false;
  return Array.from(document.querySelectorAll(`${OVER}, .flag b`)).every(other => {
    const box = other.getBoundingClientRect();
    return other === sign || box.right <= me.left || box.left >= me.right || box.bottom <= me.top || box.top >= me.bottom;
  });
}
