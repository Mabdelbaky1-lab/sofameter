// What the card needs from the browser: the focus, and the answer in the picture.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { FurnitureItem } from '../design/types.ts';
import type { Assumption } from '../fit/from-plan.ts';
import type { NarrowPlace } from '../fit/solve.ts';
import type { Home } from '../plan/home.ts';
import type { FilmStage } from '../scene/page.ts';
import { showAnswer, showCounted, type Made } from './film.ts';
import { showPlace, showWhole } from './view.ts';
import { signAt } from './way.ts';

/** Milliseconds without a word: most answers are there before that. */
const QUIET = 300;
/** The answer, with or without the button for the film, may take this share of the card. */
const HELD = 0.62;

/** The last value that was there. */
export function useLast<T>(value: T | null): T | null {
  const last = useRef(value);
  if (value !== null) last.current = value;
  return last.current;
}

/** True as soon as something takes longer than a blink. Null: nobody waits; another thing: the time starts again. */
export function useLate(what: object | null): boolean {
  const [late, setLate] = useState<object | null>(null);
  useEffect(() => {
    if (!what) return undefined;
    const clock = window.setTimeout(() => setLate(what), QUIET);
    return () => window.clearTimeout(clock);
  }, [what]);
  return what !== null && late === what;
}

/** Follows a value, but not while somebody is at work in this part of the card: nothing goes away under the fingers. */
export function useWhenLeft<T>(box: RefObject<HTMLElement>, value: T): T {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const el = box.current;
    if (!el?.contains(document.activeElement)) { setShown(value); return undefined; }
    const left = (e: FocusEvent): void => { if (!el.contains(e.relatedTarget as Node | null)) setShown(value); };
    el.addEventListener('focusout', left);
    return () => el.removeEventListener('focusout', left);
  }, [box, value]);
  return shown;
}

/**
 * What may stay in sight while the card is scrolled: the answer and the button for the film, or on a phone held sideways only the answer. With
 * very large letters neither may, because they would lie over the fields for good. `--said` tells the styles how high the answer is, so that it
 * never covers what has the focus. `there`: is the card in the page right now?
 */
export function useSticky(card: RefObject<HTMLElement>, there: boolean): '' | 'sticky' | 'sticky alone' {
  const [sticky, setSticky] = useState<'' | 'sticky' | 'sticky alone'>('');
  const measure = useCallback((): void => {
    const el = card.current;
    if (!el) return;
    const [said, play] = ['.said', '.stays'].map(part => el.querySelector<HTMLElement>(part)?.offsetHeight ?? 0);
    el.style.setProperty('--said', `${said}px`);
    const most = el.clientHeight * HELD;
    setSticky(said + play < most ? 'sticky' : said < most ? 'sticky alone' : '');
  }, [card]);
  useLayoutEffect(measure);
  useEffect(() => {
    if (!there) return undefined;
    const watcher = new ResizeObserver(measure);
    for (const el of [card.current!, card.current!.querySelector('.said')!]) watcher.observe(el);
    return () => watcher.disconnect();
  }, [card, there, measure]);
  return sticky;
}

/** When the thing that had the focus goes away, the focus goes to the answer and not to the top of the page. */
export function useFocusKept(answer: RefObject<HTMLElement>): { onFocus(): void; onBlur(): void } {
  const inside = useRef(false);
  useEffect(() => { if (inside.current && document.activeElement === document.body) answer.current?.focus(); });
  // the browser says nothing when it takes the focus away because the element is gone, only when a person leaves it
  return { onFocus: () => { inside.current = true; }, onBlur: () => { inside.current = false; } };
}

interface Shown {
  stage: FilmStage | null;
  /** What is counted on. It is known at once, the answer comes a little later. */
  assumptions: readonly Assumption[] | undefined;
  made: Made | null;
  item: FurnitureItem | undefined;
  home: Home;
  /** From where to where. */
  way: string;
  filming: boolean;
  calm: boolean;
}

/** The answer in the picture, except while the film runs, and once for every way a view of all of it. Gives back how to look at one place. */
export function usePicture({ stage, assumptions, made, item, home, way, filming, calm }: Shown): (place: NarrowPlace) => void {
  useEffect(() => (stage && assumptions && !filming ? showCounted(stage, assumptions) : undefined), [stage, assumptions, filming]);
  useEffect(() => (stage && made && !filming ? showAnswer(stage, made, item, calm) : undefined), [stage, made, filming, item, calm]);
  const seen = useRef('');
  useEffect(() => {
    if (filming) seen.current = '';
    if (!stage || !made || filming || seen.current === way) return;
    seen.current = way;
    showWhole(stage, home, made, calm);
  }, [stage, made, way, filming, home, calm]);
  return place => { if (stage) showPlace(stage, signAt(place, home), calm); };
}
