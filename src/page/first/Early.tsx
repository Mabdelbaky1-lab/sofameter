// The first page as it stands in index.html, before any program is loaded. It stands there in both languages, and the style sheet
// shows the right one. Vite writes it when it builds the page (vite.config.ts), and early.ts makes it work.
import { renderToStaticMarkup } from 'react-dom/server';
import { SMALL } from '../../scene/first.ts';
import { Icon, LanguageWord } from '../icons.tsx';
import { Speak, useLang, useSay } from '../speak.tsx';
import { Welcome, WelcomeBar } from './Welcome.tsx';

export interface EarlyProps {
  /** The addresses of the still pictures by their names, for example "tall-day". The one-file version has none. */
  stills: Readonly<Record<string, string>>;
  /** The number on the sign in the gate. null: the film of the sofa is not in this version. */
  spare: number | null;
  majlis: boolean;
}

export const earlyPage = (props: EarlyProps): string =>
  (['en', 'ar'] as const).map(lang => renderToStaticMarkup(<Speak lang={lang}><Early {...props} /></Speak>)).join('\n      ');

function Early({ stills, spare, majlis }: EarlyProps) {
  const say = useSay(), lang = useLang(), scene = spare === null ? say('first.late.alt') : say('first.alt', { n: spare });
  return (
    <div className="page" lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <WelcomeBar light={<LightButton />} language={<LanguageButton />} />
      <main>
        <Welcome film={spare !== null} majlis={majlis} onWish={() => undefined} />
        {spare !== null && <div className="pin"><span className="sign measure">{say('way.spare', { n: spare })}</span></div>}
      </main>
      <p className="loading" role="status">{say('load.home')}</p>
      <div className="told"><p role="alert">{say('error.page')}</p><button type="button" data-do="again">{say('error.again')}</button></div>
      <noscript>
        <p className="tip">{say('error.script')}</p>
        {stills['wide-en-day'] && <picture><source media={SMALL} srcSet={stills['tall-day']} /><img src={stills[`wide-${lang}-day`]} alt={scene} /></picture>}
      </noscript>
      <div className="scene">{stills['tall-day'] && <div className="still" role="img" aria-label={scene} />}</div>
    </div>
  );
}

/** Nobody knows the light yet, so both names are there. */
function LightButton() {
  const say = useSay(), half = (next: 'day' | 'evening') => <><Icon name={next} /><span className="lbl">{say(`bar.${next}`)}</span></>;
  return <button type="button" className="tb" data-do="light"><span className="when-day">{half('evening')}</span><span className="when-evening">{half('day')}</span></button>;
}

function LanguageButton() {
  const say = useSay(), lang = useLang(), other = lang === 'ar' ? 'en' : 'ar';
  return <button type="button" className="tb other" data-do="language" lang={other} dir={other === 'ar' ? 'rtl' : 'ltr'} aria-label={say('bar.language')}><LanguageWord lang={lang} /></button>;
}
