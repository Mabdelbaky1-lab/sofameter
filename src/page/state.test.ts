import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kept, matches } from './testing.ts';
import { answer, go, home, homeTitle, openEmpty, openSampleHome, page, planBefore, redo, setSettings, showLive, smallUnit, take, takeBack, tell, tellUndo, undo, type Message } from './state.ts';
import { freshItem, newGesture } from '../core/store.ts';
import { addRoom, moveRoom, moveWall, remove, resizeRoom } from '../plan/edit.ts';
import { twoRooms } from '../plan/testing.ts';
import { emptyDesign } from '../design/types.ts';
import { SMALL } from '../scene/first.ts';

const said = (): Message | null => page.getState().message;
/** Two rooms side by side, as a home of one's own. */
function open(more: { link?: boolean } = {}): void {
  tell(null);
  home.getState().openHome({ plan: twoRooms(), designs: [emptyDesign('d', '')], pictures: {} }, more);
}

test('the page begins with the sample home of the first visit', () => {
  const s = page.getState();
  assert.equal(s.place, 'first'); assert.equal(home.getState().open.sample, 'courtyard'); assert.equal(s.open, null); assert.equal(s.message, null);
  assert.equal(homeTitle(home.getState(), 'en'), 'Small courtyard home'); assert.equal(homeTitle(home.getState(), 'ar'), 'بيت صغير بحوش');
  open();
  assert.equal(homeTitle(home.getState(), 'en'), 'Test');
  home.getState().setPlan({ ...home.getState().plan, name: '' });
  assert.equal(homeTitle(home.getState(), 'ar'), 'بيتي الجديد');
});

test('another place closes what was open and lets go of the selection', () => {
  open(); go('furnish');
  const seat = home.getState().addFurniture(freshItem('majlis')!), tried = home.getState().design.furniture.filter(f => f.id === seat);
  home.getState().select({ kind: 'surface', id: 'left.floor' });
  page.setState({ tried, open: 'menu', question: { item: null, name: null, size: { width: 0, depth: 0, height: 0 }, room: 'left' }, sized: { size: { width: 1, depth: 1, height: 1 }, room: 'left' }, majlisRoom: 'left' });
  go('draw');
  const { place, open: sheet, question, sized, majlisRoom, tried: still } = page.getState();
  assert.deepEqual({ place, sheet, question, sized, majlisRoom, still }, { place: 'draw', sheet: null, question: null, sized: null, majlisRoom: null, still: [] });
  assert.equal(home.getState().selection, null);
});

test('the still picture goes when the live one shows the same, and does not come back', () => {
  assert.equal(page.getState().still, 'stands');
  showLive(); assert.equal(page.getState().still, 'leaves');
  page.setState({ still: 'gone' }); showLive(); assert.equal(page.getState().still, 'gone');
});

test('the still picture only stands in for a live one that is not there yet', () => {
  open(); page.setState({ still: 'stands' }); go('walk'); go('first'); assert.equal(page.getState().still, 'stands');
  open(); page.setState({ picture: 'live' }); go('draw'); go('first'); assert.equal(page.getState().still, 'gone');
  page.setState({ picture: 'loading' });
});

test('without a room there is nothing to furnish and nowhere to walk', () => {
  openEmpty();
  assert.equal(page.getState().place, 'draw'); assert.equal(home.getState().plan.rooms.length, 0);
  assert.deepEqual([home.getState().plan.ceiling, home.getState().plan.walls], [300, { outer: 15, inner: 15 }]);
  for (const place of ['furnish', 'walk'] as const) { tell(null); go(place); assert.equal(page.getState().place, 'draw'); assert.equal(said()?.key, 'mode.first'); }
});

test('a home that is begun in the evening is an evening home', () => {
  openSampleHome('courtyard'); home.getState().setLight('evening');
  openEmpty();
  assert.equal(home.getState().design.lighting.time, 'evening');
  go('first'); assert.equal(home.getState().open.sample, 'courtyard'); assert.equal(home.getState().design.lighting.time, 'evening', 'the light stays when the first page is opened again');
  home.getState().setLight('day'); openSampleHome('family'); assert.equal(home.getState().design.lighting.time, 'day'); assert.equal(page.getState().place, 'furnish');
});

test('a home from a link can only be looked at and walked through', () => {
  open({ link: true });
  go('furnish'); assert.equal(page.getState().place, 'look');
  go('walk'); assert.equal(page.getState().place, 'walk');
  tell(null);
  assert.equal(take(resizeRoom(home.getState().plan, 'left', { width: 280 })).ok, false);
  assert.equal(said(), null, 'nothing was wrong with the change');
});

