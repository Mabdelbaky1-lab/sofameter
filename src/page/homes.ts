// The homes on this device: opening, keeping and removing them, plan files, and homes that come in a link.
// Everything here needs a browser. The open home itself lives in core/store.ts.
import { autosave, changedElsewhere, forgetHome, listHomes, loadHome, showsHome, type SaveState, type StoredHome } from '../core/storage.ts';
import { KEYS } from '../core/keys.ts';
import { keepSettings } from '../core/settings.ts';
import { readHome, writeHome, type HomeFile } from '../design/file.ts';
import { download, fileName } from '../export/download.ts';
import type { Issue, Plan } from '../plan/types.ts';
import { SAMPLES } from '../samples/index.ts';
import { go, home, homeTitle, openSampleHome, page, setSettings, tell, tellIncomplete } from './state.ts';

/** Larger files are not even read. */
const FILE_MOST = 60e6;

// --- opening -----------------------------------------------------------------------------------------------------------

/** A part of the page that few visits need, and that is only loaded then. null: it did not arrive, and the page has said so. */
const arrived = <Part>(part: Promise<Part>): Promise<Part | null> => part.catch(() => { tellIncomplete(); return null; });

/** Problems of a plan in words. */
const inWords = async (issues: readonly Issue[], plan: Plan | null): Promise<string[]> => (issues.length && (await arrived(import('./change.ts')))?.sentences(issues, plan)) || [];

/** Shows a home of one's own: to furnish it, or to draw it when there is no room yet. */
async function show(file: HomeFile, issues: readonly Issue[], from: { id?: string; active?: number } = {}): Promise<void> {
  home.getState().openHome(file, from);
  page.setState({ saved: 'saved' });
  go(file.plan.rooms.length ? 'furnish' : 'draw');
  const words = await inWords(issues, file.plan);
  if (words.length) tell({ key: 'open.changed', values: { list: words.join(' ') }, tone: 'said' });
}

/** false: there is no such home, or it cannot be read. */
export async function openStored(id: string): Promise<boolean> {
  const found = await loadHome(id).catch(() => null);
  if (!found) return false;
  if (!found.file) {
    const { text } = found;
    tell({ key: 'error.stored', tone: 'wrong', button: { key: 'error.stored.save', run: () => { download('home.home.json', text, 'application/json'); } } });
    return false;
  }
  showsHome(id, found.savedAt);
  await show(found.file, found.issues, { id, active: found.active });
  setSettings({ lastHome: id });
  return true;
}

export async function openFile(file: File): Promise<void> {
  const tooBig: Issue = { code: 'too-big', level: 'error', ids: [], data: { size: Math.round(file.size / 1e6), max: FILE_MOST / 1e6 } };
  const { file: read, issues, plan } = file.size > FILE_MOST ? { file: null, issues: [tooBig], plan: null } : readHome(await file.text());
  if (!read) { await notOpened(issues, plan); return; }
  // whoever has chosen a wrong file before is told so no longer
  if (page.getState().message?.tone === 'wrong') tell(null);
  await show(read, issues);
  // an opened file is kept on this device from the start
  home.setState({ revision: 1 });
}

async function notOpened(issues: readonly Issue[], plan: Plan | null): Promise<void> {
  const errors = issues.filter(i => i.level === 'error'), foreign = errors.some(i => i.code === 'not-json' || i.code === 'not-a-plan');
  if (errors.some(i => i.code === 'newer-version')) tell({ key: 'error.newer', tone: 'wrong' });
  else tell({ key: 'error.file', ...(foreign ? {} : { lines: await inWords(errors, plan) }), tone: 'wrong' });
}

/** Opens the home that lies inside the address. false: there is none. */
async function openAddress(): Promise<boolean> {
  if (!location.hash) return false;
  // whoever comes without a link does not wait for what reads one
  const found = await (await arrived(import('../link/home-link.ts')))?.openLink(location.hash);
  if (!found) return false;
  if ('problem' in found) {
    if (found.problem !== 'none') tell({ key: ({ broken: 'shared.broken', newer: 'shared.newer', 'old-browser': 'shared.old' } as const)[found.problem], tone: 'wrong' });
    return false;
  }
  home.getState().openHome(found.file, { link: true });
  go('look');
  return true;
}

/** "Make my own copy": the home from the link becomes one of the homes on this device. */
export function keepShared(): void {
  const { homeFile, designs, active } = home.getState();
  void show(homeFile(), [], { active: designs.findIndex(d => d.id === active) });
  try { history.replaceState(history.state, '', location.pathname + location.search); } catch { /* not allowed here: the address stays as it is */ }
  // the page says that it is kept once it is, and offers a file, because the browser inside a messenger may forget it
  const stop = page.subscribe(({ saved }) => {
    if (saved === 'waiting') return;
    stop();
    if (saved === 'saved') tell({ key: 'bar.saved', tone: 'said', button: { key: 'save.file', run: saveFile } });
  });
  page.setState({ saved: 'waiting' });
  home.setState({ revision: 1 });
}

export function saveFile(): void {
  const s = home.getState();
  download(fileName(homeTitle(s, page.getState().settings.lang), 'home.json'), writeHome(s.homeFile()), 'application/json');
  tell({ key: 'save.done', tone: 'said' });
}

