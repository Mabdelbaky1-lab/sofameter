// Stands inside index.html and runs before anything is drawn, until the program is there: the right language and light, the still
// picture for a first visit, and buttons that remember that somebody has pressed them. It is built on its own (vite.config.ts), and
// for older browsers than the program, because it also has to say when the program does not start.
import { loadSettings } from '../../core/settings.ts';
import type { Lang } from '../../plan/words.ts';
import { isSmall } from '../../scene/first.ts';
import { gateIn, lean, placeStill, stillGround, wordsNow } from './still.ts';

/** The addresses of the still pictures by their names, for example "tall-evening". The build fills them in. */
declare const STILLS: Readonly<Record<string, string>>;

const root = document.documentElement, { lang: usual, lastHome } = loadSettings();
/** Whoever has a home of their own, or follows a link to one (as link/hash.ts knows it), never sees the home of the sample. */
const isFirst = lastHome === null && !/^#[hq](\d|$)/i.test(location.hash) && !new URLSearchParams(location.search).has('home');
/** The program has not taken over yet, see takeOver.ts. */
const isEarly = (): boolean => root.classList.contains('early');

const stillOf = (name: string): string | undefined => {
  const address = STILLS[`${name}-${root.dataset.light}`];
  // a style sheet would look for it beside itself
  return address && new URL(address, document.baseURI).href;
};

/** The still picture stands beside the words, so it waits for them. */
function place(): void {
  const words = isFirst && isEarly() && wordsNow();
  if (!words) return;
  const still = placeStill(window.innerWidth, window.innerHeight, words), [x, y] = gateIn(still);
  root.style.setProperty('--still', stillGround(still, stillOf) ?? 'none');
  root.style.setProperty('--gate', `translate(${x}px, ${y}px)`);
  const sign = document.querySelector<HTMLElement>(`.sign:lang(${words.lang})`);
  if (sign) lean(sign);
}

function show(lang: Lang, light: 'day' | 'evening'): void {
  root.lang = lang;
  root.dir = lang === 'ar' ? 'rtl' : 'ltr';
  root.dataset.light = light;
  place();
}

show(usual, window.matchMedia('(prefers-color-scheme: dark)').matches ? 'evening' : 'day');
root.classList.replace('first', isFirst ? 'first' : 'opening');
// the first time when something is drawn, then whenever the words may have moved: more of index.html is there, or their fonts are
requestAnimationFrame(place);
document.addEventListener('readystatechange', place);
document.fonts.addEventListener('loadingdone', place);
window.addEventListener('resize', place);

// Before the style sheet is there nobody knows that this picture is needed. On a computer it would hold up the program.
const tall = isFirst && isSmall(window.innerWidth, window.innerHeight) && stillOf('tall');
if (tall) document.head.append(Object.assign(document.createElement('link'), { rel: 'preload', as: 'image', href: tall, fetchPriority: 'high' }));

document.addEventListener('click', ({ target }) => {
  const button = (target as Element).closest<HTMLElement>('[data-do]'), what = button?.dataset.do, { lang, dataset } = root;
  if (!what || !isEarly()) return;
  if (what === 'again') location.reload();
  else if (what === 'light') show(lang as Lang, dataset.light === 'day' ? 'evening' : 'day');
  else if (what === 'language') show(lang === 'ar' ? 'en' : 'ar', dataset.light as 'day' | 'evening');
  else {
    dataset.wish = what;
    for (const other of document.querySelectorAll<HTMLElement>('[data-do]')) other.toggleAttribute('data-waits', other.dataset.do === what);
  }
});

// the program or its style sheet does not arrive, or this browser is too old for them
window.addEventListener('error', ({ target }) => {
  const isNeeded = target === window || target instanceof HTMLScriptElement || (target instanceof HTMLLinkElement && target.rel === 'stylesheet');
  if (isNeeded && isEarly()) root.classList.add('broken');
}, true);
