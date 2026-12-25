// What the page shows right now, and the few actions that need a browser: opening, saving, settings.
// The home itself lives in core/store.ts.
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { createHomeStore, type State } from '../core/store.ts';
import { keepSettings, loadSettings, type Settings } from '../core/settings.ts';
import { autosave, changedElsewhere, forgetHome, listHomes, loadHome, showsHome, type SaveState } from '../core/storage.ts';
import { readHome, writeHome } from '../design/file.ts';
import type { FurnitureItem } from '../design/types.ts';
import { download, fileName } from '../export/download.ts';
import { newHomePlan } from '../plan/edit.ts';
import { explain } from '../plan/messages.ts';
import type { Issue, Plan, Rect } from '../plan/types.ts';
import { SAMPLES, openSample } from '../samples/index.ts';
import type { Studio, ViewMode } from '../scene/studio.ts';
import { WORDS } from './words.ts';

export type Tab = 'homes' | 'rooms' | 'furniture' | 'look';
export type Tool = 'room' | 'door' | 'window';
export interface Message { title: string; lines?: string[]; action?: { label: string; run: () => void }; stays?: boolean }

export interface AppState {
  settings: Settings;
  mode: ViewMode;
  tab: Tab | null;
  tool: Tool | null;
  /** A piece that follows the pointer until it is put down. */
  placing: FurnitureItem | null;
  /** The room that is being drawn, in centimetres. */
  sketch: Rect | null;
  message: Message | null;
  save: SaveState;
  /** The words of invitation on the first picture. */
  welcome: boolean;
  /** The list of homes in the storage has changed. */
  homes: number;
}

const FIRST = 'family';
export const home = createHomeStore(openSample(FIRST), { sample: FIRST });
export const app = createStore<AppState>(() => ({ settings: loadSettings(), mode: 'orbit', tab: null, tool: null, placing: null, sketch: null, message: null, save: 'saved', welcome: true, homes: 0 }));
export const useHome = <T,>(pick: (s: State) => T): T => useStore(home, pick);
export const useApp = <T,>(pick: (s: AppState) => T): T => useStore(app, pick);
export const useWords = () => WORDS[useApp(s => s.settings.lang)];

/** The 3D picture, once it is there. */
export const view: { studio: Studio | null } = { studio: null };

export const words = () => WORDS[app.getState().settings.lang];
export const set = (patch: Partial<AppState>): void => app.setState(patch);
export function setSettings(patch: Partial<Settings>): void {
  const settings = { ...app.getState().settings, ...patch };
  app.setState({ settings });
  keepSettings(settings);
}
export const say = (message: Message | null): void => set({ message });
/** Problems in the reader's language: the first few, and how many more there are. */
export function lines(issues: readonly Issue[], plan: Plan | null, most = 8): string[] {
  const { lang } = app.getState().settings, more = issues.length - most;
  return [...issues.slice(0, most), ...(more > 0 ? [{ code: 'more-problems', level: 'warning', ids: [], data: { count: more } } satisfies Issue] : [])].map(i => explain(i, plan, lang));
}

export function setMode(mode: ViewMode): void {
  set({ mode, placing: null, tool: null, welcome: false, ...(mode === 'walk' ? { tab: null } : {}) });
  if (mode === 'walk') home.getState().select(null);
}

/** The name people see: their own, the name of the sample, or "My home". */
export function homeTitle(s: Pick<State, 'plan' | 'open'>): string {
  const { lang } = app.getState().settings;
  return s.plan.name || SAMPLES.find(x => x.id === s.open.sample)?.names[lang] || WORDS[lang].myHome;
}

// --- opening ---------------------------------------------------------------------------------------------------------

const opened = (lastHome: string): void => { setSettings({ lastHome }); set({ tool: null, placing: null, save: 'saved', ...(app.getState().mode === 'walk' ? { mode: 'orbit' } : {}) }); };

export function startSample(id: string): void { home.getState().openHome(openSample(id), { sample: id }); opened(`sample:${id}`); }

export function startNew(): void {
  const { plan, designs, pictures } = { plan: newHomePlan(), designs: [], pictures: {} };
  home.getState().openHome({ plan, designs, pictures });
  opened(home.getState().open.id);
  set({ mode: 'plan', tab: 'rooms', welcome: false });
}

