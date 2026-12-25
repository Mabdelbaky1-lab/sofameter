// The first picture. The still picture (tools/stills.mjs) and the live one use the same numbers, so they lie on each other.
import type { Lang } from '../plan/words.ts';
import type { Insets } from './studio.ts';

export type StillName = 'wide-en' | 'wide-ar' | 'tall';
export interface FirstView { width: number; height: number; insets: Insets; azimuth: number; elevation: number }

/** The numbers come from chapter 10.4 of look.md. In Arabic the words stand on the right, so the home stands on the left. */
export const FIRST: Record<StillName, FirstView> = {
  'wide-en': { width: 1440, height: 900, insets: { left: 446, top: 40, right: 34, bottom: 52 }, azimuth: 28, elevation: 45 },
  'wide-ar': { width: 1440, height: 900, insets: { left: 34, top: 40, right: 446, bottom: 52 }, azimuth: 28, elevation: 45 },
  tall: { width: 390, height: 844, insets: { left: 10, top: 74, right: 10, bottom: 350 }, azimuth: 28, elevation: 48 },
};

/** Phones, and tablets held upright: the same question as in the style sheet. */
export const SMALL = '(max-width: 559px), (max-width: 859px) and (orientation: portrait)';
export const isSmall = (width: number, height: number): boolean => width < 560 || (width < 860 && height >= width);

export interface FirstPlace {
  still: StillName;
  /** Where the still picture lies in the window, in pixels, and how much larger than FIRST[still] it is. */
  left: number;
  top: number;
  scale: number;
  /** For studio.setInsets(): they put the live picture exactly there. */
  insets: Insets;
}

/** The still picture fills the window like a cover. On phones it keeps to the upper edge. */
export function placeFirst(width: number, height: number, lang: Lang): FirstPlace {
  const small = isSmall(width, height), still = small ? 'tall' : lang === 'ar' ? 'wide-ar' : 'wide-en';
  const { width: w, height: h, insets: i } = FIRST[still], cover = Math.max(width / w, height / h), scale = small ? Math.min(cover, 1.25) : cover;
  const left = (width - w * scale) / 2, top = small ? 0 : (height - h * scale) / 2;
  return { still, left, top, scale, insets: { left: left + i.left * scale, top: top + i.top * scale, right: width - left - (w - i.right) * scale, bottom: height - top - (h - i.bottom) * scale } };
}
