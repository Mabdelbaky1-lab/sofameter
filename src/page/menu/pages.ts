// Several pages in one window: a row leads to the next page, and the arrow beside its title goes back to that row.
import { useLayoutEffect, useRef, useState } from 'react';

/** What the keyboard can reach below the title. */
const reachable = (box: ParentNode): HTMLElement[] =>
  [...box.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex="0"]')].filter(e => !e.hidden && !e.closest('.head'));
/** On a phone a field brings up the keyboard, which would hide half of the page that has just been opened. */
const isWelcome = (e: HTMLElement): boolean => !(e.matches('[type="text"]') && window.matchMedia('(pointer: coarse)').matches);

export interface Pages<Page> {
  shown: Page;
  /** `instead`: the way back goes past the page that is open now, because its question has been answered. */
  lead(to: Page, instead?: boolean): void;
  /** Missing on the first page. */
  back?(): void;
}

/** The first thing on the new page gets the keyboard: in the part with the mark data-start, if there is one. */
export function usePages<Page>(first: Page): Pages<Page> {
  const [trail, setTrail] = useState([first]), way = useRef<'on' | 'back' | null>(null), left = useRef<{ row: number; scrolled: number }[]>([]);
  useLayoutEffect(() => {
    const box = document.querySelector('[role=dialog]')!, went = way.current;
    way.current = null;
    if (went === 'on') {
      box.scrollTop = 0;
      (reachable(box.querySelector('[data-start]') ?? box).find(isWelcome) ?? box.querySelector<HTMLElement>('.head button'))?.focus();
    }
    if (went === 'back') {
      const { row, scrolled } = left.current.pop()!, all = reachable(box);
      box.scrollTop = scrolled;
      (all[row] ?? all.at(-1))?.focus({ preventScroll: true });
    }
  }, [trail]);

  return {
    shown: trail.at(-1)!,
    lead(to, instead = false) {
      const box = document.querySelector('[role=dialog]')!;
      way.current = 'on';
      if (!instead) left.current.push({ row: Math.max(0, reachable(box).indexOf(document.activeElement as HTMLElement)), scrolled: box.scrollTop });
      setTrail(all => [...(instead ? all.slice(0, -1) : all), to]);
    },
    ...(trail.length > 1 && { back: () => { way.current = 'back'; setTrail(all => all.slice(0, -1)); } }),
  };
}