// --- the list of homes ---------------------------------------------------------------------------------------------------

/**
 * Homes that were removed a moment ago. They are off the list, but only forgotten when the button "Undo" is gone. It is written down
 * for all tabs, so that a home does not come back when somebody closes the page before that.
 */
const LEAVING = `${KEYS.homes}-leaving`;
const leaving = (): string[] => { try { return (localStorage.getItem(LEAVING) ?? '').split(' ').filter(Boolean); } catch { return []; } };
const mark = (id: string, leaves: boolean): void => {
  const others = leaving().filter(other => other !== id);
  try { localStorage.setItem(LEAVING, [...others, ...(leaves ? [id] : [])].join(' ')); } catch { /* not allowed here: the home stays */ }
};
/** Milliseconds. Longer than a tab that was open at the same time offers "Undo". */
const PATIENCE = 15000;

/** Only what is still on that list: another tab may have gone on with the home. */
async function forget(id: string): Promise<void> {
  if (!leaving().includes(id)) return;
  try { await forgetHome(id); mark(id, false); } catch { /* the next start tries again */ }
  listChanged();
}

const listChanged = (): void => { page.setState(s => ({ homes: s.homes + 1 })); };

/** The homes on this device, the one that was changed last first. Ask again when `homes` in the state of the page has counted up. */
export async function myHomes(): Promise<Pick<StoredHome, 'id' | 'name' | 'updatedAt'>[]> {
  const all = await listHomes().catch(() => []), gone = leaving();
  return all.filter(h => !gone.includes(h.id));
}

export async function removeHome(id: string, name: string): Promise<void> {
  const wasOpen = home.getState().open.id === id;
  mark(id, true);
  if (wasOpen) {
    const [next] = await myHomes();
    if (!next || !(await openStored(next.id))) { setSettings({ lastHome: null }); go('first'); }
  }
  listChanged();
  const bringBack = (): void => { mark(id, false); listChanged(); if (wasOpen) void openStored(id); };
  tell({ key: 'menu.removed', values: { name }, tone: 'said', focus: true, button: { key: 'bar.undo', run: bringBack }, gone: () => { void forget(id); } });
}

// --- keeping ----------------------------------------------------------------------------------------------------------------

let complained = false;

function kept(saved: SaveState, id: string, copy?: string): void {
  const { open } = home.getState(), { lastHome } = page.getState().settings, isOpen = id === open.id, done = saved === 'saved' || !!copy;
  // it was removed in another tab, and somebody has gone on with it here
  if (done && isOpen && leaving().includes(id)) mark(id, false);
  if (done) listChanged();
  if (isOpen) {
    if (copy) { home.setState({ open: { id: copy } }); tell({ key: 'tabs.copy', tone: 'said' }); }
    if (saved === 'failed' && !complained) { complained = true; tell({ key: 'error.storage', tone: 'wrong', button: { key: 'save.file', run: saveFile } }); }
    page.setState({ saved: copy ? 'saved' : saved });
  }
  // The last change of a home is often written after somebody has left it. It is opened the next time, unless they went on with another one.
  if (done && (isOpen || (lastHome !== open.id && !leaving().includes(id)))) setSettings({ lastHome: copy ?? id });
}

/** Somebody comes back to this tab: shows what another tab has made of the open home in the meantime. */
async function catchUp(): Promise<void> {
  const { open: { id }, revision } = home.getState();
  if (document.visibilityState !== 'visible' || page.getState().saved !== 'saved' || !(await changedElsewhere(id))) return;
  const found = await loadHome(id), now = home.getState();
  // a change that was made in this very moment is not thrown away: saving it will notice the other version
  if (!found?.file || now.open.id !== id || now.revision !== revision) return;
  showsHome(id, found.savedAt);
  now.openHome(found.file, { id, active: found.active });
  tell({ key: 'tabs.newer', tone: 'said' });
}

/** What an address asks for counts once, when somebody arrives. Loading the page again then brings back their own home and language. */
function addressUsed(): void {
  const url = new URL(location.href), asked = ['home', 'lang'].filter(name => url.searchParams.has(name));
  if (!asked.length || !keepSettings(page.getState().settings)) return;
  asked.forEach(name => url.searchParams.delete(name));
  try { history.replaceState(history.state, '', url); } catch { /* not allowed here: the address stays as it is */ }
}

/** Opens what belongs on the screen first: the home in the address, a sample that was asked for, one's own home, or the first visit. */
export async function start(): Promise<void> {
  const asked = SAMPLES.find(s => s.id === new URLSearchParams(location.search).get('home')), { lastHome } = page.getState().settings;
  if (window.matchMedia('(prefers-color-scheme: dark)').matches) home.getState().setLight('evening');
  if (!(await openAddress())) {
    if (asked) openSampleHome(asked.id);
    else if (lastHome) await openStored(lastHome);
  }
  addressUsed();
  window.setTimeout(() => { for (const id of leaving()) void forget(id); }, PATIENCE);
  autosave(home, kept);
  const back = (): void => { catchUp().catch(() => undefined); };
  window.addEventListener('focus', back);
  document.addEventListener('visibilitychange', back);
  window.addEventListener('hashchange', () => { void openAddress(); });
}
