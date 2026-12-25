// The cards that several places need, and what all cards have in common under a finger.
import { useEffect, useRef } from 'react';
import { getIn } from '../getin/index.ts';
import { majlis } from '../majlis/index.ts';
import { useKeyboardAway, useSizeInUse, useSteadyTaps } from './fields.ts';
import { useMark } from './hooks.ts';
import { leaveMajlis, placeSeats, placeSized, sizeTyped, trySeats } from './question.ts';
import { useLang } from './speak.tsx';
import { page, take, useHome, usePage, view } from './state.ts';

/** "Will it get in?" and the seats of a majlis. Where one of them is switched off, nothing leads to it. */
export function Cards() {
  const lang = useLang(), question = usePage(s => s.question), majlisRoom = usePage(s => s.majlisRoom), calm = usePage(s => s.calm), live = usePage(s => s.picture === 'live');
  useWayBack(question !== null);
  useKeyboardAway();
  useSteadyTaps();
  useMark(useSizeInUse() ? 'sizing' : null);
  const plan = useHome(s => s.plan), home = useHome(s => s.home), design = useHome(s => s.design), linked = useHome(s => s.open.link);
  const both = { home, design, lang, calm, stage: live ? view.studio : null };
  return (
    <>
      {getIn && question && (
        <getIn.Card
          {...both} question={question} plan={plan} onEdit={edit => { take(edit); }} onSize={sizeTyped}
          onPlace={question.item || linked ? undefined : placeSized} onClose={() => { page.setState({ question: null }); }}
        />
      )}
      {majlis && majlisRoom && <majlis.Card {...both} room={majlisRoom} onTry={trySeats} onDone={placeSeats} onClose={leaveMajlis} />}
    </>
  );
}

/**
 * "Will it get in?" has the window for itself, and afterwards the card of the piece is a new one. So the keyboard cannot find the way back
 * to the button that has asked by itself, as it does from other cards.
 */
function useWayBack(asking: boolean): void {
  const was = useRef(asking);
  useEffect(() => {
    if (was.current && !asking) document.querySelector<HTMLElement>('.ask')?.focus({ preventScroll: true });
    was.current = asking;
  }, [asking]);
}
