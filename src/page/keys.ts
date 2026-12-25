// The keys of the page, in one place. Whoever is on the screen hands over a table; the one that came last is asked first.
import { layers } from './layers.ts';

/** false: the key is not wanted right now. The next table is asked, and in the end the browser does with it what it always does. */
export type Keys = Record<string, (shift: boolean) => void | false>;

const tables = layers<{ keys: Keys; alone: boolean }>();

/**
 * Names as in KeyboardEvent.code, with "mod+" in front for Ctrl or Cmd: { KeyR: turn, 'mod+KeyD': copy }.
 * alone: the tables below are not asked, for a window that lies over everything. The answer takes the table away again.
 */
export const setKeys = (keys: Keys, alone = false, layer?: number): (() => void) => tables.add({ keys, alone }, layer);

/** Something that needs the keys itself: letters, arrows and Delete belong to it. */
export function isField(el: EventTarget | null): boolean {
  const { tagName, type, isContentEditable } = (el ?? {}) as Partial<HTMLInputElement>;
  return isContentEditable === true || tagName === 'TEXTAREA' || tagName === 'SELECT' || (tagName === 'INPUT' && type !== 'checkbox' && type !== 'radio');
}

const SIGNS: Record<string, string> = { '+': 'Equal', '=': 'Equal', '-': 'Minus' };
/** The letter that is printed on the key, because Z and Y change places between countries. An Arabic key counts by its place. */
const nameOf = ({ key, code }: KeyboardEvent): string => (/^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : SIGNS[key] ?? code);
const REPEATS = /^(Arrow|Page|Equal|Minus|mod\+Key[YZ])/;

function pressed(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.altKey || event.isComposing) return;
  const name = (event.ctrlKey || event.metaKey ? 'mod+' : '') + nameOf(event), { tagName, type } = (event.target ?? {}) as Partial<HTMLInputElement>;
  if (isField(event.target) && name !== 'Escape') return;
  // the arrows go through a choice of buttons
  if (tagName === 'INPUT' && type === 'radio' && name.startsWith('Arrow')) return;
  if ((name === 'Enter' || name === 'Space') && (tagName === 'BUTTON' || tagName === 'A' || tagName === 'SUMMARY' || tagName === 'INPUT')) return;
  for (const { keys, alone } of tables.fromTop()) {
    const run = keys[name];
    if (run && ((event.repeat && !REPEATS.test(name)) || run(event.shiftKey) !== false)) { event.preventDefault(); return; }
    if (alone) return;
  }
}

export function listenToKeys(target: EventTarget): () => void {
  const listen = (event: Event): void => { pressed(event as KeyboardEvent); };
  target.addEventListener('keydown', listen);
  return () => { target.removeEventListener('keydown', listen); };
}
