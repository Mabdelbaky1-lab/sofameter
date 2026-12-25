// What stands inside the places, made of real buttons and fields: so the style sheet is tried with them, in both languages, before the
// places are there. Whoever builds a place takes the lines from here. The marks of <html>, such as "doorcard", are a <div> here.
import { useState, type CSSProperties, type ReactNode } from 'react';
import { CATALOG } from '../../src/furniture/catalog.ts';
import { MATERIALS } from '../../src/materials/library.ts';
import { home, usePage } from '../../src/page/state.ts';
import { Button, Choice, Icon, Row, Sheet, SizeField, Sizes, Wrong, useLang, useSay } from '../../src/page/ui.tsx';
import { roomName } from '../../src/plan/words.ts';
import { cm, metres, sizeText, squareMetres } from '../../src/units.ts';
import { Part } from './part.tsx';

const nothing = (): void => undefined;
/** Stands where a photograph will be. */
const picture = (colour: string): string => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"><path d="M0 0h4v3H0z" fill="${colour}"/></svg>`)}`;
const PAINTS = MATERIALS.filter(m => m.category === 'paint').slice(0, 5);
const ON_WALLS = ['paint', 'plaster', 'stripes', 'lattice', 'tile', 'wood', 'stone', 'concrete'] as const;
const TOOLS = ['room', 'door', 'window', 'opening', 'check'] as const;

export function Inside() {
  return <><List /><Piece /><Paint /><RoomCard /><DoorCard /><LongSize /><LiveWindow /><Empty /><Walking /><More /><Link /><Note /></>;
}

const CloseButton = () => { const say = useSay(); return <Button icon="close" name={say('furnish.close')} onClick={nothing} />; };

/** The name of the open room or piece. On a phone the button brings the rest of the card. */
const Name = ({ children }: { children: ReactNode }) => <h2><Button look="pick" onClick={nothing}>{children}<Icon name="down" /></Button></h2>;

function List() {
  const say = useSay(), lang = useLang(), small = usePage(s => s.small), { plan } = home.getState(), rooms = plan.rooms.map(r => roomName(plan, r.id, lang));
  return (
    <Part name="Furnish: the list, on a phone the picker" bare>
      {/* the mark that shows the list on a phone held sideways */}
      <div className="adding">
        <Sheet title={say('furnish.add')} at="start" look={small ? 'picker' : 'list'} over={small} head={small ? undefined : null} onClose={small ? nothing : undefined}>
          <label className="find"><Icon name="find" /><input type="search" aria-label={say('furnish.find')} placeholder={say('furnish.find')} /></label>
          <Row look="shop" icon="way" onClick={nothing}>{say('way.shop')}</Row>
          {small ? <div className="rooms">{rooms.map((name, i) => <button key={name} type="button" aria-pressed={i === 0}>{name}</button>)}</div> : <h2>{rooms[0]}</h2>}
          <div className="things">
            {CATALOG.slice(0, 6).map(item => (
              <button key={item.id} type="button" className="thing">
                <span className="pic"><img src={picture('#C9B79C')} alt="" /></span><b>{item.names[lang]}</b><small>{cm(item.size[0])} × {sizeText(cm(item.size[2]), 'cm', lang)}</small>
              </button>
            ))}
          </div>
          {!small && <Button look="more" onClick={nothing}>{say('furnish.more')}<Icon name="down" /></Button>}
        </Sheet>
      </div>
    </Part>
  );
}

export function PieceButtons() {
  const say = useSay();
  return (
    <div className="acts">
      <Button look="act" icon="turn" onClick={nothing}>{say('furnish.turn')}</Button>
      <Button look="act" icon="copy" onClick={nothing}>{say('furnish.copy')}</Button>
      <Button look="act stop" icon="remove" onClick={nothing}>{say('furnish.remove')}</Button>
    </div>
  );
}

function Piece() {
  const say = useSay(), lang = useLang(), item = CATALOG[0], [w, d, h] = item.size.map(cm);
  return (
    <Part name="Furnish: a piece" bare>
      <Sheet title={item.names[lang]} at="end" look="piece" head={<div className="head"><Name>{item.names[lang]}</Name><CloseButton /></div>} onClose={nothing}>
        <Wrong title={say('furnish.door')}>{say('furnish.clash.help')}</Wrong>
        <Sizes columns={3}>
          <SizeField label={say('furnish.width')} cm={w} min={20} max={600} tape onChange={nothing} />
          <SizeField label={say('furnish.depth')} cm={d} min={20} max={300} tape onChange={nothing} />
          <SizeField label={say('furnish.height')} cm={h} min={10} max={300} tape onChange={nothing} />
        </Sizes>
        <p className="tip">{say('furnish.size')}</p>
        <p className="lab">{say('furnish.colour')}</p>
        <Colours />
        <div className="cut" />
        <Button look="ask" icon="way" onClick={nothing}>{say('way.ask')}</Button>
        <PieceButtons />
      </Sheet>
    </Part>
  );
}

