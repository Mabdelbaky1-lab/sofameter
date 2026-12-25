import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../testing.ts';
import { emptyDesign } from '../../design/types.ts';
import { remove, setDoor, setWindow } from '../../plan/edit.ts';
import { door, twoRooms } from '../../plan/testing.ts';
import { home, openEmpty, page, take, tell } from '../state.ts';
import { chooseTool, clearDesk, complain, desk, followHome, letGo, selectedId, pickUp } from './desk.ts';

const plan = { ...twoRooms(), checks: [{ id: 'long', from: [0, 60] as [number, number], to: [700, 60] as [number, number], cm: 702 }] };
plan.doors.push(door('gap', [310, 200], [310, 250], { kind: 'open' }));
function open(): void {
  tell(null); clearDesk();
  home.getState().openHome({ plan, designs: [emptyDesign('d', '')], pictures: {} });
}

test('whatever is selected stays selected while it is changed, and is let go when it is removed', () => {
  open(); const stop = followHome();
  pickUp('gap');
  take(setDoor(home.getState().plan, 'gap', { from: [310, 190] })); assert.equal(selectedId(), 'gap');
  pickUp('between');
  take(setDoor(home.getState().plan, 'between', { kind: 'slide' })); assert.equal(selectedId(), 'between');
  pickUp('long');
  take(setWindow(home.getState().plan, 'view', { sill: 100 })); assert.equal(selectedId(), 'long');
  take(remove(home.getState().plan, ['long'])); assert.equal(selectedId(), null);
  home.getState().undo(); assert.equal(selectedId(), null, 'what comes back is not selected by itself');
  stop();
});

test('another home begins with nothing selected, also when it has rooms with the same names', () => {
  open(); const stop = followHome();
  pickUp('long');
  home.getState().openHome({ plan, designs: [emptyDesign('d', '')], pictures: {} });
  assert.equal(selectedId(), null);
  stop();
});

test('the tool follows what was touched', () => {
  open(); const stop = followHome();
  for (const [id, tool] of [['between', 'door'], ['view', 'window'], ['gap', 'opening'], ['long', 'check'], ['left', 'room']] as const) { pickUp(id); assert.equal(desk.getState().tool, tool); }
  pickUp('view'); letGo(); assert.equal(desk.getState().tool, 'window', 'letting go is no reason to change it');
  stop();
});

test('what was typed or chosen for one thing is forgotten with it, but not while it is changed', () => {
  open(); const stop = followHome();
  pickUp('view'); desk.setState({ corner: 'hi', more: true });
  take(setWindow(home.getState().plan, 'view', { sill: 100 }));
  assert.deepEqual([desk.getState().corner, desk.getState().more], ['hi', true]);
  pickUp('between'); assert.deepEqual([desk.getState().corner, desk.getState().more], [null, false]);
  stop();
});

test('the room that was selected last is remembered, for a door without pointing at a wall', () => {
  open(); const stop = followHome();
  pickUp('left'); chooseTool('door'); assert.equal(desk.getState().lastRoom, 'left');
  pickUp('between'); assert.equal(desk.getState().lastRoom, 'left'); pickUp('right'); letGo(); assert.equal(desk.getState().lastRoom, 'right');
  stop();
});

test('another tool lets go of what is selected', () => {
  open(); const stop = followHome();
  pickUp('left'); chooseTool('window');
  assert.equal(selectedId(), null); assert.equal(desk.getState().tool, 'window');
  stop();
});

test('doors come after the first room, and this is said', () => {
  openEmpty(); clearDesk(); tell(null); const stop = followHome();
  chooseTool('door');
  assert.equal(desk.getState().tool, 'room'); assert.equal(page.getState().message?.key, 'mode.first');
  stop(); open(); const again = followHome();
  chooseTool('door'); take(remove(home.getState().plan, ['left', 'right']));
  assert.equal(home.getState().plan.rooms.length, 0); assert.equal(desk.getState().tool, 'room');
  again();
});

test('when the last room goes, the mat for the next one is the large picture again', () => {
  open(); const stop = followHome();
  desk.setState({ swapped: true }); take(remove(home.getState().plan, ['left'])); assert.equal(desk.getState().swapped, true);
  take(remove(home.getState().plan, ['right'])); assert.equal(desk.getState().swapped, false);
  stop();
});

test('what did not work is forgotten as soon as somebody has changed the plan, and other messages stay', () => {
  open(); const stop = followHome(), said = (): string | undefined => page.getState().message?.key, change = (sill: number): void => { take(setWindow(home.getState().plan, 'view', { sill })); };
  complain({ key: 'draw.nowall', tone: 'wrong' }); assert.equal(said(), 'draw.nowall'); change(100); assert.equal(said(), undefined);
  tell({ key: 'mode.first', tone: 'wrong' }); change(90); assert.equal(said(), 'mode.first', 'it was said by another part');
  complain({ key: 'draw.nowall', tone: 'wrong' }); chooseTool('window'); assert.equal(said(), undefined, 'another tool is another try');
  stop();
});
