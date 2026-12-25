// Keeps a piece or a material as a favourite.
import { page, setSettings, usePage } from '../state.ts';
import { useSay } from '../ui.tsx';

interface StarProps { of: 'items' | 'materials'; id: string; /** The name of the thing, so that the stars of a list can be told apart by ear. */ name: string }

export function Star({ of, id, name }: StarProps) {
  const say = useSay(), kept = usePage(s => s.settings.favourites[of].includes(id)), words = say(kept ? 'fav.drop' : 'fav.add');
  const change = (): void => {
    const { favourites } = page.getState().settings;
    setSettings({ favourites: { ...favourites, [of]: kept ? favourites[of].filter(f => f !== id) : [...favourites[of], id] } });
  };
  return <button type="button" className={kept ? 'star on' : 'star'} aria-label={`${name}: ${words}`} title={words} onClick={change}><StarSign /></button>;
}

export const StarSign = () => <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z" /></svg>;
