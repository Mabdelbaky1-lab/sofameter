// What stands around the open place: the bar, the places, and the windows that are opened from the bar.
import { useEffect, useState, type ComponentType } from 'react';
import { NAME } from '../name.ts';
import { WelcomeBar } from './first/Welcome.tsx';
import { keepShared } from './homes.ts';
import { useLang, useSay } from './speak.tsx';
import { go, homeTitle, page, redo, setSettings, undo, useHome, usePage, type PageState, type Place, type WindowProps } from './state.ts';
import type { TextKey } from './texts.ts';
import { Button, Icon, LanguageWord, type IconName } from './ui.tsx';

const show = (open: PageState['open']) => () => { page.setState({ open }); };

/** One of them at a time, over everything else. */
export function Windows() {
  const open = usePage(s => s.open), rest = usePage(s => s.rest);
  if (!open || !rest) return null;
  const windows: Record<typeof open, ComponentType<WindowProps>> = { menu: rest.Menu, more: rest.More, save: rest.Save, share: rest.Share, about: rest.About }, Open = windows[open];
  return <Open onClose={show(null)} />;
}

// --- the bar ---------------------------------------------------------------------------------------------------------------

export function Bar() {
  const say = useSay(), lang = useLang(), title = useHome(s => homeTitle(s, lang)), linked = useHome(s => s.open.link), place = usePage(s => s.place), saved = useSavedWords();
  const names = <span className="names"><bdi>{title}</bdi>{saved && <span className="state phone-only">{saved}</span>}</span>;
  const state = saved && <span className="state wide-only">{saved}</span>, light = <><LightButton look="tb wide-only" />{place === 'walk' && <LightButton look="ib phone-only" />}</>;
  if (place === 'first') return <WelcomeBar light={<LightButton look="tb" />} language={<LanguageButton />} />;
  if (linked) {
    return (
      <header className="bar top">
        <div className="slip" data-covers="row"><span className="mark wide-only">{NAME[lang]}</span><span className="home">{names}</span>{state}</div>
        <div className="slip" data-covers="row">{light}<LanguageButton /><Button look="btn fill small wide-only" icon="copy" onClick={keepShared}>{say('shared.copy')}</Button></div>
      </header>
    );
  }
  return (
    <header className="bar top">
      <div className="slip" data-covers="row">
        <button type="button" className="mark wide-only" onClick={() => { go('first'); }}>{NAME[lang]}</button>
        <Button look="ib phone-only" icon="menu" name={say('bar.menu')} aria-haspopup="dialog" onClick={show('menu')} />
        <button type="button" className="home" aria-haspopup="dialog" onClick={show('menu')}>{names}<span className="wide-only"><Icon name="down" /></span></button>
        {state}
      </div>
      <div className="slip" data-covers="row">
        {place !== 'walk' && <><StepButton kind="undo" look="ib" /><StepButton kind="redo" look="ib wide-only" /></>}
        {light}
        <LanguageButton look="wide-only" />
        <Button look="tb wide-only" aria-haspopup="dialog" onClick={show('save')}>{say('bar.save')}</Button>
        <Button look="btn fill small wide-only" aria-haspopup="dialog" onClick={show('share')}>{say('bar.share')}</Button>
        <Button look="ib phone-only" icon="link" name={say('bar.share')} aria-haspopup="dialog" onClick={show('share')} />
      </div>
    </header>
  );
}

/** Milliseconds until the page says that it is still saving. It only begins to save when nothing has changed for 0.7 seconds. */
const LONG = 1200;

/** Whether the home is kept. Nothing is said about a home that nobody has changed. */
function useSavedWords(): string | null {
  const say = useSay(), { id, link } = useHome(s => s.open), saved = usePage(s => s.saved), kept = usePage(s => s.settings.lastHome === id), [long, setLong] = useState(false);
  useEffect(() => {
    if (saved !== 'waiting') return;
    const wait = window.setTimeout(() => { setLong(true); }, LONG);
    return () => { window.clearTimeout(wait); setLong(false); };
  }, [saved]);
  if (link) return say('shared.tag');
  if (saved === 'failed') return say('bar.unsaved');
  if (long) return say('bar.saving');
  return kept ? say('bar.saved') : null;
}

function StepButton({ kind, look }: { kind: 'undo' | 'redo'; look: string }) {
  const say = useSay(), step = useHome(s => (kind === 'undo' ? s.past : s.future).at(-1)?.name);
  const name = step ? say(`bar.${kind}.step`, { step: say(`step.${step}`) }) : say(`bar.${kind}`);
  return <Button look={look} icon={kind} name={name} disabled={!step} onClick={kind === 'undo' ? undo : redo} />;
}

function LightButton({ look }: { look: string }) {
  const say = useSay(), dark = useHome(s => s.design.lighting.time !== 'day'), setLight = useHome(s => s.setLight), next = dark ? 'day' : 'evening';
  return <Button look={look} icon={next} name={say(`bar.${next}`)} data-do="light" onClick={() => { setLight(next); }}>{look.startsWith('tb') && <span className="lbl">{say(`bar.${next}`)}</span>}</Button>;
}

function LanguageButton({ look = '' }: { look?: string }) {
  const say = useSay(), lang = useLang(), other = lang === 'ar' ? 'en' : 'ar';
  return (
    <button
      type="button" className={`tb other ${look}`} data-do="language" lang={other} dir={other === 'ar' ? 'rtl' : 'ltr'} aria-label={say('bar.language')}
      onClick={() => { setSettings({ lang: other }); }}
    ><LanguageWord lang={lang} /></button>
  );
}

// --- the places ----------------------------------------------------------------------------------------------------------------

const OWN: [Place, IconName, TextKey][] = [['draw', 'draw', 'mode.draw'], ['furnish', 'furnish', 'mode.furnish'], ['walk', 'walk', 'mode.walk']];
const LINKED: [Place, IconName, TextKey][] = [['look', 'orbit', 'shared.above'], ['walk', 'walk', 'mode.walk']];

export function Places() {
  const say = useSay(), open = usePage(s => s.place), linked = useHome(s => s.open.link), empty = useHome(s => !s.home.rooms.length);
  return (
    <nav className="modes" data-covers="">
      {(linked ? LINKED : OWN).map(([place, icon, words]) => (
        // pale as long as there is no room, but a click still says why
        <button
          key={place} type="button" aria-current={place === open ? 'page' : undefined} aria-disabled={(empty && place !== 'draw') || undefined}
          onClick={() => { go(place); }}
        ><Icon name={icon} />{say(words)}</button>
      ))}
    </nav>
  );
}
