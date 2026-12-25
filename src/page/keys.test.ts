import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isField, listenToKeys, setKeys } from './keys.ts';
import { nextLayer } from './layers.ts';

/** Something that has the focus, and a way to press keys on it. */
function focused(like: object = {}) {
  const target = Object.assign(new EventTarget(), like), stop = listenToKeys(target);
  const press = (key: string, code: string, held: object = {}): boolean => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, isComposing: false }, held);
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  return { press, stop };
}

test('a key does what the table says, and nothing else happens in the browser', () => {
  const { press, stop } = focused(), said: string[] = [];
  const free = setKeys({ KeyR: shift => { said.push(shift ? 'back' : 'turn'); }, 'mod+KeyZ': () => { said.push('undo'); } });
  assert.equal(press('r', 'KeyR'), true);
  assert.equal(press('R', 'KeyR', { shiftKey: true }), true);
  assert.equal(press('z', 'KeyZ', { ctrlKey: true }), true);
  assert.equal(press('z', 'KeyZ', { metaKey: true }), true);
  assert.equal(press('z', 'KeyZ'), false, 'a key without an entry belongs to the browser');
  assert.deepEqual(said, ['turn', 'back', 'undo', 'undo']);
  free(); stop();
  assert.equal(press('r', 'KeyR'), false);
});

test('the letter on the key counts; with Arabic letters its place does', () => {
  const { press, stop } = focused(), said: string[] = [];
  const free = setKeys({ 'mod+KeyZ': () => { said.push('undo'); }, 'mod+KeyY': () => { said.push('redo'); }, Equal: () => { said.push('closer'); }, Minus: () => { said.push('away'); } });
  press('z', 'KeyY', { ctrlKey: true }); // a German keyboard: Z and Y have changed their places
  press('ئ', 'KeyZ', { ctrlKey: true });
  press('+', 'BracketRight'); press('=', 'Equal'); press('+', 'NumpadAdd'); press('-', 'Slash');
  assert.deepEqual(said, ['undo', 'undo', 'closer', 'closer', 'closer', 'away']);
  free(); stop();
});

test('the table that came last is asked first, and one that stands alone keeps the others silent', () => {
  const { press, stop } = focused(), said: string[] = [];
  const all = setKeys({ Escape: () => { said.push('let go'); }, KeyF: () => { said.push('fit'); } });
  const card = setKeys({ Escape: () => { said.push('close the card'); } });
  press('Escape', 'Escape'); press('f', 'KeyF');
  const menu = setKeys({ Escape: () => { said.push('close the menu'); } }, true);
  press('Escape', 'Escape'); assert.equal(press('f', 'KeyF'), false);
  menu(); press('f', 'KeyF'); card(); press('Escape', 'Escape');
  assert.deepEqual(said, ['close the card', 'fit', 'close the menu', 'fit', 'let go']);
  all(); stop();
});

test('a card is asked before its place, also when both appear in the same moment', () => {
  const { press, stop } = focused(), said: string[] = [], place = nextLayer(), card = nextLayer();
  const closeCard = setKeys({ Escape: () => { said.push('card'); } }, false, card), leavePlace = setKeys({ Escape: () => { said.push('place'); } }, false, place);
  press('Escape', 'Escape'); closeCard(); press('Escape', 'Escape');
  assert.deepEqual(said, ['card', 'place']);
  leavePlace(); stop();
});

test('a key that is not wanted right now goes to the next table, and in the end to the browser', () => {
  const { press, stop } = focused(), said: string[] = [];
  let holds = true;
  const view = setKeys({ ArrowLeft: () => { said.push('turn'); } }), piece = setKeys({ ArrowLeft: () => { if (!holds) return false; said.push('move'); } });
  press('ArrowLeft', 'ArrowLeft'); holds = false; press('ArrowLeft', 'ArrowLeft');
  assert.deepEqual(said, ['move', 'turn']);
  view(); assert.equal(press('ArrowLeft', 'ArrowLeft'), false, 'a panel can be scrolled with it');
  piece(); stop();
});

test('while a field is in use its keys belong to it, except Escape', () => {
  const field = focused({ tagName: 'INPUT', type: 'text' }), said: string[] = [];
  const free = setKeys({ KeyR: () => { said.push('turn'); }, Delete: () => { said.push('remove'); }, 'mod+KeyZ': () => { said.push('undo'); }, Escape: () => { said.push('close'); } });
  field.press('r', 'KeyR'); field.press('Delete', 'Delete'); field.press('z', 'KeyZ', { ctrlKey: true }); field.press('Escape', 'Escape');
  assert.deepEqual(said, ['close']);
  free(); field.stop();
  assert.ok(isField({ tagName: 'TEXTAREA' } as unknown as EventTarget) && isField({ tagName: 'SELECT' } as unknown as EventTarget) && isField({ tagName: 'INPUT', type: 'range' } as unknown as EventTarget));
  assert.ok(!isField({ tagName: 'INPUT', type: 'checkbox' } as unknown as EventTarget) && !isField({ tagName: 'BUTTON' } as unknown as EventTarget) && !isField(null));
});

test('Enter and the space bar press the button that has the focus', () => {
  const button = focused({ tagName: 'BUTTON' }), said: string[] = [], free = setKeys({ Enter: () => { said.push('door'); }, Space: () => { said.push('jump'); }, ArrowLeft: () => { said.push('left'); } });
  assert.equal(button.press('Enter', 'Enter'), false); assert.equal(button.press(' ', 'Space'), false); button.press('ArrowLeft', 'ArrowLeft');
  assert.deepEqual(said, ['left']);
  free(); button.stop();
});

test('a key that is held down moves and takes back again and again, but does not copy a hundred times', () => {
  const { press, stop } = focused(), said: string[] = [];
  const free = setKeys({ ArrowUp: () => { said.push('up'); }, 'mod+KeyD': () => { said.push('copy'); }, 'mod+KeyZ': () => { said.push('undo'); } });
  for (const repeat of [false, true, true]) { press('ArrowUp', 'ArrowUp', { repeat }); press('z', 'KeyZ', { repeat, metaKey: true }); assert.equal(press('d', 'KeyD', { repeat, metaKey: true }), true, 'never the bookmark of the browser'); }
  assert.equal(said.filter(s => s === 'up').length, 3); assert.equal(said.filter(s => s === 'undo').length, 3); assert.equal(said.filter(s => s === 'copy').length, 1);
  free(); stop();
});

test('a key that somebody used already, that writes Arabic, or that is held with Alt is left alone', () => {
  const target = new EventTarget(), said: string[] = [], free = setKeys({ KeyR: () => { said.push('turn'); } });
  target.addEventListener('keydown', e => { e.preventDefault(); });
  const stop = listenToKeys(target);
  target.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'r', code: 'KeyR' }));
  const other = focused(); other.press('r', 'KeyR', { altKey: true }); other.press('r', 'KeyR', { isComposing: true });
  assert.deepEqual(said, []);
  free(); stop(); other.stop();
});

test('the arrows go through a choice of buttons, everything else is heard there, too', () => {
  const choice = focused({ tagName: 'INPUT', type: 'radio' }), tick = focused({ tagName: 'INPUT', type: 'checkbox' }), said: string[] = [];
  const free = setKeys({ ArrowLeft: () => { said.push('move'); }, KeyR: () => { said.push('turn'); } });
  assert.equal(choice.press('ArrowLeft', 'ArrowLeft'), false); choice.press('r', 'KeyR'); assert.equal(tick.press('ArrowLeft', 'ArrowLeft'), true);
  assert.deepEqual(said, ['turn', 'move']);
  free(); choice.stop(); tick.stop();
});
