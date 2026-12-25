// The strip in which the page speaks: one message at a time, often with a button that takes the last step back.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { focusAgain, isLost } from './hooks.ts';
import { useSay } from './speak.tsx';
import { answer, tell, usePage, type Message } from './state.ts';

/** Milliseconds. With a button there is something to decide. */
const SHOWN = { words: 6000, button: 10000 };

export function MessageLine() {
  const say = useSay(), message = usePage(s => s.message), heard = usePage(s => s.heard);
  // the places are always there: a screen reader tells what changes in a place that it knows already
  return (
    <>
      <div role="status">{message?.tone === 'said' && <Strip message={message} />}</div>
      <div role="alert">{message?.tone === 'wrong' && <Strip message={message} />}</div>
      <p role="status" className="quiet">{heard && <span key={heard.count}>{say(heard.key)}</span>}</p>
    </>
  );
}

function Strip({ message }: { message: Message }) {
  const say = useSay(), strip = useRef<HTMLDivElement>(null), before = useRef<Element | null>(null), [pointed, setPointed] = useState(false), [focused, setFocused] = useState(false);
  const { key, values, lines = [], button, second, stays, focus } = message, waits = pointed || focused || stays;

  // before the panel that has just been closed gives the focus back
  useLayoutEffect(() => {
    const first = strip.current!.querySelector('button'), { activeElement } = document;
    if (!isLost() && !strip.current!.contains(activeElement)) before.current = activeElement;
    if (focus || isLost()) first?.focus({ preventScroll: true });
  }, [message]);
  useEffect(() => () => { focusAgain(before.current); }, []);
  useEffect(() => {
    if (waits) return;
    const wait = window.setTimeout(() => { tell(null); }, button ? SHOWN.button : SHOWN.words);
    return () => { window.clearTimeout(wait); };
  }, [message, waits]);

  return (
    <div
      ref={strip} className="told message" onPointerEnter={() => { setPointed(true); }} onPointerLeave={() => { setPointed(false); }}
      onFocus={e => { setFocused(e.target.matches(':focus-visible')); }} onBlur={() => { setFocused(false); }}
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); tell(null); } }}
    >
      <div>{[say(key, values), ...lines].map(line => <p key={line}>{line}</p>)}</div>
      {button && <button type="button" onClick={() => { answer(); }}>{say(button.key)}</button>}
      {second && <button type="button" onClick={() => { answer(second); }}>{say(second.key)}</button>}
    </div>
  );
}