export async function openStored(id: string): Promise<boolean> {
  if (id === home.getState().open.id) return true;
  const found = await loadHome(id).catch(() => null), w = words();
  if (!found) return false;
  if (!found.file) {
    say({ title: w.storedBroken, lines: lines(found.issues, null), action: { label: w.saveText, run: () => download('home.home.json', found.text, 'application/json') }, stays: true });
    return false;
  }
  showsHome(id, found.savedAt);
  home.getState().openHome(found.file, { id, active: found.active });
  opened(id);
  if (found.issues.length) say({ title: w.openedWith, lines: lines(found.issues, found.file.plan), stays: true });
  return true;
}

/** When somebody comes back to this tab: shows what another tab has made of the open home in the meantime. */
async function catchUp(): Promise<void> {
  const { open: { id }, revision } = home.getState();
  if (document.visibilityState !== 'visible' || app.getState().save !== 'saved' || !(await changedElsewhere(id))) return;
  const found = await loadHome(id), now = home.getState();
  // a change that was made in this very moment is not thrown away: saving it will notice the other version
  if (!found?.file || now.open.id !== id || now.revision !== revision) return;
  showsHome(id, found.savedAt);
  now.openHome(found.file, { id, active: found.active });
  set({ tool: null, placing: null });
  say({ title: words().newerShown });
}

export async function openFile(file: File): Promise<void> {
  const w = words();
  if (file.size > 60e6) { say({ title: w.notOpened, lines: [w.tooLarge], stays: true }); return; }
  const { file: read, issues, plan } = readHome(await file.text());
  if (!read) { say({ title: w.notOpened, lines: lines(issues.filter(i => i.level === 'error'), plan, 6), stays: true }); return; }
  home.getState().openHome(read);
  opened(home.getState().open.id);
  // an opened file is kept in the browser from the start
  home.setState({ revision: 1 });
  if (issues.length) say({ title: w.openedWith, lines: lines(issues, read.plan), stays: true });
}

export const saveFile = (): void => download(fileName(homeTitle(home.getState()), 'home.json'), writeHome(home.getState().homeFile()), 'application/json');

export async function deleteStored(id: string): Promise<void> {
  // in this order: opening another home writes the last change of this one, and only then it is deleted
  if (home.getState().open.id === id) startSample(FIRST);
  await forgetHome(id).catch(() => undefined);
  set({ homes: app.getState().homes + 1 });
}
export { listHomes };

/** What a link asks for counts once, when somebody arrives. Loading the page again then brings back their own home and language. */
function linkUsed(): void {
  const url = new URL(location.href), asked = ['home', 'lang'].filter(name => url.searchParams.has(name));
  if (!asked.length || !keepSettings(app.getState().settings)) return;
  asked.forEach(name => url.searchParams.delete(name));
  try { history.replaceState(history.state, '', url); } catch { /* not allowed here: the address stays as it is */ }
}

/** Opens what was open last time, and keeps saving from then on. Returns the way to stop it. */
export async function start(): Promise<() => void> {
  const last = app.getState().settings.lastHome, asked = new URLSearchParams(location.search).get('home');
  if (asked && SAMPLES.some(s => s.id === asked)) startSample(asked);
  else if (last?.startsWith('sample:') && SAMPLES.some(s => `sample:${s.id}` === last)) startSample(last.slice(7));
  else if (last && await openStored(last)) set({ welcome: false });
  linkUsed();
  const stop = autosave(home, (save, id, copy) => {
    if (save === 'saved' || copy) set({ homes: app.getState().homes + 1 });
    if (id !== home.getState().open.id) return;
    if (copy) { home.setState({ open: { id: copy } }); say({ title: words().copyKept, stays: true }); }
    set({ save: copy ? 'saved' : save });
    if (save === 'saved' || copy) setSettings({ lastHome: copy ?? id });
  });
  const back = (): void => { catchUp().catch(() => undefined); };
  window.addEventListener('focus', back); document.addEventListener('visibilitychange', back);
  return () => { stop(); window.removeEventListener('focus', back); document.removeEventListener('visibilitychange', back); };
}
