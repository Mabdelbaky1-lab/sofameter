// All parts of the page at once, in every state, what stands inside the places (inside.tsx), and one small place that uses them
// (example.tsx).
// npm run dev, then /tests/pages/parts.html?lang=ar&light=evening&units=mm. It is only for the people who build the page and for
// tests/browser/parts/parts.mjs. It is never published.
import '../../src/page/page.css';
import { useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { useKeys } from '../../src/page/hooks.ts';
import { listenToKeys, setKeys } from '../../src/page/keys.ts';
import { MessageLine } from '../../src/page/Message.tsx';
import { shortcuts } from '../../src/page/shortcuts.ts';
import { home, page, useHome } from '../../src/page/state.ts';
import { say } from '../../src/page/texts.ts';
import { Button, Choice, Dialog, Fold, Icon, LanguageWord, Pin, Progress, Row, Sheet, Sign, SizeField, Sizes, Slider, Speak, Tick, Wrong, useSay, type IconName, type SizeFieldProps } from '../../src/page/ui.tsx';
import type { Lang } from '../../src/plan/words.ts';
import { ExamplePlace } from './example.tsx';
import { Inside, PieceButtons, Tools } from './inside.tsx';
import { Part } from './part.tsx';

const UNITS = ['m', 'cm', 'mm'] as const;
const asked = new URLSearchParams(location.search), lang: Lang = asked.get('lang') === 'ar' ? 'ar' : 'en', root = document.documentElement;
root.lang = lang; root.dir = lang === 'ar' ? 'rtl' : 'ltr'; root.dataset.light = asked.get('light') === 'evening' ? 'evening' : 'day';
page.setState({ settings: { ...page.getState().settings, lang, units: UNITS.find(u => u === asked.get('units')) ?? 'm' } });
home.getState().select({ kind: 'surface', id: 'bedroom.floor' });
setKeys(shortcuts);
listenToKeys(window);

/** What the parts have reported, and the home of the small place, for the test. */
declare global { interface Window { reported: unknown[][]; example: typeof home } }
window.reported = [];
window.example = home;
const report = (...what: unknown[]): void => { window.reported.push(what); };

const ICONS: IconName[] = [
  'about', 'app', 'check', 'close', 'copy', 'cube', 'day', 'door', 'down', 'draw', 'drawing', 'evening', 'find', 'furnish', 'grow', 'height', 'keys', 'link', 'list', 'measure', 'menu', 'minus', 'more',
  'name', 'next', 'night', 'open', 'opening', 'orbit', 'pause', 'picture', 'play', 'plus', 'redo', 'remove', 'room', 'save', 'source', 'tape', 'turn', 'undo', 'walk', 'way', 'window', 'wrong',
];

/** A field that keeps its own size, as the plan does on the page. `most`: like a plan with another room behind the wall, it refuses more. */
function Field({ start, id, most = Infinity, ...props }: { start: number | null; id: string; most?: number } & Omit<SizeFieldProps, 'cm' | 'onChange' | 'onPull'>) {
  const [cm, setCm] = useState(start);
  const change = (size: number, exact: boolean, gesture?: string): boolean => {
    report(id, size, exact, gesture !== undefined);
    if (size <= most) setCm(size);
    return size <= most;
  };
  return <SizeField {...props} cm={cm} onChange={change} onPull={size => { report(`${id} pulled`, size); setCm(size); }} />;
}

/** Opens the room of the small place again, after somebody has closed or removed it. */
const Again = () => { const say = useSay(), select = useHome(s => s.select); return <Button icon="room" onClick={() => { select({ kind: 'surface', id: 'bedroom.floor' }); }}>{say('draw.room')}</Button>; };

/** A place and a card in it that appear in the same moment. Both want the key K. */
const KeyPlace = ({ children }: { children: ReactNode }) => { useKeys({ KeyK: () => { report('place'); } }); return <>{children}</>; };
const KeyCard = () => { useKeys({ KeyK: () => { report('card'); } }); return <kbd>K</kbd>; };

const stage = { screenOf: ([x, y]: readonly [number, number]): [number, number] => [x, y], onDrawn: () => () => undefined };

function Parts() {
  const say = useSay(), [tick, setTick] = useState(true), [time, setTime] = useState<'day' | 'evening' | 'night'>('day'), [kind, setKind] = useState<'swing' | 'slide'>('swing'), [at, setAt] = useState(3.2);
  const [open, setOpen] = useState<'middle' | 'menu' | 'more' | null>(null), [clicks, setClicks] = useState(0), nothing = (): void => undefined, side = { min: 50, max: 1500, unit: page.getState().settings.units };
  return (
    <main className="all-parts page">
      <Part name="Icon">
        <div className="icons">{ICONS.map(name => <span key={name}><Icon name={name} />{name}</span>)}<span><Icon name="next" back />back</span></div>
      </Part>
      <Part name="Button: strong, outline, plain, icon only">
        <div className="row"><Button kind="strong" onClick={nothing}>{say('save.file')}</Button><Button kind="outline" onClick={nothing}>{say('save.open')}</Button><Button icon="save" onClick={nothing}>{say('bar.save')}</Button>
          <Button icon="undo" name={say('bar.undo')} onClick={() => { setClicks(clicks + 1); report('undo'); }} /><Button icon="redo" name={say('bar.redo')} disabled onClick={() => { report('redo'); }} /></div>
      </Part>
      <Part name="Button look: btn paper, btn line, btn fill small, again" bare>
        <div className="row">
          <Button look="btn paper" icon="walk" onClick={nothing}>{say('first.walk')}</Button>
          <Button look="btn line" icon="draw" onClick={nothing}>{say('first.draw')}</Button>
          <Button look="btn fill small" onClick={nothing}>{say('bar.share')}</Button>
        </div>
        <div className="first row"><div className="turn" style={{ position: 'static' }}><Button look="again" icon="play" onClick={nothing}>{say('first.again')}</Button></div></div>
      </Part>
      <Part name="Button look: act, act stop, tools, acts">
        <Tools pressed={0} />
        <PieceButtons />
      </Part>
      <Part name="Button look: ask, more, tb remove">
        <Button look="ask" icon="way" onClick={nothing}>{say('way.ask')}</Button><Button look="more" onClick={nothing}>{say('furnish.more')}<Icon name="down" /></Button>
        <Button look="tb remove" icon="remove" onClick={nothing}>{say('draw.remove')}</Button>
      </Part>
      <Part name="Sizes columns={2}">
        <Sizes columns={2}><Field id="width" label={say('draw.width')} start={520} {...side} mark="typed" tape steps /><Field id="length" label={say('draw.length')} start={390} {...side} mark="drawn" tape steps /></Sizes>
      </Part>
      <Part name="Sizes columns={3}">
        <Sizes columns={3}>
          <Field id="w" label={say('furnish.width')} start={228} min={20} max={600} tape />
          <Field id="d" label={say('furnish.depth')} start={95} min={20} max={300} tape />
          <Field id="h" label={say('furnish.height')} start={85} min={10} max={300} tape />
        </Sizes>
      </Part>
      <Part name="SizeField: empty, a guess, millimetres, with a note">
        <Field id="empty" label={say('way.clear')} start={null} min={30} max={90} />
        <Field id="guess" label={say('check.wall', { a: say('menu.sample.tag'), b: say('home.mine') })} start={15} min={5} max={60} mark="guess" />
        <Field id="mm" label={say('furnish.width')} start={87} min={20} max={600} unit="mm" steps note={say('draw.inside')} />
      </Part>
      <Part name="SizeField: the plan refuses more than 5.42 m">
        <Field id="full" label={say('draw.width')} start={520} {...side} most={542} steps />
      </Part>
      <Part name="SizeField in a row, with a note">
        <div className="row-b"><Icon name="height" /><Field id="ceiling" label={say('menu.height')} start={300} min={200} max={600} unit={side.unit} /></div>
        <div className="leg"><Field id="clear" label={say('way.clear')} start={91} min={30} max={300} note={say('way.measured')} /></div>
      </Part>
      <Part name="Sign">
        <Sign tone="yes">{say('way.then.yes', { n: 8 })}</Sign><Sign tone="care">{say('way.then.tight', { n: 1 })}</Sign><Sign tone="no">{say('way.then.no', { n: 6 })}</Sign><Sign tone="size">{say('way.spare', { n: 8 })}</Sign>
      </Part>
      <Part name="Pin with a Sign, below" bare>
        <div className="pins">
          <Pin stage={stage} at={[90, 60]}><Sign tone="size">{say('way.spare', { n: 8 })}</Sign></Pin>
          <Pin stage={stage} at={[250, 60]}><Sign tone="no">{say('way.miss', { n: 6 })}</Sign></Pin>
          <Pin stage={stage} at={[170, 90]} below><Sign tone="yes">{say('mode.furnish')}</Sign></Pin>
        </div>
      </Part>
      <Part name="Wrong"><Wrong title={say('draw.overlap')}>{say('draw.typed.why', { n: '5.20' })}</Wrong></Part>
      <Part name="Fold, Tick">
        <Fold title={say('mode.draw')} open>
          <Tick checked={tick} onChange={setTick}>{say('more.names')}</Tick>
          <Tick checked={!tick} onChange={on => { setTick(!on); }}>{say('light.lamps')}</Tick>
        </Fold>
        <Fold title={say('mode.walk')}>{say('mode.walk')}</Fold>
      </Part>
      <Part name="Progress, Slider">
        <Progress share={0.4} name={say('bar.saving')} />
        <Slider
          name={say('mode.walk')} value={at} max={8} step={0.1} words={v => `${v} s`}
          marks={[{ at: 2, name: say('draw.door') }, { at: 6.5, name: say('draw.opening') }]} onChange={setAt}
        />
      </Part>
      <Part name="Row">
        <Row icon="check" current onClick={nothing}>{say('home.mine')}</Row>
        <Row note={say('menu.sample.tag')} onClick={nothing}>{say('menu.sample.tag')}</Row>
        <Row icon="more" leads onClick={nothing}>{say('menu.more')}</Row>
        <Row icon="source" href="https://example.org">{say('bar.source')}</Row>
      </Part>
      <Part name="Choice">
        <Choice name={say('more.light')} value={time} options={(['day', 'evening', 'night'] as const).map(value => ({ value, words: say(`more.${value}`) }))} onChange={value => { setTime(value); }} />
        <Choice name={say('draw.door')} value={kind} options={[{ value: 'swing', words: say('draw.door.hinged') }, { value: 'slide', words: say('draw.door.sliding') }]} onChange={value => { setKind(value); }} />
      </Part>
      <Part name="Sheet with a close button" bare><Sheet title={say('menu.sample.tag')} at="end" onClose={() => { report('closed'); }}><p className="tip">{say('draw.inside')}</p></Sheet></Part>
      <Part name="Dialog: middle, menu, more"><div className="row"><Button onClick={() => { setOpen('middle'); }}>{say('bar.save')}</Button><Button icon="menu" name={say('bar.menu')} onClick={() => { setOpen('menu'); }} /></div></Part>
      <Part name="LanguageWord" bare>
        <div className="row">
          <button type="button" className="tb other" lang={lang === 'ar' ? 'en' : 'ar'} dir={lang === 'ar' ? 'ltr' : 'rtl'} aria-label={say('bar.language')}><LanguageWord lang={lang} /></button>
        </div>
      </Part>
      <Part name="The strip that speaks" bare>
        <div className="told"><p>{say('draw.removed', { name: say('menu.sample.tag') })}</p><button type="button">{say('bar.undo')}</button></div>
        <div className="told"><p>{say('tabs.newer')}</p></div>
        <div className="told">
          <div><p>{say('draw.removed', { name: say('menu.sample.tag') })}</p><p>{say('draw.dropped', { n: 3 })}</p><p>{say('furnish.outside', { n: 12 })}</p></div>
          <button type="button">{say('bar.undo')}</button><button type="button">{say('furnish.bring')}</button>
        </div>
      </Part>
      <Part name="A card in its place: the key K belongs to the card" bare><KeyPlace><KeyCard /></KeyPlace></Part>
      <Inside />
      <Part name="A small place: example.tsx" bare><div className="row"><Again /></div><ExamplePlace /></Part>
      {open === 'middle' && (
        <Dialog title={say('save.title')} onClose={() => { setOpen(null); }}>
          <p>{say('save.text')}</p>
          <div className="two"><Button kind="strong" onClick={nothing}>{say('save.file')}</Button><Button kind="outline" onClick={nothing}>{say('save.open')}</Button></div>
        </Dialog>
      )}
      {open === 'menu' && (
        <Dialog title={say('bar.menu')} at="start" onClose={() => { setOpen(null); }}>
          <Row icon="name" onClick={nothing}>{say('menu.rename')}</Row>
          <Row icon="more" leads onClick={() => { setOpen('more'); }}>{say('menu.more')}</Row>
        </Dialog>
      )}
      {open === 'more' && <Dialog title={say('menu.more')} at="start" onBack={() => { setOpen('menu'); }} onClose={() => { setOpen(null); }}><Row icon="keys" leads onClick={nothing}>{say('more.keys')}</Row></Dialog>}
    </main>
  );
}

document.title = say(lang, 'app.title');
createRoot(document.getElementById('root')!).render(<Speak lang={lang}><Parts /><MessageLine /></Speak>);
