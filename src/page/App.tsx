// The whole page: the open place, what stands around it, and the picture below. The order here is the order of the Tab key.
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { First } from './first/First.tsx';
import { Bar, Places, Windows } from './Frame.tsx';
import { openFile } from './homes.ts';
import { isLost, useMark } from './hooks.ts';
import { MessageLine } from './Message.tsx';
import { Speak, useSay } from './speak.tsx';
import { Loading, Stage } from './Stage.tsx';
import { page, tellIncomplete, useHome, usePage, view, type Place, type PlaceProps } from './state.ts';
import { say, type TextKey } from './texts.ts';

/** Classes on <html>, for page.css. */
const MARKS: Record<Place, string> = { first: 'first', draw: 'drawing', furnish: 'furnishing', walk: 'walking', look: 'viewing' };
/** What a screen reader says when somebody comes to a place. */
const NAMES: Record<Place, TextKey> = { first: 'app.title', draw: 'mode.draw', furnish: 'mode.furnish', walk: 'mode.walk', look: 'shared.tag' };

export function App() {
  const place = usePage(s => s.place), small = usePage(s => s.small), live = usePage(s => s.picture === 'live'), lang = usePage(s => s.settings.lang), [rest, failed] = useRest();
  const light = useHome(s => (s.design.lighting.time === 'day' ? 'day' : 'evening'));
  const places: Record<Place, ComponentType<PlaceProps> | undefined> = { first: First, draw: rest?.Draw, furnish: rest?.Furnish, walk: rest?.Walk, look: rest?.Shared }, Open = places[place];
  const main = useRef<HTMLElement>(null), was = useRef(place);
  useMark(MARKS[place]);
  // The button that was pressed may be gone with the old place. Then the keyboard starts at the new one, and not at the top of the page.
  useLayoutEffect(() => {
    if (was.current !== place && isLost()) main.current!.focus({ preventScroll: true });
    was.current = place;
  }, [place]);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = say(lang, 'app.title');
  }, [lang]);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.light = light;
    // a phone gives this colour to the bar of its browser
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = getComputedStyle(root).getPropertyValue('--mat');
  }, [light]);
  return (
    <Speak lang={lang}>
      <div className="page">
        <Bar />
        <main ref={main} tabIndex={-1} aria-label={say(lang, NAMES[place])}>{Open ? <Open studio={live ? view.studio : null} small={small} /> : live && !failed && <Loading />}{rest && <rest.Cards />}</main>
        {place !== 'first' && <Places />}
        <Stage />
        {rest && <rest.HiddenList />}
      </div>
      <Windows />
      <MessageLine />
      <DropPlace />
    </Speak>
  );
}

/** The rest of the page comes after the first picture, or as soon as somebody needs it. The second answer: it does not come. */
function useRest(): [rest: typeof import('./rest.ts') | null, failed: boolean] {
  const rest = usePage(s => s.rest), needed = usePage(s => s.open !== null || s.place !== 'first'), painted = usePage(s => s.picture !== 'loading'), [failed, setFailed] = useState(false);
  useEffect(() => {
    if (rest || !(needed || painted)) return;
    setFailed(false);
    import('./rest.ts').then(there => { page.setState({ rest: there }); }, () => {
      // whoever does not need it yet is not disturbed. It is tried again when somebody does
      if (!needed) return;
      setFailed(true);
      page.setState({ open: null });
      tellIncomplete();
    });
  }, [rest, needed, painted]);
  return [rest, failed];
}

/** A plan file can be dropped anywhere on the page. */
function DropPlace() {
  const say = useSay(), [over, setOver] = useState(false);
  useEffect(() => {
    let wait = 0;
    const move = (e: DragEvent): void => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      window.clearTimeout(wait);
      setOver(true);
    };
    // it is also heard on the way from one part of the page to the next
    const leave = (): void => { window.clearTimeout(wait); wait = window.setTimeout(() => { setOver(false); }, 100); };
    const drop = (e: DragEvent): void => {
      leave();
      const file = e.dataTransfer?.files[0];
      if (!file) return;
      e.preventDefault();
      void openFile(file);
    };
    window.addEventListener('dragover', move);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => { window.clearTimeout(wait); window.removeEventListener('dragover', move); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); };
  }, []);
  return over ? <div className="drop">{say('open.drop')}</div> : null;
}
