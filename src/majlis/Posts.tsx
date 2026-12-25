// The metres on yellow signs. Each one stands on a post at its seat, and goes out of the way of the others.
import { useEffect, useRef } from 'react';
import type { Rect } from '../fit/types.ts';
import { OVER } from '../getin/Flag.tsx';
import '../getin/signs.css';
import { Pin, useLang } from '../page/ui.tsx';
import type { FilmStage, XY } from '../scene/page.ts';
import { apart, type Post } from './apart.ts';

/** Centimetres: the posts stand on the backs of the seats. */
const BACK = 50;

export function Posts({ stage, signs }: { stage: FilmStage; signs: readonly { at: XY; text: string }[] }) {
  const lang = useLang(), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const settle = (): void => keepApart(box.current!);
    settle();
    return stage.onDrawn(settle);
  }, [stage, signs]);
  return (
    <div ref={box} className="flags" aria-hidden="true">
      {/* all lines lie under all signs, so none of them goes through a number */}
      {signs.map(({ at }) => <Pin key={at.join()} stage={stage} at={at} height={BACK}><i className="pole" /></Pin>)}
      {signs.map(({ at, text }) => <Pin key={at.join()} stage={stage} at={at} height={BACK}><b className="post" dir={lang === 'ar' ? 'rtl' : 'ltr'}>{text}</b></Pin>)}
    </div>
  );
}

/** Moves the signs that would lie over each other, and lets their posts end where they are now. */
function keepApart(box: HTMLElement): void {
  const poles = Array.from(box.querySelectorAll<HTMLElement>('.pole')), signs = Array.from(box.querySelectorAll<HTMLElement>('.post'));
  const posts = signs.map((sign, i): Post => {
    const { x, y } = poles[i].getBoundingClientRect(), { width, height } = sign.getBoundingClientRect();
    return { foot: [x, y], width, height };
  });
  const over = Array.from(document.querySelectorAll(OVER), (el): Rect => {
    const { left, top, right, bottom } = el.getBoundingClientRect();
    return [left, top, right, bottom];
  });
  const high = parseFloat(getComputedStyle(box).getPropertyValue('--high'));
  apart(posts, high, [0, 0, window.innerWidth, window.innerHeight], over).forEach(({ right, up }, i) => {
    signs[i].style.setProperty('--right', `${right}px`);
    for (const { style } of [signs[i], poles[i]]) style.setProperty('--up', `${up}px`);
  });
}
