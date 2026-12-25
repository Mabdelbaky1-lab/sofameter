// What a part of the page needs for as long as it is on the screen: keys, a mark for the style sheet, the free part of the window,
// and the way back for the focus.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { freeOn, watchFree, type Free } from './cover.ts';
import { setKeys, type Keys } from './keys.ts';
import { useLayer } from './layers.ts';
import { usePage } from './state.ts';

/** The keys of a part, see setKeys(). The names have to stay the same, what they do may change with every drawing. */
export function useKeys(keys: Keys, alone = false): void {
  const latest = useRef(keys), layer = useLayer();
  latest.current = keys;
  useEffect(() => setKeys(Object.fromEntries(Object.keys(latest.current).map(name => [name, shift => latest.current[name]?.(shift)] satisfies [string, Keys[string]])), alone, layer), [alone, layer]);
}

/** A class on <html>, for rules that change something outside of the part: useMark('checking'). */
export function useMark(name: string | null): void {
  useLayoutEffect(() => {
    if (!name) return;
    const { classList } = document.documentElement;
    classList.add(name);
    return () => { classList.remove(name); };
  }, [name]);
}

/** The part of the window that the home is fitted into. null: not measured yet. */
export function useFree(): Free | null {
  const [free, setFree] = useState<Free | null>(null), place = usePage(s => s.place);
  useLayoutEffect(() => watchFree(setFree), []);
  return free && freeOn(place, free);
}

/** Nothing has the keyboard. That happens when the thing that had it is taken away. */
export const isLost = (): boolean => !document.activeElement || document.activeElement === document.body;

/** Gives the focus back to where it was before. If that is gone, the picture gets it, so that Tab never starts again at the top. */
export function focusAgain(before: Element | null): void {
  if (!isLost()) return;
  if (before?.isConnected && before !== document.body) (before as HTMLElement).focus({ preventScroll: true });
  if (isLost()) document.querySelector<HTMLElement>('.scene canvas')?.focus({ preventScroll: true });
}

/** When a panel goes away and the focus with it, the focus goes back to the button that opened the panel. */
export function useFocusBack(): void {
  useEffect(() => {
    const before = document.activeElement;
    return () => { focusAgain(before); };
  }, []);
}