test('one message at a time, and only its own button keeps it from being gone', () => {
  let gone = 0, ran = 0;
  const message: Message = { key: 'menu.removed', values: { name: 'Test' }, tone: 'said', button: { key: 'bar.undo', run: () => { ran++; tell({ key: 'bar.undone', tone: 'said' }); } }, gone: () => { gone++; } };
  tell(message); tell({ key: 'save.done', tone: 'said' }); assert.equal(gone, 1); assert.equal(said()?.key, 'save.done');
  tell(message); tell(null); assert.equal(gone, 2);
  tell(message); answer(); assert.deepEqual([gone, ran], [2, 1]); assert.equal(said()?.key, 'bar.undone');
});

test('a change of the plan is taken over without a word', () => {
  open();
  const change = take(resizeRoom(home.getState().plan, 'left', { width: 280 }));
  assert.ok(change.ok); assert.equal(said(), null); assert.equal(home.getState().past.length, 1);
});

test('a refusal is said in words, and nothing changes', () => {
  open();
  const { plan } = home.getState();
  assert.equal(take(addRoom(plan, { use: 'other', corners: [[200, 100], [500, 100], [500, 200], [200, 200]] })).ok, false);
  assert.equal(said()?.key, 'draw.overlap'); assert.equal(said()?.tone, 'wrong');
  take(addRoom(plan, { use: 'other', corners: [[0, 400], [30, 400], [30, 700], [0, 700]] })); assert.equal(said()?.key, 'draw.small');
  take({ plan: { ...plan, doors: [...plan.doors, { ...plan.doors[0], id: 'twin' }] }, dropped: [] });
  assert.equal(said()?.key, 'error.plan'); assert.equal(said()?.lines?.length, 1); assert.match(said()?.lines?.[0] ?? '', /same place/);
  assert.equal(home.getState().plan, plan);
});

test('while a wall is dragged the words come and go with the trouble', () => {
  open();
  const { plan } = home.getState(), gesture = newGesture();
  take(moveRoom(plan, 'left', -20, 0), { gesture }); assert.equal(said(), null);
  take(moveRoom(plan, 'left', 100, 0), { gesture });
  const first = said(); assert.equal(first?.key, 'error.plan'); assert.match(first?.lines?.[0] ?? '', /overlap/);
  take(moveRoom(plan, 'left', 100, 0), { gesture }); assert.equal(said(), first, 'the same words are not said again');
  take(moveRoom(plan, 'left', -10, 0), { gesture }); assert.equal(said(), null);
  assert.equal(home.getState().past.length, 1);
  tell({ key: 'save.done', tone: 'said' }); take(moveRoom(plan, 'left', -5, 0), { gesture });
  assert.equal(said()?.key, 'save.done', 'what others say stays');
});

test('every step of a pull is worked out from the plan as it was when the pull began', () => {
  open();
  const { plan } = home.getState(), gesture = newGesture();
  assert.equal(planBefore(gesture), plan);
  take(resizeRoom(planBefore(gesture), 'left', { width: 250 }), { gesture });
  assert.notEqual(home.getState().plan, plan); assert.equal(planBefore(gesture), plan, 'still the one from the beginning');
  take(resizeRoom(planBefore(gesture), 'left', { width: 300 }), { gesture });
  assert.deepEqual(home.getState().plan.rooms, plan.rooms, 'pulled out and back again, everything is as before');
  assert.equal(planBefore(newGesture()), home.getState().plan, 'the next pull begins with what is there now');
});

test('what was removed can be brought back with one button, until the next step', () => {
  open(); home.getState().setPlan({ ...home.getState().plan, checks: [] });
  const { plan } = home.getState();
  take(remove(plan, ['left']), { removed: 'Kitchen' });
  assert.equal(said()?.key, 'draw.removed'); assert.deepEqual(said()?.values, { name: 'Kitchen' }); assert.equal(said()?.button?.key, 'bar.undo'); assert.ok(said()?.focus);
  assert.equal(said()?.lines?.length, 1, 'the window and the door of the room');
  answer(); assert.equal(home.getState().plan, plan); assert.equal(said(), null);
  take(remove(plan, ['between']), { removed: 'Door' }); assert.equal(said()?.key, 'draw.gone'); assert.equal(said()?.lines, undefined);
  home.getState().setLight('evening'); assert.equal(said(), null, 'the button would take back another step');
});

