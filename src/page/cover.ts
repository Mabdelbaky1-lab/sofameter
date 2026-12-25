// The part of the window that the open panels leave free: the home is always fitted into it.
import type { PlanRoom } from '../plan/types.ts';
import { isSmall } from '../scene/first.ts';
import type { Insets } from '../scene/studio.ts';
import { placeStill, wordsNow, type Words } from './first/still.ts';
import type { Place } from './state.ts';

export interface Box { left: number; top: number; right: number; bottom: number }
/** The window, and how far its free part is away from the four sides. */
export interface Free {
  width: number;
  height: number;
  insets: Insets;
  /** The words of the first page, while they are there. */
  words?: Words | null;
}

/** Smaller than this the home would only be a stamp. Then it rather runs under a panel. Seen from an angle it is wider than high. */
const LEAST = { width: 246, height: 200 };

/**
 * How far the free part is away from the four sides of the window. Every panel is taken off at one side, and of all ways the
 * one counts in which the home can be largest.
 */
export function freeInsets(panels: readonly Box[], width: number, height: number, edge: number): Insets {
  let best: Insets = { left: edge, top: edge, right: edge, bottom: edge }, size = -Infinity, area = -Infinity;
  const place = (insets: Insets, rest: readonly Box[]): void => {
    const w = width - insets.left - insets.right, h = height - insets.top - insets.bottom;
    const fits = Math.min(w / LEAST.width, h / LEAST.height), panel = rest[0];
    if (fits < size) return;
    if (!panel) {
      if (fits > size || w * h > area) { best = insets; size = fits; area = w * h; }
      return;
    }
    const others = rest.slice(1), { left, top, right, bottom } = insets;
    if (panel.right <= left || panel.bottom <= top || panel.left >= width - right || panel.top >= height - bottom) { place(insets, others); return; }
    place({ ...insets, top: panel.bottom + edge }, others);
    place({ ...insets, bottom: height - panel.top + edge }, others);
    place({ ...insets, left: panel.right + edge }, others);
    place({ ...insets, right: width - panel.left + edge }, others);
  };
  place(best, panels);
  const [left, right] = widen(best.left, best.right, width, LEAST.width, edge), [top, bottom] = widen(best.top, best.bottom, height, LEAST.height, edge);
  return { left, top, right, bottom };
}

/** Gives the home at least this much room: first at the side where the larger panels stand, then at the other one. */
function widen(before: number, after: number, all: number, least: number, edge: number): [number, number] {
  const lack = Math.max(0, Math.min(least, all - 2 * edge) - (all - before - after));
  const atLarger = Math.min(lack, Math.max(before, after) - edge), atOther = lack - atLarger;
  return before > after ? [before - atLarger, after - atOther] : [before - atOther, after - atLarger];
}

/** The first page has no panels, but its home stands beside the words, exactly where the still picture shows it. */
export const freeOn = (place: Place, free: Free): Free => (place === 'first' && free.words ? { ...free, insets: placeStill(free.width, free.height, free.words).insets } : free);

/** Pixels that a corner of the home may lie outside of the free part. */
const OUTSIDE = 24;

/**
 * Is a part of the home hidden or out of the picture? `screenOf` says where a place on the plan stands in the window. Only corners of
 * rooms count: where an L-shaped home has none, there is nothing to miss.
 */
export function isCutOff(rooms: readonly Pick<PlanRoom, 'corners'>[], screenOf: (at: [number, number]) => [number, number] | null, { width, height, insets: { left, top, right, bottom } }: Free): boolean {
  return rooms.some(({ corners }) => corners.some(corner => {
    const at = screenOf(corner);
    return !at || at[0] < left - OUTSIDE || at[0] > width - right + OUTSIDE || at[1] < top - OUTSIDE || at[1] > height - bottom + OUTSIDE;
  }));
}

/** How high the panels at the lower edge are that go from side to side: on a phone the places, and the sheet that stands on them. */
export function coveredBelow(panels: readonly Box[], width: number, height: number): number {
  let top = height;
  for (const panel of [...panels].sort((a, b) => b.bottom - a.bottom)) if (panel.right - panel.left > width / 2 && panel.bottom >= top - 1) top = Math.min(top, panel.top);
  return height - top;
}

/**
 * A sheet that is still rising counts as if it had arrived already, so that the home moves aside only once. The two halves of the
 * bar count as a whole row: between them the home would be a little larger, but far from the middle.
 */
function boxOf(panel: HTMLElement): Box {
  const { left, top, right, bottom } = panel.getBoundingClientRect(), late = panel.getAnimations().length ? top - panel.offsetTop : 0;
  const sides = panel.dataset.covers === 'row' ? { left: 0, right: window.innerWidth } : { left, right };
  return { ...sides, top: top - late, bottom: bottom - late };
}

/** Tells which part of the window is free: now, and whenever a panel comes, goes or changes its size. Panels carry data-covers, the bar data-covers="row". */
export function watchFree(tell: (free: Free) => void): () => void {
  const seen = new Set<Element>(), root = document.documentElement;
  let request = 0, known = '';
  const measure = (): void => {
    request = 0;
    const all = [...document.querySelectorAll<HTMLElement>('[data-covers], .welcome')], { innerWidth: width, innerHeight: height } = window;
    for (const old of seen) if (!all.includes(old as HTMLElement)) { sizes.unobserve(old); seen.delete(old); }
    for (const one of all) if (!seen.has(one)) { sizes.observe(one); seen.add(one); }
    const boxes = all.filter(e => e.matches('[data-covers]')).map(boxOf).filter(b => b.right > b.left && b.bottom > b.top);
    const insets = freeInsets(boxes, width, height, isSmall(width, height) || height <= 480 ? 10 : 24), free: Free = { width, height, insets, words: wordsNow() }, now = JSON.stringify(free);
    // for the style sheets: what stands on top of the lowest panel, and what takes the place of the home
    root.style.setProperty('--below', `${coveredBelow(boxes, width, height)}px`);
    root.style.setProperty('--free', [insets.top, insets.right, insets.bottom, insets.left].map(pixels => `${pixels}px`).join(' '));
    if (now !== known) { known = now; tell(free); }
  };
  const later = (): void => { request ||= requestAnimationFrame(measure); };
  const sizes = new ResizeObserver(later), tree = new MutationObserver(later);
  tree.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-covers', 'class'] });
  tree.observe(root, { attributes: true, attributeFilter: ['class', 'dir'] });
  window.addEventListener('resize', later);
  measure();
  return () => { cancelAnimationFrame(request); sizes.disconnect(); tree.disconnect(); window.removeEventListener('resize', later); };
}
