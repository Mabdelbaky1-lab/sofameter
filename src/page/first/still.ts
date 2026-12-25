// Where the home of the first visit stands: beside the words, whole, and as large as there is room. The page before its program
// (early.ts), the program itself (Stage.tsx) and the live picture (cover.ts) all ask here, so that the still picture lies exactly on
// the live one and nothing moves between them. placeFirst() in scene/first.ts fills the window with the picture instead, and that cuts
// the home off as soon as a browser has bars around the page.
import type { Lang } from '../../plan/words.ts';
import { FIRST, isSmall, type StillName } from '../../scene/first.ts';
import type { Insets } from '../../scene/studio.ts';

/** Where the words of the first page stand, in pixels of the window. */
export interface Words { lang: Lang; left: number; top: number; right: number }

export interface StillPlace {
  still: StillName;
  /** Where the picture lies in the window, in pixels, and how much larger than FIRST[still] it is. */
  left: number;
  top: number;
  scale: number;
  /** For studio.setInsets(): they put the live picture exactly there. */
  insets: Insets;
}

/** Pixels. The lines of the words end a little before their box does. */
const CLOSE = 14;
/** Pixels: flatter than this is a phone held sideways, which has no line for the film below the home. The style sheet asks the same. */
const FLAT = 480;
/** Pixels on a phone: where the bar ends, and how far above the words the button for the film goes. */
const BAR = 66, FILM = 24;
/** Pixels: so wide is the free part at least. The live picture never makes a home smaller either (LEAST in scene/view.ts). */
const LEAST = 300;
/** Between these shares of its height the free part of FIRST.tall shows something. The rest is mat, and phones have no room for that. */
const HOME_IN_TALL = [0.074, 0.914] as const;

export function placeStill(width: number, height: number, words: Words): StillPlace {
  const isTall = isSmall(width, height), isAr = words.lang === 'ar', still = isTall ? 'tall' : isAr ? 'wide-ar' : 'wide-en';
  const { width: w, height: h, insets: i } = FIRST[still], by = height / h, [from, to] = isTall ? HOME_IN_TALL : [0, 1], high = h - i.top - i.bottom;
  const home = { left: i.left, right: w - i.right, top: i.top + from * high, bottom: i.top + to * high };
  const room = isTall
    ? { left: i.left, right: width - i.right, top: BAR, bottom: words.top - FILM }
    : { left: isAr ? i.left * by : words.right - CLOSE * by, right: isAr ? words.left + CLOSE * by : width - i.right * by, top: i.top * by, bottom: height - (height > FLAT ? i.bottom : i.bottom * by) };
  const wide = home.right - home.left, scale = Math.max(LEAST / wide, Math.min((room.right - room.left) / wide, (room.bottom - room.top) / (home.bottom - home.top)));
  const left = (room.left + room.right - scale * (home.left + home.right)) / 2;
  // where there is not enough room, the end of the tape goes under the words, but nothing goes under the bar
  const top = Math.max(room.top - scale * home.top, (room.top + room.bottom - scale * (home.top + home.bottom)) / 2);
  const insets = { left: left + scale * i.left, top: top + scale * i.top, right: width - left - scale * (w - i.right), bottom: height - top - scale * (h - i.bottom) };
  return { still, left, top, scale, insets };
}

/** The words as they stand there now. index.html has them in both languages, and the style sheet shows one. */
export function wordsNow(): Words | null {
  const lang = document.documentElement.lang as Lang, words = document.querySelector(`.welcome:lang(${lang})`);
  if (!words) return null;
  const { left, top, right } = words.getBoundingClientRect();
  return { lang, left, top, right };
}

/** So wide is the mat in the picture on each side of the home, in pixels of FIRST: there it can go over into the bare mat of the page. */
const SOFT = { tall: 12, 'wide-en': 80, 'wide-ar': 80 };
const EDGES = [['left', 'right'], ['right', 'left'], ['top', 'bottom'], ['bottom', 'top']] as const;

/** The still picture as the background of the whole window. null: there is none, and the mat shows. */
export function stillGround({ still, left, top, scale, insets }: StillPlace, addressOf: (name: StillName) => string | null | undefined): string | null {
  const { width, height, insets: i } = FIRST[still], address = addressOf(still);
  if (!address) return null;
  const edges = EDGES.map(([side, to]) => ({ to, gap: insets[side] - scale * i[side] })).filter(({ gap }) => gap > 0.5);
  return [
    ...edges.map(({ to, gap }) => `linear-gradient(to ${to}, var(--mat) ${gap}px, transparent ${gap + SOFT[still] * scale}px)`),
    `url("${address}") ${left}px ${top}px / ${width * scale}px ${height * scale}px no-repeat`,
  ].join(', ');
}

/** The gate, measured from the upper left corner of the free part, as a share of its width and height. The browser check "start"
 *  compares it with the live picture. */
const GATE: Record<StillName, readonly [number, number]> = { 'wide-en': [0.5989, 0.8115], 'wide-ar': [0.5989, 0.8115], tall: [0.5975, 0.7847] };

/** Where the sign in the gate belongs as long as only the still picture is there, in pixels of the window. */
export function gateIn({ still, left, top, scale }: StillPlace): [number, number] {
  const { width, height, insets: i } = FIRST[still], [across, down] = GATE[still];
  return [left + scale * (i.left + across * (width - i.left - i.right)), top + scale * (i.top + down * (height - i.top - i.bottom))];
}

/** The sign leans to the side of the gate that the style sheet names, and to the other one while it would stand outside of the window. */
export function lean(sign: HTMLElement): void {
  sign.style.removeProperty('--side');
  const { left, right } = sign.getBoundingClientRect();
  if (left < 0 || right > window.innerWidth) sign.style.setProperty('--side', left < 0 ? '1' : '-1');
}
