// The list of furniture: what belongs to the room that was used last, a search over everything, the other rooms, and favourites.
import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { getIn } from '../../getin/index.ts';
import { sizeText } from '../../units.ts';
import { ask } from '../question.ts';
import { page, smallUnit, useHome, usePage } from '../state.ts';
import { Button, Icon, Row, Sheet, useLang, useSay } from '../ui.tsx';
import { roomForNew } from './add.ts';
import { desk, FAVOURITES, useDesk } from './desk.ts';
import { showRoom } from './near.ts';
import { OwnThings } from './OwnThings.tsx';
import { findThings, isThing, piecesFor, shelvesOf, type Shelf } from './pieces.ts';
import { StarSign } from './Star.tsx';
import { Things } from './Things.tsx';

export { piecesFor } from './pieces.ts';

/** `opened`: with a button, so it can be closed again. On a computer the list is always there, and it has nothing to do while a piece moves. */
export const List = memo(function List({ small, opened }: { small: boolean; opened: boolean }) {
  const say = useSay(), lang = useLang(), plan = useHome(s => s.plan), wanted = useDesk(d => d.shelf);
  // the room depends on the chosen part of the list as well: a function that is always the same one is only asked again when the home changes
  const room = useHome(() => roomForNew());
  const [text, setText] = useState(''), [choosing, setChoosing] = useState(false), heading = useRef<HTMLHeadingElement>(null);
  const shelves = useMemo(() => shelvesOf(plan, lang), [plan, lang]), shelf = shelves.find(s => s.key === wanted) ?? shelves.find(s => s.room === room) ?? shelves[0];
  const kept = usePage(s => s.settings.favourites.items), favourites = wanted === FAVOURITES, found = text.trim() ? findThings(text, lang) : null;
  const ids = found ?? (favourites ? kept : piecesFor(shelf.use)), nothing = found ? 'furnish.none' : 'fav.none';

  const choose = (key: string): void => {
    const next = shelves.find(s => s.key === key);
    desk.setState({ shelf: key });
    setText('');
    if (next?.room) showRoom(next.room);
    if (!choosing) return;
    setChoosing(false);
    // the row that was pressed is gone now
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.closest('.sheet')?.scrollTo(0, 0);
    });
  };
  const close = (): void => { desk.setState({ adding: false }); page.setState({ sized: null }); };
  const rooms = { shelves, current: favourites ? FAVOURITES : shelf.key, onChoose: choose };

  return (
    <Sheet title={say('furnish.add')} at="start" look={small ? 'picker' : 'list'} over={small} head={opened ? undefined : null} onClose={opened ? close : undefined}>
      <Search text={text} onChange={setText} />
      {getIn && <Row look="shop" icon="way" onClick={() => { ask(null); }}>{say('way.shop')}</Row>}
      <Sized />
      {small && <Rooms {...rooms} />}
      {!small && !found && !choosing && <h2 ref={heading} tabIndex={-1}>{favourites ? say('fav.only') : shelf.name}</h2>}
      {choosing && !found ? <Shelves {...rooms} /> : <Things ids={ids.filter(isThing)} room={room} />}
      <p className="tip" role="status">{!ids.length && !choosing && say(nothing)}</p>
      <h3>{say('more.own')}</h3>
      <OwnThings />
      <p className="tip">{say('own.stay')}</p>
      {!small && <Button look="more" aria-expanded={choosing} onClick={() => { setText(''); setChoosing(!choosing); }}>{say('furnish.more')}<Icon name="down" /></Button>}
    </Sheet>
  );
});

function Search({ text, onChange }: { text: string; onChange(text: string): void }) {
  const say = useSay();
  const press = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Escape' && text) { e.preventDefault(); onChange(''); }
    if (e.key !== 'Enter') return;
    // otherwise the same press would go on to the picture that gets the focus, and add it
    e.preventDefault();
    // on a phone the keyboard makes room for what was found; at a computer the first picture gets the focus
    e.currentTarget.blur();
    if (!page.getState().touch) e.currentTarget.closest('.sheet')?.querySelector<HTMLElement>('.thing')?.focus();
  };
  return (
    <label className="find">
      <Icon name="find" />
      <input type="search" enterKeyHint="search" autoComplete="off" aria-label={say('furnish.find')} placeholder={say('furnish.find')} value={text} onChange={e => { onChange(e.target.value); }} onKeyDown={press} />
    </label>
  );
}

/** After "Place it in …": what the next piece gets, and after a piece was pulled out: how to place more of them. */
function Sized() {
  const say = useSay(), lang = useLang(), unit = usePage(smallUnit), sized = usePage(s => s.sized), pulled = useDesk(d => d.held !== null), touch = usePage(s => s.touch);
  if (sized) {
    const { width, depth, height } = sized.size;
    return <p className="tip">{say('furnish.sized', { w: sizeText(width, unit, lang), d: sizeText(depth, unit, lang), h: sizeText(height, unit, lang) })}</p>;
  }
  return pulled && !touch ? <p className="tip" role="status">{say('furnish.again')}</p> : null;
}

interface RoomsProps { shelves: readonly Shelf[]; current: string; onChoose(key: string): void }

/** On a phone: one row of buttons that is swiped. */
function Rooms({ shelves, current, onChoose }: RoomsProps) {
  const say = useSay(), row = useRef<HTMLDivElement>(null);
  useEffect(() => { row.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, []);
  return (
    <div ref={row} className="rooms">
      {[...shelves, { key: FAVOURITES, name: say('fav.only') }].map(({ key, name }) => (
        <button key={key} type="button" aria-pressed={key === current} onClick={() => { onChoose(key); }}>{key === FAVOURITES && <StarSign />}{name}</button>
      ))}
    </div>
  );
}

/** At a computer: "Other rooms" shows them all in place of the pictures. */
function Shelves({ shelves, current, onChoose }: RoomsProps) {
  const say = useSay();
  return (
    <div className="shelves">
      {shelves.map(({ key, name }) => <button key={key} type="button" className="row-b" aria-current={key === current || undefined} onClick={() => { onChoose(key); }}><span>{name}</span></button>)}
      <button type="button" className="row-b" aria-current={current === FAVOURITES || undefined} onClick={() => { onChoose(FAVOURITES); }}><StarSign /><span>{say('fav.only')}</span></button>
    </div>
  );
}
