// The menu under the name of the home: all homes on this device, what can be done with the open one, and the way to everything else.
import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { SOURCE } from '../../name.ts';
import { setHome } from '../../plan/edit.ts';
import { LIMITS } from '../../plan/types.ts';
import type { Lang } from '../../plan/words.ts';
import { SAMPLES } from '../../samples/index.ts';
import { openFile } from '../homes.ts';
import { isLost, useMark } from '../hooks.ts';
import { useLang, useSay } from '../speak.tsx';
import { homeTitle, openEmpty, openSampleHome, page, setSettings, take, useHome, usePage, type PageState, type WindowProps } from '../state.ts';
import { Button, Dialog, Icon, LanguageWord, Row, SizeField } from '../ui.tsx';
import { saveAs } from './exports.ts';
import { NameField, useFile } from './fields.tsx';
import { lookAgain, mine, openMine, removeMine } from './mine.ts';
import { usePages } from './pages.ts';
import { Samples } from './Samples.tsx';
import './menu.css';

const open = (next: PageState['open']) => () => { page.setState({ open: next }); };

/** The window that was open before this one. */
let from: PageState['open'] = null;
page.subscribe((now, before) => { if (now.open !== before.open) from = before.open; });

export function Menu({ onClose }: WindowProps) {
  const say = useSay(), lang = useLang(), other = lang === 'ar' ? 'en' : 'ar', pages = usePages<'menu' | 'samples'>('menu'), file = useFile(openFile), more = useRef<HTMLDivElement>(null);
  useMark('menuing');
  // whoever comes back from "More" goes on at its row
  useEffect(() => { if (from === 'more') more.current?.querySelector('button')?.focus(); }, []);
  if (pages.shown === 'samples') return <Dialog title={say('menu.samples')} at="start" onBack={pages.back} onClose={onClose}><Samples onClose={onClose} /></Dialog>;
  return (
    <Dialog title={say('bar.menu')} at="start" onClose={onClose}>
      <Homes onClose={onClose} />
      <Row leads onClick={() => { pages.lead('samples'); }}>{say('menu.samples.other')}</Row>
      <div className="cut" />
      <Rename />
      <Height />
      <Row icon="plus" onClick={openEmpty}>{say('menu.new')}</Row>
      <Row icon="open" onClick={file.choose}>{say('menu.open')}</Row>
      <Row icon="save" onClick={open('save')}>{say('save.file')}</Row>
      <Row icon="picture" onClick={() => { onClose(); void saveAs('picture'); }}>{say('menu.picture')}</Row>
      <Row icon="link" onClick={open('share')}>{say('menu.share')}</Row>
      <div className="cut" />
      <div ref={more}><Row icon="more" leads onClick={open('more')}>{say('menu.more')}</Row></div>
      <Row look="phone-only" lang={other} onClick={() => { setSettings({ lang: other }); }}><LanguageWord lang={lang} /></Row>
      <Row icon="source" href={SOURCE}>{say('bar.source')}</Row>
      <Row icon="about" onClick={open('about')}>{say('menu.about')}</Row>
      {file.field}
    </Dialog>
  );
}

/** Day and time, to tell homes with the same name apart. */
const when = (time: number, lang: Lang): string =>
  new Intl.DateTimeFormat(lang === 'ar' ? 'ar-u-ca-gregory-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(time);

function Homes({ onClose }: WindowProps) {
  const say = useSay(), lang = useLang(), homes = useStore(mine, s => s.all), { id: opened, sample: shown } = useHome(s => s.open), sample = SAMPLES.find(s => s.id === shown) ?? SAMPLES[0];
  const titled = homes.map(h => ({ ...h, title: h.name || say('home.mine') })), alike = (title: string): boolean => titled.filter(h => h.title === title).length > 1;
  useEffect(() => { void lookAgain(); }, []);
  return (
    <>
      <ul role="list" aria-label={say('menu.homes')}>
        {titled.map(({ id, title, changedAt, state }) => {
          const isOpen = id === opened, notes = [alike(title) && when(changedAt, lang), state === 'unsaved' && say('bar.unsaved')].filter(Boolean);
          return (
            <li key={id}>
              <Row icon={isOpen ? 'check' : undefined} current={isOpen} note={notes.length ? notes.join('\n') : undefined} onClick={isOpen ? onClose : () => { void openMine(id); }}><bdi>{title}</bdi></Row>
              {state !== 'new' && <Button icon="remove" name={`${say('menu.remove')}: \u2068${title}\u2069`} onClick={() => { void removeMine(id, title); }} />}
            </li>
          );
        })}
      </ul>
      <Row icon={shown ? 'check' : undefined} current={!!shown} note={say('menu.sample.tag')} onClick={shown ? onClose : () => { openSampleHome(sample.id); }}>{sample.names[lang]}</Row>
    </>
  );
}

/** A row that turns into a field and back. */
function Rename() {
  const say = useSay(), lang = useLang(), [typing, setTyping] = useState(false), row = useRef<HTMLDivElement>(null), title = useHome(s => homeTitle(s, lang)), plan = useHome(s => s.plan);
  // Enter and Esc take the field away. The keyboard then goes on at the row
  useEffect(() => (typing ? () => { if (isLost()) row.current?.querySelector('button')?.focus(); } : undefined), [typing]);
  return (
    <div ref={row}>
      {typing
        ? <div className="row-b"><Icon name="name" /><NameField label={say('menu.rename')} value={plan.name} placeholder={title} now onChange={name => { take(setHome(plan, { name })); }} onEnd={() => { setTyping(false); }} /></div>
        : <Row icon="name" onClick={() => { setTyping(true); }}>{say('menu.rename')}</Row>}
    </div>
  );
}

function Height() {
  const say = useSay(), plan = useHome(s => s.plan), units = usePage(s => s.settings.units), [min, max] = LIMITS.ceiling;
  return (
    <div className="row-b">
      <Icon name="height" />
      <SizeField label={say('menu.height')} cm={plan.ceiling} min={min} max={max} unit={units} onChange={ceiling => take(setHome(plan, { ceiling })).ok} />
    </div>
  );
}
