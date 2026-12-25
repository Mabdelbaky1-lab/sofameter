import assert from 'node:assert/strict';
import { test } from 'node:test';
import './testing.ts';
import { keepShared, openFile } from './homes.ts';
import { go, home, page, tell } from './state.ts';
import { emptyDesign } from '../design/types.ts';
import { writeHome } from '../design/file.ts';
import { twoRooms } from '../plan/testing.ts';

const text = writeHome({ plan: twoRooms(), designs: [emptyDesign('d', '')], pictures: {} });
const file = (content: string): File => new File([content], 'plan.home.json');
const said = () => page.getState().message;

test('a plan file is opened, shown and kept from the start', async () => {
  tell(null); go('first');
  await openFile(file(text));
  assert.equal(home.getState().plan.name, 'Test'); assert.equal(home.getState().open.sample, undefined); assert.equal(home.getState().revision, 1);
  assert.equal(page.getState().place, 'furnish'); assert.equal(said(), null);
});

test('a file that cannot be opened says what to do, and the open home stays', async () => {
  const { open } = home.getState();
  await openFile(file('a holiday picture')); assert.equal(said()?.key, 'error.file'); assert.equal(said()?.tone, 'wrong');
  await openFile(file(text.replace(/"version": \d+/, '"version": 99'))); assert.equal(said()?.key, 'error.newer');
  await openFile(file(text.replace('"kitchen"', '"cinema"'))); assert.equal(said()?.key, 'error.file'); assert.ok(said()?.lines?.length, 'a plan with a mistake says where it is');
  await openFile({ size: 61e6 } as File); assert.equal(said()?.key, 'error.file'); assert.match(said()?.lines?.[0] ?? '', /too big/);
  assert.equal(home.getState().open, open);
  await openFile(file(text)); assert.equal(said(), null, 'after the right file the old message is gone');
});

test('what a file brings along and the page does not know is named', async () => {
  const more = JSON.parse(text) as { designs: { furniture?: object[] }[] };
  more.designs = [{ furniture: [{ item: 'spaceship', at: [100, 100] }] }];
  await openFile(file(JSON.stringify(more)));
  assert.equal(said()?.key, 'open.changed'); assert.equal(said()?.tone, 'said'); assert.ok(String(said()?.values?.list).length > 10);
});

test('a home from a link becomes one of the own homes, and its long part leaves the address', () => {
  tell(null); history.replaceState(null, '', '/?x=1#h1.abc');
  home.getState().openHome({ plan: twoRooms(), designs: [emptyDesign('a', 'A'), emptyDesign('b', 'B')], pictures: {} }, { link: true, active: 1 });
  go('look');
  const { id } = home.getState().open;
  keepShared();
  const s = home.getState();
  assert.equal(s.open.link, undefined); assert.notEqual(s.open.id, id); assert.equal(s.design.name, 'B'); assert.equal(s.revision, 1, 'so that it is kept at once');
  assert.equal(location.hash, ''); assert.equal(location.search, '?x=1'); assert.equal(page.getState().place, 'furnish');
  assert.equal(said()?.key ?? null, null, 'nothing is promised before it is kept');
  page.setState({ saved: 'saved' }); assert.equal(said()?.key, 'bar.saved'); assert.equal(said()?.button?.key, 'save.file');
});
