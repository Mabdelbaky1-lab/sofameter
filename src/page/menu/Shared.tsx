// A home that somebody else sent in a link. People look around in it, and a tap tells what something is and how large. Nothing can
// be changed here, but anybody can make a copy of their own.
import { useState } from 'react';
import { keepShared } from '../homes.ts';
import { useLang, useSay } from '../speak.tsx';
import { useHome, usePage } from '../state.ts';
import { Button, Sheet } from '../ui.tsx';
import { picked } from './picked.ts';

/** The home whose note was read and closed. It stays closed when somebody comes back from a walk; another link brings it again. */
let read: string | null = null;

export function Shared() {
  const say = useSay(), id = useHome(s => s.open.id), found = useFound(), select = useHome(s => s.select), [closed, setClosed] = useState(read), isClosed = closed === id;
  const close = (): void => { read = id; setClosed(id); };
  return (
    <>
      {/* it keeps its place under the card for what was tapped, so that the home does not move */}
      {!isClosed && <Sheet title={say('shared.title')} at="start" look={found ? 'note away' : 'note'} onClose={close}><p>{say('shared.text')}</p><Copy look="edge" /></Sheet>}
      {found && (
        <Sheet title={found.name} at="start" look="note" over={!isClosed} onClose={() => { select(null); }}>
          <dl className="sizes">{found.sizes.map(([what, size]) => <div key={what}><dt>{say(what)}</dt><dd className="num">{size}</dd></div>)}</dl>
          <Copy look="edge" />
        </Sheet>
      )}
      {isClosed && !found && <Copy look="paper alone" />}
    </>
  );
}

/** On a phone, exactly one of these is always there. A wider window has it in the bar. */
function Copy({ look }: { look: string }) {
  const say = useSay();
  return <Button look={`btn ${look} phone-only`} icon="copy" data-covers={look === 'edge' ? undefined : ''} onClick={keepShared}>{say('shared.copy')}</Button>;
}

function useFound() {
  const lang = useLang(), units = usePage(s => s.settings.units), target = useHome(s => s.selection), plan = useHome(s => s.plan), home = useHome(s => s.home), design = useHome(s => s.design), open = useHome(s => s.open);
  return target && picked(target, { plan, home, design, open }, units, lang);
}
