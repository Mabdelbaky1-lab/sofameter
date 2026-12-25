import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { HomeFile } from '../design/file.ts';
import { setHome } from '../plan/edit.ts';
import { twoRooms } from '../plan/testing.ts';
import { SavedElsewhere, autosave } from './storage.ts';
import { createHomeStore, freshItem } from './store.ts';

const empty = (): HomeFile => ({ plan: twoRooms(), designs: [], pictures: {} });
const pause = (ms: number) => new Promise(done => setTimeout(done, ms));

/** A store with a storage that only writes things down. */
function watched(sample?: string) {
  const store = createHomeStore(empty(), { id: 'one', sample }), kept: [string, string, number][] = [], said: string[] = [], broken = { now: false };
  const stop = autosave(store, (state, id) => said.push(`${state} ${id}`), 20, async (id, file) => { if (broken.now) throw new Error('full'); kept.push([id, file.plan.name, file.designs[0].furniture.length]); });
  return { store, s: store.getState, kept, said, broken, stop };
}
const name = (w: ReturnType<typeof watched>, text: string) => w.s().editPlan(setHome(w.s().plan, { name: text }));

test('many changes in a row are written once, with the last state', async () => {
  const w = watched();
  for (const n of ['a', 'ab', 'abc']) name(w, n);
  assert.deepEqual(w.kept, []);
  await pause(60);
  assert.deepEqual(w.kept, [['one', 'abc', 0]]);
  assert.equal(w.said.at(-1), 'saved one');
  w.s().undo(); await pause(60);
  assert.equal(w.kept.length, 2, 'undo is a change too');
  w.stop(); name(w, 'x'); await pause(60);
  assert.equal(w.kept.length, 2, 'nothing is written after the stop');
});

test('the last change is not lost when another home is opened at once', async () => {
  const w = watched();
  name(w, 'quick');
  w.s().openHome(empty(), { id: 'two' });
  await pause(60);
  assert.deepEqual(w.kept, [['one', 'quick', 0]], 'the first home is written, the second has no change yet');
  w.s().addFurniture({ ...freshItem('armchair')!, position: [1, 0, 1] });
  await pause(60);
  assert.deepEqual(w.kept[1], ['two', 'Test', 1]);
  w.stop();
});

test('a sample is kept from the first real change on; doors alone do not count', async () => {
  const w = watched('family');
  w.s().toggleDoor('between'); await pause(60);
  assert.deepEqual(w.kept, []);
  name(w, 'mine'); await pause(60);
  assert.deepEqual(w.kept, [['one', 'mine', 0]]);
  w.stop();
});

test('what another tab has saved is not written over: this version becomes a home of its own', async () => {
  const store = createHomeStore(empty(), { id: 'one' }), begun: string[] = [], kept: string[] = [], said: string[] = [];
  let copyId = '', open = (): void => undefined;
  // a slow storage: nothing is written before the test allows it
  const slow = new Promise<void>(done => { open = done; }), until = async (ready: () => boolean) => { for (let i = 0; i < 1000 && !ready(); i++) await pause(5); assert.ok(ready()); };
  const stop = autosave(store, (state, id, copy) => { said.push(state); if (copy) { copyId = copy; assert.equal(id, 'one'); store.setState({ open: { id: copy } }); } }, 20,
    async (id, file) => { begun.push(id); await slow; if (id === 'one') throw new SavedElsewhere(); kept.push(`${id} ${file.plan.name}`); });
  store.getState().editPlan(setHome(store.getState().plan, { name: 'mine' }));
  await until(() => begun.length > 0);
  // one more change while the first one is being written, and time enough to begin with it
  store.getState().editPlan(setHome(store.getState().plan, { name: 'mine too' }));
  await pause(80);
  assert.deepEqual(begun, ['one'], 'one after the other');
  open();
  await until(() => said.at(-1) === 'saved');
  assert.ok(copyId && copyId !== 'one'); assert.deepEqual(new Set(kept.map(k => k.split(' ')[0])), new Set([copyId]), 'one copy, not two');
  assert.equal(kept[0], `${copyId} mine`); assert.equal(kept.at(-1), `${copyId} mine too`);
  assert.equal(said.filter(s => s === 'copied').length, 1);
  stop();
});

test('a full storage is reported, and the next change tries again', async () => {
  const w = watched();
  w.broken.now = true; name(w, 'a'); await pause(60);
  assert.equal(w.said.at(-1), 'failed one');
  w.broken.now = false; name(w, 'b'); await pause(60);
  assert.deepEqual(w.kept, [['one', 'b', 0]]); assert.equal(w.said.at(-1), 'saved one');
  w.stop();
});

test('a home from a link is never written into the storage; a copy of it is', async () => {
  const w = watched();
  w.s().openHome(empty(), { link: true });
  w.s().setLight('night'); w.s().toggleDoor('between'); name(w, 'not mine'); await pause(60);
  assert.deepEqual(w.kept, []);
  w.s().openHome(w.s().homeFile(), { id: 'copy' }); name(w, 'mine'); await pause(60);
  assert.deepEqual(w.kept, [['copy', 'mine', 0]]);
  w.stop();
});
