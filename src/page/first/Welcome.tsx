// The words and buttons of the first visit. They also stand in index.html, before the program is there (Early.tsx). So nothing in here
// asks for the state of the page, and every button carries the name of what it does.
import type { ReactNode } from 'react';
import { NAME, SOURCE } from '../../name.ts';
import { Button } from '../button.tsx';
import { Icon, type IconName } from '../icons.tsx';
import { useLang, useSay } from '../speak.tsx';

/** What the buttons beside the home do. seats: try how many people a majlis has room for. */
export type Wish = 'walk' | 'draw' | 'seats';

/** `light` and `language`: the two buttons, which know what they switch. */
export function WelcomeBar({ light, language }: { light: ReactNode; language: ReactNode }) {
  const say = useSay(), lang = useLang();
  return (
    <header className="bar top">
      <span className="mark">{NAME[lang]}</span>
      <div className="slip-free">
        {light}
        <a className="tb wide-only" href={SOURCE} target="_blank" rel="noreferrer"><Icon name="source" />{say('bar.source')}</a>
        {language}
      </div>
    </header>
  );
}

export interface WelcomeProps {
  /** With the film the page asks whether the sofa gets in. Without it the page begins with measuring. */
  film: boolean;
  majlis: boolean;
  /** "Walk" was pressed before the 3D picture was there. It starts by itself. */
  waiting?: boolean;
  onWish(wish: Wish): void;
  /** What belongs to the home beside the words. */
  children?: ReactNode;
}

export function Welcome({ film, majlis, waiting = false, onWish, children }: WelcomeProps) {
  const say = useSay(), lang = useLang();
  const button = (wish: Wish, look: string, icon: IconName, words: string): ReactNode => (
    <Button look={look} icon={icon} data-do={wish} data-waits={(waiting && wish === 'walk') || undefined} onClick={() => { onWish(wish); }}>
      <span className="lbl">{words}</span><span className="wait">{say('load.home')}</span>
    </Button>
  );
  return (
    <div className="welcome">
      <h1>{plainEnds(say(film ? 'first.headline' : 'first.late.headline'))}</h1>
      <p className="text">{say(film ? 'first.text' : 'first.late.text')}</p>
      <div className="go">
        {button('walk', 'btn paper', 'walk', say('first.walk'))}
        {button('draw', 'btn line', 'draw', say('first.draw'))}
      </div>
      <p className="trust">{say('first.trust')}</p>
      <a className="source" href={SOURCE} target="_blank" rel="noreferrer">{say('bar.source')}</a>
      {majlis && lang === 'ar' && button('seats', 'also', 'measure', say('first.majlis'))}
      {children}
    </div>
  );
}

/** Reem Kufi writes heh and teh marbuta (U+0647, U+0629) at the end of a word so richly that they are hard to read. */
const plainEnds = (words: string): ReactNode =>
  words.split(/(\S*[\u0647\u0629]\p{P}*)(?=\s|$)/u).map((part, i) => (i % 2 ? <span key={i} className="plain">{part}</span> : part));
