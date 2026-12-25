import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import { app, home, start, view } from './app/state.ts';
import './styles.css';

// for the browser tests, and for anybody who wants to look inside
declare global { interface Window { planner?: { home: typeof home; app: typeof app; view: typeof view } } }
window.planner = { home, app, view };

void start().then(() => createRoot(document.getElementById('root')!).render(<App />));

// opens again without a network
if (import.meta.env.PROD && import.meta.env.MODE !== 'single' && 'serviceWorker' in navigator) window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => undefined); });