function Colours({ children }: { children?: ReactNode }) {
  const lang = useLang();
  return <div className="colours">{PAINTS.map((m, i) => <button key={m.id} type="button" style={{ '--c': m.color } as CSSProperties} aria-pressed={i === 1} aria-label={m.names[lang]} title={m.names[lang]} />)}{children}</div>;
}

function Paint() {
  const say = useSay(), lang = useLang(), { plan } = home.getState(), [what, setWhat] = useState<'one' | 'room' | 'home'>('room');
  return (
    <Part name="Furnish: colours and materials" bare>
      <Sheet title={say('paint.wall')} at="end" look="paint" head={<div className="head"><h2>{say('paint.wall')}</h2><span className="joins">{roomName(plan, plan.rooms[0].id, lang)}</span><CloseButton /></div>} onClose={nothing}>
        <Choice name={say('paint.wall')} value={what} options={(['one', 'room', 'home'] as const).map(value => ({ value, words: say(`paint.${value}`) }))} onChange={value => { setWhat(value); }} />
        <p className="lab wide-only">{say('paint.material')}</p>
        <div className="floors mats">
          {ON_WALLS.map((name, i) => <button key={name} type="button" aria-pressed={i === 0}><img src={picture('#D8D2C4')} alt="" />{say(`paint.${name}`)}</button>)}
        </div>
        <p className="lab wide-only">{say('furnish.colour')}</p>
        <Colours><Button look="own" icon="plus" name={say('paint.own')} onClick={nothing} /></Colours>
        <div className="cut wide-only" /><Row look="wide-only" icon="list" leads onClick={nothing}>{say('paint.more')}</Row>
      </Sheet>
    </Part>
  );
}

/** The tools of drawing, and the one in the hand. */
export function Tools({ pressed }: { pressed: number }) {
  const say = useSay();
  return (
    <div className="tools">
      {TOOLS.map((name, i) => <Button key={name} look="act" icon={name === 'check' ? 'measure' : name} pressed={i === pressed} onClick={nothing}>{say(`draw.${name}`)}</Button>)}
    </div>
  );
}

function RoomCard() {
  const say = useSay(), lang = useLang(), unit = usePage(s => s.settings.units), { plan } = home.getState(), room = home.getState().home.rooms[0];
  return (
    <Part name="Draw: a room" bare>
      <div className="drawing">
        <Sheet title={say('mode.draw')} at="start" head={<Tools pressed={0} />}>
          <p className="tip wide-only">{say('draw.tip')}</p><div className="cut wide-only" />
          <div className="head"><Name>{roomName(plan, room.id, lang)}</Name><span className="num area">{squareMetres(room.area, lang)}</span></div>
          <Sizes columns={2}>
            <SizeField label={say('draw.width')} cm={520} min={60} max={5000} unit={unit} mark="typed" tape steps onChange={nothing} />
            <SizeField label={say('draw.length')} cm={1250} min={60} max={5000} unit={unit} mark="drawn" tape steps onChange={nothing} />
          </Sizes>
          <p className="tip wide-only">{say('draw.inside')}</p>
          <div className="floors wide-only">{(['wood', 'tile', 'stone', 'concrete'] as const).map((name, i) => <button key={name} type="button" aria-pressed={i === 0}><img src={picture('#C8A877')} alt="" />{say(`paint.${name}`)}</button>)}</div>
          <Button look="tb wide-only remove" icon="remove" onClick={nothing}>{say('draw.remove')}</Button>
        </Sheet>
      </div>
    </Part>
  );
}

function DoorCard() {
  const say = useSay(), lang = useLang(), { plan } = home.getState(), [kind, setKind] = useState<'swing' | 'slide'>('swing');
  return (
    <Part name="Draw: a door (mark doorcard)" bare>
      <div className="drawing doorcard">
        <Sheet title={say('mode.draw')} at="start" head={<Tools pressed={1} />}>
          <p className="tip wide-only">{say('draw.door.tip')}</p><div className="cut wide-only" />
          <div className="head">
            <h2 className="wide-only">{say('draw.door')}</h2><h2 className="phone-only"><Button look="pick" onClick={nothing}>{say('draw.door')}<Icon name="down" /></Button></h2>
            <span className="joins wide-only">{say('draw.between', { a: roomName(plan, plan.rooms[0].id, lang), b: roomName(plan, plan.rooms[1].id, lang) })}</span>
            <Button look="tb phone-only" icon="turn" onClick={nothing}>{say('draw.flip')}</Button>
          </div>
          <Choice name={say('draw.door')} value={kind} options={[{ value: 'swing', words: say('draw.door.hinged') }, { value: 'slide', words: say('draw.door.sliding') }]} onChange={value => { setKind(value); }} />
          <Sizes columns={2}>
            <SizeField label={say('draw.width')} cm={87} min={50} max={600} tape steps onChange={nothing} /><SizeField label={say('draw.corner')} cm={43} min={0} max={5000} steps onChange={nothing} />
            <div className="leg clear"><SizeField label={say('way.clear')} cm={null} min={30} max={600} note={say('way.guess', { n: 75 })} onChange={nothing} /></div>
          </Sizes>
          <div className="acts duo wide-only"><Button look="act" icon="turn" onClick={nothing}>{say('draw.flip')}</Button><Button look="act stop" icon="remove" onClick={nothing}>{say('draw.removeit')}</Button></div>
        </Sheet>
      </div>
    </Part>
  );
}

