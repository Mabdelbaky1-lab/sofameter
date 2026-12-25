// The few things of a browser that the state of the page needs, for the unit tests. Not part of the page.
// Import this before the file that is tested.
export const kept = new Map<string, string>();
/** The questions about the window that are answered with yes. */
export const media = new Set<string>();
const asked = new Map<string, EventTarget & { matches: boolean }>();

export function matches(query: string, yes: boolean): void {
  if (yes) media.add(query); else media.delete(query);
  const found = asked.get(query);
  if (found) { found.matches = yes; found.dispatchEvent(new Event('change')); }
}

const matchMedia = (query: string): EventTarget & { matches: boolean } => {
  const found = asked.get(query) ?? Object.assign(new EventTarget(), { matches: media.has(query) });
  asked.set(query, found);
  return found;
};
const localStorage = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, text: string) => { kept.set(key, text); } };
const set = (name: string, value: unknown): void => { Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); };

set('matchMedia', matchMedia);
set('localStorage', localStorage);
set('location', new URL('http://localhost/'));
set('navigator', { languages: ['en-GB'], language: 'en-GB' });
set('history', { state: null, replaceState: (_state: unknown, _title: string, url: URL | string) => { set('location', new URL(url, 'http://localhost/')); } });
set('window', Object.assign(new EventTarget(), { matchMedia, localStorage }));
set('document', { activeElement: null });
