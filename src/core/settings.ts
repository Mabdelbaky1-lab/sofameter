// What belongs to this device and not to a home: language, quality, how walls and names are shown.
import type { Lang } from '../plan/words.ts';
import { KEYS } from './keys.ts';
import type { WalkSettings } from '../scene/page.ts';
import type { ViewSettings } from '../scene/studio.ts';

export interface Settings extends ViewSettings {
  lastHome: string | null;
  /** How sizes are shown and typed. The plan always has whole centimetres. */
  units: 'm' | 'cm' | 'mm';
  /** Centimetres a piece jumps while it is dragged; 0 = every centimetre. */
  step: number;
  /** Shows the pictures per second. */
  rate: boolean;
  /** The small plan while walking. */
  map: boolean;
  walk: WalkSettings;
  favourites: { items: string[]; materials: string[] };
  /** Own colours, the last one first. */
  colours: string[];
}

const KEY = KEYS.settings;
export const STEPS = [0, 1, 5, 10, 25] as const;
export const COLOURS_MOST = 12;

function usual(): Settings {
  const phone = window.matchMedia('(pointer: coarse)').matches;
  const lang: Lang = (navigator.languages ?? [navigator.language]).find(l => /^(ar|en)\b/.test(l))?.startsWith('ar') ? 'ar' : 'en';
  return {
    lang, quality: phone ? 'medium' : 'high', labels: true, walls: 'full', lastHome: null, units: 'm', step: 0, rate: false, map: true,
    walk: { way: 'click', eye: 160, speed: 1, look: 1, steps: false, body: 23 }, favourites: { items: [], materials: [] }, colours: [],
  };
}

/** ?lang=ar in the address wins, so that a link can open the page in one language. It counts once, see linkUsed() in app/state.ts. */
export function loadSettings(): Settings {
  const settings = usual();
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (typeof kept === 'object' && kept !== null) {
      const k = kept as Record<string, unknown>;
      if (k.lang === 'en' || k.lang === 'ar') settings.lang = k.lang;
      if (k.quality === 'low' || k.quality === 'medium' || k.quality === 'high') settings.quality = k.quality;
      if (typeof k.labels === 'boolean') settings.labels = k.labels;
      if (k.walls === 'full' || k.walls === 'low') settings.walls = k.walls;
      if (typeof k.lastHome === 'string') settings.lastHome = k.lastHome;
      if (k.units === 'm' || k.units === 'cm' || k.units === 'mm') settings.units = k.units;
      if (STEPS.some(v => v === k.step)) settings.step = k.step as number;
      for (const name of ['rate', 'map'] as const) if (typeof k[name] === 'boolean') settings[name] = k[name];
      const { items, materials } = part(k.favourites);
      settings.favourites = { items: words(items, 200), materials: words(materials, 200) };
      settings.colours = words(k.colours, COLOURS_MOST).filter(c => /^#[0-9a-f]{6}$/i.test(c));
      const walk = part(k.walk), usualWalk = settings.walk, within = (v: unknown, least: number, most: number, or: number): number => (typeof v === 'number' && v >= least && v <= most ? v : or);
      settings.walk = {
        way: walk.way === 'game' || walk.way === 'thumbs' ? walk.way : 'click', steps: walk.steps === true,
        eye: within(walk.eye, 60, 220, usualWalk.eye), speed: within(walk.speed, 0.25, 3, 1), look: within(walk.look, 0.25, 3, 1), body: within(walk.body, 10, 40, usualWalk.body),
      };
    }
  } catch { /* damaged or not allowed: the usual settings */ }
  const asked = new URLSearchParams(location.search).get('lang');
  if (asked === 'en' || asked === 'ar') settings.lang = asked;
  return settings;
}

/** false: the browser does not allow it, and the settings last until the page is closed. */
export function keepSettings(settings: Settings): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); return true; } catch { return false; }
}

const part = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? value as Record<string, unknown> : {});
const words = (value: unknown, most: number): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string').slice(0, most) : []);
