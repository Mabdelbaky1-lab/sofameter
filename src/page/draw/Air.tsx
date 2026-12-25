import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { useIsOver } from './desk.ts';

/**
 * Room for the tapes and for a message. They lie around the home, but the page fits it close to its panels and does not know them.
 * These empty boxes count as panels, too: one along each edge of the window, beside or below what stands there, and one around the small
 * window. The style sheet knows how large they have to be, except where `style` says it.
 */
export const Air = ({ at, style }: { at: 'top' | 'left' | 'right' | 'small'; style?: CSSProperties }) => <i className={`air at-${at}`} style={style} data-covers="" />;

/**
 * The one along the lower edge. On a phone it reaches up to the sheet and past it, and only the sheet knows how high it is. When the sheet
 * goes up over the plan this box stays as it was, and so does the home.
 */
export function AirBelow() {
  const box = useRef<HTMLElement>(null), isOver = useIsOver();
  useLayoutEffect(() => {
    if (isOver) return;
    const sheet = document.querySelector<HTMLElement>('.sheet')!, tell = (): void => { box.current!.style.setProperty('--sheet-height', `${sheet.offsetHeight}px`); };
    tell();
    const sizes = new ResizeObserver(tell);
    sizes.observe(sheet);
    return () => { sizes.disconnect(); };
  }, [isOver]);
  return <i ref={box} className="air at-bottom" data-covers="" />;
}