function LongSize() {
  const say = useSay(), lang = useLang(), unit = usePage(s => s.settings.units), { plan } = home.getState(), [a, b] = plan.rooms.map(r => roomName(plan, r.id, lang));
  return (
    <Part name="Draw: one long size (mark checking)" bare>
      <div className="drawing checking">
        <Sheet title={say('mode.draw')} at="start" head={<Tools pressed={4} />}>
          <p className="tip wide-only">{say('draw.check.tip')}</p><div className="cut wide-only" />
          <div className="head"><h2>{say('check.title')}</h2><span className="num area">{metres(8.05, lang)}<small>{say('check.plan')}</small></span></div>
          <SizeField label={say('check.tape')} cm={817} min={60} max={5000} unit={unit} onChange={nothing} />
          <Wrong title={say('check.short', { n: 12 })}>{say('check.first', { what: say('check.width', { room: b }), why: say('check.why.drawn') })}</Wrong>
          <ul className="parts wide-only">
            <li><span>{a}<small>{say('draw.typed')}</small></span><b className="num">{metres(5.2, lang)}</b></li>
            <li><span>{say('check.wall', { a, b })}<small>{say('check.guess')}</small></span><b className="num">{sizeText(15, 'cm', lang)}</b></li>
            <li><span>{b}<small>{say('draw.drawn')}</small></span><b className="num">{metres(2.7, lang)}</b></li>
          </ul>
          <Button kind="strong" onClick={nothing}>{say('check.add', { n: 12, room: b })}</Button>
        </Sheet>
      </div>
    </Part>
  );
}

function LiveWindow() {
  const say = useSay();
  return (
    <Part name="Draw: the home in 3D" bare>
      <aside className="live">
        <div className="pic"><img src={picture('#9DB8AE')} alt={say('draw.live')} /></div>
        <div className="head wide-only"><span>{say('draw.live')}</span><Button icon="grow" name={say('draw.swap')} onClick={nothing} /></div><Button look="grow phone-only" icon="grow" name={say('draw.swap')} onClick={nothing} />
      </aside>
    </Part>
  );
}

function Empty() {
  const say = useSay();
  return <Part name="Draw: no room yet" bare><div className="begin"><h1>{say('draw.empty.title')}</h1><p>{say('draw.empty.text')}</p><Button look="btn paper" icon="plus" onClick={nothing}>{say('draw.empty.add')}</Button></div></Part>;
}

function Walking() {
  const say = useSay(), lang = useLang(), { plan } = home.getState();
  return (
    <Part name="Walk: the small plan, and walking with a thumb" bare>
      <aside className="mini"><div className="head"><span>{roomName(plan, plan.rooms[0].id, lang)}</span></div><div className="plan"><img src={picture('#EDF2EE')} alt={say('walk.here')} width="100%" /></div></aside>
      <Button look="step" icon="walk" onClick={nothing}>{say('walk.hold')}</Button>
    </Part>
  );
}

function More() {
  const say = useSay();
  return (
    <Part name="More: four things, two things" bare>
      <div className="sheet menu">
        <h3>{say('more.export')}</h3>
        <div className="acts four">{(['picture', 'drawing', 'list', 'model'] as const).map(name => <Button key={name} look="act" icon={name === 'model' ? 'cube' : name} onClick={nothing}>{say(`more.${name}`)}</Button>)}</div>
        <h3>{say('more.own')}</h3>
        <div className="acts two2"><Button look="act" icon="picture" onClick={nothing}>{say('more.own.picture')}</Button><Button look="act" icon="cube" onClick={nothing}>{say('more.own.model')}</Button></div>
      </div>
    </Part>
  );
}

function Link() {
  const say = useSay();
  return (
    <Part name="Share: the link">
      <div className="share2">
        <div className="cols">
          <div>
            <p>{say('share.text')}</p>
            <div className="addr"><input readOnly aria-label={say('save.link.title')} value="https://example.org/#h1b7Qm2VxT9kLr4ZsP0aWc8YdT9kLr4ZsP0aWc8Yd" /></div>
            <div className="two"><Button kind="strong" icon="link" onClick={nothing}>{say('save.link')}</Button><Button look="btn edge phone-only" onClick={nothing}>{say('share.send')}</Button></div>
            <p className="tip">{say('share.left')}</p><Button icon="save" onClick={nothing}>{say('share.file')}</Button>
          </div>
          <figure className="wide-only"><img src={picture('#FFFFFF')} alt="" /><figcaption>{say('share.qr')}</figcaption></figure>
        </div>
      </div>
    </Part>
  );
}

function Note() {
  const say = useSay();
  return (
    <Part name="From a link: the note" bare>
      <div className="viewing">
        <Sheet title={say('shared.title')} at="start" look="note" onClose={nothing}>
          <p>{say('shared.text')}</p>
          <Button look="btn edge phone-only" icon="copy" onClick={nothing}>{say('shared.copy')}</Button>
        </Sheet>
      </div>
    </Part>
  );
}