test('a wall that takes its window along says so, and also what stands outside now', () => {
  open();
  const plan = { ...home.getState().plan, windows: [{ id: 'small', from: [200, 0] as [number, number], to: [290, 0] as [number, number], sill: 90, top: 210 }] };
  assert.ok(home.getState().setPlan(plan).ok);
  const edit = moveWall(plan, 'left', 1, -240);
  assert.deepEqual(edit.dropped, ['small'], 'the example must lose its window');
  take(edit); assert.equal(said()?.key, 'draw.dropped'); assert.equal(said()?.button?.key, 'bar.undo'); assert.equal(said()?.lines, undefined); assert.equal(said()?.second, undefined);
  answer();
  home.getState().addFurniture({ ...freshItem('sofa-2')!, position: [1.5, 0, 1.2] });
  take(moveWall(plan, 'left', 3, 220)); assert.equal(home.getState().misfits.length, 1, 'the sofa of the example must be too long for the room now');
  assert.equal(said()?.key, 'draw.dropped'); assert.match(said()?.lines?.join(' ') ?? '', /without a room: 1/);
  assert.equal(said()?.button?.key, 'bar.undo'); assert.equal(said()?.second?.key, 'furnish.bring');
});

test('pieces that lost their room can be brought in', () => {
  open();
  const chair = freshItem('dining-chair')!;
  home.getState().addFurniture({ ...chair, position: [1.5, 0, 1.2] });
  take(remove(home.getState().plan, ['left']), { removed: 'Kitchen' });
  assert.equal(said()?.key, 'draw.removed'); assert.match(said()?.lines?.join(' ') ?? '', /without a room: 1/); assert.equal(said()?.second?.key, 'furnish.bring');
  said()!.second!.run(); assert.deepEqual(home.getState().misfits, []);
});

test('undo and redo are said aloud, and a gesture that was broken off never happened', () => {
  open(); page.setState({ heard: null });
  const { plan } = home.getState();
  undo(); assert.equal(page.getState().heard, null, 'there was nothing to take back');
  take(resizeRoom(plan, 'left', { width: 280 }));
  undo(); assert.equal(page.getState().heard?.key, 'bar.undone'); redo(); assert.equal(page.getState().heard?.key, 'bar.redone');
  undo(); const count = page.getState().heard!.count; redo(); undo(); assert.ok(page.getState().heard!.count > count, 'the same words twice are two sentences');
  const gesture = newGesture();
  take(resizeRoom(plan, 'left', { width: 260 }), { gesture }); takeBack(gesture);
  assert.equal(home.getState().plan, plan); assert.equal(home.getState().future.length, 0);
  take(resizeRoom(plan, 'left', { width: 270 })); takeBack(gesture); assert.notEqual(home.getState().plan, plan, 'only its own gesture');
});

test('whoever removes something in another way shows the same strip with "Undo"', () => {
  open(); const id = home.getState().addFurniture({ ...freshItem('dining-chair')!, position: [1.5, 0, 1.2] });
  home.getState().removeFurniture([id]); tellUndo({ key: 'furnish.removed', values: { name: 'Chair' } });
  answer(); assert.equal(home.getState().design.furniture.length, 1);
});

test('whoever thinks in metres reads small things in centimetres, and any other unit counts for everything', () => {
  for (const [chosen, small] of [['m', 'cm'], ['cm', 'cm'], ['mm', 'mm']] as const) { setSettings({ units: chosen }); assert.equal(smallUnit(page.getState()), small); }
});

test('settings are kept, and the size of the window is known', () => {
  setSettings({ units: 'cm' }); assert.equal(page.getState().settings.units, 'cm'); assert.match([...kept.values()].join(), /"units":"cm"/);
  assert.equal(page.getState().small, false); matches(SMALL, true); assert.equal(page.getState().small, true); matches(SMALL, false);
  assert.equal(page.getState().touch, false); matches('(pointer: coarse)', true); assert.equal(page.getState().touch, true); matches('(pointer: coarse)', false);
  assert.equal(page.getState().calm, false); matches('(prefers-reduced-motion: reduce)', true); assert.equal(page.getState().calm, true); matches('(prefers-reduced-motion: reduce)', false);
});

test('without a 3D picture nobody can walk, and the page says why', () => {
  open(); go('furnish');
  page.setState({ picture: 'none' }); go('walk');
  assert.equal(page.getState().place, 'furnish'); assert.equal(said()?.key, 'error.webgl'); assert.equal(said()?.tone, 'wrong');
  page.setState({ picture: 'failed' }); go('walk');
  assert.equal(page.getState().place, 'furnish'); assert.equal(said()?.key, 'error.picture'); assert.equal(said()?.button?.key, 'error.again', 'the next try may work');
  page.setState({ picture: 'loading' }); go('walk');
  assert.equal(page.getState().place, 'walk', 'it is on its way');
  go('furnish'); tell(null);
});
