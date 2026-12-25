// The name on a card, with an arrow. On a phone it opens everything that is not needed at every step.
import type { ReactNode, RefObject } from 'react';
import { Icon } from '../ui.tsx';
import { desk, useDesk } from './desk.ts';

export function More({ at, children }: { at?: RefObject<HTMLButtonElement>; children: ReactNode }) {
  const more = useDesk(d => d.more);
  return <button ref={at} type="button" className="pick" aria-expanded={more} onClick={() => { desk.setState({ more: !more }); }}>{children}<Icon name="down" /></button>;
}
