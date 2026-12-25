// Starts the page: first the right home is opened, then everything is drawn.
// The style sheet of the page comes before all others, so that the one of a part can change its rules.
import './page/page.css';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { App } from './page/App.tsx';
import { takeOver } from './page/first/takeOver.ts';
import { start } from './page/homes.ts';
import { listenToKeys, setKeys } from './page/keys.ts';
import { shortcuts } from './page/shortcuts.ts';
import { home, page, view } from './page/state.ts';

// for the browser tests, and for anybody who wants to look inside
declare global { interface Window { planner?: { home: typeof home; page: typeof page; view: typeof view } } }
window.planner = { home, page, view };

setKeys(shortcuts);
listenToKeys(window);

/** Milliseconds. The page also starts when the storage of the browser never answers. */
const PATIENCE = 2000;
const patience = new Promise(done => { setTimeout(done, PATIENCE); }), opened = start().catch((error: unknown) => { console.error(error); });
void Promise.race([opened, patience]).then(() => {
  const root = createRoot(document.getElementById('root')!);
  takeOver(() => { flushSync(() => { root.render(<App />); }); });
});

// All files are kept for a visit without a network, but only after everything that this visit needs.
if (import.meta.env.PROD && import.meta.env.MODE !== 'single' && 'serviceWorker' in navigator) {
  const stop = page.subscribe(({ rest }) => {
    if (!rest) return;
    stop();
    rest.keepOffline().catch(() => undefined);
  });
}
