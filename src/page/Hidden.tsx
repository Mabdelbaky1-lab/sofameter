// Everything in the home once more, in words. Nobody sees this list, but a screen reader finds it after the picture, and a button
// of it shows itself as soon as somebody gets there with the Tab key.
import { useMemo } from 'react';
import { useLang, useSay } from './speak.tsx';
import { useHome, usePage, view } from './state.ts';
import { thingsOf } from './things.ts';
import { goTo } from './walk/where.ts';

export function HiddenList() {
  const say = useSay(), lang = useLang(), home = useHome(s => s.home), design = useHome(s => s.design), selected = useHome(s => s.selection?.id), select = useHome(s => s.select);
  const place = usePage(s => s.place), live = usePage(s => s.picture === 'live'), things = useMemo(() => thingsOf({ home, design }, lang), [home, design, lang]);
  return (
    <section aria-label={say('a11y.list')}>
      {things.map(({ target, words }) => {
        // on the first page and while somebody walks nothing can be selected, but whoever walks may go to another room
        const room = place === 'walk' && live && home.rooms.find(r => target.id === `${r.id}.floor`);
        if (room) return <button key={target.id} type="button" className="quiet" onClick={() => { goTo(view.studio!, room); }}>{say('a11y.goto', { name: words })}</button>;
        if (place === 'first' || place === 'walk') return <p key={target.id} className="quiet">{words}</p>;
        return <button key={target.id} type="button" className="quiet" aria-pressed={target.id === selected} onClick={() => { select(target); }}>{words}</button>;
      })}
    </section>
  );
}
