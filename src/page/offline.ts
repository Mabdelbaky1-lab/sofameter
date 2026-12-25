// Keeps the files of the page on this device, so that it opens again without a network. sw.js is made in vite.config.ts.
import { KEYS } from '../core/keys.ts';
import { page, tell, type Message, type PageState } from './state.ts';

/** Says it when nothing else is said and somebody works on a home: not over the first page, and not over the hint for walking. */
function sayLater(key: Message['key']): void {
  const isQuiet = ({ place, message, open }: PageState): boolean => !message && !open && (place === 'draw' || place === 'furnish');
  const speak = (): void => { tell({ key, tone: 'said' }); };
  if (isQuiet(page.getState())) { speak(); return; }
  const stop = page.subscribe(s => { if (isQuiet(s)) { stop(); queueMicrotask(speak); } });
}

/** The files that were kept last belong to another version than the page on the screen. */
async function isOther(): Promise<boolean> {
  const names = (await caches.keys()).filter(name => name.startsWith(KEYS.files)), newest = await caches.open(names.at(-1)!);
  return !(await newest.match(document.querySelector<HTMLScriptElement>('script[src]')!.src));
}

export async function keepOffline(): Promise<void> {
  const { serviceWorker } = navigator, known = !!serviceWorker.controller, seen = new Set<ServiceWorker>();
  const registration = await serviceWorker.register('./sw.js');
  const watch = (): void => {
    const worker = registration.installing;
    if (!worker || seen.has(worker)) return;
    seen.add(worker);
    worker.addEventListener('statechange', () => {
      if (!known && worker.state === 'activated') sayLater('offline.ready');
      if (known && worker.state === 'installed') void isOther().then(other => { if (other) sayLater('update.ready'); });
    });
  };
  watch();
  registration.addEventListener('updatefound', watch);
  // a page can stay open for days
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') registration.update().catch(() => undefined); });
}
