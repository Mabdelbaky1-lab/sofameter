import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../testing.ts';
import { mine, openMine, removeMine } from './mine.ts';
import { answer, go, home, openEmpty, openSampleHome, page, tell } from '../state.ts';
import type { HomeFile } from '../../design/file.ts';
import { emptyDesign } from '../../design/types.ts';
import { twoRooms } from '../../plan/testing.ts';

// Node has no storage for homes, so everything here happens as in a private window that allows none.
const fileOf = (name: string): HomeFile => ({ plan: { ...twoRooms(), name }, designs: [emptyDesign('a', ''), emptyDesign('b', '')], pictures: {} });
const rename = (name: string): void => { const h = home.getState(); h.setPlan({ ...h.plan, name }); };
/** A home that somebody has changed, and that the browser could not keep. */
const unsaved = (id: string, name: string): void => { home.getState().openHome(fileOf('Before'), { id, active: 1 }); rename(name); page.setState({ saved: 'failed' }); };
const all = () => mine.getState().all, names = (): string[] => all().map(h => h.name);
const clock = (): Promise<void> => new Promise(done => { setTimeout(done, 3); });
const asks = (): boolean => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };

/** Every test begins with a sample and no home of one's own. */
const begin = async (): Promise<void> => {
  openSampleHome('studio');
  for (const h of all()) { await removeMine(h.id, h.name); tell(null); }
  openSampleHome('studio');
};

test('a home that could not be kept is still there after another one was opened, with its last change', async () => {
  await begin();
  unsaved('one', 'One'); const changed = Date.now(); await clock(); unsaved('two', 'Two');
  assert.ok(all().find(h => h.id === 'one')!.changedAt <= changed, 'the time of its last change, not of leaving it');
  assert.deepEqual(all().map(h => [h.id, h.name, h.state]), [['two', 'Two', 'unsaved'], ['one', 'One', 'unsaved']], 'the open one comes first');
  assert.equal(await openMine('one'), true);
  const s = home.getState();
  assert.equal(s.open.id, 'one'); assert.equal(s.plan.name, 'One'); assert.equal(s.active, 'b', 'the design that was shown'); assert.equal(page.getState().place, 'furnish');
  assert.equal(s.revision, 1, 'saving is tried again'); assert.equal(page.getState().saved, 'failed', 'until that has worked, nobody may think that it is kept');
  assert.deepEqual(all().map(h => h.id).sort(), ['one', 'two']);
});

test('nothing is held that is kept, or that nobody has changed, or that belongs to somebody else', async () => {
  await begin();
  home.getState().openHome(fileOf('Kept'), { id: 'kept' }); rename('Kept again'); page.setState({ saved: 'saved' }); openSampleHome('studio');
  assert.deepEqual(names(), []);
  home.getState().openHome(fileOf('Only looked at'), { id: 'looked' }); page.setState({ saved: 'failed' }); openSampleHome('studio');
  assert.deepEqual(names(), []);
  // in these two the light and the doors work, but that makes them nobody's own
  home.getState().openHome(fileOf('Of a friend'), { link: true }); home.getState().setLight('night'); page.setState({ saved: 'waiting' }); openSampleHome('studio');
  assert.deepEqual(names(), []);
  home.getState().setLight('day'); page.setState({ saved: 'waiting' }); openSampleHome('family');
  assert.deepEqual(names(), []);
});

test('a change of the last second is held, too, until it is written', async () => {
  await begin();
  home.getState().openHome(fileOf('Before'), { id: 'quick' }); rename('Quick'); page.setState({ saved: 'waiting' });
  openSampleHome('studio');
  assert.deepEqual(names(), ['Quick']);
});

test('a home that nobody has changed is never called unsaved, whatever happened to the one before', async () => {
  await begin();
  unsaved('one', 'One'); openSampleHome('studio'); assert.equal(page.getState().saved, 'saved');
  unsaved('one', 'One'); openEmpty(); assert.equal(page.getState().saved, 'saved');
  unsaved('one', 'One'); go('first'); assert.equal(page.getState().saved, 'saved');
});

test('the open home is on the list from the start, but an empty one has nothing to remove', async () => {
  await begin();
  openEmpty(); assert.deepEqual(all().map(h => h.state), ['new']);
  rename('Drawn'); page.setState({ saved: 'waiting' }); assert.deepEqual(all().map(h => [h.name, h.state]), [['Drawn', 'kept']]);
  openSampleHome('studio'); page.setState({ saved: 'saved' });
});

test('another name in the storage is no other home: two tabs had changed the same one', async () => {
  await begin();
  home.getState().openHome(fileOf('Before'), { id: 'first' }); rename('Same home'); page.setState({ saved: 'waiting' });
  home.setState({ open: { id: 'copy' } });
  assert.deepEqual(all().map(h => h.id), ['copy']);
});

test('what is removed leaves the list at once, comes back with "Undo", and is forgotten when the message is gone', async () => {
  await begin();
  unsaved('one', 'One'); await clock(); unsaved('two', 'Two');
  await removeMine('one', 'One'); assert.deepEqual(names(), ['Two']);
  const said = page.getState().message; assert.deepEqual([said?.key, said?.values?.name, said?.button?.key, said?.focus], ['menu.removed', 'One', 'bar.undo', true]);
  answer(); assert.deepEqual(names(), ['Two', 'One']); assert.equal(home.getState().open.id, 'two', 'the open home stays');

  await removeMine('two', 'Two'); assert.equal(home.getState().open.id, 'one', 'the next one opens'); assert.deepEqual(names(), ['One']);
  answer(); await clock(); assert.equal(home.getState().plan.name, 'Two', 'and "Undo" opens the removed one again');
  await removeMine('one', 'One'); tell(null); assert.deepEqual(names(), ['Two']);
  await removeMine('two', 'Two'); assert.equal(page.getState().place, 'first', 'no other home is left'); tell(null); assert.deepEqual(names(), []);
});

test('the browser asks before the tab is closed, but only as long as something would be lost', async () => {
  await begin();
  assert.equal(asks(), false);
  unsaved('one', 'One'); assert.equal(asks(), true); openSampleHome('studio'); assert.equal(asks(), true, 'it is not open any more, but still only here');
  await removeMine('one', 'One'); assert.equal(asks(), false, 'somebody did not want it any more'); tell(null); assert.equal(asks(), false);
});
