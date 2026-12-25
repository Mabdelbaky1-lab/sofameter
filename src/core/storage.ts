// Keeps homes in this browser (IndexedDB). A home is stored as the text of its file and read back by the same strict
// reader, so there is one format and one set of checks. Pictures and models lie beside it, once each.
import { KEYS } from './keys.ts';
import { readHome, usedPictures, writeHome, type HomeFile, type Pictures } from '../design/file.ts';
import { homeId } from '../ids.ts';
import type { Issue } from '../plan/types.ts';

export interface StoredHome { id: string; name: string; updatedAt: number; active: number; text: string }

const NAME = KEYS.homes, VERSION = 1;
let opened: Promise<IDBDatabase> | null = null;

function database(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('homes', { keyPath: 'id' });
      request.result.createObjectStore('pictures');
    };
    request.onsuccess = () => {
      // another tab with a newer version of the app may want to change the database
      request.result.onversionchange = () => { request.result.close(); opened = null; };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('The storage is in use by an older tab.'));
  });
  opened.catch(() => { opened = null; });
  return opened;
}

const answer = <T>(request: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
const finished = (t: IDBTransaction): Promise<void> => new Promise((resolve, reject) => { t.oncomplete = () => resolve(); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error); });

/** The time each home was saved, as far as this tab knows. A later time in the storage means that another tab has saved it. */
const seen = new Map<string, number>();
/** Tells the storage that this tab now shows a home as it was saved at this time (see loadHome). */
export const showsHome = (id: string, savedAt: number): void => { seen.set(id, savedAt); };
/** Thrown by saveHome() instead of writing over the changes of another tab. */
export class SavedElsewhere extends Error {}

const stored = async (t: IDBTransaction, id: string): Promise<StoredHome | undefined> => answer(t.objectStore('homes').get(id));

/** Has another tab saved this home after this tab has read or saved it? */
export async function changedElsewhere(id: string): Promise<boolean> {
  const there = await stored((await database()).transaction('homes'), id);
  return !!there && there.updatedAt > (seen.get(id) ?? 0);
}

export async function saveHome(id: string, file: HomeFile, active: number): Promise<void> {
  const db = await database(), t = db.transaction(['homes', 'pictures'], 'readwrite'), pictures = t.objectStore('pictures'), used = usedPictures(file.designs);
  const there = await stored(t, id), updatedAt = Math.max(Date.now(), (there?.updatedAt ?? 0) + 1);
  if (there && there.updatedAt > (seen.get(id) ?? 0)) throw new SavedElsewhere();
  // names are made from the content, so a picture that is there already never changes
  for (const p of used) if (file.pictures[p] && (await answer(pictures.getKey(p))) === undefined) pictures.put(file.pictures[p], p);
  t.objectStore('homes').put({ id, name: file.plan.name, updatedAt, active, text: writeHome({ ...file, pictures: {} }) } satisfies StoredHome);
  await finished(t);
  seen.set(id, updatedAt);
}

export type Loaded = { file: HomeFile; issues: Issue[]; active: number; savedAt: number } | { file: null; issues: Issue[]; text: string };

/** null when there is no such home. A home that cannot be read is given back as text and stays in the storage. */
export async function loadHome(id: string): Promise<Loaded | null> {
  const db = await database(), found = await stored(db.transaction('homes'), id);
  if (!found) return null;
  let value: unknown = found.text;
  try {
    const parsed = JSON.parse(found.text) as Record<string, unknown>, pictures: Pictures = {};
    for (const p of new Set(found.text.match(/"p-[a-z0-9]+"/g)?.map(m => m.slice(1, -1)) ?? [])) {
      const url: unknown = await answer(db.transaction('pictures').objectStore('pictures').get(p));
      if (typeof url === 'string') pictures[p] = url;
    }
    value = { ...parsed, pictures };
  } catch { /* readHome says what is wrong */ }
  const { file, issues } = readHome(value);
  return file ? { file, issues, active: found.active, savedAt: found.updatedAt } : { file: null, issues, text: found.text };
}

