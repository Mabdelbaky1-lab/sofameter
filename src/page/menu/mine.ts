// The homes of this person, as the menu lists them. The list is always ready, so the menu is complete in the moment it opens. It
// also holds the homes that this browser could not keep, because its storage is full or a private window allows none. Those stay
// here as long as the tab is open, so whoever opens another home loses nothing.
import { createStore } from 'zustand/vanilla';
import type { HomeFile } from '../../design/file.ts';
import { myHomes, openStored, removeHome } from '../homes.ts';
import { go, home, page, setSettings, tell } from '../state.ts';

export interface Listed {
  id: string;
  /** '' as long as nobody has named it. */
  name: string;
  /** Milliseconds, the last change. */
  changedAt: number;
  /** unsaved: only in this tab. new: it is open, and nothing is drawn yet. */
  state: 'kept' | 'unsaved' | 'new';
}

/** The open home comes first, then the one that was changed last. */
export const mine = createStore<{ all: Listed[] }>(() => ({ all: [] }));

/** What the storage has said last. */
let stored: Awaited<ReturnType<typeof myHomes>> = [];
const held = new Map<string, { file: HomeFile; active: number; changedAt: number }>();
/** Removed a moment ago, with "Undo" still on the screen. */
const removed = new Set<string>();
/** When the open home was changed last, or opened. */
let changedAt = Date.now();

function list(): void {
  const all = new Map<string, Listed>(stored.map(({ id, name, updatedAt }) => [id, { id, name, changedAt: updatedAt, state: 'kept' }]));
  for (const [id, h] of held) all.set(id, { id, name: h.file.plan.name, changedAt: h.changedAt, state: 'unsaved' });
  const { open: { id, sample, link }, plan: { name }, revision } = home.getState(), { saved, settings: { lastHome } } = page.getState();
  if (!sample && !link && (revision || !all.has(id))) all.set(id, { id, name, changedAt, state: saved === 'failed' ? 'unsaved' : revision || lastHome === id ? 'kept' : 'new' });
  mine.setState({ all: [...all.values()].filter(h => !removed.has(h.id)).sort((a, b) => Number(b.id === id) - Number(a.id === id) || b.changedAt - a.changedAt) });
}

/** Asks the storage again: another tab may have changed something. */
export async function lookAgain(): Promise<void> {
  stored = await myHomes();
  // what is kept after all needs no place here any more
  for (const { id, updatedAt } of stored) if (updatedAt >= (held.get(id)?.changedAt ?? Infinity)) held.delete(id);
  list();
}

home.subscribe((now, before) => {
  const other = now.open.id !== before.open.id;
  if (!other && now.revision === before.revision && now.open === before.open) return;
  const last = changedAt;
  changedAt = Date.now();
  // Opening a home begins a new list of steps. Without that it is the same home, which got another name in the storage, because
  // another tab had changed it, too.
  if (other && now.past !== before.past) left(before, last);
  list();
});
page.subscribe((now, before) => { if (now.homes !== before.homes) void lookAgain(); else if (now.saved !== before.saved) list(); });
window.addEventListener('beforeunload', e => {
  if (page.getState().saved === 'failed' || [...held.keys()].some(id => !removed.has(id))) e.preventDefault();
});

/** Another home was opened. The one before stays here if it is not kept. */
function left({ plan, designs, pictures, active, open, revision }: ReturnType<typeof home.getState>, at: number): void {
  if (revision && !open.sample && !open.link && page.getState().saved !== 'saved') {
    held.set(open.id, { file: { plan, designs, pictures }, active: designs.findIndex(d => d.id === active), changedAt: at });
  }
  // The bar must not call the next home unsaved. homes.ts takes care of that, but samples and empty homes are opened in state.ts,
  // which leaves the words of the home before.
  page.setState(s => ({ saved: 'saved', homes: s.homes + 1 }));
  // "Undo" after removing opens what the storage has, and this version is newer
  const { id } = home.getState().open;
  if (held.has(id)) queueMicrotask(() => { void openMine(id); });
}

/** false: it cannot be read, and the page has said so. */
export async function openMine(id: string): Promise<boolean> {
  const found = held.get(id);
  if (!found) return openStored(id);
  held.delete(id);
  home.getState().openHome(found.file, { id, active: found.active });
  go(found.file.plan.rooms.length ? 'furnish' : 'draw');
  // that counts as a change, so saving is tried again. Until it has worked, the bar says "Not saved"
  home.setState({ revision: 1 });
  page.setState({ saved: 'failed' });
  return true;
}

const written = (): Promise<void> => new Promise(done => {
  if (page.getState().saved !== 'waiting') { done(); return; }
  const stop = page.subscribe(({ saved }) => { if (saved !== 'waiting') { stop(); done(); } });
});

/** The home leaves the list at once. It is forgotten when the message with "Undo" is gone. */
export async function removeMine(id: string, name: string): Promise<void> {
  const wasOpen = home.getState().open.id === id;
  removed.add(id);
  list();
  // its last change may still be on the way, and the storage has to know a home before it can forget it
  await written();
  await lookAgain();
  const isKept = stored.some(h => h.id === id);
  if (wasOpen) {
    const [next] = mine.getState().all;
    if (!next || !(await openMine(next.id))) { setSettings({ lastHome: null }); go('first'); }
  }
  if (isKept) await removeHome(id, name);
  const { message: theirs } = page.getState();
  const bringBack = (): void => {
    removed.delete(id);
    if (isKept) theirs?.button?.run();
    list();
    if (wasOpen) void openMine(id);
  };
  const forget = (): void => { held.delete(id); removed.delete(id); if (isKept) theirs?.gone?.(); };
  const message = { key: 'menu.removed', values: { name }, tone: 'said', focus: true, button: { key: 'bar.undo', run: bringBack }, gone: forget } as const;
  // in place of the message of removeHome(), which has to go on waiting: tell() would call that one gone
  if (isKept) page.setState({ message }); else tell(message);
}