export async function listHomes(): Promise<Pick<StoredHome, 'id' | 'name' | 'updatedAt'>[]> {
  const all = (await answer((await database()).transaction('homes').objectStore('homes').getAll())) as StoredHome[];
  return all.map(({ id, name, updatedAt }) => ({ id, name, updatedAt })).sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Removes a home, and the pictures that no other home uses. */
export async function forgetHome(id: string): Promise<void> {
  const db = await database(), t = db.transaction(['homes', 'pictures'], 'readwrite'), homes = t.objectStore('homes'), pictures = t.objectStore('pictures');
  homes.delete(id);
  const [rest, names] = await Promise.all([answer(homes.getAll()) as Promise<StoredHome[]>, answer(pictures.getAllKeys())]);
  for (const name of names) if (!rest.some(h => h.text.includes(`"${String(name)}"`))) pictures.delete(name);
  await finished(t);
}

/** copied = another tab has changed the same home, so this tab's version was saved as a home of its own. */
export type SaveState = 'saved' | 'waiting' | 'failed' | 'copied';

/** What autosave() needs to know about the store of the open home. */
export interface Watched {
  getState: () => { open: { id: string; sample?: string; link?: boolean }; revision: number; designs: { id: string }[]; active: string; homeFile: () => HomeFile };
  subscribe: (run: () => void) => () => void;
}

/** Saves the open home shortly after every change, and at once when another home is opened or the page is left.
 *  Reports the state together with the id of the home it is about; `copy` is the id of the new home after "copied",
 *  and the app has to go on with that one. Returns the way to stop it. */
export function autosave(store: Watched, report: (state: SaveState, id: string, copy?: string) => void, delay = 700, save = saveHome): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined, last = { id: store.getState().open.id, revision: store.getState().revision };
  type Change = { id: string; file: HomeFile; active: number };
  let pending: Change | null = null, running: Promise<void> | null = null;
  /** Written one after the other: with a slow storage two at the same time could both make a copy of the same home. */
  const queue: Change[] = [];
  const writeOne = async (p: Change): Promise<void> => {
    try { await save(p.id, p.file, p.active); if (!pending && !queue.length) report('saved', p.id); } catch (e) {
      const copy = e instanceof SavedElsewhere && homeId();
      if (copy && (await save(copy, p.file, p.active).then(() => true, () => false))) {
        // what came in while this was being written belongs to the copy
        for (const newer of [...queue, pending]) if (newer?.id === p.id) newer.id = copy;
        report('copied', p.id, copy);
      } else { if (!queue.length) pending ??= p; report('failed', p.id); }
    }
  };
  const writeAll = async (): Promise<void> => { for (let p = queue.shift(); p; p = queue.shift()) await writeOne(p); };
  /** Starts at once when nothing is being written, so that it still happens when the page is left. */
  const write = (): void => {
    clearTimeout(timer);
    if (pending) queue.push(pending);
    pending = null;
    running ??= writeAll().finally(() => { running = null; });
  };
  const stop = store.subscribe(() => {
    const s = store.getState();
    if (s.open.id === last.id && s.revision === last.revision) return;
    // the home that was open until now: its last change is not lost
    if (s.open.id !== last.id) write();
    last = { id: s.open.id, revision: s.revision };
    // a home that was just opened has no change yet, a sample is only kept once somebody has changed it, and a home from a link never
    if (!s.revision || s.open.sample || s.open.link) return;
    pending = { id: s.open.id, file: s.homeFile(), active: Math.max(0, s.designs.findIndex(d => d.id === s.active)) };
    report('waiting', s.open.id);
    clearTimeout(timer);
    timer = setTimeout(write, delay);
  });
  const hidden = (): void => { if (document.visibilityState === 'hidden') write(); };
  const page = typeof document !== 'undefined';
  if (page) { document.addEventListener('visibilitychange', hidden); window.addEventListener('pagehide', write); }
  return () => { stop(); clearTimeout(timer); if (page) { document.removeEventListener('visibilitychange', hidden); window.removeEventListener('pagehide', write); } };
}
